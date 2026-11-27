import {
  arcIsCCW,
  arcSweep,
  pathSignedArea,
  segmentEnd,
  segmentTangentAt,
  type Point,
  type Segment,
} from "./path";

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

export type OffsetOptions = {
  /**
   * Предел митрового соединения во сколько раз больше припуска.
   *
   * На остром углу митер даёт очень длинный «нос». Если он длиннее предела,
   * угол срезается (bevel) — так делает любой нормальный инструмент.
   */
  miterLimit?: number;
};

/** Единичный вектор влево от направления (ось Y вверх). */
function leftNormal(direction: Point): Point {
  return { x: -direction.y, y: direction.x };
}

/** Единичный вектор вправо от направления. */
function rightNormal(direction: Point): Point {
  return { x: direction.y, y: -direction.x };
}

/** Векторное произведение: знак показывает поворот. */
function cross(a: Point, b: Point): number {
  return a.x * b.y - a.y * b.x;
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
        throw new Error("Припуск больше радиуса дуги: контур схлопывается, построение невозможно.");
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

/** Пересечение двух прямых; null, если они параллельны. */
function intersectLines(a1: Point, d1: Point, a2: Point, d2: Point): Point | null {
  const denom = cross(d1, d2);
  if (Math.abs(denom) < 1e-9) return null;
  const t = cross({ x: a2.x - a1.x, y: a2.y - a1.y }, d2) / denom;
  return { x: a1.x + d1.x * t, y: a1.y + d1.y * t };
}

/** Ближайшее к `near` пересечение прямой и окружности. */
function intersectLineCircle(
  a: Point,
  d: Point,
  center: Point,
  r: number,
  near: Point
): Point | null {
  const fx = a.x - center.x;
  const fy = a.y - center.y;
  const b = 2 * (fx * d.x + fy * d.y);
  const c = fx * fx + fy * fy - r * r;
  const disc = b * b - 4 * c;
  if (disc < 0) return null;
  const root = Math.sqrt(disc);
  const t1 = (-b + root) / 2;
  const t2 = (-b - root) / 2;
  const p1 = { x: a.x + d.x * t1, y: a.y + d.y * t1 };
  const p2 = { x: a.x + d.x * t2, y: a.y + d.y * t2 };
  const d1 = Math.hypot(p1.x - near.x, p1.y - near.y);
  const d2 = Math.hypot(p2.x - near.x, p2.y - near.y);
  return d1 <= d2 ? p1 : p2;
}

/** Пересечение двух окружностей. */
function intersectCircles(
  c1: Point,
  r1: number,
  c2: Point,
  r2: number
): { a: Point; b: Point } | null {
  const dx = c2.x - c1.x;
  const dy = c2.y - c1.y;
  const dist = Math.hypot(dx, dy);
  if (dist === 0) return null;
  if (dist > r1 + r2 || dist < Math.abs(r1 - r2)) return null;
  const a = (r1 * r1 - r2 * r2 + dist * dist) / (2 * dist);
  const h2 = Math.max(0, r1 * r1 - a * a);
  const h = Math.sqrt(h2);
  const mx = c1.x + (a * dx) / dist;
  const my = c1.y + (a * dy) / dist;
  const rx = (-dy * h) / dist;
  const ry = (dx * h) / dist;
  return {
    a: { x: mx + rx, y: my + ry },
    b: { x: mx - rx, y: my - ry },
  };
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

  const area = pathSignedArea(segments);
  if (Math.abs(area) < 1e-9) {
    throw new Error("Контур имеет нулевую площадь: сместить припуск нечем.");
  }
  const interiorOnLeft = area > 0;

  const primitives: OffsetPrimitive[] = [];
  for (const segment of segments) {
    if (segment.kind === "bezier") {
      // Кривые Безье в припусках не используются: рецепты строятся на прямых и
      // дугах. Если кривая всё же встретилась — приблизим её ломаной.
      const steps = 12;
      for (let i = 0; i < steps; i += 1) {
        const a = bezierPointAt(segment, i / steps);
        const b = bezierPointAt(segment, (i + 1) / steps);
        const direction = { x: b.x - a.x, y: b.y - a.y };
        const len = Math.hypot(direction.x, direction.y) || 1;
        const normal = interiorOnLeft
          ? rightNormal({ x: direction.x / len, y: direction.y / len })
          : leftNormal({ x: direction.x / len, y: direction.y / len });
        primitives.push({
          kind: "line",
          a: { x: a.x + normal.x * distance, y: a.y + normal.y * distance },
          b: { x: b.x + normal.x * distance, y: b.y + normal.y * distance },
        });
      }
      continue;
    }
    primitives.push(offsetSegment(segment, distance, interiorOnLeft));
  }

  const miterLimit = options.miterLimit ?? 4;
  const count = primitives.length;

  // Стыки считаются раньше, чем собирается контур: пересечение на стыке
  // подрезает концы двух смещённых отрезков, и если один из них — первый в
  // списке, его правку иначе потеряем.
  type Joint = { kind: "point"; point: Point } | { kind: "bevel" };
  const joints: Joint[] = [];

  for (let i = 0; i < count; i += 1) {
    const current = primitives[i];
    const next = primitives[(i + 1) % count];
    const corner = segmentEnd(segments[i]);
    const t1 = segmentTangentAt(segments[i], 1);
    const t2 = segmentTangentAt(segments[(i + 1) % segments.length], 0);
    const turn = cross(t1, t2);

    // Совпадающие направления — гладкий стык, соединение не нужно.
    if (Math.abs(turn) < 1e-9) {
      joints.push({ kind: "bevel" });
      continue;
    }

    const endPoint = primitivePointAt(current, 1);
    const startPoint = primitivePointAt(next, 0);
    const joint =
      turn < 0
        ? joinConcave(current, next, endPoint, startPoint)
        : joinConvex(current, next, corner, miterLimit);

    if (joint.kind === "point") {
      if (current.kind === "line") current.b = joint.point;
      if (next.kind === "line") next.a = joint.point;
      joints.push(joint);
    } else {
      joints.push({ kind: "bevel" });
    }
  }

  const result: Segment[] = [];
  for (let i = 0; i < count; i += 1) {
    const current = primitives[i];
    const next = primitives[(i + 1) % count];
    result.push(primitiveToSegment(current));

    const joint = joints[i];
    if (joint.kind === "bevel") {
      // Срезанный угол: короткая прямая между концами смещённых кривых.
      const endPoint = primitivePointAt(current, 1);
      const startPoint = primitivePointAt(next, 0);
      if (Math.hypot(endPoint.x - startPoint.x, endPoint.y - startPoint.y) > 1e-6) {
        result.push({ kind: "line", a: endPoint, b: startPoint });
      }
    }
  }

  return result;
}

/** Соединение на вогнутом угле. */
function joinConcave(
  current: OffsetPrimitive,
  next: OffsetPrimitive,
  endPoint: Point,
  startPoint: Point
): { kind: "point"; point: Point } | { kind: "bevel" } {
  if (current.kind === "line" && next.kind === "line") {
    const d1 = { x: current.b.x - current.a.x, y: current.b.y - current.a.y };
    const d2 = { x: next.b.x - next.a.x, y: next.b.y - next.a.y };
    const point = intersectLines(current.a, d1, next.a, d2);
    if (point) return { kind: "point", point };
  }
  void endPoint;
  void startPoint;
  return { kind: "bevel" };
}

/** Соединение на выпуклом угле. */
function joinConvex(
  current: OffsetPrimitive,
  next: OffsetPrimitive,
  corner: Point,
  miterLimit: number
): { kind: "point"; point: Point } | { kind: "bevel" } {
  if (current.kind === "line" && next.kind === "line") {
    const d1 = { x: current.b.x - current.a.x, y: current.b.y - current.a.y };
    const d2 = { x: next.b.x - next.a.x, y: next.b.y - next.a.y };
    const point = intersectLines(current.a, d1, next.a, d2);
    if (point) {
      const miter = Math.hypot(point.x - corner.x, point.y - corner.y);
      const leg = Math.hypot(d1.x, d1.y) || 1;
      // Слишком длинный митер срезаем, чтобы не было «носа».
      if (miter <= miterLimit * leg + 1e-6) return { kind: "point", point };
    }
    return { kind: "bevel" };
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

/** Примитив в сегмент. */
function primitiveToSegment(primitive: OffsetPrimitive): Segment {
  if (primitive.kind === "line") {
    return { kind: "line", a: primitive.a, b: primitive.b };
  }
  return {
    kind: "arc",
    center: primitive.center,
    r: primitive.r,
    from: primitive.from,
    to: primitive.to,
  };
}
