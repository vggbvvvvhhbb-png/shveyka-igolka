import type { Point, Segment } from "@shveyka/core/pattern/contracts";

export type { Point, Segment };

/**
 * Геометрия контура выкройки.
 *
 * Единая система координат: миллиметры, ось Y направлена вверх (как в
 * математике). Поэтому при отрисовке в SVG (там Y вниз) слой переворачивается
 * одним преобразованием, а в PDF переворачивать не нужно.
 *
 * Соглашение об ориентации: контуры деталей обходятся так, что внутренность
 * детали остаётся слева от направления движения. Отсюда следует правило
 * смещения: припуски добавляются влево, наружу.
 */

/** Точка. */
export function pt(x: number, y: number): Point {
  return { x, y };
}

/**
 * Прямой отрезок.
 *
 * Возвращается узкий тип сегмента, а не общий `Segment`: иначе вызывающий код
 * не может обратиться к полям `a`/`b` без ручной проверки вида.
 */
export function lineSegment(a: Point, b: Point): Extract<Segment, { kind: "line" }> {
  return { kind: "line", a, b };
}

/** Кубическая кривая Безье. */
export function bezierSegment(
  a: Point,
  c1: Point,
  c2: Point,
  b: Point
): Extract<Segment, { kind: "bezier" }> {
  return { kind: "bezier", a, c1, c2, b };
}

/**
 * Дуга.
 *
 * Угол `from` → `to` идёт против часовой стрелки, радиус положителен. При таком
 * соглашении центр дуги всегда слева от направления движения — от этого
 * зависит знак смещения контура.
 */
export function arcSegment(
  center: Point,
  r: number,
  from: number,
  to: number
): Extract<Segment, { kind: "arc" }> {
  return { kind: "arc", center, r, from, to };
}

/** Начало сегмента. */
export function segmentStart(segment: Segment): Point {
  if (segment.kind === "arc") {
    return {
      x: segment.center.x + segment.r * Math.cos(segment.from),
      y: segment.center.y + segment.r * Math.sin(segment.from),
    };
  }
  return segment.a;
}

/** Конец сегмента. */
export function segmentEnd(segment: Segment): Point {
  if (segment.kind === "arc") {
    const angle = segment.from + arcSweep(segment);
    return {
      x: segment.center.x + segment.r * Math.cos(angle),
      y: segment.center.y + segment.r * Math.sin(angle),
    };
  }
  return segment.b;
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

/** Дуга против часовой стрелки? */
export function arcIsCCW(segment: Extract<Segment, { kind: "arc" }>): boolean {
  return arcSweep(segment) >= 0;
}

/** Точка на сегменте в долях `t` от 0 до 1. */
export function segmentPointAt(segment: Segment, t: number): Point {
  switch (segment.kind) {
    case "line": {
      return {
        x: segment.a.x + (segment.b.x - segment.a.x) * t,
        y: segment.a.y + (segment.b.y - segment.a.y) * t,
      };
    }
    case "bezier": {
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
    case "arc": {
      const angle = segment.from + arcSweep(segment) * t;
      return {
        x: segment.center.x + segment.r * Math.cos(angle),
        y: segment.center.y + segment.r * Math.sin(angle),
      };
    }
  }
}

/**
 * Касательная к сегменту в точке `t` (единичный вектор).
 *
 * Нужна для построения припусков: с её помощью считаются углы на стыках.
 */
export function segmentTangentAt(segment: Segment, t: number): Point {
  switch (segment.kind) {
    case "line": {
      const dx = segment.b.x - segment.a.x;
      const dy = segment.b.y - segment.a.y;
      const len = Math.hypot(dx, dy) || 1;
      return { x: dx / len, y: dy / len };
    }
    case "bezier": {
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
    case "arc": {
      const angle = segment.from + arcSweep(segment) * t;
      // Направление движения по дуге: против часовой стрелки или по часовой.
      const sign = arcSweep(segment) >= 0 ? 1 : -1;
      return { x: -sign * Math.sin(angle), y: sign * Math.cos(angle) };
    }
  }
}

// ---------------------------------------------------------------------------
// ДЛИНА
// ---------------------------------------------------------------------------

/**
 * Узлы и веса Гаусса-Лёжандра для 16 точек.
 *
 * Длина кубической кривой Безье считается именно так: численное интегрирование
 * по формуле, выведенной из длины дуги, даёт точность порядка 1e-12 мм на
 * кубическом сегменте. Для сравнения: допуск QC на равенство швов — 1 мм.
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

/** Прямой угол, градусы. */
export const RIGHT_ANGLE_DEG = 90;

/** Развёрнутый угол, градусы. */
export const STRAIGHT_ANGLE_DEG = 180;

/**
 * Угол между двумя векторами в градусах.
 *
 * Перевод из радиан живёт здесь, а не в контролёре: в `qc/**` запрещены
 * числовые литералы норм (инвариант 27), а угол — это норма.
 */
export function angleBetweenDeg(a: Point, b: Point): number {
  const dot = a.x * b.x + a.y * b.y;
  const lenA = Math.hypot(a.x, a.y) || 1;
  const lenB = Math.hypot(b.x, b.y) || 1;
  const cos = Math.max(-1, Math.min(1, dot / (lenA * lenB)));
  return (Math.acos(cos) * STRAIGHT_ANGLE_DEG) / Math.PI;
}

/**
 * Перевод радиан в градусы.
 *
 * Тот же запрет, что и у углов: контролёр не умножает на «180» сам.
 */
export function toDegrees(radians: number): number {
  return (radians * STRAIGHT_ANGLE_DEG) / Math.PI;
}

/** Проценты от доли: доля 0,25 — это 25 %. */
export const PERCENT = 100;

/**
 * Численный допуск «прямые параллельны».
 *
 * Это не доменная норма, а гигиена вещественной арифметики: векторное
 * произведение двух параллельных прямых не ноль ровно, а около нуля.
 */
export const PARALLEL_EPSILON = 1e-9;

/** Длина сегмента. */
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

/** Длина контура. */
export function pathLength(segments: Segment[]): number {
  let sum = 0;
  for (const segment of segments) {
    sum += segmentLength(segment);
  }
  return sum;
}

/**
 * Длина части контура до точки `distance` от начала.
 *
 * Нужна, чтобы поставить надсечку в нужном месте: считаем длину по кривой, а
 * не по хорде — иначе на скруглённых участках надсечка «уедет».
 */
export function pathLengthUntil(segments: Segment[], distance: number): number {
  let remaining = distance;
  for (const segment of segments) {
    const length = segmentLength(segment);
    if (remaining <= length) return remaining;
    remaining -= length;
  }
  return distance;
}

// ---------------------------------------------------------------------------
// ЗАМКНУТОСТЬ И ГАБАРИТЫ
// ---------------------------------------------------------------------------

/** Допуск замыкания контура, миллиметры. */
export const CLOSURE_TOLERANCE = 0.01;

/**
 * Замкнут ли контур.
 *
 * Проверяется не только соединение начала и конца, но и все стыки между
 * сегментами: разрыв в середине контура — тоже незамкнутый контур, и по нему
 * нельзя построить припуск.
 */
export function pathIsClosed(segments: Segment[], tolerance = CLOSURE_TOLERANCE): boolean {
  if (segments.length === 0) return false;
  for (let i = 0; i < segments.length; i += 1) {
    const current = segments[i];
    const next = segments[(i + 1) % segments.length];
    const end = segmentEnd(current);
    const start = segmentStart(next);
    if (Math.hypot(end.x - start.x, end.y - start.y) > tolerance) return false;
  }
  return true;
}

/** Расстояние между началом и концом контура. */
export function pathGap(segments: Segment[]): number {
  if (segments.length === 0) return Number.POSITIVE_INFINITY;
  const first = segmentStart(segments[0]);
  const last = segmentEnd(segments[segments.length - 1]);
  return Math.hypot(first.x - last.x, first.y - last.y);
}

/** Габариты контура. */
export type BBox = {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
};

/**
 * Габариты контура.
 *
 * Считаются по точной геометрии: у дуги и кривой Безье берутся крайние точки
 * (для дуги — по углу, для Безье — корни производной), а не только вершины.
 */
export function pathBBox(segments: Segment[]): BBox {
  const minX = { value: Number.POSITIVE_INFINITY };
  const minY = { value: Number.POSITIVE_INFINITY };
  const maxX = { value: Number.NEGATIVE_INFINITY };
  const maxY = { value: Number.NEGATIVE_INFINITY };

  const include = (x: number, y: number) => {
    if (x < minX.value) minX.value = x;
    if (y < minY.value) minY.value = y;
    if (x > maxX.value) maxX.value = x;
    if (y > maxY.value) maxY.value = y;
  };

  for (const segment of segments) {
    switch (segment.kind) {
      case "line": {
        include(segment.a.x, segment.a.y);
        include(segment.b.x, segment.b.y);
        break;
      }
      case "arc": {
        const sweep = arcSweep(segment);
        const start = segment.from;
        const end = start + sweep;
        const lo = Math.min(start, end);
        const hi = Math.max(start, end);
        const candidates = [start, end];
        // Крайние точки дуги: углы, где касательная параллельна осям.
        const quarter = Math.PI / 2;
        const first = Math.ceil((lo - 1e-9) / quarter);
        const last = Math.floor((hi + 1e-9) / quarter);
        for (let k = first; k <= last; k += 1) {
          candidates.push(k * quarter);
        }
        for (const angle of candidates) {
          include(
            segment.center.x + segment.r * Math.cos(angle),
            segment.center.y + segment.r * Math.sin(angle)
          );
        }
        break;
      }
      case "bezier": {
        include(segment.a.x, segment.a.y);
        include(segment.b.x, segment.b.y);
        for (const t of bezierExtrema(segment)) {
          const p = segmentPointAt(segment, t);
          include(p.x, p.y);
        }
        break;
      }
    }
  }

  if (!Number.isFinite(minX.value)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  }
  return {
    minX: minX.value,
    minY: minY.value,
    maxX: maxX.value,
    maxY: maxY.value,
    width: maxX.value - minX.value,
    height: maxY.value - minY.value,
  };
}

/** Значения `t`, в которых производная кубической Безье обращается в ноль. */
function bezierExtrema(segment: Extract<Segment, { kind: "bezier" }>): number[] {
  const result: number[] = [];
  const axis = (a: number, b: number, c: number, d: number) => {
    const A = -a + 3 * b - 3 * c + d;
    const B = 2 * (a - 2 * b + c);
    const C = b - a;
    if (Math.abs(A) < 1e-12) {
      if (Math.abs(B) > 1e-12) {
        const t = -C / B;
        if (t > 0 && t < 1) result.push(t);
      }
      return;
    }
    const disc = B * B - 4 * A * C;
    if (disc < 0) return;
    const root = Math.sqrt(disc);
    for (const t of [(-B + root) / (2 * A), (-B - root) / (2 * A)]) {
      if (t > 0 && t < 1) result.push(t);
    }
  };
  axis(segment.a.x, segment.c1.x, segment.c2.x, segment.b.x);
  axis(segment.a.y, segment.c1.y, segment.c2.y, segment.b.y);
  return result;
}

// ---------------------------------------------------------------------------
// ПРЕВРАЩЕНИЕ В ЛОМАНУЮ
// ---------------------------------------------------------------------------

/**
 * Ломаная, приближённая к сегменту.
 *
 * Нужна для расчёта площади, offset-полигона и проверок на самопересечение.
 * Допуск задаётся в миллиметрах: 0,05 мм — это уже меньше половины толщины
 * линии принтера, то есть на бумаге не видно.
 */
export function flattenSegment(segment: Segment, tolerance = 0.05): Point[] {
  switch (segment.kind) {
    case "line":
      return [segment.a, segment.b];
    case "arc": {
      const sweep = arcSweep(segment);
      // Шаг подбираем так, чтобы стрела прогиба была не больше допуска.
      const maxAngle = Math.acos(Math.max(-1, Math.min(1, 1 - tolerance / segment.r)));
      const step = Math.max(1e-4, maxAngle * 2);
      const count = Math.max(2, Math.ceil(Math.abs(sweep) / step));
      const points: Point[] = [];
      for (let i = 0; i <= count; i += 1) {
        points.push(segmentPointAt(segment, i / count));
      }
      return points;
    }
    case "bezier": {
      const points: Point[] = [];
      const steps = 24;
      for (let i = 0; i <= steps; i += 1) {
        points.push(segmentPointAt(segment, i / steps));
      }
      return points;
    }
  }
}

/**
 * Ломаная всего контура.
 *
 * Для замкнутого контура первая точка повторяется в конце — так удобно считать
 * площадь и проверять пересечения.
 */
export function flattenPath(segments: Segment[], tolerance = 0.05): Point[] {
  const points: Point[] = [];
  for (const segment of segments) {
    const part = flattenSegment(segment, tolerance);
    for (let i = 0; i < part.length - 1; i += 1) {
      points.push(part[i]);
    }
  }
  const last = segments[segments.length - 1];
  if (last) points.push(segmentEnd(last));
  return points;
}

/**
 * Знаковая площадь контура (по правилу шнуровки).
 *
 * Знак показывает направление обхода: при обходе с внутренностью слева площадь
 * положительна.
 */
export function pathSignedArea(segments: Segment[], tolerance = 0.05): number {
  const points = flattenPath(segments, tolerance);
  if (points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

/** Площадь контура (всегда положительная). */
export function pathArea(segments: Segment[], tolerance = 0.05): number {
  return Math.abs(pathSignedArea(segments, tolerance));
}

/**
 * Точка внутри замкнутого контура.
 *
 * Луч из точки вбок пересекает контур нечётное число раз — значит, точка
 * внутри. Нужна, чтобы отличить «митер внутри припуска» от «митера снаружи»:
 * на границе разницы нет, а внутри и снаружи — есть.
 *
 * Правило чётности, а не числа обхода: контур проверяется простой, без
 * наложений, и для простого контура это одно и то же.
 */
export function pointInPath(segments: Segment[], point: Point, tolerance = 0.05): boolean {
  const polygon = flattenPath(segments, tolerance);
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[i];
    const b = polygon[j];
    if (a.y > point.y === b.y > point.y) continue;
    const x = ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x;
    if (point.x < x) inside = !inside;
  }
  return inside;
}

/**
 * Центр масс контура.
 *
 * Считается по площади: это точка, вокруг которой деталь «висит» — она же
 * нужна, чтобы ставить долевую и совмещать детали при раскладке.
 */
export function pathCentroid(segments: Segment[], tolerance = 0.05): Point {
  const points = flattenPath(segments, tolerance);
  if (points.length < 3) return { x: 0, y: 0 };
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const cross = a.x * b.y - b.x * a.y;
    area += cross;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }
  if (Math.abs(area) < 1e-9) return { x: 0, y: 0 };
  return { x: cx / (3 * area), y: cy / (3 * area) };
}

// ---------------------------------------------------------------------------
// ПРЕОБРАЗОВАНИЯ
// ---------------------------------------------------------------------------

/** Перенос контура. */
export function translatePath(segments: Segment[], dx: number, dy: number): Segment[] {
  return segments.map((segment) => translateSegment(segment, dx, dy));
}

/** Перенос сегмента. */
export function translateSegment(segment: Segment, dx: number, dy: number): Segment {
  switch (segment.kind) {
    case "line":
      return {
        kind: "line",
        a: { x: segment.a.x + dx, y: segment.a.y + dy },
        b: { x: segment.b.x + dx, y: segment.b.y + dy },
        name: segment.name,
      };
    case "bezier":
      return {
        kind: "bezier",
        a: { x: segment.a.x + dx, y: segment.a.y + dy },
        c1: { x: segment.c1.x + dx, y: segment.c1.y + dy },
        c2: { x: segment.c2.x + dx, y: segment.c2.y + dy },
        b: { x: segment.b.x + dx, y: segment.b.y + dy },
        name: segment.name,
      };
    case "arc":
      return {
        kind: "arc",
        center: { x: segment.center.x + dx, y: segment.center.y + dy },
        r: segment.r,
        from: segment.from,
        to: segment.to,
        name: segment.name,
      };
  }
}

/** Поворот контура вокруг точки. */
export function rotatePath(segments: Segment[], pivot: Point, angle: number): Segment[] {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const rotate = (p: Point): Point => ({
    x: pivot.x + (p.x - pivot.x) * cos - (p.y - pivot.y) * sin,
    y: pivot.y + (p.x - pivot.x) * sin + (p.y - pivot.y) * cos,
  });
  return segments.map((segment) => {
    switch (segment.kind) {
      case "line":
        return { kind: "line", a: rotate(segment.a), b: rotate(segment.b), name: segment.name };
      case "bezier":
        return {
          kind: "bezier",
          a: rotate(segment.a),
          c1: rotate(segment.c1),
          c2: rotate(segment.c2),
          b: rotate(segment.b),
          name: segment.name,
        };
      case "arc":
        return {
          kind: "arc",
          center: rotate(segment.center),
          r: segment.r,
          from: segment.from + angle,
          to: segment.to + angle,
          name: segment.name,
        };
    }
  });
}

// ---------------------------------------------------------------------------
// БЛИЖАЙШАЯ ТОЧКА
// ---------------------------------------------------------------------------

/** Ближайшая точка контура к заданной точке. */
export type ClosestPoint = {
  point: Point;
  distance: number;
  segmentIndex: number;
  t: number;
};

/**
 * Ближайшая точка на контуре.
 *
 * Нужна для «рулетки» на канвасе: расстояние между двумя точками измеряется
 * по контуру, а не по прямой. И для проверки долевой: касательная берётся
 * у того ребра, к которому реально примыкает долевая.
 *
 * Прямые рёбра ищутся точно — проекцией на отрезок. Раньше для прямой
 * проверялись только концы, и «ближайшей» оказывалась точка чужого ребра:
 * касательная бралась оттуда, и проверка долевой ловила не то место.
 */
export function closestPointOnPath(segments: Segment[], target: Point): ClosestPoint {
  let best: ClosestPoint = {
    point: segmentStart(segments[0] ?? { x: 0, y: 0 }),
    distance: Number.POSITIVE_INFINITY,
    segmentIndex: 0,
    t: 0,
  };
  segments.forEach((segment, index) => {
    const candidate = closestPointOnSegment(segment, target);
    if (candidate.distance < best.distance) {
      best = { ...candidate, segmentIndex: index };
    }
  });
  return best;
}

/**
 * Ближайшая точка одного сегмента.
 *
 * Для прямой это честная проекция на отрезок; для дуги — радиальная точка
 * дуги (если она попадает в прокрутку) или ближний конец; для кривой Безье —
 * перебор по параметру.
 */
export function closestPointOnSegment(
  segment: Segment,
  target: Point
): { point: Point; distance: number; t: number } {
  if (segment.kind === "line") {
    const dx = segment.b.x - segment.a.x;
    const dy = segment.b.y - segment.a.y;
    const lengthSq = dx * dx + dy * dy;
    if (lengthSq === 0) {
      const distance = Math.hypot(target.x - segment.a.x, target.y - segment.a.y);
      return { point: segment.a, distance, t: 0 };
    }
    const raw = ((target.x - segment.a.x) * dx + (target.y - segment.a.y) * dy) / lengthSq;
    const t = Math.min(1, Math.max(0, raw));
    const point = { x: segment.a.x + dx * t, y: segment.a.y + dy * t };
    return { point, distance: Math.hypot(point.x - target.x, point.y - target.y), t };
  }

  if (segment.kind === "arc") {
    const sweep = arcSweep(segment);
    const dx = target.x - segment.center.x;
    const dy = target.y - segment.center.y;
    if (dx === 0 && dy === 0) {
      const start = segmentPointAt(segment, 0);
      return { point: start, distance: segment.r, t: 0 };
    }
    // Угол радиальной точки: если она попадает в прокрутку дуги — берём её,
    // иначе — ближний конец дуги.
    let diff = Math.atan2(dy, dx) - segment.from;
    if (sweep >= 0) {
      while (diff < 0) diff += Math.PI * 2;
      while (diff > Math.PI * 2) diff -= Math.PI * 2;
    } else {
      while (diff > 0) diff -= Math.PI * 2;
      while (diff < -Math.PI * 2) diff += Math.PI * 2;
    }
    const t = sweep === 0 ? 0 : Math.min(1, Math.max(0, diff / sweep));
    const point = segmentPointAt(segment, t);
    return { point, distance: Math.hypot(point.x - target.x, point.y - target.y), t };
  }

  let best = { point: segment.a, distance: Number.POSITIVE_INFINITY, t: 0 };
  const steps = 64;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const point = segmentPointAt(segment, t);
    const distance = Math.hypot(point.x - target.x, point.y - target.y);
    if (distance < best.distance) {
      best = { point, distance, t };
    }
  }
  return best;
}

/**
 * Проекция точки на сегмент — точно.
 *
 * Отдельная функция, потому что `closestPointOnSegment` для кривой ищет
 * минимум перебором по 64 шагам: на длинной кривой (380 мм) шаг выходит
 * около 6 мм, и расстояние определяется с ошибкой в миллиметры. Для ответа
 * на вопрос «лежит ли эта точка на этом ребре» такая ошибка недопустима:
 * внутренняя линия детали от контура отстоит на доли миллиметра, и грубый
 * ответ «не лежит» отбрасывал бы её вместе с построительной геометрией.
 *
 * Здесь кривая ищется перебором по 64 шагам с последующим уточнением
 * тернарным поиском — точность порядка 1e-9 по параметру.
 */
export function projectOnSegment(
  segment: Segment,
  target: Point
): { point: Point; distance: number; t: number } {
  if (segment.kind === "line") {
    const dx = segment.b.x - segment.a.x;
    const dy = segment.b.y - segment.a.y;
    const lengthSquared = dx * dx + dy * dy;
    if (lengthSquared === 0) {
      return {
        point: segment.a,
        distance: Math.hypot(target.x - segment.a.x, target.y - segment.a.y),
        t: 0,
      };
    }
    const raw = ((target.x - segment.a.x) * dx + (target.y - segment.a.y) * dy) / lengthSquared;
    const t = Math.min(1, Math.max(0, raw));
    const point = { x: segment.a.x + dx * t, y: segment.a.y + dy * t };
    return { point, distance: Math.hypot(point.x - target.x, point.y - target.y), t };
  }

  if (segment.kind === "arc") {
    const sweep = arcSweep(segment);
    const dx = target.x - segment.center.x;
    const dy = target.y - segment.center.y;
    if (dx === 0 && dy === 0) {
      const start = segmentPointAt(segment, 0);
      return { point: start, distance: segment.r, t: 0 };
    }
    let diff = Math.atan2(dy, dx) - segment.from;
    if (sweep >= 0) {
      while (diff < 0) diff += Math.PI * 2;
      while (diff > Math.PI * 2) diff -= Math.PI * 2;
    } else {
      while (diff > 0) diff -= Math.PI * 2;
      while (diff < -Math.PI * 2) diff += Math.PI * 2;
    }
    const t = sweep === 0 ? 0 : Math.min(1, Math.max(0, diff / sweep));
    const point = segmentPointAt(segment, t);
    return { point, distance: Math.hypot(point.x - target.x, point.y - target.y), t };
  }

  // Кривая: грубый перебор, затем уточнение тернарным поиском вокруг лучшего
  // параметра — так же, как в `segmentTAtPoint`.
  const steps = 64;
  let bestT = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const point = segmentPointAt(segment, t);
    const delta = Math.hypot(point.x - target.x, point.y - target.y);
    if (delta < bestDistance) {
      bestDistance = delta;
      bestT = t;
    }
  }
  let low = Math.max(0, bestT - 1 / steps);
  let high = Math.min(1, bestT + 1 / steps);
  for (let i = 0; i < 30; i += 1) {
    const middle = (low + high) / 2;
    const left = (low + middle) / 2;
    const right = (middle + high) / 2;
    const leftPoint = segmentPointAt(segment, left);
    const rightPoint = segmentPointAt(segment, right);
    const leftDistance = Math.hypot(leftPoint.x - target.x, leftPoint.y - target.y);
    const rightDistance = Math.hypot(rightPoint.x - target.x, rightPoint.y - target.y);
    if (leftDistance < rightDistance) high = middle;
    else low = middle;
  }
  const t = (low + high) / 2;
  const point = segmentPointAt(segment, t);
  return { point, distance: Math.hypot(point.x - target.x, point.y - target.y), t };
}

/**
 * Расстояние от точки до сегмента — точно.
 *
 * См. `projectOnSegment`: разница только в том, что здесь не нужен сам
 * параметр и сама точка проекции.
 */
export function distanceToSegment(segment: Segment, target: Point): number {
  return projectOnSegment(segment, target).distance;
}

/**
 * Сегмент по имени ребра.
 *
 * Имя ребра нужно, чтобы привязать надсечку к конкретному шву: у надсечки
 * есть пара («боковой шов переда»), и QC сравнивает длины рёбер по именам.
 */
export function segmentLabel(segments: Segment[], index: number): string {
  const segment = segments[index];
  if (!segment) return "";
  switch (segment.kind) {
    case "line": {
      const dx = segment.b.x - segment.a.x;
      const dy = segment.b.y - segment.a.y;
      if (Math.abs(dx) > Math.abs(dy)) return "horizontal";
      return "vertical";
    }
    case "arc":
      return "arc";
    case "bezier":
      return "curve";
  }
}
