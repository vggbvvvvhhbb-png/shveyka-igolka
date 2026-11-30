import { arcIsCCW, arcSweep, pathSignedArea, type Point, type Segment } from "./path";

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
  // Направление приводим к единичному: уравнение прямой и окружности тогда
  // решается как t² + 2(f·d)t + (f·f − r²) = 0, и старший коэффициент равен
  // единице. Без этого корни считаются неверно и стык припуска уезжает.
  const length = Math.hypot(d.x, d.y);
  if (length < 1e-12) return null;
  const direction = { x: d.x / length, y: d.y / length };
  const fx = a.x - center.x;
  const fy = a.y - center.y;
  const b = 2 * (fx * direction.x + fy * direction.y);
  const c = fx * fx + fy * fy - r * r;
  const disc = b * b - 4 * c;
  if (disc < 0) return null;
  const root = Math.sqrt(disc);
  const t1 = (-b + root) / 2;
  const t2 = (-b - root) / 2;
  const p1 = { x: a.x + direction.x * t1, y: a.y + direction.y * t1 };
  const p2 = { x: a.x + direction.x * t2, y: a.y + direction.y * t2 };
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

  return buildOffset(segments, distances, area > 0, options.miterLimit ?? 4);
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

  type Joint = { kind: "point"; point: Point } | { kind: "bevel" };
  const joints: Joint[] = [];

  for (let i = 0; i < count; i += 1) {
    const current = primitives[i];
    const next = primitives[(i + 1) % count];
    const corner = primitivePointAt(current, 1);
    const t1 = primitiveTangentAt(current, 1);
    const t2 = primitiveTangentAt(next, 0);
    const turn = cross(t1, t2);

    // Совпадающие направления — гладкий стык, соединение не нужно.
    if (Math.abs(turn) < 1e-9) {
      joints.push({ kind: "bevel" });
      continue;
    }

    const joint =
      turn < 0
        ? joinConcave(current, next)
        : joinConvex(
            current,
            next,
            corner,
            miterLimit,
            primitiveDistances[i],
            primitiveDistances[(i + 1) % count]
          );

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
    result.push(primitiveToSegment(current, primitiveNames[i]));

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
  next: OffsetPrimitive
): { kind: "point"; point: Point } | { kind: "bevel" } {
  if (current.kind === "line" && next.kind === "line") {
    const d1 = { x: current.b.x - current.a.x, y: current.b.y - current.a.y };
    const d2 = { x: next.b.x - next.a.x, y: next.b.y - next.a.y };
    const point = intersectLines(current.a, d1, next.a, d2);
    if (point) return { kind: "point", point };
  }
  return { kind: "bevel" };
}

/**
 * Соединение на выпуклом угле.
 *
 * `distanceCurrent` и `distanceNext` — припуски двух рёбер: длина митера
 * зависит от них, поэтому предел митера считается по припуску, а не по длине
 * ребра.
 */
function joinConvex(
  current: OffsetPrimitive,
  next: OffsetPrimitive,
  corner: Point,
  miterLimit: number,
  distanceCurrent: number,
  distanceNext: number
): { kind: "point"; point: Point } | { kind: "bevel" } {
  if (current.kind === "line" && next.kind === "line") {
    const d1 = { x: current.b.x - current.a.x, y: current.b.y - current.a.y };
    const d2 = { x: next.b.x - next.a.x, y: next.b.y - next.a.y };
    const point = intersectLines(current.a, d1, next.a, d2);
    if (point) {
      const miter = Math.hypot(point.x - corner.x, point.y - corner.y);
      // Предел митера — во сколько раз припуск. Длина митера зависит от
      // припусков, а не от длины ребра: иначе на длинном ребре «нос» проходит
      // любой предел и линия припуска уезжает за деталь.
      const limit = miterLimit * Math.max(distanceCurrent, distanceNext);
      if (miter <= limit + 1e-6) return { kind: "point", point };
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
