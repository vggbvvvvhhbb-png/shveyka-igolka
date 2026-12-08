import type { DesignSpec, PatternSet, RecipeOptions } from "@shveyka/core/pattern/contracts";
import { missingMeasurements } from "@shveyka/core/pattern/measurements";
import { ownBaseProvenance } from "@shveyka/core/pattern/provenance";
import { recipeFor } from "./recipes";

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
 * Клиентская сборка выкройки: без QC (контроль — на сервере).
 *
 * В браузере мы не можем использовать полный QC: он тянет @shveyka/core/supplier/seam-graph
 * → node:path. Для мгновенного превью достаточно геометрии; полный контроль делает API.
 */
export function buildPatternSetClient(input: BuildPatternInput): PatternSet {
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

  // Простой заглушечный QC: «проверка не выполнялась в браузере»
  const qc = {
    issues: [
      {
        level: "info" as const,
        code: "QC_CLIENT_SKIP",
        human: "Полный контроль выкройки выполняется на сервере при выгрузке PDF.",
        pieces: [],
      },
    ],
    passed: true,
  };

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
  };
}

export type { PatternSet } from "@shveyka/core/pattern/contracts";
