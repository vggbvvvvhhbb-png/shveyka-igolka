import type { DesignSpec, PatternSet, RecipeOptions } from "@shveyka/core/pattern/contracts";
import { missingMeasurements } from "@shveyka/core/pattern/measurements";
import { ownBaseProvenance } from "@shveyka/core/pattern/provenance";
import { DEFAULT_SEAM_ALLOWANCE_MM, MissingMeasurementsError } from "./build-common";
import { recipeFor } from "./recipes";
import { runQc } from "./qc";
import { generateSeamGraphFromPieces } from "@shveyka/core/supplier/seam-graph";

/**
 * Припуск по умолчанию и ошибка «не хватает мерок» живут в `./build-common`:
 * браузерная сборка идёт без полного контроля, а эти две вещи должны быть
 * одними и теми же в обоих местах.
 */
export { DEFAULT_SEAM_ALLOWANCE_MM, MissingMeasurementsError };

/**
 * Сборка выкройки: спецификация + мерки → комплект деталей с отчётом
 * контролёра.
 *
 * Сборка всегда детерминирована: одни и те же мерки и спецификация дают одну и
 * ту же выкройку. Поэтому «прибавь 2 см к бёдрам» — это пересборка с новым
 * параметром, а не перерисовывание.
 */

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
  /**
   * Режим выпуска: несверенные пропорции базы блокируют выгрузку.
   *
   * Если не задан — берётся из переменной окружения `SHVEYKA_RELEASE`.
   */
  release?: boolean;
};

/**
 * Режим выпуска из переменной окружения.
 *
 * В релизе несверенные пропорции — ошибка, а не предупреждение: до выпуска
 * каждую пропорцию нужно либо сверить с референсом, либо подтвердить макетом.
 * В браузере переменной нет, поэтому обычная сборка выкройки ведёт себя как
 * всегда.
 */
function releaseMode(): boolean {
  if (typeof process === "undefined") return false;
  return process.env.SHVEYKA_RELEASE === "1";
}

/**
 * Строит комплект деталей.
 *
 * Порядок работы: рецепт → мерки → построение → контроль. Контроль — часть
 * сборки, а не отдельный шаг: выкройка с ошибкой не должна уйти дальше.
 */
export function buildPatternSet(input: BuildPatternInput): PatternSet {
  // Валидация: изделие должно быть в каталоге рецептов.
  const recipe = recipeFor(input.spec.garment);
  if (!recipe) {
    throw new Error(
      `Неизвестное изделие «${input.spec.garment}». Доступные: ${Object.keys(recipeFor)
        .filter((k) => k)
        .join(", ")}`
    );
  }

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

  // Генерируем граф швов для собственной базы, если он не задан в спеке.
  // Это позволяет гейту 1 (SEAM_MISMATCH) работать и для наших рецептов.
  const seams = input.spec.seams ?? generateSeamGraphFromPieces(pieces);
  const declaredSeams = seams.map((seam) => seam.id).filter((id): id is string => Boolean(id));

  const waistMeasure = input.measurements.waist;
  const expectedWaist =
    typeof waistMeasure === "number" ? waistMeasure + (options.modernEase.waistMm ?? 0) : undefined;

  const qc = runQc(pieces, input.spec, expectedWaist, input.measurements.hip, {
    measurements: input.measurements,
    sizeLimits: recipe.sizeLimits,
    release: input.release ?? releaseMode(),
    seams,
    declaredSeams,
  });

  // Provenance — обязательный атрибут выкройки (§3.3). У своей базы поставщик
  // один — мы сами, поэтому строка говорит честное: основа — наша база, мерки
  // — человека.
  const provenance = ownBaseProvenance({
    programId: recipe.id,
    measurements: input.measurements,
    options: { seamAllowanceMm: options.seamAllowanceMm },
  });

  return {
    id: input.id ?? "pattern",
    spec: input.spec,
    measurementSetId: input.measurementSetId ?? "measurements",
    pieces,
    version: input.version ?? 1,
    qc,
    provenance,
    seams,
  };
}
