import { pathSignedArea, type Point, type Segment } from "./path";
import { cross, intersectCircles, intersectLineCircle } from "./drafting";
import { unionSelfGrid } from "./boolean";
import toleranceBudgetJson from "../../../../registry/tolerance-budget.json";
import {
  fromGridSegment,
  gridAlong,
  gridArcSweep,
  gridBeyondEnd,
  gridCross,
  gridIntersectLines,
  gridPointOnSegment,
  gridPointOnSegmentWithMargin,
  gridSegmentsProperlyCross,
  gridSnap,
  toGrid,
  toGridSegment,
  toGridUnits,
  OVERLAP_TOLERANCE_UNITS,
  type GridPoint,
  type GridSegment,
} from "./grid";

/**
 * Припуски на швы = смещение контура наружу.
 *
 * Смещение считается по настоящей геометрии: дуги смещаются дугами, прямые —
 * прямыми, а на стыках считается пересечение смещённых прямых. «Нарисовать
 * полоску вокруг детали» нельзя: на скруглённых углах полоска съезжает, и
 * припуск в пройме или на талии получается меньше заявленного.
 *
 * Соглашение: положительное расстояние — наружу детали, независимо от того,
 * как обведён контур. Наружу — та сторона, где ткани нет.
 *
 * Внутри расчёт идёт на целочисленной сетке (`grid.ts`): координаты — целые
 * единицы, пересечения считаются точно. Снаружи — миллиметры.
 */

/** Смещённый примитив: прямая или дуга. Координаты — на сетке. */
type OffsetPrimitive =
  | { kind: "line"; a: GridPoint; b: GridPoint }
  | { kind: "arc"; center: GridPoint; r: number; from: number; to: number };

/**
 * Способ соединения двух смещённых рёбер.
 *
 * `point` — пересечение смещённых прямых (митер), `arc` — дуга вокруг угла,
 * `bevel` — короткий срез угла.
 */
type Joint =
  | { kind: "point"; point: GridPoint }
  | { kind: "arc"; center: GridPoint; r: number; from: number; to: number }
  | { kind: "bevel" };

/**
 * Допуск полигонизации из `registry/tolerance-budget.json` (стадия
 * polygonization).
 *
 * Число берётся из реестра, а не пишется в коде: норма, которой потом не
 * заметят, — не норма (конституция §13.1, инвариант 27).
 */
const POLYGONIZATION_TOLERANCE_MM = toleranceBudgetJson.stages.polygonization;

/**
 * Предел числа шагов при разбиении кривой на ломаную.
 *
 * Число шагов считается по сагитте, а не «на глаз», и растёт вместе с
 * кривизной. Предел нужен, чтобы вырожденная кривая (радиус кривизны в
 * единицы сетки) не превратила припуск в миллион точек.
 */
const MAX_BEZIER_STEPS = 512;

/**
 * Число шагов, при которых сагитта ломаной не превышает допуск стадии.
 *
 * ## Почему это измерение, а не формула
 *
 * Классическая оценка через радиус кривизны (`θ ≤ 2·acos(1 − tol/R)`)
 * требует знать минимальный радиус кривизны по всей кривой, а он у Безье
 * меняется от узла к узлу. Взять его «примерно» — значит либо превысить
 * допуск, либо нарезать кривую вчетверо больше нужного.
 *
 * Здесь сагитта считается прямо: для каждого шага берётся середина хорды и
 * сравнивается с настоящей точкой смещённой кривой. Пока сагитта больше
 * допуска, шагов вдвое больше. Измерение всегда даёт правду про конкретную
 * кривую — и стоит дешевле, чем спор о радиусе кривизны.
 *
 * ## Что было не так
 *
 * Раньше кривая Безье смещалась **12 отрезками** на всю кривую: сагитта
 * доходила до 0,21 мм при допуске стадии 0,01 мм — в двадцать раз больше
 * бюджета. На печати это незаметно (контур детали рисуется настоящей
 * кривой), но линия припуска уходила от настоящей на четверть миллиметра,
 * и по этой цифре нельзя было сказать «припуск построен с допуском».
 */
function bezierStepsForTolerance(
  segment: Extract<GridSegment, { kind: "bezier" }>,
  distance: number,
  interiorOnLeft: boolean
): number {
  const tolerance = toGridUnits(POLYGONIZATION_TOLERANCE_MM);

  /** Сагитта ломаной с заданным числом шагов, в единицах сетки. */
  const measure = (steps: number): number => {
    let worst = 0;
    for (let i = 0; i < steps; i += 1) {
      const t0 = i / steps;
      const t1 = (i + 1) / steps;
      const tm = (t0 + t1) / 2;
      const p0 = bezierPointAt(segment, t0);
      const p1 = bezierPointAt(segment, t1);
      const pm = bezierPointAt(segment, tm);
      const tangent = segmentTangentAt(segment, tm);
      const normal = interiorOnLeft ? rightNormal(tangent) : leftNormal(tangent);
      const truePoint = {
        x: pm.x + normal.x * distance,
        y: pm.y + normal.y * distance,
      };
      const chordMid = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
      const deviation = Math.hypot(truePoint.x - chordMid.x, truePoint.y - chordMid.y);
      if (deviation > worst) worst = deviation;
    }
    return worst;
  };

  let steps = 4;
  while (steps < MAX_BEZIER_STEPS && measure(steps) > tolerance) {
    steps *= 2;
  }
  return Math.min(steps, MAX_BEZIER_STEPS);
}

/**
 * Предел митрового соединения по умолчанию — во сколько раз больше припуска.
 *
 * Доменное решение (см. решение 65): у Clipper2 предел 2, у нас 4 — стык
 * выбирается на каждый угол отдельно, и жёсткий предел срезал бы углы, которые
 * на выкройке смотрятся нормально.
 */
export const DEFAULT_MITER_LIMIT = 4;

export type OffsetOptions = {
  /**
   * Предел митрового соединения во сколько раз больше припуска.
   *
   * На остром углу митер даёт очень длинный «нос». Если он длиннее предела,
   * угол срезается (bevel) — так делает любой нормальный инструмент.
   */
  miterLimit?: number;
  /**
   * Провести булеву стадию: внешняя граница объединения полос с деталью.
   *
   * По умолчанию стадия идёт всегда: настоящий припуск — это объединение
   * (Minkowski sum), а не «полоска вокруг детали». Отключать её нужно там,
   * где важно увидеть отложенный путь как есть: при разборе дефекта, чтобы
   * было с чем сравнивать.
   */
  union?: boolean;
};

/**
 * Припуск по ребру: у каждого ребра своё расстояние.
 *
 * У детали припуски почти всегда разные: у юбки-солнца по талии 10 мм, по
 * низу 30 мм, а по сгибу припуска нет вовсе. Поэтому расстояние спрашивается
 * у функции по имени ребра, а не задаётся одним числом на весь контур.
 */
export type EdgeDistance = (name?: string) => number;

/** Единичный вектор влево от направления (ось Y вверх). */
function leftNormal(direction: Point): Point {
  return { x: -direction.y, y: direction.x };
}

/** Единичный вектор вправо от направления. */
function rightNormal(direction: Point): Point {
  return { x: direction.y, y: -direction.x };
}

/**
 * Размах дуги.
 *
 * Полный круг задаётся нулевым размахом — так же, как в `path.ts`: `to ===
 * from` означает замкнутую дугу, а не вырожденную. Разница видна в развёртке:
 * у полного круга 126 точек, у вырожденной — одна.
 */
function primitiveSweep(primitive: Extract<OffsetPrimitive, { kind: "arc" }>): number {
  return gridArcSweep(primitive);
}

/** Точка на примитиве по параметру 0..1. Всегда на сетке. */
function primitivePointAt(primitive: OffsetPrimitive, t: number): GridPoint {
  if (primitive.kind === "line") {
    return {
      x: Math.round(primitive.a.x + (primitive.b.x - primitive.a.x) * t),
      y: Math.round(primitive.a.y + (primitive.b.y - primitive.a.y) * t),
    };
  }
  const sweep = primitiveSweep(primitive);
  const angle = primitive.from + sweep * t;
  return {
    x: Math.round(primitive.center.x + primitive.r * Math.cos(angle)),
    y: Math.round(primitive.center.y + primitive.r * Math.sin(angle)),
  };
}

/**
 * Касательная к примитиву в точке `t` (единичный вектор).
 *
 * Касательная — иррациональная величина, поэтому она остаётся дробной:
 * на сетке живут координаты, а не направления.
 */
function primitiveTangentAt(primitive: OffsetPrimitive, t: number): Point {
  if (primitive.kind === "line") {
    const dx = primitive.b.x - primitive.a.x;
    const dy = primitive.b.y - primitive.a.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: dx / len, y: dy / len };
  }
  const sweep = primitiveSweep(primitive);
  const angle = primitive.from + sweep * t;
  const sign = sweep >= 0 ? 1 : -1;
  return { x: -sign * Math.sin(angle), y: sign * Math.cos(angle) };
}

/**
 * Поворот на стыке.
 *
 * Для двух прямых поворот считается точно, в целых: знак векторного
 * произведения направлений не зависит от порядка вычислений. Для дуг приходится
 * брать касательные, и поворот считается в дробях.
 */
function jointTurn(current: OffsetPrimitive, next: OffsetPrimitive): number {
  if (current.kind === "line" && next.kind === "line") {
    return gridCross(
      current.b.x - current.a.x,
      current.b.y - current.a.y,
      next.b.x - next.a.x,
      next.b.y - next.a.y
    );
  }
  return cross(primitiveTangentAt(current, 1), primitiveTangentAt(next, 0));
}

/**
 * Допуск поворота на стыке, где касательные считаются в дробях.
 *
 * Величина подобрана по погрешности касательной к дуге: при угле −π/2
 * `sin = −1`, а `cos = 6·10⁻¹⁷`, и нулевой поворот выходит с этим хвостом.
 */
const TURN_EPSILON = 1e-9;

/**
 * Гладкий ли стык: совпадают ли направления рёбер.
 *
 * Для двух прямых поворот считается точно, в целых, и сравнение с нулём
 * строгое. Для стыка с дугой касательные считаются в дробях, и нулевой поворот
 * выходит с погрешностью: без допуска касание (дуга переходит в прямую под
 * прямым углом — скруглённый угол детали) считается поворотом, и стык портится:
 * вместо гладкого перехода появляется дуга с нулевым размахом.
 */
function isStraightJoint(current: OffsetPrimitive, next: OffsetPrimitive, turn: number): boolean {
  if (current.kind === "line" && next.kind === "line") return turn === 0;
  return Math.abs(turn) < TURN_EPSILON;
}

/** Смещение одного ребра. Расстояние — в единицах сетки. */
function offsetSegment(
  segment: GridSegment,
  distance: number,
  interiorOnLeft: boolean
): OffsetPrimitive {
  switch (segment.kind) {
    case "line": {
      const dx = segment.b.x - segment.a.x;
      const dy = segment.b.y - segment.a.y;
      const len = Math.hypot(dx, dy) || 1;
      const direction = { x: dx / len, y: dy / len };
      // Наружу — та сторона, где ткани нет: при обходе с внутренностью слева
      // это правая сторона направления движения.
      const normal = interiorOnLeft ? rightNormal(direction) : leftNormal(direction);
      return {
        kind: "line",
        a: {
          x: Math.round(segment.a.x + normal.x * distance),
          y: Math.round(segment.a.y + normal.y * distance),
        },
        b: {
          x: Math.round(segment.b.x + normal.x * distance),
          y: Math.round(segment.b.y + normal.y * distance),
        },
      };
    }
    case "arc": {
      // Если центр дуги лежит внутри детали (выпуклый край), наружу — от
      // центра: радиус растёт. Если снаружи (вогнутый край, например линия
      // талии круглой юбки) — к центру: радиус уменьшается.
      const convex = interiorOnLeft === segment.to - segment.from >= 0;
      const r = convex ? segment.r + distance : segment.r - distance;
      if (r <= 0) {
        const edge = segment.name ? ` по ребру «${segment.name}»` : "";
        throw new Error(
          `Припуск${edge} больше радиуса дуги: контур схлопывается, построение невозможно.`
        );
      }
      return { kind: "arc", center: segment.center, r, from: segment.from, to: segment.to };
    }
    case "bezier": {
      // Кривую Безье смещаем по касательным в узлах: точность достаточна для
      // припуска, а код остаётся читаемым. Число шагов выбирается по
      // измеренной сагитте, а не фиксированное.
      const steps = bezierStepsForTolerance(segment, distance, interiorOnLeft);
      const points: GridPoint[] = [];
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        const p = bezierPointAt(segment, t);
        const tangent = segmentTangentAt(segment, t);
        const normal = interiorOnLeft ? rightNormal(tangent) : leftNormal(tangent);
        points.push({
          x: Math.round(p.x + normal.x * distance),
          y: Math.round(p.y + normal.y * distance),
        });
      }
      // Ломаная склеивается в набор прямых: первый элемент возвращаем, остальные
      // добавляются отдельно при сборке контура.
      const pieces: OffsetPrimitive[] = [];
      for (let i = 0; i < points.length - 1; i += 1) {
        pieces.push({ kind: "line", a: points[i], b: points[i + 1] });
      }
      return pieces[0] ?? { kind: "line", a: segment.a, b: segment.b };
    }
  }
}

/** Угол точки относительно центра дуги. */
function angleAround(center: GridPoint, p: GridPoint): number {
  return Math.atan2(p.y - center.y, p.x - center.x);
}

/**
 * Исходная вершина ребра: точка, из которой ребро вышло на чертеже.
 *
 * У дуги это её начало, у кривой Безье — первая опорная точка.
 */
function segmentStartOnGrid(segment: GridSegment): GridPoint {
  if (segment.kind === "line") return segment.a;
  if (segment.kind === "arc") {
    return {
      x: Math.round(segment.center.x + segment.r * Math.cos(segment.from)),
      y: Math.round(segment.center.y + segment.r * Math.sin(segment.from)),
    };
  }
  return segment.a;
}

/** Угловая разница с приведением к диапазону (-π, π]. */
function angleDelta(from: number, to: number): number {
  let delta = to - from;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta <= -Math.PI) delta += Math.PI * 2;
  return delta;
}

/** Лежит ли угол на дуге (в любом из направлений). */
function angleOnArc(primitive: Extract<OffsetPrimitive, { kind: "arc" }>, angle: number): boolean {
  const sweep = primitiveSweep(primitive);
  const delta = angleDelta(primitive.from, angle);
  if (sweep >= 0) return delta >= -1e-9 && delta <= sweep + 1e-9;
  return delta <= 1e-9 && delta >= sweep - 1e-9;
}

/**
 * Смещает замкнутый контур наружу на `distance` миллиметров.
 *
 * Возвращает новый замкнутый контур. Если контур обведён против часовой
 * стрелки, знак расстояния всё равно соответствует «наружу»: функция сама
 * разбирается, с какой стороны ткань.
 */
export function offsetPath(
  segments: Segment[],
  distance: number,
  options: OffsetOptions = {}
): Segment[] {
  if (segments.length === 0) return [];
  if (distance === 0) return segments.map((segment) => ({ ...segment }));
  return offsetPathPerEdge(segments, () => distance, options);
}

/**
 * Смещает замкнутый контур наружу, но у каждого ребра своё расстояние.
 *
 * Расстояние спрашивается у `distanceFor` по имени ребра: сколько отдать
 * ребру без имени — решает вызывающий код (обычно это общий припуск детали).
 * Это единственный способ построить припуск юбки-солнца: по талии припуск
 * уходит внутрь круга, по низу — наружу и намного больше, а по сгибу его нет
 * вовсе.
 *
 * Стыки считаются по настоящей геометрии: митер, если угол не острый, иначе
 * срез угла. Дыры и «носа» не бывает: на стыке двух рёбер с разными
 * припусками линии либо сходятся в одной точке, либо соединяются коротким
 * срезом.
 *
 * Расчёт идёт на целочисленной сетке: вход и выход — в миллиметрах, внутри —
 * целые единицы. Так результат не зависит от того, где считают: в сборке
 * сервера или в браузере студии.
 */
export function offsetPathPerEdge(
  segments: Segment[],
  distanceFor: EdgeDistance,
  options: OffsetOptions = {}
): Segment[] {
  if (segments.length === 0) return [];
  const distances = segments.map((segment) => distanceFor(segment.name));
  if (distances.every((distance) => distance === 0)) {
    return segments.map((segment) => ({ ...segment }));
  }

  const area = pathSignedArea(segments);
  if (Math.abs(area) < 1e-9) {
    throw new Error("Контур имеет нулевую площадь: сместить припуск нечем.");
  }

  const gridSegments = segments.map(toGridSegment);
  const gridDistances = distances.map(toGridUnits);
  const offset = buildOffset(
    gridSegments,
    gridDistances,
    area > 0,
    options.miterLimit ?? DEFAULT_MITER_LIMIT
  );
  if (options.union === false) return offset.map(fromGridSegment);
  // Булева стадия: настоящий припуск — внешняя граница объединения полосы с
  // деталью. Там, где полосы накрывают друг друга (узкий вырез, острый угол),
  // объединение убирает лишнюю петлю и ведёт контур по внешнему краю.
  return unionSelfGrid(offset).map(fromGridSegment);
}

/**
 * Общий код построения припуска.
 *
 * Смещённые примитивы собираются по одному на ребро (кривые Безье
 * разворачиваются в ломаную), после чего считаются стыки: пересечение
 * подрезает концы двух смещённых отрезков, и если один из них — первый в
 * списке, его правку иначе потеряем.
 */
function buildOffset(
  segments: GridSegment[],
  distances: number[],
  interiorOnLeft: boolean,
  miterLimit: number
): GridSegment[] {
  const primitives: OffsetPrimitive[] = [];
  const primitiveDistances: number[] = [];
  const primitiveNames: (string | undefined)[] = [];
  const primitiveOwners: number[] = [];
  // Исходная вершина, из которой вышел каждый смещённый примитив: по ней
  // считается скругление стыка и предел митера.
  const primitiveOrigins: GridPoint[] = [];

  for (let i = 0; i < segments.length; i += 1) {
    const segment = segments[i];
    const distance = distances[i];
    if (segment.kind === "bezier") {
      // Кривую Безье смещаем по касательным в узлах: точность достаточна для
      // припуска, а код остаётся читаемым. Узлы считаются один раз, иначе
      // соседние куски ломаной не сойдутся концами.
      //
      // Число шагов выбирается по измеренной сагитте (см.
      // `bezierStepsForTolerance`): раньше здесь стояло фиксированное 12, и
      // сагитта линии припуска доходила до 0,21 мм при допуске стадии 0,01 мм.
      const steps = bezierStepsForTolerance(segment, distance, interiorOnLeft);
      const points: GridPoint[] = [];
      const sourcePoints: GridPoint[] = [];
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        const p = bezierPointAt(segment, t);
        const tangent = segmentTangentAt(segment, t);
        const normal = interiorOnLeft ? rightNormal(tangent) : leftNormal(tangent);
        points.push({
          x: Math.round(p.x + normal.x * distance),
          y: Math.round(p.y + normal.y * distance),
        });
        sourcePoints.push(p);
      }
      for (let j = 0; j < points.length - 1; j += 1) {
        primitives.push({ kind: "line", a: points[j], b: points[j + 1] });
        primitiveDistances.push(distance);
        primitiveNames.push(segment.name);
        primitiveOwners.push(i); // owner = индекс исходного сегмента Безье
        // Исходная вершина, из которой этот кусок вышел: по ней считается
        // скругление стыка.
        primitiveOrigins.push(sourcePoints[j]);
      }
      continue;
    }
    primitives.push(offsetSegment(segment, distance, interiorOnLeft));
    primitiveDistances.push(distance);
    primitiveNames.push(segment.name);
    primitiveOwners.push(i);
    primitiveOrigins.push(segmentStartOnGrid(segment));
  }

  const count = primitives.length;
  const result: GridSegment[] = [];
  // Индекс результата, с которого начинается каждое ребро: нужен, чтобы
  // откатиться назад, когда отложенный путь пришлось обрезать.
  const starts: number[] = new Array(count).fill(0);
  // Начало первого ребра задаёт стык с последним ребром, а он считается
  // последним по кругу — когда первое ребро уже собрано. Поэтому начало
  // первого ребра уточняем в конце.
  let wrapStart: GridPoint | undefined;

  /**
   * Примыкание следующего ребра к текущему вместо соединителя.
   *
   * Соединитель короче допуска — это не стык, а шум округления: у двух
   * почти-коллинеарных рёбер их концы после смещения расходятся на доли
   * миллиметра, и между ними остаётся звено в сотые доли миллиметра. Такое
   * звено убирается, а следующее ребро примыкает к текущему вплотную: иначе
   * между ними остаётся пустое звено, из-за которого два настоящих ребра
   * перестают быть соседями, и проверка «припуск не накладывается сам на
   * себя» видит касание там, где его нет.
   *
   * Смещение конца ребра — величина меньше допуска, то есть в пределах
   * погрешности построения.
   *
   * Возвращает true, если соединитель не понадобился.
   */
  function joinDirectly(
    endPoint: GridPoint,
    startPoint: GridPoint,
    next: OffsetPrimitive,
    nextIndex: number
  ): boolean {
    const gap = Math.hypot(startPoint.x - endPoint.x, startPoint.y - endPoint.y);
    if (gap >= OVERLAP_TOLERANCE_UNITS) return false;
    if (nextIndex === 0) {
      // Стык с последним ребром: начало первого уточняем в конце.
      wrapStart = endPoint;
      return true;
    }
    // Начало дуги сдвинуть нельзя: у дуги начало задано углом.
    if (next.kind !== "line") return false;
    next.a = endPoint;
    return true;
  }

  let index = 0;
  let alive = count;
  while (index < alive) {
    const current = primitives[index];
    const nextIndex = (index + 1) % alive;
    const next = primitives[nextIndex];
    const corner = primitivePointAt(current, 1);
    const turn = jointTurn(current, next);

    // Внутри одной Безье (один owner) — соединяем напрямую без стыков.
    const sameOwner = primitiveOwners[index] === primitiveOwners[nextIndex];

    // Совпадающие направления — гладкий стык, соединение не нужно.
    if (isStraightJoint(current, next, turn) || sameOwner) {
      starts[index] = result.length;
      result.push(primitiveToSegment(current, primitiveNames[index]));
      const endPoint = primitivePointAt(current, 1);
      const startPoint = primitivePointAt(next, 0);
      if (!joinDirectly(endPoint, startPoint, next, nextIndex)) {
        if (endPoint.x !== startPoint.x || endPoint.y !== startPoint.y) {
          result.push({ kind: "line", a: endPoint, b: startPoint });
        }
      }
      index += 1;
      continue;
    }

    const joint =
      turn < 0
        ? joinConcave(
            current,
            next,
            primitiveOrigins[nextIndex],
            primitiveDistances[index],
            primitiveDistances[(index + 1) % alive]
          )
        : joinConvex(
            current,
            next,
            corner,
            primitiveOrigins[nextIndex],
            miterLimit,
            primitiveDistances[index],
            primitiveDistances[(index + 1) % alive]
          );

    if (joint.kind === "point") {
      const along = alongFromStart(current, joint.point);
      if (along < 0 && index < alive - 1) {
        // Точка соединения оказалась раньше начала ребра: обрезать по ней
        // ребро нельзя, оно развернулось бы назад. Значит, отложенный путь
        // надо обрезать по этой точке, а рёбра между ней и концом отбросить.
        const back = findPrimitiveWithPoint(primitives, index, joint.point);
        if (back > 0 && back < index) {
          result.length = starts[back];
          primitives.splice(back + 1, index - back);
          // Имена, припуски и исходные вершины хранятся параллельными списками:
          // если убрать примитив, надо убрать и его запись, иначе списки
          // разъедутся и стыки будут считаться по чужим числам.
          primitiveNames.splice(back + 1, index - back);
          primitiveDistances.splice(back + 1, index - back);
          primitiveOrigins.splice(back + 1, index - back);
          alive = primitives.length;
          if (primitives[back].kind === "line") primitives[back].b = joint.point;
          index = back;
          continue;
        }
      }
      if (current.kind === "line") current.b = joint.point;
      if (next.kind === "line") {
        if (nextIndex === 0) {
          // Первое ребро уже собрано: его начало уточняем в конце.
          wrapStart = joint.point;
        } else {
          next.a = joint.point;
        }
      }
    }

    starts[index] = result.length;
    result.push(primitiveToSegment(current, primitiveNames[index]));

    if (joint.kind === "bevel") {
      // Срезанный угол: короткая прямая между концами смещённых кривых.
      const endPoint = primitivePointAt(current, 1);
      const startPoint = primitivePointAt(next, 0);
      if (!joinDirectly(endPoint, startPoint, next, nextIndex)) {
        if (endPoint.x !== startPoint.x || endPoint.y !== startPoint.y) {
          result.push({ kind: "line", a: endPoint, b: startPoint });
        }
      }
    }
    if (joint.kind === "arc") {
      // Скруглённый стык: дуга вокруг угла. Она остаётся верной, когда
      // пересечение смещённых прямых уходит за пределы рёбер.
      const endPoint = primitivePointAt(current, 1);
      const startPoint = primitivePointAt(next, 0);
      if (joinDirectly(endPoint, startPoint, next, nextIndex)) {
        // Стык короче допуска — это шум округления, а не скругление.
        index += 1;
        continue;
      }
      result.push({
        kind: "arc",
        center: joint.center,
        r: joint.r,
        from: joint.from,
        to: joint.to,
        name: primitiveNames[index],
      });
    }
    index += 1;
  }

  // Начало первого ребра уточняем последним: стык с последним ребром
  // считается по кругу и приходит, когда первое ребро уже собрано.
  if (wrapStart) {
    const first = result[starts[0]];
    if (first && first.kind === "line") {
      result[starts[0]] = { ...first, a: wrapStart };
    }
  }

  return result;
}

/**
 * Насколько точка лежит вдоль ребра от его начала.
 *
 * Отрицательное значение — точка оказалась позади начала ребра.
 */
function alongFromStart(primitive: OffsetPrimitive, point: GridPoint): number {
  if (primitive.kind !== "line") return 0;
  return gridAlong(primitive.a, primitive.b, point);
}

/**
 * Ребро, на котором лежит точка.
 *
 * Ищется с конца: точка соединения обычно лежит на одном из последних рёбер
 * отложенного пути, и отбросить надо только их.
 */
function findPrimitiveWithPoint(
  primitives: OffsetPrimitive[],
  from: number,
  point: GridPoint
): number {
  for (let i = from; i >= 0; i -= 1) {
    const primitive = primitives[i];
    if (primitive.kind !== "line") continue;
    if (!gridPointOnSegmentWithMargin(primitive.a, primitive.b, point)) continue;
    return i;
  }
  return -1;
}

/**
 * Скругление стыка: дуга вокруг исходной вершины угла.
 *
 * Пересечение смещённых прямых годится не всегда: на остром углу оно
 * уходит за конец ребра, и ребро пришлось бы развернуть назад — тогда линия
 * припуска пересекает сама себя. Дуга вокруг исходной вершины остаётся
 * верной всегда: она идёт от конца одного ребра к началу другого и касается
 * обоих.
 *
 * Дуга строится по исходной вершине, а не по смещённой: у смещённой вершины
 * радиус от угла не тот, и дуга уходит в сторону.
 */
function roundJoin(current: OffsetPrimitive, next: OffsetPrimitive, origin: GridPoint): Joint {
  const end = primitivePointAt(current, 1);
  const start = primitivePointAt(next, 0);
  const a = { x: end.x - origin.x, y: end.y - origin.y };
  const b = { x: start.x - origin.x, y: start.y - origin.y };
  const lengthA = Math.hypot(a.x, a.y);
  const lengthB = Math.hypot(b.x, b.y);
  // Концы дуги лежат на окружности радиуса припуска вокруг исходной вершины.
  // Если это не так (разные припуски по соседним рёбрам), скругление не
  // годится — стык срезается прямой.
  if (lengthA < 1 || lengthB < 1) return { kind: "bevel" };
  if (Math.abs(lengthA - lengthB) > 1) return { kind: "bevel" };
  const from = Math.atan2(a.y, a.x);
  // Дуга идёт в ту же сторону, в которую поворачивает контур.
  const sweep = Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y);
  // Размах в ноль — это не дуга: она ничего не добавляет к контуру.
  if (Math.abs(sweep) < TURN_EPSILON) return { kind: "bevel" };
  return { kind: "arc", center: origin, r: lengthA, from, to: from + sweep };
}

/**
 * Соединение, когда пересечение смещённых прямых не годится.
 *
 * Дуга возможна только если припуски по обе стороны стыка равны: иначе
 * концы дуги не совпадут с концами рёбер.
 */
function fallbackJoin(
  current: OffsetPrimitive,
  next: OffsetPrimitive,
  origin: GridPoint,
  distanceCurrent: number,
  distanceNext: number
): Joint {
  if (Math.abs(distanceCurrent - distanceNext) < 1 && distanceCurrent > 0) {
    return roundJoin(current, next, origin);
  }
  return { kind: "bevel" };
}

/**
 * Годится ли точка соединения: обрезка по ней не должна развернуть следующее
 * ребро.
 *
 * Если точка лежит за концом следующего ребра, ребро пришлось бы развернуть
 * назад. Точка раньше начала текущего ребра — другой случай: там путь
 * обрезается по точке (см. `findPrimitiveWithPoint`).
 */
function isUsableJoint(current: OffsetPrimitive, next: OffsetPrimitive, point: GridPoint): boolean {
  if (current.kind !== "line" || next.kind !== "line") return false;
  return !gridBeyondEnd(next.a, next.b, point);
}

/** Соединение на вогнутом угле. */
function joinConcave(
  current: OffsetPrimitive,
  next: OffsetPrimitive,
  origin: GridPoint,
  distanceCurrent: number,
  distanceNext: number
): Joint {
  if (current.kind === "line" && next.kind === "line") {
    const point = gridIntersectLines(current.a, current.b, next.a, next.b);
    if (point && isUsableJoint(current, next, point)) return { kind: "point", point };
  }
  return fallbackJoin(current, next, origin, distanceCurrent, distanceNext);
}

/**
 * Соединение на выпуклом угле.
 *
 * `distanceCurrent` и `distanceNext` — припуски двух рёбер: длина митера
 * зависит от них, поэтому предел митера считается по припуску, а не по длине
 * ребра.
 *
 * Длина митера отмеряется от исходной вершины угла (`origin`) — так же, как
 * в Clipper2: при внутреннем угле α длина митера равна `d / sin(α / 2)`.
 * Предел — `miterLimit × max(d₁, d₂)`, то есть в долях припуска.
 *
 * Митер годится не всегда. На остром выпуклом угле (например в плече, где
 * горловина переда встречается с горловиной спинки) пересечение смещённых
 * прямых уходит за начало текущего ребра: ребро пришлось бы развернуть назад.
 * Тогда стык скругляется дугой вокруг вершины.
 */
function joinConvex(
  current: OffsetPrimitive,
  next: OffsetPrimitive,
  corner: GridPoint,
  origin: GridPoint,
  miterLimit: number,
  distanceCurrent: number,
  distanceNext: number
): Joint {
  if (current.kind === "line" && next.kind === "line") {
    const point = gridIntersectLines(current.a, current.b, next.a, next.b);
    if (point) {
      const miter = Math.hypot(point.x - origin.x, point.y - origin.y);
      // Предел митера — во сколько раз припуск. Длина митера зависит от
      // припусков, а не от длины ребра: иначе на длинном ребре «нос» проходит
      // любой предел и линия припуска уезжает за деталь.
      const limit = miterLimit * Math.max(distanceCurrent, distanceNext);
      if (miter <= limit + 1 && isUsableJoint(current, next, point)) {
        return { kind: "point", point };
      }
    }
    return fallbackJoin(current, next, origin, distanceCurrent, distanceNext);
  }
  if (current.kind === "line" && next.kind === "arc") {
    const d1 = { x: current.b.x - current.a.x, y: current.b.y - current.a.y };
    const hit = intersectLineCircle(current.a, d1, next.center, next.r, corner);
    if (hit && angleOnArc(next, angleAround(next.center, hit))) {
      return { kind: "point", point: gridSnap(hit) };
    }
    return { kind: "bevel" };
  }
  if (current.kind === "arc" && next.kind === "line") {
    const d2 = { x: next.b.x - next.a.x, y: next.b.y - next.a.y };
    const hit = intersectLineCircle(next.a, d2, current.center, current.r, corner);
    if (hit && angleOnArc(current, angleAround(current.center, hit))) {
      return { kind: "point", point: gridSnap(hit) };
    }
    return { kind: "bevel" };
  }
  // Две дуги: пересечение окружностей.
  if (current.kind === "arc" && next.kind === "arc") {
    const hits = intersectCircles(current.center, current.r, next.center, next.r);
    if (hits) {
      let best: GridPoint | null = null;
      let bestDist = Number.POSITIVE_INFINITY;
      for (const candidate of [hits.a, hits.b]) {
        const point = gridSnap(candidate);
        if (!angleOnArc(current, angleAround(current.center, point))) continue;
        if (!angleOnArc(next, angleAround(next.center, point))) continue;
        const dist = Math.hypot(point.x - corner.x, point.y - corner.y);
        if (dist < bestDist) {
          bestDist = dist;
          best = point;
        }
      }
      if (best) return { kind: "point", point: best };
    }
  }
  return { kind: "bevel" };
}

/** Точка кубической Безье. */
function bezierPointAt(segment: Extract<GridSegment, { kind: "bezier" }>, t: number): GridPoint {
  const u = 1 - t;
  const w0 = u * u * u;
  const w1 = 3 * u * u * t;
  const w2 = 3 * u * t * t;
  const w3 = t * t * t;
  return {
    x: Math.round(w0 * segment.a.x + w1 * segment.c1.x + w2 * segment.c2.x + w3 * segment.b.x),
    y: Math.round(w0 * segment.a.y + w1 * segment.c1.y + w2 * segment.c2.y + w3 * segment.b.y),
  };
}

/** Касательная к кубической Безье в точке `t` (единичный вектор). */
function segmentTangentAt(segment: Extract<GridSegment, { kind: "bezier" }>, t: number): Point {
  const u = 1 - t;
  const dx =
    3 * u * u * (segment.c1.x - segment.a.x) +
    6 * u * t * (segment.c2.x - segment.c1.x) +
    3 * t * t * (segment.b.x - segment.c2.x);
  const dy =
    3 * u * u * (segment.c1.y - segment.a.y) +
    6 * u * t * (segment.c2.y - segment.c1.y) +
    3 * t * t * (segment.b.y - segment.c2.y);
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

/** Примитив в ребро контура. */
function primitiveToSegment(primitive: OffsetPrimitive, name?: string): GridSegment {
  if (primitive.kind === "line") {
    return { kind: "line", a: primitive.a, b: primitive.b, name };
  }
  return {
    kind: "arc",
    center: primitive.center,
    r: primitive.r,
    from: primitive.from,
    to: primitive.to,
    name,
  };
}

// ---------------------------------------------------------------------------
// ПЕРЕСЕЧЕНИЯ КОНТУРОВ
// ---------------------------------------------------------------------------

/**
 * Пересекаются ли два отрезка по-настоящему.
 *
 * «По-настоящему» значит не в общей вершине: соседние рёбра контура всегда
 * имеют общую точку, и она пересечением не считается.
 *
 * Проверка идёт на сетке, в целых: результат не зависит от порядка
 * вычислений и одинаков в серверной сборке и в браузере.
 */
export function segmentsProperlyCross(a1: Point, a2: Point, b1: Point, b2: Point): boolean {
  return gridSegmentsProperlyCross(toGrid(a1), toGrid(a2), toGrid(b1), toGrid(b2));
}

/** Ребро ломаной вместе с номером ребра контура, из которого оно вышло. */
type PolygonEdge = { a: GridPoint; b: GridPoint; owner: number };

/**
 * Ломаная контура: рёбра ломаной с указанием, какому ребру контура они
 * принадлежат.
 *
 * Дуги разворачиваются в ломаную: для проверок пересечений точность
 * полумиллиметра достаточна, а код остаётся простым. Номер ребра нужен для
 * того, чтобы общая вершина соседних рёбер не считалась пересечением.
 */
function polygonEdges(segments: GridSegment[]): PolygonEdge[] {
  const edges: PolygonEdge[] = [];
  segments.forEach((segment, owner) => {
    if (segment.kind === "line") {
      edges.push({ a: segment.a, b: segment.b, owner });
      return;
    }
    if (segment.kind === "arc") {
      const sweep = gridArcSweep(segment);
      // Адаптивный шаг по бюджету polygonization: θ ≤ 2·acos(1 − tol/R).
      // Допуск и радиус — в одних единицах: радиус дуги на сетке измеряется
      // в единицах сетки, и миллиметры здесь недопустимы. Раньше миллиметры
      // сравнивались с единицами, и дуга нарезалась в пятьдесят раз мельче
      // нужного: точность была лучше бюджета в сто тысяч раз, а работа — в
      // пятьдесят раз тяжелее.
      const tol = toGridUnits(POLYGONIZATION_TOLERANCE_MM);
      const ratio = 1 - tol / Math.max(1, segment.r);
      const theta = ratio >= 1 ? 0.05 : 2 * Math.acos(Math.max(-1, Math.min(1, ratio)));
      const steps = Math.max(4, theta > 0 ? Math.ceil(Math.abs(sweep) / theta) : 4);
      let previous: GridPoint | null = null;
      for (let i = 0; i <= steps; i += 1) {
        const angle = segment.from + (sweep * i) / steps;
        const point = {
          x: Math.round(segment.center.x + segment.r * Math.cos(angle)),
          y: Math.round(segment.center.y + segment.r * Math.sin(angle)),
        };
        if (previous) edges.push({ a: previous, b: point, owner });
        previous = point;
      }
      return;
    }
    const steps = 24;
    let previous: GridPoint | null = null;
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const u = 1 - t;
      const point = {
        x: Math.round(
          u * u * u * segment.a.x +
            3 * u * u * t * segment.c1.x +
            3 * u * t * t * segment.c2.x +
            t * t * t * segment.b.x
        ),
        y: Math.round(
          u * u * u * segment.a.y +
            3 * u * u * t * segment.c1.y +
            3 * u * t * t * segment.c2.y +
            t * t * t * segment.b.y
        ),
      };
      if (previous) edges.push({ a: previous, b: point, owner });
      previous = point;
    }
  });
  return edges;
}

/**
 * Соседние ли рёбра контура: одно и то же или следующее по кругу.
 */
function ownersAreNeighbours(first: number, second: number, count: number): boolean {
  if (first === second) return true;
  const difference = Math.abs(first - second);
  return difference === 1 || difference === count - 1;
}

/**
 * Сетка кандидатов на пересечение.
 *
 * ## Зачем
 *
 * Проверка самопересечения перебирала все пары рёбер. Полоса припуска
 * детали жакета разворачивается в две тысячи рёбер (решение 80: кривые
 * режутся по сагитте 0,01 мм), и перебор давал миллионы пар, из которых
 * пересекаются единицы. Проверка шла секунды на деталь, а вменение
 * припуска перебирает лесенку значений — и на жакете это были минуты.
 *
 * ## Как устроено
 *
 * Рёбра раскладываются по равномерной сетке: в ячейку попадает ребро, чья
 * рамка её накрывает. Две рамки, которые пересекаются, обязательно делят
 * ячейку, поэтому пара-кандидат всегда находится. Рамки расширяются на
 * допуск сближения: «касание» тоже считается наложением, а касаться могут
 * и рёбра, чьи рамки не пересекаются.
 *
 * Длинные рёбра (прямые стороны детали) в сетку не кладутся: они накрывают
 * слишком много ячеек. Их немного, и их перебирают со всеми.
 */
type CrossGrid = {
  /** Сторона ячейки в единицах сетки. */
  cell: number;
  /** Левая граница сетки. */
  minX: number;
  /** Нижняя граница сетки. */
  minY: number;
  /** Ячейка → номера рёбер в ней. */
  buckets: Map<string, number[]>;
  /** Номера рёбер, не поместившихся в сетку. */
  long: Set<number>;
  /** Рамка каждого ребра с допуском. */
  boxes: { minX: number; minY: number; maxX: number; maxY: number }[];
};

/** Сколько ячеек ребро может накрыть, прежде чем его признать длинным. */
const MAX_CELLS_PER_EDGE = 16;

/** Построить сетку кандидатов по рёбрам ломаной. */
function buildCrossGrid(edges: PolygonEdge[], tolerance: number): CrossGrid {
  const boxes = edges.map((edge) => ({
    minX: Math.min(edge.a.x, edge.b.x) - tolerance,
    minY: Math.min(edge.a.y, edge.b.y) - tolerance,
    maxX: Math.max(edge.a.x, edge.b.x) + tolerance,
    maxY: Math.max(edge.a.y, edge.b.y) + tolerance,
  }));

  // Сторона ячейки — медианная длина ребра: она не зависит от одного
  // длинного ребра, в отличие от средней.
  const lengths = edges
    .map((edge) => Math.hypot(edge.b.x - edge.a.x, edge.b.y - edge.a.y))
    .sort((first, second) => first - second);
  const median = lengths[Math.floor(lengths.length / 2)] ?? 1;
  const cell = Math.max(1, Math.ceil(median));

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  for (const box of boxes) {
    minX = Math.min(minX, box.minX);
    minY = Math.min(minY, box.minY);
  }
  if (!Number.isFinite(minX)) {
    return { cell: 1, minX: 0, minY: 0, buckets: new Map(), long: new Set(), boxes };
  }

  const buckets = new Map<string, number[]>();
  const long = new Set<number>();
  boxes.forEach((box, index) => {
    const x0 = Math.floor((box.minX - minX) / cell);
    const x1 = Math.floor((box.maxX - minX) / cell);
    const y0 = Math.floor((box.minY - minY) / cell);
    const y1 = Math.floor((box.maxY - minY) / cell);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > MAX_CELLS_PER_EDGE) {
      long.add(index);
      return;
    }
    for (let x = x0; x <= x1; x += 1) {
      for (let y = y0; y <= y1; y += 1) {
        const key = `${x},${y}`;
        const bucket = buckets.get(key);
        if (bucket) bucket.push(index);
        else buckets.set(key, [index]);
      }
    }
  });

  return { cell, minX, minY, buckets, long, boxes };
}

/**
 * Есть ли пара рёбер, для которой предикат истинен.
 *
 * Предикат — то же, что проверялось перебором: соседние рёбра (общая
 * вершина по построению) пропускаются, остальные проверяются по-настоящему.
 */
function anyEdgePair(
  edges: PolygonEdge[],
  ownerCount: number,
  grid: CrossGrid,
  predicate: (first: PolygonEdge, second: PolygonEdge) => boolean
): boolean {
  for (let i = 0; i < edges.length; i += 1) {
    const seen = new Set<number>();
    const check = (j: number) => {
      if (j <= i || seen.has(j)) return false;
      seen.add(j);
      if (ownersAreNeighbours(edges[i].owner, edges[j].owner, ownerCount)) return false;
      return predicate(edges[i], edges[j]);
    };

    if (grid.long.has(i)) {
      for (let j = i + 1; j < edges.length; j += 1) {
        if (check(j)) return true;
      }
      continue;
    }

    const box = grid.boxes[i];
    const x0 = Math.floor((box.minX - grid.minX) / grid.cell);
    const x1 = Math.floor((box.maxX - grid.minX) / grid.cell);
    const y0 = Math.floor((box.minY - grid.minY) / grid.cell);
    const y1 = Math.floor((box.maxY - grid.minY) / grid.cell);
    for (let x = x0; x <= x1; x += 1) {
      for (let y = y0; y <= y1; y += 1) {
        const bucket = grid.buckets.get(`${x},${y}`);
        if (!bucket) continue;
        for (const j of bucket) {
          if (check(j)) return true;
        }
      }
    }
    for (const j of grid.long) {
      if (check(j)) return true;
    }
  }
  return false;
}

/**
 * Допуск сближения двух рёбер полосы припуска, мм.
 *
 * Это не тот же допуск, что у построения полосы: построение пользуется
 * общим допуском геометрической цепочки, а проверка наложения — своим.
 *
 * Разница в том, что проверка сравнивает две линии, построенные с погрешностью
 * полигонизации. Куски одной крутой кривой или стык двух рёбер под острым
 * углом (митр) проходят друг мимо друга на расстоянии, сопоставимом с
 * погрешностью нарезки: при допуске полигонизации 0,01 мм — доли миллиметра.
 * Считать это наложением — значит ругаться на собственную погрешность.
 *
 * Поэтому порог проверки равен погрешности полигонизации: ниже него две линии
 * разойтись не могут, а настоящее наложение — это совпадающие участки, и они
 * ловятся точно.
 */
const OVERLAP_DETECT_TOLERANCE_MM = POLYGONIZATION_TOLERANCE_MM;

/**
 * Пересекаются ли два отрезка в любой точке, включая общую вершину.
 *
 * Допуск здесь физический (0,05 мм), а не единица сетки: округление оставляет
 * на контуре микроперепады в доли миллиметра, и они не наложение. Считать их
 * наложением — значит ругаться на собственную погрешность.
 *
 * Точка считается лежащей на отрезке строго — между его концами. Допуск за
 * концами (один процент длины) здесь недопустим: у длинного ребра это
 * сантиметры, и наложением объявился бы соседний кусок того же контура —
 * например, прямая, разбитая на части после развёртки кривой.
 */
function segmentsTouch(a1: GridPoint, a2: GridPoint, b1: GridPoint, b2: GridPoint): boolean {
  if (gridSegmentsProperlyCross(a1, a2, b1, b2)) return true;
  const tolerance = toGridUnits(OVERLAP_DETECT_TOLERANCE_MM);
  if (gridPointOnSegment(a1, a2, b1, tolerance)) return true;
  if (gridPointOnSegment(a1, a2, b2, tolerance)) return true;
  if (gridPointOnSegment(b1, b2, a1, tolerance)) return true;
  if (gridPointOnSegment(b1, b2, a2, tolerance)) return true;
  return false;
}

/**
 * Самопересекается ли контур.
 *
 * Соседние рёбра общую вершину имеют всегда — это не пересечение. Пересечение
 * считается, когда части контура, не соприкасающиеся по построению,
 * пересекаются друг с другом.
 */
export function pathSelfIntersects(segments: Segment[]): boolean {
  const edges = polygonEdges(segments.map(toGridSegment));
  if (edges.length < 3) return false;
  const grid = buildCrossGrid(edges, toGridUnits(OVERLAP_DETECT_TOLERANCE_MM));
  return anyEdgePair(edges, segments.length, grid, (first, second) =>
    gridSegmentsProperlyCross(first.a, first.b, second.a, second.b)
  );
}

/**
 * Сходит ли контур сам с собой.
 *
 * Бывает, что две несоседние части линии припуска приходят в одну точку: так
 * получается, когда припуск шире, чем расстояние между рёбрами детали, и
 * линия припуска «складывается» сама на себя. Пересечение и наложение — это
 * одна и та же беда для кроя, поэтому проверяются оба.
 */
export function pathTouchesItself(segments: Segment[]): boolean {
  const edges = polygonEdges(segments.map(toGridSegment));
  if (edges.length < 3) return false;
  const grid = buildCrossGrid(edges, toGridUnits(OVERLAP_DETECT_TOLERANCE_MM));
  return anyEdgePair(edges, segments.length, grid, (first, second) =>
    segmentsTouch(first.a, first.b, second.a, second.b)
  );
}
