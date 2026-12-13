/**
 * Булева стадия припуска: объединение отложенного пути с самим собой.
 *
 * ## Что делает
 *
 * Настоящий припуск — это **внешняя граница объединения** полосы с деталью
 * (Minkowski sum). Полоски с двух сторон узкого угла (вырез горловины, острый
 * угол в талии) накладываются друг на друга, и линия припуска «складывается»
 * сама на себя. Настоящий припуск — внешняя граница объединения: лишняя
 * петля отбрасывается, контур в точке пересечения переходит с одного ребра на
 * другое.
 *
 * ## Почему Clipper2, а не своя арифметика
 *
 * Стадия была написана вручную: разбиение пути на куски, число обхода,
 * отсев, сшивка. Всё это quadrатично по числу кусков, а кусков стало много:
 * после решения 80 кривые нарезаются по сагитте 0,01 мм, и полоса припуска
 * детали жакета раздувается до двух-трёх тысяч сегментов. Объединение на
 * такой длине шло десятки секунд на деталь, а жакет в продукте собирался
 * семь-восемь минут.
 *
 * Теперь булевы операции считает Clipper2 (`clipper2-ts` — порт эталонной
 * библиотеки, BSL-1.0): алгоритм Вати работает за время, близкое к линейному,
 * и на тех же двух тысячах точек отрабатывает за миллисекунды.
 *
 * ## Что остаётся нашим
 *
 * Clipper2 работает с многоугольниками, а припуск у нас — из прямых и дуг.
 * Поэтому модуль делает три вещи:
 *
 * 1. **Полигонизация.** Дуги разворачиваются в ломаную с допуском стадии
 *    polygonization (`registry/tolerance-budget.json`): 0,01 мм. Погрешность
 *    этой стадии в бюджете геометрической цепочки уже учтена.
 * 2. **Объединение.** Clipper2 считает внешнюю границу покрытой области.
 * 3. **Возврат геометрии.** Рёбра границы, лежащие на исходном отложенном
 *    пути, восстанавливают вид: дуга остаётся дугой, имя ребра — своим.
 *
 * ## Разрешение объединения
 *
 * Единица сетки припуска — 0,0001 мм. Две ветви отложенного пути могут
 * пересечься на расстоянии в доли этой единицы: так выглядит микроскопический
 * выкуп на остром углу (остриё воротника, кончик кармана). На целочисленной
 * сетке Clipper2 такого пересечения не видит — путь остаётся «простым»,
 * объединение возвращает его как был, и линия припуска потом пересекает сама
 * себя. А пересечение припуска — запрет на выгрузку.
 *
 * Поэтому объединение считается на сетке в `UNION_RESOLUTION` раз мельче:
 * единица сетки становится тысячей единиц, пересечение в доли единицы
 * становится пересечением в десятки единиц, и Clipper2 находит его и строит
 * внешнюю границу правильно. Обратно координаты округляются до единицы
 * сетки: ошибка этого округления — 0,00005 мм, в сотни раз меньше допуска
 * стадии объединения (0,005 мм).
 *
 * ## Границы модуля
 *
 * Модуль работает на целочисленной сетке (`grid.ts`): координаты — целые
 * единицы, пересечения считаются точно. Снаружи — миллиметры.
 */

import { FillRule, union as clipperUnion, type Path64 } from "clipper2-ts";

import {
  fromGridSegment,
  GRID_SCALE,
  gridArcSweep,
  gridSignedArea,
  toGridSegment,
  type GridPoint,
  type GridSegment,
} from "./grid";
import type { Segment } from "./path";
import toleranceBudgetJson from "../../../../registry/tolerance-budget.json";

/**
 * Допуск полигонизации из `registry/tolerance-budget.json` (стадия
 * polygonization).
 *
 * Число берётся из реестра, а не пишется в коде: норма, которой потом не
 * заметят, — не норма (конституция §13.1, инвариант 27).
 */
const POLYGONIZATION_TOLERANCE_MM = toleranceBudgetJson.stages.polygonization;

/**
 * Допуск «точка лежит на ребре», единицы сетки.
 *
 * Точка пересечения считается Clipper2 в дробях и округляется до целого
 * единицы, поэтому она может лечь на половину единицы в сторону от ребра.
 * Такое расхождение — шум округления, а не разрыв контура.
 */
const ON_SEGMENT_TOLERANCE = 2;

/**
 * Шум границы объединения, единицы сетки.
 *
 * Допуск стадии union из `registry/tolerance-budget.json` (0,005 мм). Всё, что
 * мельче, — не геометрия, а шум округления: выкус отложенного пути в доли
 * миллиметра. Такой выкус не должен попасть в линию припуска.
 */
const UNION_NOISE_UNITS = Math.round(toleranceBudgetJson.stages.union * 10_000);

/**
 * Разрешение объединения: во сколько раз мельче единицы сетки считаем.
 *
 * Смысл: пересечение отложенного пути может отстоять от ребра меньше чем на
 * единицу сетки (0,0001 мм), и на сетке единицы оно не видно. Тысяча единиц
 * на единицу сетки превращает такое пересечение в пересечение в десятки
 * единиц — Clipper2 его находит, а внешняя граница получается правильной.
 *
 * Число выбрано с запасом: ошибка округления обратно на сетку припуска —
 * половина единицы сетки (0,00005 мм), а допуск стадии объединения — 0,005 мм,
 * то есть в сто раз больше.
 */
const UNION_RESOLUTION = 1000;

/** Полигонизированное ребро: кусок исходного ребра отложенного пути. */
type PolyEdge = {
  /** Начало куска. */
  a: GridPoint;
  /** Конец куска. */
  b: GridPoint;
  /** Индекс исходного ребра, из которого кусок вышел. */
  source: number;
};

/** Кусок границы, восстановленный на исходном ребре. */
type Piece = {
  /** Индекс исходного ребра. */
  source: number;
  /** Параметр начала куска на исходном ребре. */
  t0: number;
  /** Параметр конца куска на исходном ребре. */
  t1: number;
  /**
   * Концы куска, если исходное ребро не найдено.
   *
   * Такое ребро границы ведётся прямой: выбрасывать его нельзя — контур
   * разорвётся, и припуск станет неконтурной ломаной.
   */
  from?: GridPoint;
  to?: GridPoint;
};

/**
 * Развернуть отложенный путь в ломаную.
 *
 * Прямая даёт одно ребро, дуга — хорды по сагитте, кривая Безье — хорды по
 * параметру. Каждое ребро ломаной помнит, из какого ребра исходного пути оно
 * вышло: по этой памяти граница потом возвращается к настоящей геометрии.
 */
function polygonize(segments: GridSegment[]): { points: GridPoint[]; edges: PolyEdge[] } {
  const points: GridPoint[] = [];
  const edges: PolyEdge[] = [];

  const pushEdge = (a: GridPoint, b: GridPoint, source: number) => {
    edges.push({ a, b, source });
    points.push(a);
  };

  segments.forEach((segment, source) => {
    if (segment.kind === "line") {
      pushEdge(segment.a, segment.b, source);
      return;
    }
    if (segment.kind === "arc") {
      const sweep = gridArcSweep(segment);
      // Шаг дуги — по сагитте: θ ≤ 2·acos(1 − tol/R). Допуск и радиус в
      // одних единицах: радиус дуги на сетке измеряется в единицах сетки.
      const tolerance = Math.round(POLYGONIZATION_TOLERANCE_MM * 10000);
      const ratio = 1 - tolerance / Math.max(1, segment.r);
      const theta = ratio >= 1 ? 0.05 : 2 * Math.acos(Math.max(-1, Math.min(1, ratio)));
      const steps = Math.max(4, theta > 0 ? Math.ceil(Math.abs(sweep) / theta) : 4);
      let previous: GridPoint | null = null;
      for (let i = 0; i <= steps; i += 1) {
        const angle = segment.from + (sweep * i) / steps;
        const point = {
          x: Math.round(segment.center.x + segment.r * Math.cos(angle)),
          y: Math.round(segment.center.y + segment.r * Math.sin(angle)),
        };
        if (previous) pushEdge(previous, point, source);
        previous = point;
      }
      return;
    }
    // Кривая Безье в отложенном пути не встречается: припуск разворачивает
    // её в ломаную. Но на случай чужого вызова — разворачиваем здесь.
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
      if (previous) pushEdge(previous, point, source);
      previous = point;
    }
  });

  return { points, edges };
}

/** Ключ точки. */
function pointKey(point: GridPoint): string {
  return `${point.x},${point.y}`;
}

/** Ключ ребра: порядок концов не важен. */
function edgeKey(a: GridPoint, b: GridPoint): string {
  const first = pointKey(a);
  const second = pointKey(b);
  return first < second ? `${first}|${second}` : `${second}|${first}`;
}

/**
 * Равномерная сетка по рамкам рёбер: поиск ребра, содержащего точку.
 *
 * Обход всех рёбер на каждую точку границы — это то же квадратичное
 * умножение, ради которого булева стадия и была переписана. Сетка сводит
 * поиск к кандидатам в одной ячейке.
 */
type EdgeGrid = {
  /** Размер ячейки в единицах сетки. */
  cell: number;
  /** Левая граница сетки. */
  minX: number;
  /** Нижняя граница сетки. */
  minY: number;
  /** Ячейки с номерами рёбер. */
  buckets: Map<string, number[]>;
};

/** Построить сетку по рёбрам ломаной. */
function buildEdgeGrid(edges: PolyEdge[]): EdgeGrid {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const edge of edges) {
    minX = Math.min(minX, edge.a.x, edge.b.x);
    minY = Math.min(minY, edge.a.y, edge.b.y);
    maxX = Math.max(maxX, edge.a.x, edge.b.x);
    maxY = Math.max(maxY, edge.a.y, edge.b.y);
  }
  if (!Number.isFinite(minX)) {
    return { cell: 1, minX: 0, minY: 0, buckets: new Map() };
  }
  // Ячейка по геометрии: сторона ≈ корень из площади на число рёбер.
  const area = Math.max(1, (maxX - minX) * (maxY - minY));
  const cell = Math.max(1, Math.ceil(Math.sqrt(area / Math.max(1, edges.length))));
  const buckets = new Map<string, number[]>();
  edges.forEach((edge, index) => {
    const x0 = Math.floor((Math.min(edge.a.x, edge.b.x) - minX) / cell);
    const x1 = Math.floor((Math.max(edge.a.x, edge.b.x) - minX) / cell);
    const y0 = Math.floor((Math.min(edge.a.y, edge.b.y) - minY) / cell);
    const y1 = Math.floor((Math.max(edge.a.y, edge.b.y) - minY) / cell);
    for (let x = x0; x <= x1; x += 1) {
      for (let y = y0; y <= y1; y += 1) {
        const key = `${x},${y}`;
        const bucket = buckets.get(key);
        if (bucket) bucket.push(index);
        else buckets.set(key, [index]);
      }
    }
  });
  return { cell, minX, minY, buckets };
}

/** Номера рёбер, чьи рамки накрывают ячейку точки. */
function edgesNear(grid: EdgeGrid, point: GridPoint): number[] {
  const x = Math.floor((point.x - grid.minX) / grid.cell);
  const y = Math.floor((point.y - grid.minY) / grid.cell);
  const bucket = grid.buckets.get(`${x},${y}`);
  return bucket ?? [];
}

/** Лежит ли точка на ребре (с допуском). */
function pointOnEdge(edge: PolyEdge, point: GridPoint): boolean {
  const dx = edge.b.x - edge.a.x;
  const dy = edge.b.y - edge.a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) {
    return (
      Math.abs(point.x - edge.a.x) <= ON_SEGMENT_TOLERANCE &&
      Math.abs(point.y - edge.a.y) <= ON_SEGMENT_TOLERANCE
    );
  }
  const distance =
    Math.abs(dx * (point.y - edge.a.y) - dy * (point.x - edge.a.x)) / Math.sqrt(lengthSquared);
  if (distance > ON_SEGMENT_TOLERANCE) return false;
  const along = (point.x - edge.a.x) * dx + (point.y - edge.a.y) * dy;
  if (along < 0) return false;
  return along <= lengthSquared;
}

/** Параметр точки на исходном ребре: 0 — начало, 1 — конец. */
function parameterAt(segment: GridSegment, point: GridPoint): number | null {
  if (segment.kind === "line") {
    const dx = segment.b.x - segment.a.x;
    const dy = segment.b.y - segment.a.y;
    const lengthSquared = dx * dx + dy * dy;
    if (lengthSquared === 0) return null;
    return ((point.x - segment.a.x) * dx + (point.y - segment.a.y) * dy) / lengthSquared;
  }
  if (segment.kind === "arc") {
    const radius = Math.hypot(point.x - segment.center.x, point.y - segment.center.y);
    if (Math.abs(radius - segment.r) > ON_SEGMENT_TOLERANCE) return null;
    const sweep = gridArcSweep(segment);
    const angle = Math.atan2(point.y - segment.center.y, point.x - segment.center.x);
    const full = Math.PI * 2;
    let delta = sweep >= 0 ? angle - segment.from : segment.from - angle;
    delta = ((delta % full) + full) % full;
    if (delta > Math.abs(sweep) + 1e-9) return null;
    return delta / Math.abs(sweep);
  }
  return null;
}

/** Точка исходного ребра по параметру. */
function pointAtParameter(segment: GridSegment, t: number): GridPoint {
  if (segment.kind === "line") {
    return {
      x: Math.round(segment.a.x + (segment.b.x - segment.a.x) * t),
      y: Math.round(segment.a.y + (segment.b.y - segment.a.y) * t),
    };
  }
  if (segment.kind === "arc") {
    const sweep = gridArcSweep(segment);
    const angle = segment.from + sweep * t;
    return {
      x: Math.round(segment.center.x + segment.r * Math.cos(angle)),
      y: Math.round(segment.center.y + segment.r * Math.sin(angle)),
    };
  }
  const u = 1 - t;
  return {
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
}

/** Знаковая площадь контура (замкнутого). */
function contourArea(points: GridPoint[]): number {
  let doubled = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    doubled += a.x * b.y - b.x * a.y;
  }
  return doubled / 2;
}

/**
 * Тот же контур, что и исходный, — с точностью до поворота и направления.
 *
 * Если граница объединения совпала с исходным путём, объединение ничего не
 * изменило: значит, отложенный путь простой и возвращать нужно его самого,
 * а не результат обратной сборки. Так в припуске сохраняются дуги и имена
 * рёбер в исходном виде.
 */
function sameContour(first: GridPoint[], second: GridPoint[]): boolean {
  if (first.length !== second.length) return false;
  if (first.length === 0) return true;
  const index = new Map<string, number>();
  second.forEach((point, position) => index.set(pointKey(point), position));
  const start = index.get(pointKey(first[0]));
  if (start === undefined) return false;
  const count = second.length;
  let forward = true;
  for (let k = 0; k < count; k += 1) {
    const a = first[k];
    const b = second[(start + k) % count];
    if (a.x !== b.x || a.y !== b.y) {
      forward = false;
      break;
    }
  }
  if (forward) return true;
  for (let k = 0; k < count; k += 1) {
    const a = first[k];
    const b = second[(start - k + count * 2) % count];
    if (a.x !== b.x || a.y !== b.y) return false;
  }
  return true;
}

/**
 * Сшить контуры, касающиеся вершиной, в один.
 *
 * Две части покрытой области, соприкасающиеся в одной точке, — это одна
 * фигура с острой вершиной: контур должен проходить через неё дважды.
 * Clipper2 такие части отдаёт отдельными контурами, а припуск должен быть
 * одним замкнутым контуром.
 *
 * Возвращает `null`, если сшить нечего: контуры нигде не касаются.
 */
function spliceContours(contours: GridPoint[][]): GridPoint[] | null {
  if (contours.length < 2) return null;
  const vertices = new Map<string, number[]>();
  contours.forEach((contour, index) => {
    for (const point of contour) {
      const key = pointKey(point);
      const bucket = vertices.get(key);
      if (bucket) bucket.push(index);
      else vertices.set(key, [index]);
    }
  });
  for (const bucket of vertices.values()) {
    if (bucket.length < 2) continue;
    const [first, second] = bucket;
    if (first === second) continue;
    const a = contours[first];
    const b = contours[second];
    // Место касания: вершина, общая для обоих контуров.
    const shared = a.find((point) => b.some((other) => other.x === point.x && other.y === point.y));
    if (!shared) continue;
    const indexA = a.findIndex((point) => point.x === shared.x && point.y === shared.y);
    const indexB = b.findIndex((point) => point.x === shared.x && point.y === shared.y);
    const rotatedA = [...a.slice(indexA + 1), ...a.slice(0, indexA + 1)];
    const rotatedB = [...b.slice(indexB + 1), ...b.slice(0, indexB + 1)];
    return [...rotatedA, ...rotatedB];
  }
  return null;
}

/**
 * Вернуть границу объединения к исходным рёбрам.
 *
 * Каждое ребро границы лежит на каком-то ребре отложенного пути: Clipper2
 * не придумывает новых рёбер, он только убирает лишние куски и обрезает
 * старые по точкам пересечения. Поэтому источник находится геометрически, а
 * вид ребра (дуга остаётся дугой) и его имя восстанавливаются из источника.
 */
function restorePieces(
  contour: GridPoint[],
  edges: PolyEdge[],
  grid: EdgeGrid,
  sources: GridSegment[]
): Piece[] {
  const byKey = new Map<string, PolyEdge>();
  for (const edge of edges) byKey.set(edgeKey(edge.a, edge.b), edge);

  const pieces: Piece[] = [];
  for (let i = 0; i < contour.length; i += 1) {
    const from = contour[i];
    const to = contour[(i + 1) % contour.length];
    const direct = byKey.get(edgeKey(from, to));
    if (direct) {
      const source = sources[direct.source];
      const t0 = parameterAt(source, from);
      const t1 = parameterAt(source, to);
      if (t0 !== null && t1 !== null) {
        pieces.push({ source: direct.source, t0, t1 });
        continue;
      }
    }
    // Ребро не совпало ни с одним куском: значит, это пересечение — новый
    // участок границы. Ищем ребро, на котором лежат оба его конца.
    let found: PolyEdge | null = null;
    for (const index of edgesNear(grid, from)) {
      const edge = edges[index];
      if (pointOnEdge(edge, from) && pointOnEdge(edge, to)) {
        found = edge;
        break;
      }
    }
    if (found) {
      const source = sources[found.source];
      const t0 = parameterAt(source, from);
      const t1 = parameterAt(source, to);
      if (t0 !== null && t1 !== null) {
        pieces.push({ source: found.source, t0, t1 });
        continue;
      }
    }
    // Не нашли: ведём ребро прямой. Геометрия верна (граница ломаная), но
    // имя ребра взять неоткуда — оставляем без имени. Само ребро выбрасывать
    // нельзя: контур разорвётся.
    pieces.push({ source: -1, t0: 0, t1: 0, from, to });
  }
  return pieces;
}

/**
 * Убрать совпадающие подряд точки контура.
 *
 * Точка пересечения после округления может совпасть со своим соседом: ребро
 * границы схлопывается в точку. Восстанавливать геометрию по такому ребру
 * нечего — оно вырожденное.
 */
function dedupePoints(points: GridPoint[]): GridPoint[] {
  const result: GridPoint[] = [];
  for (const point of points) {
    const previous = result[result.length - 1];
    if (previous && previous.x === point.x && previous.y === point.y) continue;
    result.push(point);
  }
  while (
    result.length > 1 &&
    result[0].x === result[result.length - 1].x &&
    result[0].y === result[result.length - 1].y
  ) {
    result.pop();
  }
  return result;
}

/** Склеить куски одного ребра, идущие подряд. */
function mergePieces(pieces: Piece[]): Piece[] {
  const merged: Piece[] = [];
  for (const piece of pieces) {
    const previous = merged[merged.length - 1];
    if (previous && previous.source === piece.source && piece.source !== -1) {
      const contiguous = Math.abs(previous.t1 - piece.t0) < 1e-6;
      const sameDirection = previous.t1 >= previous.t0 === piece.t1 >= piece.t0;
      if (contiguous && sameDirection) {
        merged[merged.length - 1] = { ...previous, t1: piece.t1 };
        continue;
      }
    }
    merged.push(piece);
  }
  return merged;
}

/** Кусок обратно в ребро контура. */
function pieceToSegment(piece: Piece, sources: GridSegment[]): GridSegment | null {
  if (piece.source === -1) {
    // Исходное ребро не нашлось: ведём ребро прямой, по найденным концам.
    if (!piece.from || !piece.to) return null;
    return { kind: "line", a: piece.from, b: piece.to };
  }
  const source = sources[piece.source];
  const low = Math.min(piece.t0, piece.t1);
  const high = Math.max(piece.t0, piece.t1);
  if (source.kind === "line") {
    const a = pointAtParameter(source, low);
    const b = pointAtParameter(source, high);
    return {
      kind: "line",
      a: piece.t0 <= piece.t1 ? a : b,
      b: piece.t0 <= piece.t1 ? b : a,
      name: source.name,
    };
  }
  if (source.kind === "arc") {
    const sweep = gridArcSweep(source);
    const first = source.from + sweep * low;
    const second = source.from + sweep * high;
    return {
      kind: "arc",
      center: source.center,
      r: source.r,
      from: piece.t0 <= piece.t1 ? first : second,
      to: piece.t0 <= piece.t1 ? second : first,
      name: source.name,
    };
  }
  const a = pointAtParameter(source, low);
  const b = pointAtParameter(source, high);
  return {
    kind: "bezier",
    a: piece.t0 <= piece.t1 ? a : b,
    c1: source.c1,
    c2: source.c2,
    b: piece.t0 <= piece.t1 ? b : a,
    name: source.name,
  };
}

/**
 * Объединение замкнутого пути с самим собой: внешняя граница покрытой
 * области.
 *
 * Возвращает новый контур. Если путь простой (пересечений нет), он
 * возвращается без изменений: объединение ничего не меняет, и трогать его
 * незачем.
 *
 * Если собрать границу не удалось, возвращается исходный путь: лучше
 * припуск с наложением, который поймает проверка контролёра, чем молча
 * неверная геометрия.
 */
export function unionSelfGrid(segments: GridSegment[]): GridSegment[] {
  if (segments.length < 3) return segments;

  const { points, edges } = polygonize(segments);
  if (points.length < 3) return segments;

  // Clipper2 работает на целых координатах. Объединение считается на сетке в
  // UNION_RESOLUTION раз мельче: пересечение отложенного пути может отстоять
  // от ребра меньше чем на единицу сетки, и на сетке единицы оно не видно —
  // тогда объединение вернёт путь как был, и линия припуска пересечёт сама
  // себя.
  const path: Path64 = points.map((point) => ({
    x: point.x * UNION_RESOLUTION,
    y: point.y * UNION_RESOLUTION,
  }));
  const solution = clipperUnion([path], FillRule.NonZero);
  if (solution.length === 0) return segments;

  // Обратно на сетку припуска: ошибка округления — половина единицы сетки,
  // в сотни раз меньше допуска стадии объединения.
  const contours = solution
    .map((contour) =>
      dedupePoints(
        contour.map((point) => ({
          x: Math.round(point.x / UNION_RESOLUTION),
          y: Math.round(point.y / UNION_RESOLUTION),
        }))
      )
    )
    .filter((contour) => contour.length >= 3);
  if (contours.length === 0) return segments;

  // Контуров может оказаться несколько: внешняя граница покрытой области,
  // её дыры и микроскопические «языки», приставшие к границе в одной точке.
  // В линию припуска входит только внешняя граница: дыры в припуске быть не
  // может, а язык мельче допуска стадии — это шум, а не геометрия.
  const noiseArea = UNION_NOISE_UNITS * UNION_NOISE_UNITS;
  const substantial = contours.filter((contour) => Math.abs(contourArea(contour)) > noiseArea);
  const usable = substantial.length > 0 ? substantial : contours;

  // Части покрытой области, соприкасающиеся в одной точке, — одна фигура:
  // контур должен проходить через неё дважды.
  let contour = spliceContours(usable);
  if (!contour) {
    let largest = usable[0];
    for (const candidate of usable) {
      if (Math.abs(contourArea(candidate)) > Math.abs(contourArea(largest))) largest = candidate;
    }
    contour = largest;
  }

  // Объединение ничего не изменило: возвращаем исходный путь целиком.
  if (sameContour(contour, points)) return segments;

  const grid = buildEdgeGrid(edges);
  const pieces = mergePieces(restorePieces(contour, edges, grid, segments));
  const restored = pieces
    .map((piece) => pieceToSegment(piece, segments))
    .filter((segment): segment is GridSegment => segment !== null);
  if (restored.length < 3) return segments;

  // Направление обхода: припуск должен идти так же, как исходный путь, —
  // от него зависит, с какой стороны ткань.
  const before = gridSignedArea(segments);
  const after = gridSignedArea(restored);
  if (before * after < 0) {
    return restored.reverse().map((segment) => reverseSegment(segment));
  }
  return restored;
}

/**
 * Площадь области, покрытой путём один раз, мм².
 *
 * Правило «чётности» (`EvenOdd`) исключает область, покрытую дважды: остаётся
 * ровно та ткань, которую путь покрывает один раз. Разница с объединением
 * («ненулевое» правило) — та ткань, которую объединение съело.
 *
 * Обе величины считаются из одного и того же пути, поэтому разница не зависит
 * от того, как путь обойдён и с какой стороны.
 */
export function coveredAreaMm(segments: GridSegment[], evenOdd: boolean): number {
  if (segments.length < 3) return 0;
  const { points } = polygonize(segments);
  if (points.length < 3) return 0;

  const path: Path64 = points.map((point) => ({
    x: point.x * UNION_RESOLUTION,
    y: point.y * UNION_RESOLUTION,
  }));
  const solution = clipperUnion([path], evenOdd ? FillRule.EvenOdd : FillRule.NonZero);
  if (solution.length === 0) return 0;

  // Знаковая площадь: внешний контур и дыры считаются навстречу друг другу,
  // и их сумма — это площадь покрытой области, а не сумма площадей кусков.
  let doubled = 0;
  for (const contour of solution) {
    doubled += contourArea(contour);
  }
  return Math.abs(doubled) / (UNION_RESOLUTION * UNION_RESOLUTION) / (GRID_SCALE * GRID_SCALE);
}

/** Ребро контура в обратном порядке. */
function reverseSegment(segment: GridSegment): GridSegment {
  if (segment.kind === "line") {
    return { kind: "line", a: segment.b, b: segment.a, name: segment.name };
  }
  if (segment.kind === "arc") {
    return {
      kind: "arc",
      center: segment.center,
      r: segment.r,
      from: segment.to,
      to: segment.from,
      name: segment.name,
    };
  }
  return {
    kind: "bezier",
    a: segment.b,
    c1: segment.c2,
    c2: segment.c1,
    b: segment.a,
    name: segment.name,
  };
}

/**
 * Объединение замкнутого пути с самим собой (в миллиметрах).
 *
 * Наружная обёртка над сеточной стадией: тот же результат, но для
 * вызывающего кода — в привычных единицах.
 */
export function unionSelf(segments: Segment[]): Segment[] {
  return unionSelfGrid(segments.map(toGridSegment)).map(fromGridSegment);
}
