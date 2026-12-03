/**
 * Кривые для новой базы построения.
 *
 * В старых рецептах каждая кривая писалась руками: четыре точки управления,
 * подобранные «на глаз». Это и есть источник угловатых выкроек — кривая
 * существует только ради того, чтобы глаз не придрался, и никакого отношения
 * к меркам не имеет.
 *
 * Здесь кривая строится из точек, которые имеют смысл: пройма проходит через
 * точку груди, горловина — через бок шеи. Точки управления вычисляются из
 * соседних точек (кривая Катмулла–Рома), поэтому линия получается гладкой
 * сама по себе, а не подгонкой.
 */

import type { Segment } from "@shveyka/core/pattern/contracts";

/** Точка на плоскости выкройки, миллиметры. */
export type P = { x: number; y: number };

/** Прямая. */
export function line(a: P, b: P, name?: string): Segment {
  return { kind: "line", a, b, name };
}

/** Кривая Безье. */
export function curve(a: P, c1: P, c2: P, b: P, name?: string): Segment {
  return { kind: "bezier", a, c1, c2, b, name };
}

/** Точка между двумя. */
export function lerp(a: P, b: P, t: number): P {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** Смещение точки. */
export function offsetPoint(p: P, dx: number, dy: number): P {
  return { x: p.x + dx, y: p.y + dy };
}

/** Расстояние между точками. */
export function distance(a: P, b: P): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Гладкая кривая через точки.
 *
 * Кривая Катмулла–Рома проходит ровно через заданные точки и не «провисает»
 * между ними: точки управления вычисляются из соседей, поэтому форма линии
 * задаётся мерками, а не вкусом.
 */
export function curveThrough(points: P[], name?: string): Segment[] {
  if (points.length < 2) {
    throw new Error("Для кривой нужно минимум две точки.");
  }
  if (points.length === 2) {
    return [line(points[0], points[1], name)];
  }
  const segments: Segment[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    segments.push(curve(p1, c1, c2, p2, name));
  }
  return segments;
}

/** Точки на кривой Безье — нужно для замеров длины и построения рукава. */
export function bezierPoints(segment: Segment, steps = 24): P[] {
  if (segment.kind === "line") return [segment.a, segment.b];
  if (segment.kind === "arc") {
    // Дуга: концы по углам, промежуточные — по дуге.
    const start = {
      x: segment.center.x + segment.r * Math.cos(segment.from),
      y: segment.center.y + segment.r * Math.sin(segment.from),
    };
    const end = {
      x: segment.center.x + segment.r * Math.cos(segment.to),
      y: segment.center.y + segment.r * Math.sin(segment.to),
    };
    const result: P[] = [start];
    for (let i = 1; i < steps; i += 1) {
      const angle = segment.from + ((segment.to - segment.from) * i) / steps;
      result.push({
        x: segment.center.x + segment.r * Math.cos(angle),
        y: segment.center.y + segment.r * Math.sin(angle),
      });
    }
    result.push(end);
    return result;
  }
  const result: P[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const u = 1 - t;
    result.push({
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
    });
  }
  return result;
}

/**
 * Нормаль к отрезку в сторону, где ткань.
 *
 * Нужна, чтобы отложить от линии припуск или подборт: направление должно
 * быть всегда одинаковым, иначе половина детали сместится наружу, а
 * половина — внутрь.
 */
export function normalOf(a: P, b: P): P {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;
  return { x: -dy / length, y: dx / length };
}

/**
 * Сдвинуть ломаную на расстояние по нормали.
 *
 * Применяется к подборту и к воротнику: там нужен отступ от готовой линии, а
 * не новая кривая, «нарисованная похоже».
 */
export function offsetPolyline(points: P[], distanceMm: number): P[] {
  if (points.length < 2) return points.map((p) => ({ ...p }));
  const result: P[] = [];
  for (let i = 0; i < points.length; i += 1) {
    const previous = points[Math.max(0, i - 1)];
    const current = points[i];
    const next = points[Math.min(points.length - 1, i + 1)];
    const inNormal = normalOf(previous, current);
    const outNormal = normalOf(current, next);
    const nx = inNormal.x + outNormal.x;
    const ny = inNormal.y + outNormal.y;
    const length = Math.hypot(nx, ny) || 1;
    // Половина угла: при резкой смене направления смещение усредняется, и
    // линия не «задирается» на углу.
    const scale = distanceMm / length;
    result.push({ x: current.x + nx * scale, y: current.y + ny * scale });
  }
  return result;
}

/**
 * Развернуть контур: порядок сегментов и направление каждого.
 *
 * Нужна, когда кривая строится в одну сторону (от подмышки к плечу), а в
 * контуре идёт в другую: контур должен обходиться так, чтобы начало и конец
 * совпали, иначе деталь получится незамкнутой.
 */
export function reverseSegments(segments: Segment[]): Segment[] {
  return [...segments].reverse().map((segment) => {
    switch (segment.kind) {
      case "line":
        return { ...segment, a: segment.b, b: segment.a };
      case "bezier":
        return { ...segment, a: segment.b, c1: segment.c2, c2: segment.c1, b: segment.a };
      case "arc":
        return { ...segment, from: segment.to, to: segment.from };
    }
  });
}

/** Точка на отрезке по доле длины. */
export function pointAt(a: P, b: P, t: number): P {
  return lerp(a, b, t);
}

/** Длина ломаной. */
export function polylineLength(points: P[]): number {
  let sum = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    sum += distance(points[i], points[i + 1]);
  }
  return sum;
}
