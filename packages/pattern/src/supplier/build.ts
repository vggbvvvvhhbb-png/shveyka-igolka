import type { DesignSpec, PatternSet, SeamInterface } from "@shveyka/core/pattern/contracts";
import type { SupplierProgram } from "@shveyka/core/supplier/contract";
import { DEFAULT_SEAM_ALLOWANCE_MM, MissingMeasurementsError } from "../build";
import { runQc } from "../qc";
import { createFreesewingAdapter } from "./freesewing";

/**
 * Сборка выкройки на форме поставщика.
 *
 * Путь намеренно другой, а не «ещё один вызов `buildPatternSet`»: драфт
 * FreeSewing — тяжёлый и синхронный (FS-17), в браузере его строить нельзя,
 * поэтому сборка поставщика живёт на сервере и возвращает тот же `PatternSet`,
 * что и наша база. Дальше — наш канвас, наш PDF, наш контролёр.
 *
 * Мерки приходят в словаре поставщика: перевод наших мерок в словарь
 * FreeSewing покрывает лишь часть (§2.3), а форма студии спрашивает
 * поставщика напрямую.
 */

/** Вход сборки на форме поставщика. */
export type SupplierPatternBuildInput = {
  /** Спецификация изделия; в ней же живёт выбор основания (`spec.supplier`). */
  spec: DesignSpec;
  /** Мерки в словаре поставщика: миллиметры, для углов — градусы. */
  measurements: Record<string, number>;
  /** Опции шаблона в словаре поставщика. */
  options?: Record<string, number>;
  /** Идентификатор выкройки. */
  id?: string;
  /** Номер версии: каждая пересборка увеличивает его на один. */
  version?: number;
};

/** Что получилось. */
export type SupplierPattern = PatternSet & {
  /** Граф швов: явные пары рёбер. */
  seams: SeamInterface[];
  /** Что поставщик предупредил: срезанные опции, невыведенные интерфейсы. */
  warnings: string[];
  /** Опции после клампа: именно они определили геометрию. */
  achievedOptions: Record<string, number>;
};

/**
 * Собирает выкройку на форме поставщика.
 *
 * Шаги: выбор основания → сопоставление мерок → сборка → контроль. Модель
 * здесь не участвует: геометрия поставщика детерминирована, и слова от
 * модели могут только испортить чужую форму.
 */
export async function buildSupplierPattern(
  input: SupplierPatternBuildInput
): Promise<SupplierPattern> {
  const selection = input.spec.supplier;
  if (!selection) {
    throw new Error("В спецификации не выбрано основание: нечем строить.");
  }
  if (selection.supplierId !== "freesewing") {
    throw new Error(`Поставщик «${selection.supplierId}» не подключён.`);
  }

  const adapter = await createFreesewingAdapter();

  const program: SupplierProgram = {
    supplierId: adapter.id,
    templateId: selection.templateId,
    options: input.options ?? {},
    // Припуск — наш (FS-1, FS-14): у поставщика он по умолчанию отсутствует.
    seamAllowanceMm: input.spec.seamAllowanceMm ?? DEFAULT_SEAM_ALLOWANCE_MM,
  };

  const mapped = adapter.mapMeasurements(input.measurements, program);
  if (mapped.unmapped.length > 0) {
    throw new MissingMeasurementsError(mapped.unmapped);
  }

  const bundle = adapter.compile(program, mapped);

  // Контроль — наш, но в области «corpus»: у нашей базы нет рецепта для
  // чужого шаблона, и проверять «есть ли клапан кармана» по нашему списку
  // деталей бессмысленно. Проверяется наша геометрия: замкнутость контура и
  // припуск на швы. Проверки по нашим соглашениям об именах рёбер объявляются
  // неприменимыми, а не «пройденными».
  const qc = runQc(bundle.pieces, input.spec, undefined, undefined, {
    measurements: input.measurements,
    scope: "corpus",
  });

  return {
    id: input.id ?? "supplier",
    spec: input.spec,
    measurementSetId: "measurements",
    pieces: bundle.pieces,
    version: input.version ?? 1,
    qc,
    provenance: bundle.provenance,
    seams: bundle.seams,
    warnings: bundle.warnings,
    achievedOptions: bundle.achievedOptions,
  };
}
