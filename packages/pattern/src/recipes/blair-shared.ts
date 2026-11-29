import type { Point, Segment } from "@shveyka/core/pattern/contracts";
import { IN } from "@shveyka/core/pattern/units";

/**
 * Общие куски построений по Margaret Blair, «System of Cutting», 1897.
 *
 * Книга чертит на сетке, где сторона клетки — 3/16 дюйма, а все размеры даны
 * в дюймах. Поэтому здесь тоже: считаем в дюймах, а наружу отдаём
 * миллиметры. Так формула читается как в книге: «one and one-fourth inches»
 * остаётся дробью, а не «32 миллиметра».
 */

/** Дюйм из книги — 25,4 мм. */
export const INCH = IN;

/** Точка на плоскости чертежа. */
export type P = Point;

/**
 * Кубическая кривая Безье по «книжному» правилу.
 *
 * `across` задаёт, на сколько кривая отходит от хорды в сторону внутренней
 * нормали. Знак выбирает сторону: положительный — внутрь детали,
 * отрицательный — наружу.
 */
export function bookCurve(a: P, b: P, across: number): Segment {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) {
    throw new Error("Кривая выродилась в точку: концы совпали.");
  }
  const nx = -dy / length;
  const ny = dx / length;
  const offset = across * length;
  return {
    kind: "bezier",
    a,
    c1: { x: a.x + dx / 3 + nx * offset, y: a.y + dy / 3 + ny * offset },
    c2: { x: a.x + (dx * 2) / 3 + nx * offset, y: a.y + (dy * 2) / 3 + ny * offset },
    b,
  };
}

/**
 * Кубическая кривая Безье, проходящая через заданную точку.
 *
 * Нужна там, где книга говорит «соедини изгибом»: отклонение кривой от
 * хорды подбирается так, чтобы кривая прошла через книжную точку.
 */
export function bookCurveThrough(a: P, b: P, via: P): Segment {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) {
    throw new Error("Кривая выродилась в точку: концы совпали.");
  }
  const nx = -dy / length;
  const ny = dx / length;

  /** Значение x кривой в параметре t при отклонении d. */
  const xAt = (t: number, d: number) => {
    const c1x = a.x + dx / 3 + nx * d;
    const c2x = a.x + (dx * 2) / 3 + nx * d;
    const u = 1 - t;
    return u * u * u * a.x + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * b.x;
  };

  /** Параметр, при котором кривая проходит через y = via.y. */
  const tAt = (d: number) => {
    const c1y = a.y + dy / 3 + ny * d;
    const c2y = a.y + (dy * 2) / 3 + ny * d;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 60; i += 1) {
      const mid = (lo + hi) / 2;
      const u = 1 - mid;
      const y = u * u * u * a.y + 3 * u * u * mid * c1y + 3 * u * mid * mid * c2y + mid ** 3 * b.y;
      if (y < via.y) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  };

  const deviation = (d: number) => xAt(tAt(d), d) - via.x;
  let low = -0.4 * length;
  let high = 0.4 * length;
  if (deviation(low) * deviation(high) > 0) {
    return bookCurve(a, b, 0);
  }
  let d = 0;
  for (let i = 0; i < 60; i += 1) {
    d = (low + high) / 2;
    if (deviation(low) * deviation(d) <= 0) high = d;
    else low = d;
  }

  return {
    kind: "bezier",
    a,
    c1: { x: a.x + dx / 3 + nx * d, y: a.y + dy / 3 + ny * d },
    c2: { x: a.x + (dx * 2) / 3 + nx * d, y: a.y + (dy * 2) / 3 + ny * d },
    b,
  };
}

/**
 * Единичный вектор от a к b.
 *
 * Нужен там, где книга говорит «отмерь по линии»: длина плеча, длина
 * рукава и прочие отрезки откладываются по направлению.
 */
export function unitVector(a: P, b: P): P {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length < 1e-9) return { x: 1, y: 0 };
  return { x: dx / length, y: dy / length };
}

/** Точка на расстоянии `distance` от `from` в направлении `direction`. */
export function step(from: P, direction: P, distance: number): P {
  return { x: from.x + direction.x * distance, y: from.y + direction.y * distance };
}

/** Смещение точки. */
export function move(point: P, dx: number, dy: number): P {
  return { x: point.x + dx, y: point.y + dy };
}

/** Дюймы в миллиметры. */
export function toMm(inch: number): number {
  return inch * INCH;
}

/**
 * Точка перевода чертежа в систему ядра: дюймы → миллиметры, ось Y вверх.
 *
 * Книга чертит сверху вниз и в дюймах, а ядро считает в миллиметрах и снизу
 * вверх. Перевод делается один раз, на границе чертежа и данных.
 */
export function flip(point: P): Point {
  return { x: point.x * INCH, y: -point.y * INCH };
}

/** Сегмент перевода чертежа в систему ядра. */
export function flipSegment(segment: Segment): Segment {
  if (segment.kind === "line") {
    return { ...segment, a: flip(segment.a), b: flip(segment.b) };
  }
  if (segment.kind === "arc") {
    return { ...segment, center: flip(segment.center), from: segment.from, to: segment.to };
  }
  return {
    ...segment,
    a: flip(segment.a),
    c1: flip(segment.c1),
    c2: flip(segment.c2),
    b: flip(segment.b),
  };
}
