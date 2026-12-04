import type { Notch, PatternPiece, Point, Segment } from "@shveyka/core/pattern/contracts";
import { pathLength, rotatePath, segmentPointAt } from "./path";
import {
  type PathEdge,
  edgeIndexAt,
  reverseEdges,
  sliceEdges,
  splitPathAtPoints,
  toEdges,
} from "./split";

/**
 * Перевод вытачки — приём из Pivnick 1949, гл. VII «Darts» (с. 73–76).
 *
 * Книга описывает перенос вытачки из талии в другое место так:
 *
 * 1. «From point B, draw a line to any position desired on the side seam, and
 *    mark point D» — из вершины вытачки B проводим линию в любую точку D на
 *    боковом шве.
 * 2. «Trace through section B-D-E-C-B… cut out the section. Place section
 *    B-D-E-C-B back on the draft, in its original position».
 * 3. «Pivoting from point B, shift the section so that line B-C meets line B-A,
 *    closing the waist dart… The dart is now open at the side seam (D-B-D)».
 *
 * То есть: секцию между вытачкой и новым местом поворачивают вокруг вершины
 * B до тех пор, пока подвижная нога вытачки (C) не совпадёт с неподвижной (A).
 * Старая вытачка закрывается, а новая открывается на боковом шве: вершина
 * та же (B), а ноги — в точке D и в её повёрнутом положении.
 *
 * Важное следствие из книги: «The width the dart will open in its various
 * positions depends on the distance it falls from the center of the bust» —
 * угол раскрытия сохраняется, а ширина в миллиметрах меняется, потому что
 * меняется расстояние от вершины вытачки.
 */

/** Вытачка: вершина и две ноги. */
export type DartGeometry = {
  apex: Point;
  legs: [Point, Point];
};

import { DART_LEG_TOLERANCE_MM } from "../norms";

/**
 * Допуск равенства ног вытачки, мм.
 *
 * Живёт в registry/budgets.json (норма darts.geometryToleranceMm): в коде
 * осталась ссылка на запись реестра, чтобы у числа был источник
 * (конституция V5.1, инвариант 27; дефект A7).
 */
export { DART_LEG_TOLERANCE_MM };

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function angleOf(vector: Point): number {
  return Math.atan2(vector.y, vector.x);
}

function subtract(a: Point, b: Point): Point {
  return { x: a.x - b.x, y: a.y - b.y };
}

/** Поворот точки вокруг центра. */
export function rotatePoint(point: Point, pivot: Point, angle: number): Point {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = point.x - pivot.x;
  const dy = point.y - pivot.y;
  return {
    x: pivot.x + dx * cos - dy * sin,
    y: pivot.y + dx * sin + dy * cos,
  };
}

/**
 * Сектор контура от `from` до `to`, не проходящий через вершину `avoid`.
 *
 * Возвращает рёбра в порядке обхода: от `from` к `to`.
 */
function arcAvoiding(edges: PathEdge[], from: number, to: number, avoid: number): PathEdge[] {
  const forward = sliceEdges(edges, from, to);
  if (!slicePasses(edges, from, to, avoid)) return forward;
  return reverseEdges(sliceEdges(edges, to, from));
}

/** Проходит ли сектор от `from` до `to` через вершину `index`. */
function slicePasses(edges: PathEdge[], from: number, to: number, index: number): boolean {
  const count = edges.length;
  const distanceToEnd = (to - from + count) % count;
  const distanceToVertex = (index - from + count) % count;
  return distanceToVertex > 0 && distanceToVertex < distanceToEnd;
}

/**
 * Новая вершина укороченной вытачки.
 *
 * Книжный «стилевой» вариант: «The dart should be made approximately two
 * inches shorter than its basic length» (с. 74). Укорачиваем по биссектрисе
 * вытачки, чтобы ноги остались той же ширины.
 */
function shortenedApex(apex: Point, legA: Point, legB: Point, shortenMm: number): Point {
  const middle = { x: (legA.x + legB.x) / 2, y: (legA.y + legB.y) / 2 };
  const height = distance(apex, middle);
  if (height <= shortenMm) return middle;
  const ratio = shortenMm / height;
  return {
    x: apex.x + (middle.x - apex.x) * ratio,
    y: apex.y + (middle.y - apex.y) * ratio,
  };
}

/**
 * Переносит надсечки на разрезанные рёбра.
 *
 * Надсечка задаётся именем ребра и долей на нём. После разбиения ребро
 * становится несколькими кусками, поэтому надсечку надо пересчитать: найти
 * кусок, в который попала её точка, и пересчитать долю уже на нём.
 */
export function remapNotches(
  notches: Notch[],
  originalSegments: Segment[],
  newSegments: Segment[]
): Notch[] {
  const result: Notch[] = [];
  for (const notch of notches) {
    const original = originalSegments.find((segment) => segment.name === notch.edge);
    if (!original) {
      result.push(notch);
      continue;
    }
    const point = segmentPointAt(original, notch.t);
    let bestSegment: Segment | null = null;
    let bestT = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const segment of newSegments) {
      const local = nearestT(segment, point);
      if (!local) continue;
      if (local.distance < bestDistance) {
        bestDistance = local.distance;
        bestSegment = segment;
        bestT = local.t;
      }
    }
    if (!bestSegment) {
      result.push(notch);
      continue;
    }
    result.push({ edge: bestSegment.name ?? notch.edge, t: bestT, pair: notch.pair });
  }
  return result;
}

/** Ближайшая точка сегмента к заданной точке: параметр и расстояние. */
function nearestT(segment: Segment, point: Point): { t: number; distance: number } | null {
  if (segment.kind === "line") {
    const dx = segment.b.x - segment.a.x;
    const dy = segment.b.y - segment.a.y;
    const lengthSquared = dx * dx + dy * dy;
    if (lengthSquared === 0) return null;
    const raw = ((point.x - segment.a.x) * dx + (point.y - segment.a.y) * dy) / lengthSquared;
    const t = Math.min(1, Math.max(0, raw));
    const closest = segmentPointAt(segment, t);
    return { t, distance: Math.hypot(closest.x - point.x, closest.y - point.y) };
  }
  let bestT = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let i = 0; i <= 64; i += 1) {
    const t = i / 64;
    const candidate = segmentPointAt(segment, t);
    const dist = Math.hypot(candidate.x - point.x, candidate.y - point.y);
    if (dist < bestDistance) {
      bestDistance = dist;
      bestT = t;
    }
  }
  return { t: bestT, distance: bestDistance };
}

/**
 * Переводит вытачку в новое место.
 *
 * @param piece  деталь, в которой лежит вытачка;
 * @param dart   вершина и ноги вытачки;
 * @param to     новое место вытачки: точка на контуре детали;
 * @param options.shortenMm  на сколько укоротить вытачку (книжный «стилевой» вариант).
 */
export function rotateDart(
  piece: PatternPiece,
  dart: DartGeometry,
  to: Point,
  options: { shortenMm?: number } = {}
): PatternPiece {
  const apex = dart.apex;
  const [leg0, leg1] = dart.legs;

  const legLength0 = distance(apex, leg0);
  const legLength1 = distance(apex, leg1);
  if (Math.abs(legLength0 - legLength1) > DART_LEG_TOLERANCE_MM) {
    throw new Error(
      "Ноги вытачки разной длины: сначала выровняйте вытачку, иначе её нельзя перевести."
    );
  }

  const split = splitPathAtPoints(piece.outline, [leg0, leg1, to]);
  const edges = toEdges(split.segments);
  const targetIndex = edgeIndexAt(edges, to);
  const leg0Index = edgeIndexAt(edges, leg0);
  const leg1Index = edgeIndexAt(edges, leg1);
  if (targetIndex < 0 || leg0Index < 0 || leg1Index < 0) {
    throw new Error("Точки вытачки лежат вне контура детали.");
  }

  // Две возможные секции: от цели к одной из ног, не проходя через вторую.
  // Книга советует сдвигать меньшую секцию («It is always simpler to shift the
  // smaller section of the bodice pattern», с. 76).
  const section0 = arcAvoiding(edges, targetIndex, leg0Index, leg1Index);
  const section1 = arcAvoiding(edges, targetIndex, leg1Index, leg0Index);
  const useFirst =
    pathLength(section0.map((edge) => edge.segment)) <=
    pathLength(section1.map((edge) => edge.segment));
  const section = useFirst ? section0 : section1;
  const legSection = useFirst ? leg0 : leg1;
  const legFixed = useFirst ? leg1 : leg0;
  const legSectionIndex = useFirst ? leg0Index : leg1Index;
  const legFixedIndex = useFirst ? leg1Index : leg0Index;

  // Остальная часть детали: от неподвижной ноги до цели, не проходя через подвижную.
  const rest = arcAvoiding(edges, legFixedIndex, targetIndex, legSectionIndex);

  // Поворот секции вокруг вершины вытачки: подвижная нога ложится на неподвижную.
  const theta = angleOf(subtract(legFixed, apex)) - angleOf(subtract(legSection, apex));
  const rotatedSection = rotatePath(
    section.map((edge) => edge.segment),
    apex,
    theta
  );
  const shiftedTarget = rotatePoint(to, apex, theta);

  const newApex =
    options.shortenMm && options.shortenMm > 0
      ? shortenedApex(apex, to, shiftedTarget, options.shortenMm)
      : apex;

  const outline: Segment[] = [
    ...rest.map((edge) => edge.segment),
    { kind: "line", a: to, b: newApex },
    { kind: "line", a: newApex, b: shiftedTarget },
    ...rotatedSection,
  ];

  const width = distance(to, shiftedTarget);
  const darts = [
    ...piece.darts.filter(
      (item) =>
        !(
          distance(item.apex, dart.apex) < DART_LEG_TOLERANCE_MM &&
          distance(item.legs[0], dart.legs[0]) < DART_LEG_TOLERANCE_MM &&
          distance(item.legs[1], dart.legs[1]) < DART_LEG_TOLERANCE_MM
        )
    ),
    { apex: newApex, legs: [to, shiftedTarget] as [Point, Point], widthMm: width },
  ];

  return {
    ...piece,
    outline,
    darts,
    notches: remapNotches(piece.notches, piece.outline, outline),
  };
}
