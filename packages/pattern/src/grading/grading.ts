import type { DesignSpec, PatternSet } from "@shveyka/core/pattern/contracts";
import {
  applyScaleToMeasurements,
  sizeFromMeasurement,
  type GradeScale,
} from "@shveyka/core/pattern/grading";
import { buildPatternSet } from "../build";

/**
 * Градация выкройки: та же выкройка, посчитанная под другой размер.
 *
 * Градация — это пересборка, а не растягивание. Точки готового чертежа
 * двигать нельзя: припуски, надсечки и линия талии после растяжения
 * останутся от старого размера. Поэтому правила меняют мерки, а детали
 * строятся заново тем же рецептом, что и базовая выкройка.
 *
 * Длина изделия при градации не меняется: длина — это решение человека, а не
 * следствие размера.
 */

/** Что нужно для градации. */
export type GradePatternInput = {
  /** Спецификация базовой выкройки. */
  spec: DesignSpec;
  /** Мерки в базовом размере, миллиметры. */
  measurements: Record<string, number>;
  /** Шкала градации. */
  scale: GradeScale;
  /** Размер, который нужно построить. */
  targetSize: number;
  /** Размер, в котором сняты мерки; по умолчанию — базовый размер шкалы. */
  baseSize?: number;
};

/** Строит выкройку целевого размера по шкале градации. */
export function gradePattern(input: GradePatternInput): PatternSet {
  const fromSize = input.baseSize ?? input.scale.baseSize;
  const measurements = applyScaleToMeasurements(
    input.scale,
    fromSize,
    input.targetSize,
    input.measurements
  );

  return buildPatternSet({
    spec: input.spec,
    measurements,
    id: `grade-${input.targetSize}`,
    version: 1,
  });
}

/**
 * Размер человека по его меркам.
 *
 * Считается по каждой мерке отдельно: если мерки противоречат друг другу
 * (например, талия от 46-го размера, а бёдра от 44-го), человек это увидит
 * в отчёте — молча усреднять такие расхождения нельзя.
 */
export function sizesByMeasurement(
  scale: GradeScale,
  measurements: Record<string, number>
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const rule of scale.rules) {
    const size = sizeFromMeasurement(scale, measurements, rule.target);
    if (size !== null) result[rule.target] = size;
  }
  return result;
}
