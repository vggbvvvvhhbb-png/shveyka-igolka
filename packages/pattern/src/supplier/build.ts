import type { DesignSpec, PatternSet, SeamInterface } from "@shveyka/core/pattern/contracts";
import type { SupplierProgram } from "@shveyka/core/supplier/contract";
import { DEFAULT_SEAM_ALLOWANCE_MM, MissingMeasurementsError } from "../build";
import { runQc } from "../qc";
import { fitAllowance } from "./allowance";
import { createFreesewingAdapter } from "./freesewing";
import { notIssuableIssue } from "./issuability";
import { seamTableFor } from "./seam-table";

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

  // Припуск вменяем в деталь: на узких деталях чужой формы общий припуск не
  // помещается, и запрещать выгрузку из-за этого — значит отдать файл, который
  // нельзя вырезать. Припуск наш, значит и вменять его нам (см.
  // `supplier/allowance.ts`).
  const warnings = [...bundle.warnings];
  const pieces = bundle.pieces.map((piece) => {
    const fitted = fitAllowance(piece, program.seamAllowanceMm);
    if (fitted.reduced) {
      warnings.push(
        `Деталь «${piece.name}»: припуск уменьшен с ${program.seamAllowanceMm} мм до ${fitted.mm} мм — ` +
          `больший в эту деталь не помещается` +
          (fitted.atFloor ? " (ниже 3 мм кроить нечем)" : "")
      );
    }
    return fitted.piece;
  });

  // Контроль — наш, но в области «corpus»: у нашей базы нет рецепта для
  // чужого шаблона, и проверять «есть ли клапан кармана» по нашему списку
  // деталей бессмысленно. Проверяется наша геометрия: замкнутость контура и
  // припуск на швы. Проверки по нашим соглашениям об именах рёбер объявляются
  // неприменимыми, а не «пройденными». Граф швов при этом проверяется: он
  // принадлежит форме, и пустой граф — это выключенный датчик, а не зелёный
  // отчёт.
  const qc = runQc(pieces, input.spec, undefined, undefined, {
    measurements: input.measurements,
    scope: "corpus",
    seams: bundle.seams,
    // Второй источник правды о составе швов: таблица соответствия. Если шов
    // из таблицы не попал в граф (поставщик переименовал ребро), сверка
    // скажет об этом ошибкой, а не предупреждением.
    declaredSeams: seamTableFor(selection.templateId)?.seams.map((seam) => seam.id) ?? [],
  });

  // Комплектность по факту выхода (FS-8, CT-12): поставщик отдал деталь, а мы
  // не смогли её прочитать — контур у таких деталей лежит не в пути `seam`, а
  // собран из смысловых путей. Такое изделие неполно: сшить его нельзя, и
  // молча отдать его — значит отдать брак.
  const dropped = bundle.droppedParts ?? [];
  if (dropped.length > 0) {
    qc.issues.push({
      level: "error",
      code: "INCOMPLETE_SET",
      human:
        `Поставщик отдал детали, которые мы не смогли прочитать: ${dropped.join(", ")}. ` +
        `Комплект неполон, и сшить такое изделие нельзя.`,
      pieces: [],
    });
    qc.passed = false;
  }

  // Форму, которую нельзя выдавать, помечаем явно. Гейт уже показал ошибку
  // припуска, но человеку нужен ответ «почему это изделие не выдаётся» —
  // и ответ лежит в реестре, а не в коде (см. `supplier/issuability.ts`).
  const notIssuable = notIssuableIssue(selection.templateId);
  if (notIssuable) {
    qc.issues.push(notIssuable);
    qc.passed = false;
  }

  return {
    id: input.id ?? "supplier",
    spec: input.spec,
    measurementSetId: "measurements",
    pieces,
    version: input.version ?? 1,
    qc,
    provenance: bundle.provenance,
    seams: bundle.seams,
    warnings,
    achievedOptions: bundle.achievedOptions,
  };
}
