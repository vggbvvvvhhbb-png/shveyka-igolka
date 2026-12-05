/**
 * Целочисленная сетка геометрии.
 *
 * Припуск считается на сетке: координаты — целые числа, а не числа с
 * плавающей точкой. Это не украшение, а требование промта V4.3 (§3.5):
 * «внутренние вычисления — на целочисленной сетке», эталон — Clipper2.
 *
 * Зачем: у выкройки один и тот же результат должен получаться в серверной
 * сборке и в браузере студии. На дробных числах результат зависит от
 * последнего бита `sin`/`cos`: у V8, SpiderMonkey и JavaScriptCore эти
 * функции могут отличаться в последнем разряде, и припуск на узком угле
 * сойдётся по-разному. На сетке результат совпадает до единицы: одна
 * единица — это 0,0001 мм, меньше толщины линии на печати.
 *
 * Масштаб — 10⁴ единиц на миллиметр (как у Clipper2 по умолчанию). Допуск
 * в одну единицу — это 0,0001 мм; требуемая точность промта — 0,05 мм, то
 * есть запас в пятьсот раз.
 *
 * Дроби в вычислениях не нужны: пересечение прямых считается точно, в
 * целых, через `BigInt` — промежуточные произведения не помещаются в
 * 53-битное число, а округлять их «на глаз» нельзя.
 */

import type { Point, Segment } from "@shveyka/core/pattern/contracts";

/** Единиц сетки на миллиметр. */
export const GRID_SCALE = 10_000;

/** Допуск сетки: одна единица (0,0001 мм). */
export const GRID_EPSILON = 1;

/**
 * Допуск наложения: 0,05 мм.
 *
 * Наложением считается не касание, а совпадение полос припуска шире
 * половины толщины шва. Столько же допускается в геометрии вообще (§6.4
 * промта V4.2: точность метрик 0,1 мм, минимальная полоса огибающей 3 мм).
 *
 * Почему не меньше: округление на сетке оставляет на контуре микроперепады
 * величиной в доли миллиметра — там, где две почти-коллинеарные точки
 * округлились по-разному. Перепад в 0,00002 мм не наложение: ни резать его
 * нельзя, ни видно. Почему не больше: наложение шире 0,05 мм уже видно на
 * печати и портит крой.
 */
export const OVERLAP_TOLERANCE_MM = 0.05;

/** Допуск наложения в единицах сетки. */
export const OVERLAP_TOLERANCE_UNITS = Math.round(OVERLAP_TOLERANCE_MM * GRID_SCALE);

/** Точка на сетке: целые единицы. */
export type GridPoint = { x: number; y: number };

/** Ребро контура на сетке. */
export type GridSegment =
  | { kind: "line"; a: GridPoint; b: GridPoint; name?: string }
  | { kind: "arc"; center: GridPoint; r: number; from: number; to: number; name?: string }
  | {
      kind: "bezier";
      a: GridPoint;
      c1: GridPoint;
      c2: GridPoint;
      b: GridPoint;
      name?: string;
    };

/** Миллиметры в единицы сетки. */
export function toGridUnits(mm: number): number {
  return Math.round(mm * GRID_SCALE);
}

/** Единицы сетки в миллиметры. */
export function fromGridUnits(units: number): number {
  return units / GRID_SCALE;
}

/**
 * Размах дуги.
 *
 * Полный круг задаётся нулевым размахом: `to === from` — это замкнутая дуга,
 * а не вырожденная. Правило одно на весь код — см. `arcSweep` в `path.ts`.
 */
export function gridArcSweep(segment: { from: number; to: number }): number {
  const sweep = segment.to - segment.from;
  return sweep === 0 ? Math.PI * 2 : sweep;
}

/** Точка в миллиметрах → точка на сетке. */
export function toGrid(point: Point): GridPoint {
  return { x: toGridUnits(point.x), y: toGridUnits(point.y) };
}

/** Точка на сетке → точка в миллиметрах. */
export function fromGrid(point: GridPoint): Point {
  return { x: fromGridUnits(point.x), y: fromGridUnits(point.y) };
}

/**
 * Привести точку к сетке: округлить до целых единиц.
 *
 * Нужна там, где точка получена из иррациональных величин (пересечение с
 * дугой): сама дуга и её радиус на сетке, а точка пересечения — нет.
 */
export function gridSnap(point: Point): GridPoint {
  return { x: Math.round(point.x), y: Math.round(point.y) };
}

/** Ребро контура в миллиметрах → ребро на сетке. */
export function toGridSegment(segment: Segment): GridSegment {
  if (segment.kind === "line") {
    return { kind: "line", a: toGrid(segment.a), b: toGrid(segment.b), name: segment.name };
  }
  if (segment.kind === "arc") {
    return {
      kind: "arc",
      center: toGrid(segment.center),
      r: toGridUnits(segment.r),
      from: segment.from,
      to: segment.to,
      name: segment.name,
    };
  }
  return {
    kind: "bezier",
    a: toGrid(segment.a),
    c1: toGrid(segment.c1),
    c2: toGrid(segment.c2),
    b: toGrid(segment.b),
    name: segment.name,
  };
}

/** Ребро на сетке → ребро контура в миллиметрах. */
export function fromGridSegment(segment: GridSegment): Segment {
  if (segment.kind === "line") {
    return { kind: "line", a: fromGrid(segment.a), b: fromGrid(segment.b), name: segment.name };
  }
  if (segment.kind === "arc") {
    return {
      kind: "arc",
      center: fromGrid(segment.center),
      r: fromGridUnits(segment.r),
      from: segment.from,
      to: segment.to,
      name: segment.name,
    };
  }
  return {
    kind: "bezier",
    a: fromGrid(segment.a),
    c1: fromGrid(segment.c1),
    c2: fromGrid(segment.c2),
    b: fromGrid(segment.b),
    name: segment.name,
  };
}

/**
 * Знаковая площадь контура на сетке.
 *
 * Считается целиком: сумма векторных произведений даёт удвоенную площадь, и
 * она целая. Для сравнения «какая из петель больше» этого хватает, а
 * сравнивать площади в дробях не нужно.
 */
export function gridSignedArea(segments: GridSegment[]): number {
  let doubled = 0;
  for (const segment of segments) {
    if (segment.kind === "line") {
      doubled += segment.a.x * segment.b.y - segment.b.x * segment.a.y;
      continue;
    }
    if (segment.kind === "arc") {
      const sweep = gridArcSweep(segment);
      const steps = Math.max(4, Math.ceil(Math.abs(sweep) / 0.05));
      let previous = arcPointAt(segment, segment.from);
      for (let i = 1; i <= steps; i += 1) {
        const current = arcPointAt(segment, segment.from + (sweep * i) / steps);
        doubled += previous.x * current.y - current.x * previous.y;
        previous = current;
      }
      continue;
    }
    const steps = 24;
    let previous = bezierPointAt(segment, 0);
    for (let i = 1; i <= steps; i += 1) {
      const current = bezierPointAt(segment, i / steps);
      doubled += previous.x * current.y - current.x * previous.y;
      previous = current;
    }
  }
  return doubled / 2;
}

/** Точка дуги на сетке. */
function arcPointAt(segment: Extract<GridSegment, { kind: "arc" }>, angle: number): GridPoint {
  return {
    x: Math.round(segment.center.x + segment.r * Math.cos(angle)),
    y: Math.round(segment.center.y + segment.r * Math.sin(angle)),
  };
}

/** Точка кубической Безье на сетке. */
function bezierPointAt(segment: Extract<GridSegment, { kind: "bezier" }>, t: number): GridPoint {
  const u = 1 - t;
  const w0 = u * u * u;
  const w1 = 3 * u * u * t;
  const w2 = 3 * u * t * t;
  const w3 = t * t * t;
  return {
    x: Math.round(w0 * segment.a.x + w1 * segment.c1.x + w2 * segment.c2.x + w3 * segment.b.x),
    y: Math.round(w0 * segment.a.y + w1 * segment.c1.y + w2 * segment.c2.y + w3 * segment.b.y),
  };
}

/**
 * Векторное произведение двух векторов, точно.
 *
 * Векторы заданы целыми единицами сетки, произведение помещается в
 * 53 бита: сторона детали — до 10⁷ единиц, произведение — до 10¹⁴.
 */
export function gridCross(ax: number, ay: number, bx: number, by: number): number {
  return ax * by - ay * bx;
}

/**
 * Пересекаются ли два отрезка по-настоящему.
 *
 * «По-настоящему» значит не в общей вершине: соседние рёбра контура всегда
 * имеют общую точку, и она пересечением не считается.
 */
export function gridSegmentsProperlyCross(
  a1: GridPoint,
  a2: GridPoint,
  b1: GridPoint,
  b2: GridPoint
): boolean {
  const d1x = a2.x - a1.x;
  const d1y = a2.y - a1.y;
  const d2x = b2.x - b1.x;
  const d2y = b2.y - b1.y;
  const denominator = gridCross(d1x, d1y, d2x, d2y);
  if (denominator === 0) return false;
  const numeratorT = gridCross(b1.x - a1.x, b1.y - a1.y, d2x, d2y);
  const numeratorU = gridCross(b1.x - a1.x, b1.y - a1.y, d1x, d1y);
  // Параметры t и u должны лежать строго между нулём и единицей.
  if (denominator > 0) {
    return numeratorT > 0 && numeratorT < denominator && numeratorU > 0 && numeratorU < denominator;
  }
  return numeratorT < 0 && numeratorT > denominator && numeratorU < 0 && numeratorU > denominator;
}

/**
 * Лежит ли точка на отрезке: строгая проверка, с допуском по расстоянию.
 *
 * Допуск нужен потому, что точка пересечения считается как округлённая
 * рациональная дробь: она может отстоять от прямой на половину единицы.
 *
 * За концами отрезка точка лежащей на нём **не считается**. Это важно для
 * проверки наложения припуска: у длинного ребра «запас» в один процент длины
 * — это сантиметры, и соседний кусок того же контура (прямая, разбитая на
 * части) выдавался бы за наложение. Для обрезки припуска, где точка стыка
 * может оказаться за концом ребра, есть отдельная функция с запасом.
 *
 * `epsilon` задаётся в единицах сетки: для проверки наложения берётся
 * физический допуск (`OVERLAP_TOLERANCE_UNITS`), для обрезки — единица сетки.
 */
export function gridPointOnSegment(
  a: GridPoint,
  b: GridPoint,
  p: GridPoint,
  epsilon: number = GRID_EPSILON
): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;
  const distance = Math.abs(gridCross(dx, dy, p.x - a.x, p.y - a.y)) / length;
  if (distance > epsilon) return false;
  const dot = (p.x - a.x) * dx + (p.y - a.y) * dy;
  if (dot < 0) return false;
  const lengthSquared = dx * dx + dy * dy;
  return dot <= lengthSquared;
}

/**
 * Лежит ли точка на отрезке с допуском за его концами.
 *
 * Запас — один процент длины отрезка: столько набегает на округлении точки
 * пересечения. Нужен только там, где ищут ребро, на котором лежит точка
 * стыка (обрезка припуска). Для проверки наложения припуск не годится:
 * у длинного ребра запас в сантиметры, и наложением объявится соседний
 * кусок того же контура.
 */
export function gridPointOnSegmentWithMargin(
  a: GridPoint,
  b: GridPoint,
  p: GridPoint,
  epsilon: number = GRID_EPSILON
): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;
  const distance = Math.abs(gridCross(dx, dy, p.x - a.x, p.y - a.y)) / length;
  if (distance > epsilon) return false;
  const dot = (p.x - a.x) * dx + (p.y - a.y) * dy;
  if (dot < 0) return false;
  const lengthSquared = dx * dx + dy * dy;
  return dot <= lengthSquared * 1.01;
}

/**
 * Пересечение двух прямых на сетке: точно, с округлением до единицы.
 *
 * `null`, если прямые параллельны.
 *
 * Считается в `BigInt`: промежуточные произведения (координата ×
 * знаменатель) не помещаются в 53 бита, а неточная точка стыка уезжает на
 * десятые доли миллиметра — ровно та ошибка, ради которой сетка и нужна.
 */
export function gridIntersectLines(
  a1: GridPoint,
  a2: GridPoint,
  b1: GridPoint,
  b2: GridPoint
): GridPoint | null {
  const d1x = BigInt(a2.x - a1.x);
  const d1y = BigInt(a2.y - a1.y);
  const d2x = BigInt(b2.x - b1.x);
  const d2y = BigInt(b2.y - b1.y);
  const denominator = d1x * d2y - d1y * d2x;
  if (denominator === 0n) return null;
  const numerator = BigInt(b1.x - a1.x) * d2y - BigInt(b1.y - a1.y) * d2x;
  // Точка стыка: a1 + d1 · (numerator / denominator).
  const x = divideRound(BigInt(a1.x) * denominator + d1x * numerator, denominator);
  const y = divideRound(BigInt(a1.y) * denominator + d1y * numerator, denominator);
  return { x: Number(x), y: Number(y) };
}

/** Частное с округлением половины от нуля. */
function divideRound(numerator: bigint, denominator: bigint): bigint {
  let n = numerator;
  let d = denominator;
  let sign = 1n;
  if (d < 0n) {
    d = -d;
    sign = -sign;
  }
  if (n < 0n) {
    n = -n;
    sign = -sign;
  }
  const quotient = n / d;
  const remainder = n % d;
  const rounded = remainder * 2n >= d ? quotient + 1n : quotient;
  return sign > 0n ? rounded : -rounded;
}

/**
 * Проекция точки на направление отрезка: лежит ли точка за концом.
 *
 * Знак проекции целый: так проверка «точка стыка не переворачивает ребро
 * назад» не зависит от порядка вычислений.
 */
export function gridBeyondEnd(
  segmentStart: GridPoint,
  segmentEnd: GridPoint,
  point: GridPoint
): boolean {
  const dx = segmentEnd.x - segmentStart.x;
  const dy = segmentEnd.y - segmentStart.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return false;
  const along = (point.x - segmentStart.x) * dx + (point.y - segmentStart.y) * dy;
  return along > lengthSquared;
}

/** Проекция точки на направление звена: значение в долях длины. */
export function gridAlong(start: GridPoint, end: GridPoint, point: GridPoint): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return 0;
  return ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared;
}
