import type { Point, Segment } from "./contracts";

/**
 * Точная длина сегмента контура.
 *
 * Длина кубической кривой Безье считается численным интегрированием по формуле
 * Гаусса-Лёжандра на 16 точках: погрешность порядка 1e-12 мм на кубическом
 * сегменте. Для сравнения: допуск контролёра на равенство сторон шва — 2 мм.
 *
 * Почему длина живёт в `core`, а не в пакете `pattern`: правило шва живёт в
 * `core` (`supplier/seam-graph.ts`), а `core` не импортирует `pattern`. Две
 * реализации одной длины разъехались бы: контролёр считал бы кривую по
 * хордам, а геометрия — по дуге, и расхождение сторон шва получалось бы из
 * ничего.
 */

/**
 * Узлы и веса Гаусса-Лёжандра для 16 точек на отрезке [−1, 1].
 */
const GL16_NODES = [
  -0.98940093499165, -0.94457502307323, -0.86563120238783, -0.755404408355, -0.61787624440264,
  -0.45801677765723, -0.28160355077926, -0.09501250983764, 0.09501250983764, 0.28160355077926,
  0.45801677765723, 0.61787624440264, 0.755404408355, 0.86563120238783, 0.94457502307323,
  0.98940093499165,
];

const GL16_WEIGHTS = [
  0.027152459411754, 0.062253523938648, 0.095158511682493, 0.124628971255534, 0.149595988816577,
  0.169156519395003, 0.182603415044924, 0.189450610455069, 0.189450610455069, 0.182603415044924,
  0.169156519395003, 0.149595988816577, 0.124628971255534, 0.095158511682493, 0.062253523938648,
  0.027152459411754,
];

/** Скорость кубической кривой Безье в параметре `t`. */
function bezierSpeed(segment: Extract<Segment, { kind: "bezier" }>, t: number): number {
  const u = 1 - t;
  const dx =
    3 * u * u * (segment.c1.x - segment.a.x) +
    6 * u * t * (segment.c2.x - segment.c1.x) +
    3 * t * t * (segment.b.x - segment.c2.x);
  const dy =
    3 * u * u * (segment.c1.y - segment.a.y) +
    6 * u * t * (segment.c2.y - segment.c1.y) +
    3 * t * t * (segment.b.y - segment.c2.y);
  return Math.hypot(dx, dy);
}

/**
 * Развёртка угла дуги со знаком.
 *
 * Положительное значение — дуга против часовой стрелки, отрицательное — по
 * часовой. Полный круг задаётся как `to = from`, тогда развёртка равна 2π.
 */
export function arcSweep(segment: Extract<Segment, { kind: "arc" }>): number {
  const sweep = segment.to - segment.from;
  if (sweep === 0) return Math.PI * 2;
  return sweep;
}

/** Длина сегмента, миллиметры. */
export function segmentLength(segment: Segment): number {
  switch (segment.kind) {
    case "line":
      return Math.hypot(segment.b.x - segment.a.x, segment.b.y - segment.a.y);
    case "arc":
      return segment.r * Math.abs(arcSweep(segment));
    case "bezier": {
      let sum = 0;
      for (let i = 0; i < GL16_NODES.length; i += 1) {
        const node = GL16_NODES[i];
        const t = (node + 1) / 2;
        const weight = GL16_WEIGHTS[i] / 2;
        sum += weight * bezierSpeed(segment, t);
      }
      return sum;
    }
  }
}

/** Длина контура, миллиметры. */
export function pathLength(segments: readonly Segment[]): number {
  let sum = 0;
  for (const segment of segments) sum += segmentLength(segment);
  return sum;
}

/** Расстояние между точками. */
export function pointDistance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}
