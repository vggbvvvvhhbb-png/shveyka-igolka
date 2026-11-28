import type { PatternPiece, Point, Segment } from "@shveyka/core/pattern/contracts";
import { type PathEdge, baseEdgeName, sliceEdges, splitPathAtPoints, toEdges } from "./split";

/**
 * Круговой клёш — приём из Pivnick 1949, гл. VI «Flares» (с. 53–57).
 *
 * Книга различает «шовный» клёш (полнота добавляется к шву) и «круговой»
 * (circular flare — «made by slashing and spreading that part of the pattern
 * requiring the flare»). Нам нужен второй: деталь разрезают от низа к талии,
 * секции раздвигают, низ обводят плавной линией.
 *
 * 1. «Cut on each flare line, from the bottom to the top, leaving the sections
 *    joined together at the top (points A and C)» — резы идут от низа к
 *    верху, и сверху куски остаются соединёнными: это шарнир секции.
 * 2. «Spread the sections as far apart as desired… Trace around the sections in
 *    this position. Draw a smoothly curved bottom line connecting the spread
 *    pieces» — секции раздвигают и низ соединяют плавной линией.
 *
 * Отдельно книга выделяет «равномерный круговой клёш» (uniform circular flare)
 * — полнота распределена по секциям равномерно. Это и делает код: все секции
 * поворачиваются на один угол, поэтому раскрытие получается одинаковым.
 *
 * Геометрия поворота: секция поворачивается вокруг верхней точки своего реза.
 * Раскрытие между соседними секциями — хорда при повороте:
 * `2 × длина реза × sin(угла / 2)`. Отсюда угол по заданной ширине раскрытия.
 */

/** Линия разреза: сверху (шарнир, на талии) до низа. */
export type SlashLine = {
  /** Точка на талии: вокруг неё секция поворачивается. */
  from: Point;
  /** Точка на низу детали. */
  to: Point;
};

/** Имена рёбер талии и низа — по ним клёш понимает, где верх, а где низ. */
const WAIST_EDGE = "waist";
const HEM_EDGE = "hem";

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function samePoint(a: Point, b: Point, tolerance = 0.5): boolean {
  return Math.abs(a.x - b.x) <= tolerance && Math.abs(a.y - b.y) <= tolerance;
}

/** Преобразование точки: поворот и сдвиг. */
export type Transform = {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
};

function identityTransform(): Transform {
  return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
}

function applyTransform(transform: Transform, point: Point): Point {
  return {
    x: transform.a * point.x + transform.c * point.y + transform.e,
    y: transform.b * point.x + transform.d * point.y + transform.f,
  };
}

/**
 * Поворот вокруг точки, применённый после уже сделанного преобразования.
 *
 * `pivot` — точка опоры в уже сдвинутой системе координат: поворот идёт вокруг
 * неё, и она остаётся на месте. Именно на ней держится шарнир секции.
 */
function rotateAfter(base: Transform, pivot: Point, angle: number): Transform {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  // Линейная часть нового преобразования: сначала базовое, потом поворот.
  const a = base.a * cos - base.b * sin;
  const b = base.a * sin + base.b * cos;
  const c = base.c * cos - base.d * sin;
  const d = base.c * sin + base.d * cos;
  // Перенос: точка опоры не двигается, а сдвиг базового преобразования
  // поворачивается вместе с остальным.
  const e = pivot.x + (cos * base.e - sin * base.f) - (cos * pivot.x - sin * pivot.y);
  const f = pivot.y + (sin * base.e + cos * base.f) - (sin * pivot.x + cos * pivot.y);
  return { a, b, c, d, e, f };
}

/** Поворот сегмента по преобразованию. */
function transformSegment(segment: Segment, transform: Transform): Segment {
  switch (segment.kind) {
    case "line":
      return {
        kind: "line",
        a: applyTransform(transform, segment.a),
        b: applyTransform(transform, segment.b),
        name: segment.name,
      };
    case "bezier":
      return {
        kind: "bezier",
        a: applyTransform(transform, segment.a),
        c1: applyTransform(transform, segment.c1),
        c2: applyTransform(transform, segment.c2),
        b: applyTransform(transform, segment.b),
        name: segment.name,
      };
    case "arc": {
      // Дуга при повороте остаётся дугой: центр едет, углы поворачиваются.
      const angle = Math.atan2(transform.b, transform.a);
      return {
        kind: "arc",
        center: applyTransform(transform, segment.center),
        r: segment.r,
        from: segment.from + angle,
        to: segment.to + angle,
        name: segment.name,
      };
    }
  }
}

/** Куски одного ребра: «hem», «hem#2» и так далее. */
function edgesWithName(edges: PathEdge[], name: string): PathEdge[] {
  return edges.filter((edge) => edge.segment.name && baseEdgeName(edge.segment.name) === name);
}

/** Границы цепочки рёбер: начало, точки разреза, конец. */
function chainBounds(edges: PathEdge[]): Point[] {
  if (edges.length === 0) return [];
  const bounds: Point[] = [edges[0].start];
  for (const edge of edges) {
    bounds.push(edge.end);
  }
  return bounds;
}

/**
 * Делит цепочку рёбер на куски по границам.
 *
 * `cuts` — номера границ (в границах цепочки), по которым режем. Куски идут
 * в порядке цепочки.
 */
function splitChain(edges: PathEdge[], cuts: number[]): PathEdge[][] {
  const sorted = [...new Set(cuts)].sort((a, b) => a - b);
  const pieces: PathEdge[][] = [];
  let cursor = 0;
  for (const cut of sorted) {
    const bounded = Math.min(Math.max(cut, cursor), edges.length);
    pieces.push(edges.slice(cursor, bounded));
    cursor = bounded;
  }
  pieces.push(edges.slice(cursor));
  return pieces;
}

/** Середина куска — нужна, чтобы определить сторону от линии разреза. */
function pieceMidpoint(piece: PathEdge[]): Point | null {
  if (piece.length === 0) return null;
  const first = piece[0].start;
  const last = piece[piece.length - 1].end;
  return { x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 };
}

/** Знак векторного произведения: какая сторона от линии разреза. */
function sideOfSlash(slash: SlashLine, point: Point): number {
  const dx = slash.to.x - slash.from.x;
  const dy = slash.to.y - slash.from.y;
  const cross = dx * (point.y - slash.from.y) - dy * (point.x - slash.from.x);
  if (Math.abs(cross) < 1e-9) return 0;
  return cross > 0 ? 1 : -1;
}

/**
 * Клёш: разрезает деталь от низа к талии и раздвигает секции.
 *
 * @param piece  деталь с названными рёбрами «waist» (талия) и «hem» (низ);
 * @param slashes линии разреза: от талии к низу;
 * @param options.spreadMm  на сколько миллиметров разойтись нижним точкам.
 */
export function slashAndSpread(
  piece: PatternPiece,
  slashes: SlashLine[],
  options: { spreadMm: number }
): PatternPiece {
  if (slashes.length === 0) {
    throw new Error("Для клёша нужна хотя бы одна линия разреза.");
  }
  if (options.spreadMm <= 0) {
    throw new Error("Клёш без раздвижения секций ничего не меняет.");
  }

  const split = splitPathAtPoints(
    piece.outline,
    slashes.flatMap((slash) => [slash.from, slash.to])
  );
  const edges = toEdges(split.segments);

  const waistChain = edgesWithName(edges, WAIST_EDGE);
  const hemChain = edgesWithName(edges, HEM_EDGE);
  if (waistChain.length === 0 || hemChain.length === 0) {
    throw new Error("Для клёша нужны названные рёбра «waist» (талия) и «hem» (низ).");
  }

  const waistBounds = chainBounds(waistChain);
  const hemBounds = chainBounds(hemChain);

  // Каждая линия разреза соединяет границу талии с границей низа.
  const pairs = slashes.map((slash) => {
    const waistIndex = waistBounds.findIndex((point) => samePoint(point, slash.from));
    const hemIndex = hemBounds.findIndex((point) => samePoint(point, slash.to));
    if (waistIndex < 0 || hemIndex < 0) {
      throw new Error("Линия разреза должна идти от талии до низа детали.");
    }
    return { slash, waistIndex, hemIndex };
  });

  // Порядок секций — по низу, от начала цепочки низа к её концу.
  const sorted = [...pairs].sort((a, b) => a.hemIndex - b.hemIndex);
  const hemCuts = sorted.map((pair) => pair.hemIndex);
  const waistCuts = [...new Set(sorted.map((pair) => pair.waistIndex))].sort((a, b) => a - b);

  // Направление цепочки талии по секциям: талия и низ лежат по разные стороны
  // контура, поэтому их цепочки идут навстречу друг другу. Если резов больше
  // одного, это видно по номерам границ; если один — определяем стороной от
  // линии разреза.
  let waistReversed = true;
  if (sorted.length > 1) {
    waistReversed = sorted[1].waistIndex < sorted[0].waistIndex;
  } else {
    const hemPiece = splitChain(hemChain, hemCuts)[0];
    const midpoint = pieceMidpoint(hemPiece);
    const slash = sorted[0].slash;
    const waistPieceForward = splitChain(waistChain, waistCuts)[0];
    const candidate = pieceMidpoint(waistPieceForward);
    if (midpoint && candidate) {
      waistReversed = sideOfSlash(slash, candidate) !== sideOfSlash(slash, midpoint);
    }
  }

  // Угол поворота секции: раскрытия между соседними кусками низа в сумме
  // должны дать заданную ширину. Раскрытие у линии реза пропорционально
  // длине этой линии (хорда при повороте вокруг шарнира).
  const totalReach = sorted.reduce(
    (sum, pair) => sum + distance(pair.slash.from, pair.slash.to),
    0
  );
  const ratio = options.spreadMm / (2 * totalReach);
  if (ratio > 1) {
    throw new Error("Слишком большой клёш: секции не разойдутся на такую ширину.");
  }
  const angle = 2 * Math.asin(ratio);

  // Цепочка поворотов: секция поворачивается вокруг верхней точки своего
  // левого реза, уже повёрнутого предыдущей секцией.
  const transforms: Transform[] = [identityTransform()];
  for (let index = 1; index <= sorted.length; index += 1) {
    const previous = transforms[index - 1];
    const pivot = applyTransform(previous, sorted[index - 1].slash.from);
    transforms.push(rotateAfter(previous, pivot, angle));
  }

  // Куски талии и низа по секциям.
  const hemParts = splitChain(hemChain, hemCuts);
  const waistParts = splitChain(waistChain, waistCuts);

  // Положение цепочек в обходе контура.
  const waistChainIndex = edges.indexOf(waistChain[0]);
  const hemChainIndex = edges.indexOf(hemChain[0]);
  const arcAfterWaist = sliceEdges(edges, waistChainIndex + waistChain.length, hemChainIndex);
  const arcAfterHem = sliceEdges(edges, hemChainIndex + hemChain.length, waistChainIndex);

  // Какому куску талии соответствует секция: по границам резов. Порядок
  // кусков талии по секциям противоположен порядку низа (они лежат по разные
  // стороны контура), поэтому при обратном направлении куски идут задом наперёд.
  const panelOfWaistPart = (part: number): number =>
    waistReversed ? waistParts.length - 1 - part : part;

  const transformOf = (panel: number): Transform =>
    transforms[Math.min(panel, transforms.length - 1)];

  const outline: Segment[] = [];

  const emitWaist = (): void => {
    for (let index = 0; index < waistParts.length; index += 1) {
      const transform = transformOf(panelOfWaistPart(index));
      for (const edge of waistParts[index]) {
        outline.push(transformSegment(edge.segment, transform));
      }
    }
  };

  const emitHem = (): void => {
    for (let index = 0; index < hemParts.length; index += 1) {
      const transform = transformOf(index);
      const part = hemParts[index].map((edge) => transformSegment(edge.segment, transform));
      for (const segment of part) {
        outline.push(segment);
      }
      const next = hemParts[index + 1];
      if (!next) break;
      const nextPart = next.map((edge) => transformSegment(edge.segment, transformOf(index + 1)));
      const from = lastPoint(part);
      const to = firstPoint(nextPart);
      if (!from || !to) continue;
      // Плавная перемычка: низ должен получиться одной линией, а не ломаной.
      outline.push({
        kind: "bezier",
        a: from,
        c1: bridgeControl(from, to, part, nextPart),
        c2: to,
        b: to,
        name: HEM_EDGE,
      });
    }
  };

  const emitArc = (arc: PathEdge[], panel: number): void => {
    const transform = transformOf(panel);
    for (const edge of arc) {
      outline.push(transformSegment(edge.segment, transform));
    }
  };

  if (waistChainIndex < hemChainIndex) {
    emitWaist();
    emitArc(arcAfterWaist, panelOfWaistPart(waistParts.length - 1));
    emitHem();
    emitArc(arcAfterHem, hemParts.length - 1);
  } else {
    emitHem();
    emitArc(arcAfterHem, hemParts.length - 1);
    emitWaist();
    emitArc(arcAfterWaist, panelOfWaistPart(waistParts.length - 1));
  }

  return {
    ...piece,
    outline,
    slashLines: slashes.map((slash) => ({ from: slash.from, to: slash.to })),
  };
}

function firstPoint(segments: Segment[]): Point | null {
  const segment = segments[0];
  if (!segment) return null;
  if (segment.kind === "arc") {
    return {
      x: segment.center.x + segment.r * Math.cos(segment.from),
      y: segment.center.y + segment.r * Math.sin(segment.from),
    };
  }
  return segment.a;
}

function lastPoint(segments: Segment[]): Point | null {
  const segment = segments[segments.length - 1];
  if (!segment) return null;
  if (segment.kind === "arc") {
    return {
      x: segment.center.x + segment.r * Math.cos(segment.to),
      y: segment.center.y + segment.r * Math.sin(segment.to),
    };
  }
  return segment.b;
}

/**
 * Контрольная точка плавной перемычки низа.
 *
 * Чтобы низ получался плавным, перемычка должна продолжать направление низа
 * с обеих сторон: контрольная точка — пересечение продолжений двух низинных
 * рёбер. Если они параллельны, берём середину.
 */
function bridgeControl(from: Point, to: Point, previous: Segment[], next: Segment[]): Point {
  const previousDirection = directionAt(previous, "end");
  const nextDirection = directionAt(next, "start");
  if (!previousDirection || !nextDirection) {
    return { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  }
  const intersection = intersectRays(from, previousDirection, to, nextDirection);
  if (!intersection) {
    return { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  }
  return intersection;
}

/** Направление ребра в начале или в конце цепочки. */
function directionAt(segments: Segment[], where: "start" | "end"): Point | null {
  const segment = where === "start" ? segments[0] : segments[segments.length - 1];
  if (!segment) return null;
  if (segment.kind === "line") {
    const dx = segment.b.x - segment.a.x;
    const dy = segment.b.y - segment.a.y;
    const length = Math.hypot(dx, dy);
    if (length === 0) return null;
    const sign = where === "start" ? 1 : -1;
    return { x: (sign * dx) / length, y: (sign * dy) / length };
  }
  if (segment.kind === "arc") {
    const angle = where === "start" ? segment.from : segment.to;
    const tangent = { x: -Math.sin(angle), y: Math.cos(angle) };
    return segment.to < segment.from ? { x: -tangent.x, y: -tangent.y } : tangent;
  }
  const control = where === "start" ? segment.c1 : segment.c2;
  const anchor = where === "start" ? segment.a : segment.b;
  const dx = control.x - anchor.x;
  const dy = control.y - anchor.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return null;
  const sign = where === "start" ? 1 : -1;
  return { x: (sign * dx) / length, y: (sign * dy) / length };
}

/** Пересечение двух лучей; `null`, если они параллельны. */
function intersectRays(
  originA: Point,
  directionA: Point,
  originB: Point,
  directionB: Point
): Point | null {
  const denominator = directionA.x * directionB.y - directionA.y * directionB.x;
  if (Math.abs(denominator) < 1e-9) return null;
  const dx = originB.x - originA.x;
  const dy = originB.y - originA.y;
  const t = (dx * directionB.y - dy * directionB.x) / denominator;
  return { x: originA.x + directionA.x * t, y: originA.y + directionA.y * t };
}
