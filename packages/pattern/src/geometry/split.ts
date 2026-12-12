import type { Point, Segment } from "@shveyka/core/pattern/contracts";
import { segmentEnd, segmentPointAt, segmentStart } from "./path";

/**
 * Разбиение контура в точках.
 *
 * Книжные приёмы — перевод вытачки (Pivnick 1949, гл. VII) и круговой клёш
 * (там же, гл. VI) — устроены одинаково: контур разрезается в нескольких
 * точках, часть деталей поворачивается вокруг точки, а потом контур собирается
 * заново. Поэтому «разрезать и повернуть» вынесено в отдельный модуль, а сами
 * приёмы живут в `dart.ts` и `transform.ts`.
 *
 * Важно: разбиение не теряет кривые. Отрезок делится на два отрезка, дуга — на
 * две дуги, кривая Безье — на две кривые (де Кастельжо). Иначе круглая юбка
 * после поворота стала бы многоугольником.
 */

/** Допуск, в пределах которого точка считается лежащей на сегменте, мм. */
export const SPLIT_TOLERANCE_MM = 0.5;

/**
 * Базовое имя ребра.
 *
 * Разрезанное ребро состоит из кусков «waist», «waist#2», «waist#3». Для
 * контролёра это всё ещё одно ребро — длины надо складывать, — поэтому группировка
 * идёт по базовому имени.
 */
export function baseEdgeName(name: string): string {
  const marker = name.indexOf("#");
  return marker < 0 ? name : name.slice(0, marker);
}

/**
 * Делит сегмент в точке параметра `t` (0..1) на два.
 *
 * Имя ребра (`name`) сохраняется у обеих частей: контролёру важна суммарная
 * длина ребра, а не то, из скольких кусков оно состоит.
 */
export function splitSegmentAtT(segment: Segment, t: number): [Segment, Segment] {
  const clamped = Math.min(1, Math.max(0, t));
  switch (segment.kind) {
    case "line": {
      const point = segmentPointAt(segment, clamped);
      return [
        { kind: "line", a: segment.a, b: point, name: segment.name },
        { kind: "line", a: point, b: segment.b, name: segment.name },
      ];
    }
    case "bezier": {
      // Де Кастельжо: кривая делится в точке t на две кривые.
      const lerp = (p: Point, q: Point): Point => ({
        x: p.x + (q.x - p.x) * clamped,
        y: p.y + (q.y - p.y) * clamped,
      });
      const a1 = lerp(segment.a, segment.c1);
      const b1 = lerp(segment.c1, segment.c2);
      const c1 = lerp(segment.c2, segment.b);
      const d = lerp(a1, b1);
      const e = lerp(b1, c1);
      const f = lerp(d, e);
      return [
        { kind: "bezier", a: segment.a, c1: a1, c2: d, b: f, name: segment.name },
        { kind: "bezier", a: f, c1: e, c2: c1, b: segment.b, name: segment.name },
      ];
    }
    case "arc": {
      const sweep = segment.to - segment.from;
      const middle = segment.from + sweep * clamped;
      return [
        {
          kind: "arc",
          center: segment.center,
          r: segment.r,
          from: segment.from,
          to: middle,
          name: segment.name,
        },
        {
          kind: "arc",
          center: segment.center,
          r: segment.r,
          from: middle,
          to: segment.to,
          name: segment.name,
        },
      ];
    }
  }
}

/**
 * Параметр точки на сегменте.
 *
 * Для отрезка — точное проектирование, для кривых — поиск по samples с
 * последующим уточнением. Возвращает `null`, если точка не лежит на сегменте
 * (дальше допуска, чем `tolerance`).
 */
export function segmentTAtPoint(
  segment: Segment,
  point: Point,
  tolerance = SPLIT_TOLERANCE_MM
): number | null {
  if (segment.kind === "line") {
    const dx = segment.b.x - segment.a.x;
    const dy = segment.b.y - segment.a.y;
    const lengthSquared = dx * dx + dy * dy;
    if (lengthSquared === 0) return null;
    const t = ((point.x - segment.a.x) * dx + (point.y - segment.a.y) * dy) / lengthSquared;
    const clamped = Math.min(1, Math.max(0, t));
    const closest = segmentPointAt(segment, clamped);
    if (Math.hypot(closest.x - point.x, closest.y - point.y) > tolerance) return null;
    return clamped;
  }

  // Кривые ищем перебором: шаг грубый, потом уточняем тернарным поиском.
  const steps = 64;
  let bestT = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const candidate = segmentPointAt(segment, t);
    const distance = Math.hypot(candidate.x - point.x, candidate.y - point.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestT = t;
    }
  }
  if (bestDistance > tolerance) return null;

  let low = Math.max(0, bestT - 1 / steps);
  let high = Math.min(1, bestT + 1 / steps);
  for (let i = 0; i < 30; i += 1) {
    const middle = (low + high) / 2;
    const left = (low + middle) / 2;
    const right = (middle + high) / 2;
    const distanceLeft = Math.hypot(
      segmentPointAt(segment, left).x - point.x,
      segmentPointAt(segment, left).y - point.y
    );
    const distanceRight = Math.hypot(
      segmentPointAt(segment, right).x - point.x,
      segmentPointAt(segment, right).y - point.y
    );
    if (distanceLeft < distanceRight) high = middle;
    else low = middle;
  }
  return (low + high) / 2;
}

/**
 * Рамка сегмента: прямоугольник, внутри которого лежит весь сегмент.
 *
 * Для кривой это рамка контрольных точек — внешняя, но верная: кривая Безье
 * всегда внутри выпуклой оболочки своих контрольных точек. Для дуги — рамка
 * круга. Обе дают заведомо внешнюю рамку, и на этом основании строится сетка.
 */
function segmentBounds(segment: Segment): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  if (segment.kind === "line") {
    return {
      minX: Math.min(segment.a.x, segment.b.x),
      minY: Math.min(segment.a.y, segment.b.y),
      maxX: Math.max(segment.a.x, segment.b.x),
      maxY: Math.max(segment.a.y, segment.b.y),
    };
  }
  if (segment.kind === "arc") {
    return {
      minX: segment.center.x - segment.r,
      minY: segment.center.y - segment.r,
      maxX: segment.center.x + segment.r,
      maxY: segment.center.y + segment.r,
    };
  }
  return {
    minX: Math.min(segment.a.x, segment.c1.x, segment.c2.x, segment.b.x),
    minY: Math.min(segment.a.y, segment.c1.y, segment.c2.y, segment.b.y),
    maxX: Math.max(segment.a.x, segment.c1.x, segment.c2.x, segment.b.x),
    maxY: Math.max(segment.a.y, segment.c1.y, segment.c2.y, segment.b.y),
  };
}

/** Найденный сегмент: его индекс в контуре и параметр точки на нём. */
export type SegmentHit = {
  /** Индекс сегмента в контуре. */
  segmentIndex: number;
  /** Параметр точки на сегменте, 0..1. */
  t: number;
};

/**
 * Поиск сегмента, на котором лежит точка.
 *
 * Перебор всех сегментов контура — дорогая операция: для кривой поиск идёт
 * выборкой по 64 шагам. Вывод графа швов ищет на контуре каждую точку
 * конструкции, а точек на детали сотни, и перебор превращает сборку формы в
 * минуты вместо секунд.
 *
 * Поэтому сегменты раскладываются по равномерной сетке: у каждого сегмента
 * заранее известна рамка, и в ячейку попадают только те сегменты, рамка
 * которых её накрывает. Поиск идёт по кандидатам ячейки, а не по всем
 * сегментам. Ответ тот же — сегмент с наименьшим параметром `t`, — потому
 * что рамка сегмента всегда шире самого сегмента, и истинное совпадение
 * кандидатом не теряется.
 */
export type SegmentLookup = {
  /** Сегмент, на котором лежит точка, и параметр точки на нём. */
  find: (point: Point, tolerance?: number) => SegmentHit | null;
};

/** Число ячеек сетки по стороне: больше — точнее, но больше памяти. */
const LOOKUP_GRID_CELLS = 64;

/** Строит сетку сегментов для поиска точки на контуре. */
export function buildSegmentLookup(segments: Segment[]): SegmentLookup {
  // Сегментов мало — сетка не окупится, ищем перебором.
  if (segments.length <= 16) {
    return {
      find: (point, tolerance = SPLIT_TOLERANCE_MM) => {
        let best: SegmentHit | null = null;
        for (let index = 0; index < segments.length; index += 1) {
          const t = segmentTAtPoint(segments[index], point, tolerance);
          if (t === null) continue;
          if (!best || t < best.t) best = { segmentIndex: index, t };
        }
        return best;
      },
    };
  }

  const boxes = segments.map((segment) => segmentBounds(segment));
  const minX = Math.min(...boxes.map((box) => box.minX));
  const minY = Math.min(...boxes.map((box) => box.minY));
  const maxX = Math.max(...boxes.map((box) => box.maxX));
  const maxY = Math.max(...boxes.map((box) => box.maxY));
  const width = Math.max(maxX - minX, 1);
  const height = Math.max(maxY - minY, 1);
  const cellWidth = width / LOOKUP_GRID_CELLS;
  const cellHeight = height / LOOKUP_GRID_CELLS;

  /** Ячейка сетки → индексы сегментов, чья рамка её накрывает. */
  const cells = new Map<string, number[]>();
  const cellKey = (column: number, row: number): string => `${column}:${row}`;

  boxes.forEach((box, index) => {
    const firstColumn = Math.max(0, Math.floor((box.minX - minX) / cellWidth));
    const lastColumn = Math.min(LOOKUP_GRID_CELLS - 1, Math.floor((box.maxX - minX) / cellWidth));
    const firstRow = Math.max(0, Math.floor((box.minY - minY) / cellHeight));
    const lastRow = Math.min(LOOKUP_GRID_CELLS - 1, Math.floor((box.maxY - minY) / cellHeight));
    for (let column = firstColumn; column <= lastColumn; column += 1) {
      for (let row = firstRow; row <= lastRow; row += 1) {
        const key = cellKey(column, row);
        const bucket = cells.get(key);
        if (bucket) bucket.push(index);
        else cells.set(key, [index]);
      }
    }
  });

  return {
    find: (point, tolerance = SPLIT_TOLERANCE_MM) => {
      const column = Math.min(
        LOOKUP_GRID_CELLS - 1,
        Math.max(0, Math.floor((point.x - minX) / cellWidth))
      );
      const row = Math.min(
        LOOKUP_GRID_CELLS - 1,
        Math.max(0, Math.floor((point.y - minY) / cellHeight))
      );
      const candidates = cells.get(cellKey(column, row)) ?? [];
      let best: SegmentHit | null = null;
      for (const index of candidates) {
        const t = segmentTAtPoint(segments[index], point, tolerance);
        if (t === null) continue;
        if (!best || t < best.t) best = { segmentIndex: index, t };
      }
      return best;
    },
  };
}

/**
 * Разрезает контур в перечисленных точках.
 *
 * `remap` нужен, чтобы не потерять надсечки: надсечка задаётся долей `t` на
 * ребре, а после разбиения ребро становится короче и её `t` меняется.
 */
export type SplitResult = {
  segments: Segment[];
  /** Как переносится надсечка: (индекс ребра, доля) → (новый индекс, новая доля). */
  remap: (segmentIndex: number, t: number) => { segmentIndex: number; t: number };
};

/** Разбивает контур в точках `points`. */
export function splitPathAtPoints(segments: Segment[], points: Point[]): SplitResult {
  const result: Segment[] = [];
  /** Где оказались точки разбиения: исходный сегмент → куски и их границы. */
  const mapping = new Map<number, { segmentIndex: number; from: number; to: number }[]>();

  segments.forEach((segment, index) => {
    const hits: { t: number }[] = [];
    for (const point of points) {
      const t = segmentTAtPoint(segment, point);
      // Крайние точки разбиения не нужны: там уже вершина контура.
      if (t === null || t < 1e-6 || t > 1 - 1e-6) continue;
      hits.push({ t });
    }
    hits.sort((a, b) => a.t - b.t);

    if (hits.length === 0) {
      result.push(segment);
      return;
    }

    let current = segment;
    let from = 0;
    let part = 0;
    for (const hit of hits) {
      const span = 1 - from;
      const local = (hit.t - from) / (span || 1);
      const [head, tail] = splitSegmentAtT(current, local);
      // Куски одного ребра получают разные имена («waist», «waist#2»), иначе
      // надсечку невозможно привязать к конкретному куску.
      if (segment.name && part > 0) {
        head.name = `${segment.name}#${part + 1}`;
      }
      const headIndex = result.length;
      result.push(head);
      const list = mapping.get(index) ?? [];
      list.push({ segmentIndex: headIndex, from, to: hit.t });
      mapping.set(index, list);
      current = tail;
      from = hit.t;
      part += 1;
    }
    if (segment.name && part > 0) {
      current = { ...current, name: `${segment.name}#${part + 1}` };
    }
    result.push(current);
  });

  const remap = (segmentIndex: number, t: number): { segmentIndex: number; t: number } => {
    const hits = mapping.get(segmentIndex);
    if (!hits || hits.length === 0) return { segmentIndex, t };
    for (const hit of hits) {
      if (t <= hit.to) {
        const span = hit.to - hit.from;
        const local = span === 0 ? 0 : (t - hit.from) / span;
        return { segmentIndex: hit.segmentIndex, t: local };
      }
    }
    // Точка лежит за последним разрезом: она осталась в последнем куске.
    const last = hits[hits.length - 1];
    const span = 1 - last.to;
    const local = span === 0 ? 0 : (t - last.to) / span;
    return { segmentIndex: last.segmentIndex + 1, t: local };
  };

  return { segments: result, remap };
}

/** Ребро контура: сегмент вместе с его началом и концом. */
export type PathEdge = {
  segment: Segment;
  start: Point;
  end: Point;
};

/** Превращает список сегментов в список рёбер. */
export function toEdges(segments: Segment[]): PathEdge[] {
  return segments.map((segment) => ({
    segment,
    start: segmentStart(segment),
    end: segmentEnd(segment),
  }));
}

/** Разворачивает сегмент: направление обхода меняется на противоположное. */
export function reverseSegment(segment: Segment): Segment {
  switch (segment.kind) {
    case "line":
      return { kind: "line", a: segment.b, b: segment.a, name: segment.name };
    case "bezier":
      return {
        kind: "bezier",
        a: segment.b,
        c1: segment.c2,
        c2: segment.c1,
        b: segment.a,
        name: segment.name,
      };
    case "arc":
      // Дуга идёт от `to` к `from` тем же углом, но в другую сторону.
      return {
        kind: "arc",
        center: segment.center,
        r: segment.r,
        from: segment.to,
        to: segment.from,
        name: segment.name,
      };
  }
}

/** Разворачивает последовательность рёбер. */
export function reverseEdges(edges: PathEdge[]): PathEdge[] {
  return [...edges].reverse().map((edge) => ({
    segment: reverseSegment(edge.segment),
    start: edge.end,
    end: edge.start,
  }));
}

/**
 * Рёбра по направлению обхода: от ребра `from` (включительно) до ребра `to`
 * (не включительно). Контур замкнут, поэтому индексы циклические.
 */
export function sliceEdges(edges: PathEdge[], from: number, to: number): PathEdge[] {
  const count = edges.length;
  if (count === 0) return [];
  const result: PathEdge[] = [];
  let index = ((from % count) + count) % count;
  const end = ((to % count) + count) % count;
  while (index !== end) {
    result.push(edges[index]);
    index = (index + 1) % count;
    if (result.length > count) break;
  }
  return result;
}

/** Индекс ребра, начинающегося в точке `point`. */
export function edgeIndexAt(
  edges: PathEdge[],
  point: Point,
  tolerance = SPLIT_TOLERANCE_MM
): number {
  let best = -1;
  let bestDistance = Number.POSITIVE_INFINITY;
  edges.forEach((edge, index) => {
    const distance = Math.hypot(edge.start.x - point.x, edge.start.y - point.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  });
  if (best < 0 || bestDistance > tolerance) return -1;
  return best;
}

/** Индекс ребра, заканчивающегося в точке `point`. */
export function edgeEndIndexAt(
  edges: PathEdge[],
  point: Point,
  tolerance = SPLIT_TOLERANCE_MM
): number {
  let best = -1;
  let bestDistance = Number.POSITIVE_INFINITY;
  edges.forEach((edge, index) => {
    const distance = Math.hypot(edge.end.x - point.x, edge.end.y - point.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  });
  if (best < 0 || bestDistance > tolerance) return -1;
  return best;
}

/** Сектор контура: рёбра от точки `from` до точки `to` по направлению обхода. */
export function edgesBetween(edges: PathEdge[], from: Point, to: Point): PathEdge[] {
  const start = edgeIndexAt(edges, from);
  const end = edgeIndexAt(edges, to);
  if (start < 0 || end < 0) return [];
  return sliceEdges(edges, start, end);
}
