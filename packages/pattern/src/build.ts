import type { DesignSpec, PatternSet, RecipeOptions } from "@shveyka/core/pattern/contracts";
import { missingMeasurements } from "@shveyka/core/pattern/measurements";
import { runQc } from "./qc";
import { recipeFor } from "./recipes";

/**
 * Сборка выкройки: спецификация + мерки → комплект деталей с отчётом
 * контролёра.
 *
 * Сборка всегда детерминирована: одни и те же мерки и спецификация дают одну и
 * ту же выкройку. Поэтому «прибавь 2 см к бёдрам» — это пересборка с новым
 * параметром, а не перерисовывание.
 */

/** Припуск по умолчанию, миллиметры (⅜″ по Zeisler). */
export const DEFAULT_SEAM_ALLOWANCE_MM = 10;

/** Не хватает мерок: ошибка данных, а не падение в середине расчёта. */
export class MissingMeasurementsError extends Error {
  readonly missing: string[];

  constructor(missing: string[]) {
    super(`Не хватает мерок: ${missing.join(", ")}. Заполните их в форме — и выкройка построится.`);
    this.name = "MissingMeasurementsError";
    this.missing = missing;
  }
}

export type BuildPatternInput = {
  spec: DesignSpec;
  /** Мерки в миллиметрах. */
  measurements: Record<string, number>;
  /** Идентификатор набора мерок — записывается в комплект выкройки. */
  measurementSetId?: string;
  /** Идентификатор выкройки. */
  id?: string;
  /** Номер версии: каждая пересборка увеличивает его на один. */
  version?: number;
  /** Переопределение прибавок и припуска. */
  options?: Partial<RecipeOptions>;
};

/**
 * Строит комплект деталей.
 *
 * Порядок работы: рецепт → мерки → построение → контроль. Контроль — часть
 * сборки, а не отдельный шаг: выкройка с ошибкой не должна уйти дальше.
 */
export function buildPatternSet(input: BuildPatternInput): PatternSet {
  const recipe = recipeFor(input.spec.garment);

  const missing = missingMeasurements(input.measurements, recipe.requiredMeasurements);
  if (missing.length > 0) {
    throw new MissingMeasurementsError(missing);
  }

  const ease = recipe.ease?.(input.spec) ?? {};
  const options: RecipeOptions = {
    modernEase: { ...ease, ...(input.options?.modernEase ?? {}) },
    seamAllowanceMm:
      input.spec.seamAllowanceMm ?? input.options?.seamAllowanceMm ?? DEFAULT_SEAM_ALLOWANCE_MM,
    label: input.options?.label,
  };

  const pieces = recipe.build(input.measurements, input.spec, options);

  const waistMeasure = input.measurements.waist;
  const expectedWaist =
    typeof waistMeasure === "number" ? waistMeasure + (options.modernEase.waistMm ?? 0) : undefined;

  const qc = runQc(pieces, input.spec, expectedWaist, input.measurements.hip, {
    measurements: input.measurements,
    sizeLimits: recipe.sizeLimits,
  });

  return {
    id: input.id ?? "pattern",
    spec: input.spec,
    measurementSetId: input.measurementSetId ?? "measurements",
    pieces,
    version: input.version ?? 1,
    qc,
  };
}
