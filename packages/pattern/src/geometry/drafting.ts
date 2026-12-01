import type { Point } from "./path";

/**
 * Точка — из ядра.
 *
 * Реэкспорт нужен чертежам рецептов: они строят точки своими руками и не
 * должны знать, в каком модуле лежит базовый тип координат.
 */
export type { Point };

/**
 * Примитивы построения: прямые, окружности, повороты.
 *
 * Это «чертёжные» операции, из которых собираются книжные постройки (основа
 * лифа, клинья и т.д.). Отличаются от геометрии контура (`path.ts`): здесь
 * считаются опорные точки и прямые, а не длины уже готовых рёбер.
 *
 * Модуль существует, чтобы у построений был один источник истины: пересечения
 * прямых и окружностей нужны и припускам (`offset.ts`), и чертежам рецептов,
 * и проверкам. Копия одной и той же формулы в трёх местах — это три места,
 * где она может разойтись.
 */

/** Векторное произведение: знак показывает поворот. */
export function cross(a: Point, b: Point): number {
  return a.x * b.y - a.y * b.x;
}

/** Расстояние между точками. */
export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Единичный вектор от `from` к `to`; нулевой, если точки совпали. */
export function unitDirection(from: Point, to: Point): Point {
  const length = distance(from, to);
  if (length === 0) return { x: 0, y: 0 };
  return { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
}

/** Точка на расстоянии `dist` от `from` в направлении `direction`. */
export function pointAt(from: Point, direction: Point, dist: number): Point {
  const unit = unitDirection(from, { x: from.x + direction.x, y: from.y + direction.y });
  return { x: from.x + unit.x * dist, y: from.y + unit.y * dist };
}

/** Точка в заданном направлении и на заданном расстоянии (полярные координаты). */
export function polarPoint(origin: Point, angleRad: number, dist: number): Point {
  return {
    x: origin.x + Math.cos(angleRad) * dist,
    y: origin.y + Math.sin(angleRad) * dist,
  };
}

/** Нормаль к направлению, повёрнутая на 90° против часовой стрелки. */
export function leftNormal(direction: Point): Point {
  return { x: -direction.y, y: direction.x };
}

/** Нормаль к направлению, повёрнутая на 90° по часовой стрелке. */
export function rightNormal(direction: Point): Point {
  return { x: direction.y, y: -direction.x };
}

/** Точка на отрезке на расстоянии `dist` от `a` в сторону `b`. */
export function alongSegment(a: Point, b: Point, dist: number): Point {
  const unit = unitDirection(a, b);
  return { x: a.x + unit.x * dist, y: a.y + unit.y * dist };
}

/** Середина отрезка. */
export function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/**
 * Основание перпендикуляра из точки `p` на прямую `a` + направление `d`.
 *
 * Это «середина перпендикуляра» из книжных чертежей: точка, куда опускается
 * перпендикуляр из точки на прямую.
 */
export function footOnLine(p: Point, a: Point, d: Point): Point {
  const unit = unitDirection(a, { x: a.x + d.x, y: a.y + d.y });
  const t = (p.x - a.x) * unit.x + (p.y - a.y) * unit.y;
  return { x: a.x + unit.x * t, y: a.y + unit.y * t };
}

/**
 * Пересечение двух прямых; `null`, если они параллельны.
 *
 * Направления задаются векторами: длины не важны, важно только направление.
 */
export function intersectLines(a1: Point, d1: Point, a2: Point, d2: Point): Point | null {
  const denom = cross(d1, d2);
  if (Math.abs(denom) < 1e-9) return null;
  const t = cross({ x: a2.x - a1.x, y: a2.y - a1.y }, d2) / denom;
  return { x: a1.x + d1.x * t, y: a1.y + d1.y * t };
}

/**
 * Пересечение прямой и окружности.
 *
 * `near` — точка, рядом с которой искомое пересечение: если корней два,
 * берётся ближайшее к ней. Это «какое именно пересечение имеется в виду»
 * в книжных чертежах: одно и то же пересечение бывает нужным с разных сторон.
 */
export function intersectLineCircle(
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

/** Пересечение двух окружностей: до двух точек. */
export function intersectCircles(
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

/**
 * Точка на луче из `from` в направлении `to`, на расстоянии `dist` от `from`.
 *
 * Отдельная функция, потому что в чертежах «отложить N миллиметров по
 * направлению к такой-то точке» — саячая операция, и её легко перепутать с
 * отрезком.
 */
export function fromPointToward(from: Point, to: Point, dist: number): Point {
  const unit = unitDirection(from, to);
  return { x: from.x + unit.x * dist, y: from.y + unit.y * dist };
}
