import { arcIsCCW, arcSweep, pathSignedArea, type Point, type Segment } from "./path";
import { cross, intersectCircles, intersectLineCircle, intersectLines } from "./drafting";

/**
 * Припуски на швы = смещение контура наружу.
 *
 * Смещение считается по настоящей геометрии: дуги смещаются дугами, прямые —
 * прямыми, а на стыках считается пересечение смещённых линий. «Нарисовать
 * полоску вокруг детали» нельзя: на скруглённых углах полоска съезжает, и
 * припуск в пройме или на талии получается меньше заявленного.
 *
 * Соглашение: положительное расстояние — наружу детали, независимо от того,
 * как обведён контур. Наружу — та сторона, где ткани нет.
 */

/** Смещённый примитив: прямая или дуга. */
type OffsetPrimitive =
  | { kind: "line"; a: Point; b: Point }
  | { kind: "arc"; center: Point; r: number; from: number; to: number };

/**
 * Способ соединения двух смещённых рёбер.
 *
 * `point` — пересечение смещённых прямых (митер), `arc` — дуга вокруг угла,
 * `bevel` — короткий срез угла.
 */
type Joint =
  | { kind: "point"; point: Point }
  | { kind: "arc"; center: Point; r: number; from: number; to: number }
  | { kind: "bevel" };

export type OffsetOptions = {
  /**
   * Предел митрового соединения во сколько раз больше припуска.
   *
   * На остром углу митер даёт очень длинный «нос». Если он длиннее предела,
   * угол срезается (bevel) — так делает любой нормальный инструмент.
   */
  miterLimit?: number;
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

/** Точка на примитиве по параметру 0..1. */
function primitivePointAt(primitive: OffsetPrimitive, t: number): Point {
  if (primitive.kind === "line") {
    return {
      x: primitive.a.x + (primitive.b.x - primitive.a.x) * t,
      y: primitive.a.y + (primitive.b.y - primitive.a.y) * t,
    };
  }
  const sweep = arcSweep(primitive);
  const angle = primitive.from + sweep * t;
  return {
    x: primitive.center.x + primitive.r * Math.cos(angle),
    y: primitive.center.y + primitive.r * Math.sin(angle),
  };
}

/** Касательная к примитиву в точке `t` (единичный вектор). */
function primitiveTangentAt(primitive: OffsetPrimitive, t: number): Point {
  if (primitive.kind === "line") {
    const dx = primitive.b.x - primitive.a.x;
    const dy = primitive.b.y - primitive.a.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: dx / len, y: dy / len };
  }
  const sweep = arcSweep(primitive);
  const angle = primitive.from + sweep * t;
  const sign = sweep >= 0 ? 1 : -1;
  return { x: -sign * Math.sin(angle), y: sign * Math.cos(angle) };
}

/** Смещение одного сегмента. */
function offsetSegment(
  segment: Segment,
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
          x: segment.a.x + normal.x * distance,
          y: segment.a.y + normal.y * distance,
        },
        b: {
          x: segment.b.x + normal.x * distance,
          y: segment.b.y + normal.y * distance,
        },
      };
    }
    case "arc": {
      // Если центр дуги лежит внутри детали (выпуклый край), наружу — от
      // центра: радиус растёт. Если снаружи (вогнутый край, например линия
      // талии круглой юбки) — к центру: радиус уменьшается.
      const convex = interiorOnLeft === arcIsCCW(segment);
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
      // припуска, а код остаётся читаемым.
      const steps = 12;
      const points: Point[] = [];
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        const p = bezierPointAt(segment, t);
        const tangent = segmentTangentAt(segment, t);
        const normal = interiorOnLeft ? rightNormal(tangent) : leftNormal(tangent);
        points.push({ x: p.x + normal.x * distance, y: p.y + normal.y * distance });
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
function angleAround(center: Point, p: Point): number {
  return Math.atan2(p.y - center.y, p.x - center.x);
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
  const sweep = arcSweep(primitive);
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

  return cutSelfOverlaps(buildOffset(segments, distances, area > 0, options.miterLimit ?? 4));
}

/**
 * Общий код построения припуска.
 *
 * Смещённые примитивы собираются по одному на сегмент (кривые Безье
 * разворачиваются в ломаную), после чего считаются стыки: пересечение
 * подрезает концы двух смещённых отрезков, и если один из них — первый в
 * списке, его правку иначе потеряем.
 */
function buildOffset(
  segments: Segment[],
  distances: number[],
  interiorOnLeft: boolean,
  miterLimit: number
): Segment[] {
  const primitives: OffsetPrimitive[] = [];
  const primitiveDistances: number[] = [];
  const primitiveNames: (string | undefined)[] = [];

  for (let i = 0; i < segments.length; i += 1) {
    const segment = segments[i];
    const distance = distances[i];
    if (segment.kind === "bezier") {
      // Кривую Безье смещаем по касательным в узлах: точность достаточна для
      // припуска, а код остаётся читаемым. Узлы считаются один раз, иначе
      // соседние куски ломаной не сойдутся концами.
      const steps = 12;
      const points: Point[] = [];
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        const p = bezierPointAt(segment, t);
        const tangent = segmentTangentAt(segment, t);
        const normal = interiorOnLeft ? rightNormal(tangent) : leftNormal(tangent);
        points.push({ x: p.x + normal.x * distance, y: p.y + normal.y * distance });
      }
      for (let i = 0; i < points.length - 1; i += 1) {
        primitives.push({ kind: "line", a: points[i], b: points[i + 1] });
        primitiveDistances.push(distance);
        primitiveNames.push(segment.name);
      }
      continue;
    }
    primitives.push(offsetSegment(segment, distance, interiorOnLeft));
    primitiveDistances.push(distance);
    primitiveNames.push(segment.name);
  }

  const count = primitives.length;
  const result: Segment[] = [];
  // Индекс результата, с которого начинается каждое ребро: нужен, чтобы
  // откатиться назад, когда отложенный путь пришлось обрезать.
  const starts: number[] = new Array(count).fill(0);
  // Начало первого ребра задаёт стык с последним ребром, а он считается
  // последним по кругу — когда первое ребро уже собрано. Поэтому начало
  // первого ребра уточняем в конце.
  let wrapStart: Point | undefined;

  let index = 0;
  let alive = count;
  while (index < alive) {
    const current = primitives[index];
    const nextIndex = (index + 1) % alive;
    const next = primitives[nextIndex];
    const corner = primitivePointAt(current, 1);
    const turn = cross(primitiveTangentAt(current, 1), primitiveTangentAt(next, 0));

    // Совпадающие направления — гладкий стык, соединение не нужно.
    if (Math.abs(turn) < 1e-9) {
      starts[index] = result.length;
      result.push(primitiveToSegment(current, primitiveNames[index]));
      const endPoint = primitivePointAt(current, 1);
      const startPoint = primitivePointAt(next, 0);
      if (Math.hypot(endPoint.x - startPoint.x, endPoint.y - startPoint.y) > 1e-6) {
        result.push({ kind: "line", a: endPoint, b: startPoint });
      }
      index += 1;
      continue;
    }

    const joint =
      turn < 0
        ? joinConcave(
            current,
            next,
            corner,
            primitiveDistances[index],
            primitiveDistances[(index + 1) % alive]
          )
        : joinConvex(
            current,
            next,
            corner,
            originalCorner(current, corner, primitiveDistances[index], interiorOnLeft),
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
      if (Math.hypot(endPoint.x - startPoint.x, endPoint.y - startPoint.y) > 1e-6) {
        result.push({ kind: "line", a: endPoint, b: startPoint });
      }
    }
    if (joint.kind === "arc") {
      // Скруглённый стык: дуга вокруг угла. Она остаётся верной, когда
      // пересечение смещённых прямых уходит за пределы рёбер.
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
function alongFromStart(primitive: OffsetPrimitive, point: Point): number {
  if (primitive.kind !== "line") return 0;
  const dx = primitive.b.x - primitive.a.x;
  const dy = primitive.b.y - primitive.a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared < 1e-9) return 0;
  return ((point.x - primitive.a.x) * dx + (point.y - primitive.a.y) * dy) / lengthSquared;
}

/**
 * Ребро, на котором лежит точка.
 *
 * Ищется с конца: точка соединения обычно лежит на одном из последних рёбер
 * отложенного пути, и отбросить надо только их.
 */
function findPrimitiveWithPoint(primitives: OffsetPrimitive[], from: number, point: Point): number {
  for (let i = from; i >= 0; i -= 1) {
    const primitive = primitives[i];
    if (primitive.kind !== "line") continue;
    const dx = primitive.b.x - primitive.a.x;
    const dy = primitive.b.y - primitive.a.y;
    const lengthSquared = dx * dx + dy * dy;
    if (lengthSquared < 1e-9) continue;
    const t = ((point.x - primitive.a.x) * dx + (point.y - primitive.a.y) * dy) / lengthSquared;
    if (t < -0.01 || t > 1.01) continue;
    const onX = primitive.a.x + dx * t;
    const onY = primitive.a.y + dy * t;
    if (Math.hypot(point.x - onX, point.y - onY) > 0.5) continue;
    return i;
  }
  return -1;
}

/**
 * Скругление стыка: дуга вокруг угла.
 *
 * Пересечение смещённых прямых годится не всегда: на остром углу оно
 * уходит за конец ребра, и ребро пришлось бы развернуть назад — тогда линия
 * припуска пересекает сама себя. Дуга вокруг угла остаётся верной всегда.
 */
function roundJoin(
  current: OffsetPrimitive,
  next: OffsetPrimitive,
  corner: Point,
  radius: number
): Joint {
  const end = primitivePointAt(current, 1);
  const start = primitivePointAt(next, 0);
  const a = { x: end.x - corner.x, y: end.y - corner.y };
  const b = { x: start.x - corner.x, y: start.y - corner.y };
  const from = Math.atan2(a.y, a.x);
  // Дуга идёт в ту же сторону, в которую поворачивает контур.
  const sweep = Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y);
  return { kind: "arc", center: corner, r: radius, from, to: from + sweep };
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
  corner: Point,
  distanceCurrent: number,
  distanceNext: number
): Joint {
  if (Math.abs(distanceCurrent - distanceNext) < 0.01 && distanceCurrent > 0) {
    return roundJoin(current, next, corner, distanceCurrent);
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
function isUsableJoint(current: OffsetPrimitive, next: OffsetPrimitive, point: Point): boolean {
  if (current.kind !== "line" || next.kind !== "line") return false;
  const d2 = { x: next.b.x - next.a.x, y: next.b.y - next.a.y };
  const alongNext = (point.x - next.a.x) * d2.x + (point.y - next.a.y) * d2.y;
  const nextLength = d2.x * d2.x + d2.y * d2.y;
  return alongNext <= nextLength + 1e-6;
}

/** Соединение на вогнутом угле. */
function joinConcave(
  current: OffsetPrimitive,
  next: OffsetPrimitive,
  corner: Point,
  distanceCurrent: number,
  distanceNext: number
): Joint {
  if (current.kind === "line" && next.kind === "line") {
    const d1 = { x: current.b.x - current.a.x, y: current.b.y - current.a.y };
    const d2 = { x: next.b.x - next.a.x, y: next.b.y - next.a.y };
    const point = intersectLines(current.a, d1, next.a, d2);
    if (point && isUsableJoint(current, next, point)) return { kind: "point", point };
  }
  return fallbackJoin(current, next, corner, distanceCurrent, distanceNext);
}

/**
 * Исходная вершина угла: та, от которой смещена точка стыка.
 *
 * Предел митера у Clipper2 отмеряется от исходной вершины, а не от
 * смещённой: длина митера = `d / sin(α / 2)`, где α — внутренний угол.
 * От смещённой вершины до точки митера — другое расстояние
 * (`d / tan(α / 2)`), и предел по нему получается другим.
 *
 * Для дуги нормаль не постоянна, поэтому исходная вершина не вычисляется:
 * предел митера на стыке с дугой не проверяется.
 */
function originalCorner(
  primitive: OffsetPrimitive,
  offsetCorner: Point,
  distance: number,
  interiorOnLeft: boolean
): Point {
  if (primitive.kind !== "line") return offsetCorner;
  const dx = primitive.b.x - primitive.a.x;
  const dy = primitive.b.y - primitive.a.y;
  const length = Math.hypot(dx, dy) || 1;
  const direction = { x: dx / length, y: dy / length };
  const normal = interiorOnLeft ? rightNormal(direction) : leftNormal(direction);
  return {
    x: offsetCorner.x - normal.x * distance,
    y: offsetCorner.y - normal.y * distance,
  };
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
  corner: Point,
  origin: Point,
  miterLimit: number,
  distanceCurrent: number,
  distanceNext: number
): Joint {
  if (current.kind === "line" && next.kind === "line") {
    const d1 = { x: current.b.x - current.a.x, y: current.b.y - current.a.y };
    const d2 = { x: next.b.x - next.a.x, y: next.b.y - next.a.y };
    const point = intersectLines(current.a, d1, next.a, d2);
    if (point) {
      const miter = Math.hypot(point.x - origin.x, point.y - origin.y);
      // Предел митера — во сколько раз припуск. Длина митера зависит от
      // припусков, а не от длины ребра: иначе на длинном ребре «нос» проходит
      // любой предел и линия припуска уезжает за деталь.
      const limit = miterLimit * Math.max(distanceCurrent, distanceNext);
      if (miter <= limit + 1e-6 && isUsableJoint(current, next, point)) {
        return { kind: "point", point };
      }
    }
    return fallbackJoin(current, next, corner, distanceCurrent, distanceNext);
  }
  if (current.kind === "line" && next.kind === "arc") {
    const d1 = { x: current.b.x - current.a.x, y: current.b.y - current.a.y };
    const hit = intersectLineCircle(current.a, d1, next.center, next.r, corner);
    if (hit && angleOnArc(next, angleAround(next.center, hit))) {
      return { kind: "point", point: hit };
    }
    return { kind: "bevel" };
  }
  if (current.kind === "arc" && next.kind === "line") {
    const d2 = { x: next.b.x - next.a.x, y: next.b.y - next.a.y };
    const hit = intersectLineCircle(next.a, d2, current.center, current.r, corner);
    if (hit && angleOnArc(current, angleAround(current.center, hit))) {
      return { kind: "point", point: hit };
    }
    return { kind: "bevel" };
  }
  // Две дуги: пересечение окружностей.
  if (current.kind === "arc" && next.kind === "arc") {
    const hits = intersectCircles(current.center, current.r, next.center, next.r);
    if (hits) {
      let best: Point | null = null;
      let bestDist = Number.POSITIVE_INFINITY;
      for (const candidate of [hits.a, hits.b]) {
        if (!angleOnArc(current, angleAround(current.center, candidate))) continue;
        if (!angleOnArc(next, angleAround(next.center, candidate))) continue;
        const dist = Math.hypot(candidate.x - corner.x, candidate.y - corner.y);
        if (dist < bestDist) {
          bestDist = dist;
          best = candidate;
        }
      }
      if (best) return { kind: "point", point: best };
    }
  }
  return { kind: "bevel" };
}

/** Точка кубической Безье. */
function bezierPointAt(segment: Extract<Segment, { kind: "bezier" }>, t: number): Point {
  const u = 1 - t;
  const w0 = u * u * u;
  const w1 = 3 * u * u * t;
  const w2 = 3 * u * t * t;
  const w3 = t * t * t;
  return {
    x: w0 * segment.a.x + w1 * segment.c1.x + w2 * segment.c2.x + w3 * segment.b.x,
    y: w0 * segment.a.y + w1 * segment.c1.y + w2 * segment.c2.y + w3 * segment.b.y,
  };
}

/** Касательная к кубической Безье в точке `t` (единичный вектор). */
function segmentTangentAt(segment: Extract<Segment, { kind: "bezier" }>, t: number): Point {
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

/** Примитив в сегмент. */
function primitiveToSegment(primitive: OffsetPrimitive, name?: string): Segment {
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
 * Пересечение контуров нужно контролёру: линия припуска не должна сама себя
 * пересекать — иначе на печати припуск ляжет «крест-накрест» и деталь будет
 * негодной. Живёт здесь, потому что это общая геометрия, а не свойство
 * проверки.
 */

/**
 * Пересекаются ли два отрезка по-настоящему.
 *
 * «По-настоящему» значит не в общей вершине: соседние рёбра контура всегда
 * имеют общую точку, и она пересечением не считается.
 */
export function segmentsProperlyCross(a1: Point, a2: Point, b1: Point, b2: Point): boolean {
  const d1 = { x: a2.x - a1.x, y: a2.y - a1.y };
  const d2 = { x: b2.x - b1.x, y: b2.y - b1.y };
  const denominator = cross(d1, d2);
  if (Math.abs(denominator) < 1e-12) return false;
  const t = cross({ x: b1.x - a1.x, y: b1.y - a1.y }, d2) / denominator;
  const u = cross({ x: b1.x - a1.x, y: b1.y - a1.y }, d1) / denominator;
  const epsilon = 1e-9;
  return t > epsilon && t < 1 - epsilon && u > epsilon && u < 1 - epsilon;
}

/** Ребро ломаной вместе с номером ребра контура, из которого оно вышло. */
type PolygonEdge = { a: Point; b: Point; owner: number };

/**
 * Ломаная контура: рёбра ломаной с указанием, какому ребру контура они
 * принадлежат.
 *
 * Дуги разворачиваются в ломаную: для проверок пересечений точность
 * полумиллиметра достаточна, а код остаётся простым. Номер ребра нужен для
 * того, чтобы общая вершина соседних рёбер не считалась пересечением.
 */
function polygonEdges(segments: Segment[]): PolygonEdge[] {
  const edges: PolygonEdge[] = [];
  segments.forEach((segment, owner) => {
    if (segment.kind === "line") {
      edges.push({ a: segment.a, b: segment.b, owner });
      return;
    }
    if (segment.kind === "arc") {
      const sweep = segment.to - segment.from;
      const steps = Math.max(4, Math.ceil(Math.abs(sweep) / 0.05));
      let previous: Point | null = null;
      for (let i = 0; i <= steps; i += 1) {
        const angle = segment.from + (sweep * i) / steps;
        const point = {
          x: segment.center.x + segment.r * Math.cos(angle),
          y: segment.center.y + segment.r * Math.sin(angle),
        };
        if (previous) edges.push({ a: previous, b: point, owner });
        previous = point;
      }
      return;
    }
    const steps = 24;
    let previous: Point | null = null;
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const u = 1 - t;
      const point = {
        x:
          u * u * u * segment.a.x +
          3 * u * u * t * segment.c1.x +
          3 * u * t * t * segment.c2.x +
          t * t * t * segment.b.x,
        y:
          u * u * u * segment.a.y +
          3 * u * u * t * segment.c1.y +
          3 * u * t * t * segment.c2.y +
          t * t * t * segment.b.y,
      };
      if (previous) edges.push({ a: previous, b: point, owner });
      previous = point;
    }
  });
  return edges;
}

/** Соседние ли рёбра контура: одно и то же или следующее по кругу. */
function ownersAreNeighbours(first: number, second: number, count: number): boolean {
  if (first === second) return true;
  const difference = Math.abs(first - second);
  return difference === 1 || difference === count - 1;
}

/** Точка на отрезке: лежит ли она внутри. */
function pointOnSegment(a: Point, b: Point, p: Point, epsilon = 1e-9): boolean {
  const crossValue = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  if (Math.abs(crossValue) > epsilon) return false;
  const dot = (p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y);
  if (dot < -epsilon) return false;
  const lengthSquared = (b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y);
  return dot <= lengthSquared + epsilon;
}

/** Пересекаются ли два отрезка в любой точке, включая общую вершину. */
function segmentsTouch(a1: Point, a2: Point, b1: Point, b2: Point): boolean {
  if (segmentsProperlyCross(a1, a2, b1, b2)) return true;
  if (pointOnSegment(a1, a2, b1)) return true;
  if (pointOnSegment(a1, a2, b2)) return true;
  if (pointOnSegment(b1, b2, a1)) return true;
  if (pointOnSegment(b1, b2, a2)) return true;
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
  const edges = polygonEdges(segments);
  if (edges.length < 3) return false;
  for (let i = 0; i < edges.length; i += 1) {
    for (let j = i + 1; j < edges.length; j += 1) {
      if (ownersAreNeighbours(edges[i].owner, edges[j].owner, segments.length)) continue;
      if (segmentsProperlyCross(edges[i].a, edges[i].b, edges[j].a, edges[j].b)) return true;
    }
  }
  return false;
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
  const edges = polygonEdges(segments);
  if (edges.length < 3) return false;
  for (let i = 0; i < edges.length; i += 1) {
    for (let j = i + 1; j < edges.length; j += 1) {
      if (ownersAreNeighbours(edges[i].owner, edges[j].owner, segments.length)) continue;
      if (segmentsTouch(edges[i].a, edges[i].b, edges[j].a, edges[j].b)) return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// ПЕТЛИ В ОТЛОЖЕННОМ ПУТИ (ОБЪЕДИНЕНИЕ)
// ---------------------------------------------------------------------------

/**
 * Пересечение двух отложенных рёбер: номера рёбер и точка пересечения.
 */
type OffsetCrossing = { first: number; second: number; point: Point };

/**
 * Найти первое настоящее пересечение отложенного пути.
 *
 * Пересечение ищется по развёрнутым в ломаную дугам: точность до сотых долей
 * миллиметра здесь достаточна, а код остаётся простым.
 */
function findFirstCrossing(segments: Segment[]): OffsetCrossing | null {
  const edges = polygonEdges(segments);
  for (let i = 0; i < edges.length; i += 1) {
    for (let j = i + 1; j < edges.length; j += 1) {
      if (ownersAreNeighbours(edges[i].owner, edges[j].owner, segments.length)) continue;
      if (!segmentsProperlyCross(edges[i].a, edges[i].b, edges[j].a, edges[j].b)) continue;
      const point = intersectLines(
        edges[i].a,
        { x: edges[i].b.x - edges[i].a.x, y: edges[i].b.y - edges[i].a.y },
        edges[j].a,
        { x: edges[j].b.x - edges[j].a.x, y: edges[j].b.y - edges[j].a.y }
      );
      if (!point) continue;
      return { first: edges[i].owner, second: edges[j].owner, point };
    }
  }
  return null;
}

/**
 * Разделить отрезок точкой, лежащей на нём.
 *
 * Прямая делится на две прямые, дуга — на две дуги. Кривые Безье в
 * отложенном пути не встречаются: они разворачиваются в ломаную при
 * построении припуска.
 */
function splitSegmentAt(segment: Segment, point: Point): [Segment, Segment] | null {
  if (segment.kind === "line") {
    return [
      { ...segment, b: point },
      { ...segment, a: point },
    ];
  }
  if (segment.kind === "arc") {
    const sweep = segment.to - segment.from;
    if (Math.abs(sweep) < 1e-12) return null;
    // Угол точки приводится к диапазону дуги: иначе разрез попадёт в другую
    // половину оборота.
    let angle = angleAround(segment.center, point);
    let t = (angle - segment.from) / sweep;
    while (t < 0) {
      angle += Math.PI * 2;
      t = (angle - segment.from) / sweep;
    }
    while (t > 1) {
      angle -= Math.PI * 2;
      t = (angle - segment.from) / sweep;
    }
    return [
      { ...segment, to: angle },
      { ...segment, from: angle },
    ];
  }
  return null;
}

/** Рёбра контура от `from` до `to` по кругу, не включая `to`. */
function segmentsBetween(segments: Segment[], from: number, to: number): Segment[] {
  const result: Segment[] = [];
  let index = from;
  while (index !== to) {
    const segment = segments[index];
    if (!segment) break;
    result.push(segment);
    index = (index + 1) % segments.length;
  }
  return result;
}

/**
 * Отбросить лишнюю петлю: контур пересекает сам себя, а настоящий припуск —
 * это объединение, то есть внешняя граница.
 *
 * Полосы припуска с двух сторон узкого угла (вырез горловины у воротника,
 * острый угол в талии) накладываются друг на друга. Пересечение даёт две
 * петли: маленькая — лишняя, большая — внешняя граница припуска.
 */
function removeLoop(segments: Segment[], crossing: OffsetCrossing): Segment[] {
  const first = segments[crossing.first];
  const second = segments[crossing.second];
  if (!first || !second) return segments;
  const splitFirst = splitSegmentAt(first, crossing.point);
  const splitSecond = splitSegmentAt(second, crossing.point);
  if (!splitFirst || !splitSecond) return segments;

  const [firstHead, firstTail] = splitFirst;
  const [secondHead, secondTail] = splitSecond;

  // Петля от точки на первом ребре вперёд до точки на втором.
  const loopA = [
    firstTail,
    ...segmentsBetween(segments, crossing.first + 1, crossing.second),
    secondHead,
  ];
  // Петля от точки на втором ребре вперёд, через конец контура, до первого.
  const loopB = [
    secondTail,
    ...segmentsBetween(segments, crossing.second + 1, crossing.first),
    firstHead,
  ];

  const areaA = Math.abs(pathSignedArea(loopA));
  const areaB = Math.abs(pathSignedArea(loopB));
  return areaA >= areaB ? loopA : loopB;
}

/**
 * Убрать петли из отложенного пути — объединение припуска.
 *
 * Без этого полосы припуска в узком угле остаются сложенными: на печати
 * припуск ложится крест-накрест, и деталь негодна. Объединение отбрасывает
 * лишнюю петлю и оставляет внешнюю границу — так же, как это делает
 * булева операция Union в Clipper2.
 *
 * Проверяется отдельно: `pathSelfIntersects` должен возвращать false на
 * результате.
 */
export function cutSelfOverlaps(segments: Segment[]): Segment[] {
  let result = segments;
  // Петлей может быть несколько, но каждая следующая находится уже на
  // упрощённом пути. Больше восьми итераций — уже не припуск, а ошибка.
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const crossing = findFirstCrossing(result);
    if (!crossing) return result;
    const trimmed = removeLoop(result, crossing);
    if (trimmed.length === result.length) return result;
    result = trimmed;
  }
  return result;
}
