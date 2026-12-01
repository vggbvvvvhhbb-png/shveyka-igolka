import { z } from "zod";
import type { DesignSpec, PatternPiece, Point } from "./contracts";

/**
 * «Ручки» — точки на детали, за которые человек тянет мышью.
 *
 * Канвас в студии устроен односторонне: человек меняет параметр спецификации,
 * а детали перестраиваются целиком. Правка геометрии руками запрещена — после
 * неё припуски, надсечки и линия талии разъезжаются с чертёжом.
 *
 * «Ручка» — обратная сторона того же правила. Рецепт объявляет, какие точки
 * его геометрии соответствуют каким параметрам, и движок по этой декларации
 * переводит движение мыши в изменение параметра. Дальше всё как обычно:
 * проверка схемой, полная пересборка, новая версия выкройки.
 *
 * Важно: ручка — это функция построения, а не статичные метаданные. Точка
 * считается из уже построенных деталей, поэтому при смене мерок ручки
 * переезжают вместе с геометрией.
 */

/** Точка на плоскости детали, миллиметры. */
export const HandlePointSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});

/**
 * Характер взаимодействия ручки.
 *
 * - `line-segment-endpoint` — конец ребра; тянем вдоль ребра, меняется длина;
 * - `arc-center` — центр дуги; тянем от центра, меняется радиус;
 * - `bend-point` — управляющая точка кривой; меняется изгиб;
 * - `notch-mirror` — зеркальная надсечка;
 * - `dart-length` — длина вытачки (в отличие от «влажной усадки» — это
 *   именно вытачка).
 */
export const EditHandleTypeSchema = z.enum([
  "line-segment-endpoint",
  "arc-center",
  "bend-point",
  "notch-mirror",
  "dart-length",
]);

export type EditHandleType = z.infer<typeof EditHandleTypeSchema>;

/**
 * Направление, в котором ручка меняет параметр.
 *
 * `x` и `y` — только по одной оси; `free` — вдоль направления `dir`.
 */
export const EditHandleAxisSchema = z.enum(["x", "y", "free"]);

export type EditHandleAxis = z.infer<typeof EditHandleAxisSchema>;

/**
 * Ручка редактирования.
 *
 * `point` — точка в системе координат детали (миллиметры), за которую тянут.
 * `specPath` — путь к параметру спецификации: `lengthMm`, `flare.mm`.
 * `factor` — на сколько миллиметров меняется параметр на миллиметр движения.
 */
export const EditHandleSchema = z.object({
  /** Идентификатор ручки: он же идентификатор события правки. */
  id: z.string().min(1),
  /** Подпись для человека: «Длина юбки», «Расклешение». */
  label: z.string().min(1),
  /** Деталь, к которой относится ручка. */
  pieceId: z.string().min(1),
  /** Характер взаимодействия. */
  type: EditHandleTypeSchema,
  /** Точка на детали, миллиметры. */
  point: HandlePointSchema,
  /** Путь к параметру спецификации. */
  specPath: z.string().min(1),
  /** Направление изменения. */
  axis: EditHandleAxisSchema,
  /** Направление движения для `axis: "free"` (единичный вектор). */
  dir: HandlePointSchema.optional(),
  /** На сколько миллиметров меняется параметр на миллиметр движения. */
  factor: z.number().finite(),
  /** Нижняя граница параметра, миллиметры. */
  min: z.number().optional(),
  /** Верхняя граница параметра, миллиметры. */
  max: z.number().optional(),
});

export type EditHandle = z.infer<typeof EditHandleSchema>;

/**
 * Путь к параметру спецификации.
 *
 * Разделяется точками: `flare.mm` — это `spec.flare.mm`. Простые пути
 * (`lengthMm`) — частный случай.
 */
export function specPathParts(path: string): string[] {
  return path
    .split(".")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

/**
 * Читает числовой параметр по пути.
 *
 * Возвращает `undefined`, если путь не найден или значение не число: тихий
 * ноль здесь был бы хуже отсутствия значения — по нему нельзя понять, что
 * параметра нет.
 */
export function readSpecNumber(spec: unknown, path: string): number | undefined {
  const parts = specPathParts(path);
  if (parts.length === 0) return undefined;
  let current: unknown = spec;
  for (const part of parts) {
    if (!current || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === "number" && Number.isFinite(current) ? current : undefined;
}

/**
 * Записывает числовой параметр по пути, возвращая новую спецификацию.
 *
 * Исходный объект не меняется: спецификация — источник истины, и версия
 * должна остаться такой, какой её сохранили.
 */
export function writeSpecNumber(
  spec: Record<string, unknown>,
  path: string,
  value: number
): Record<string, unknown> {
  const parts = specPathParts(path);
  if (parts.length === 0) return { ...spec };

  const root: Record<string, unknown> = { ...spec };
  let current: Record<string, unknown> = root;
  for (const part of parts.slice(0, -1)) {
    const next = current[part];
    current[part] =
      next && typeof next === "object" && !Array.isArray(next)
        ? { ...(next as Record<string, unknown>) }
        : {};
    current = current[part] as Record<string, unknown>;
  }
  current[parts[parts.length - 1]] = value;
  return root;
}

/**
 * Насколько сместился параметр при перетаскивании ручки, миллиметры.
 *
 * Движение считается в системе координат детали: ось `x` — вправо, `y` —
 * вниз (как в SVG). Для `axis: "free"` берётся проекция движения на
 * направление `dir` ручки.
 */
export function handleDelta(handle: EditHandle, to: Point): number {
  const dx = to.x - handle.point.x;
  const dy = to.y - handle.point.y;
  switch (handle.axis) {
    case "x":
      return dx;
    case "y":
      return dy;
    case "free": {
      const dir = handle.dir ?? { x: 0, y: 1 };
      const length = Math.hypot(dir.x, dir.y);
      if (length === 0) return 0;
      return (dx * dir.x + dy * dir.y) / length;
    }
  }
}

/** Результат правки ручкой: новая спецификация и новое значение параметра. */
export type HandleDragResult = {
  /** Спецификация с новым значением параметра. */
  spec: Record<string, unknown>;
  /** Новое значение параметра. */
  value: number;
  /** На сколько изменился параметр, миллиметры. */
  delta: number;
};

/**
 * Переводит перетаскивание ручки в изменение параметра.
 *
 * Параметр не выходит за границы `min`/`max` ручки: если человек тянет
 * дальше, значение прижимается к границе, а не уезжает в бессмыслицу.
 */
export function applyHandleDrag(
  spec: DesignSpec | Record<string, unknown>,
  handle: EditHandle,
  to: Point
): HandleDragResult {
  const current = readSpecNumber(spec, handle.specPath) ?? 0;
  const delta = handleDelta(handle, to) * handle.factor;
  let value = current + delta;
  if (typeof handle.min === "number" && value < handle.min) value = handle.min;
  if (typeof handle.max === "number" && value > handle.max) value = handle.max;
  return {
    spec: writeSpecNumber(spec as Record<string, unknown>, handle.specPath, value),
    value,
    delta: value - current,
  };
}

/**
 * Ручки рецепта: что человек может тянуть на уже построенной выкройке.
 *
 * Функция получает мерки, спецификацию и построенные детали — ручки
 * считаются из той же геометрии, которую видит человек.
 */
export type HandleProvider = (
  measurements: Record<string, number>,
  spec: DesignSpec,
  pieces: PatternPiece[]
) => EditHandle[];
