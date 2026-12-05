import { z } from "zod";
import type { PatternPiece, SeamInterface } from "../pattern/contracts";

/**
 * Контракт поставщика формы — центральная абстракция V5.
 *
 * Поставщик — это внешний источник геометрии: FreeSewing, GarmentCode или
 * наша собственная база. Кто бы это ни был, у него есть один контракт и один
 * набор контрактных тестов (§2.3–§2.4). Пока контракт не существует,
 * «поставщик» — это отдельный кодовый путь со своими правилами, и ядро
 * перестаёт понимать, откуда пришла деталь.
 *
 * Правило раздела жёсткое: ядро не правит чужую форму (§1.4-1). Наш слой
 * отвечает за смысл — мерки, опции, соответствие, припуск, проверки.
 */

/**
 * Provenance — обязательный атрибут каждой выкройки (§3.3).
 *
 * Без него пользователь не может понять, что перед ним: выкройка неизвестного
 * происхождения выглядит как брак. С provenance человек видит, на чём
 * построена выкройка, и может проверить источник сам.
 */
export const ProvenanceSchema = z.object({
  /** Идентификатор поставщика: «freesewing», «garmentcode», «own-base». */
  supplierId: z.string().min(1),
  /** Версия поставщика: часть нашего продукта, а не строчка в package.json. */
  supplierVersion: z.string().min(1),
  /** Digest зафиксированного пакета или образа. */
  supplierDigest: z.string().min(1),
  /** Программа-якорь в корпусе поставщика: «brian», «jaeger». */
  baseProgramId: z.string().min(1),
  /**
   * Канонический дайджест входа: мерки и опции целиком (FS-15).
   *
   * Дайджест покрывает весь массив сеттингов, а не одну мерку: у поставщика
   * разные детали могут строиться разными мерками (multisets), и хэш,
   * покрывающий часть входа, даёт два разных изделия под одним ключом.
   */
  settingsDigest: z.string().min(1),
  /** Применённая дельта параметров относительно якоря. */
  delta: z.record(z.string(), z.number()),
  /**
   * Статус происхождения:
   * — `corpus` — форма взята из корпуса поставщика;
   * — `composed` — наша композиция поверх чужих компонентов;
   * — `extrapolated` — построено вне покрытия, со сверкой.
   */
  status: z.enum(["corpus", "extrapolated", "composed"]),
  /** Строка для интерфейса и PDF: «Основа: FreeSewing Jaeger v4.10.2, MIT, мерки ваши». */
  attribution: z.string().min(1),
});

export type Provenance = z.infer<typeof ProvenanceSchema>;

/**
 * Вход, который описывает одну сборку поставщика.
 *
 * Мерки — те, что ушли поставщику; опции — те, что реально применились
 * (после нашего клампа): именно они определили геометрию, поэтому и
 * хэшируются.
 */
export type CanonicalSettingsInput = {
  /** Программа якоря: «brian», «jaeger», «bent». */
  programId: string;
  /** Мерки в словаре поставщика, миллиметры. */
  measurements: Record<string, number>;
  /** Применённые опции в словаре поставщика. */
  options: Record<string, number>;
};

/**
 * Приведение числа к каноническому виду.
 *
 * Шесть знаков: миллиметры с точностью до микрона и доли опций в одном
 * формате. Фиксированная точность нужна, чтобы 900 и 900.0 не давали разные
 * дайджесты.
 */
function canonicalNumber(value: number): string {
  if (!Number.isFinite(value)) return "nonfinite";
  return value.toFixed(6);
}

/**
 * FNV-1a, 64 бита.
 *
 * Хэш считается в коде, а не библиотекой: ядро работает и в браузере, где
 * `node:crypto` недоступен. Для ключа кэша выкройки достаточно стойкости к
 * случайным совпадениям, а не криптостойкости.
 */
function fnv1a64(text: string): string {
  const offset = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  let hash = offset;
  for (let i = 0; i < text.length; i++) {
    hash ^= BigInt(text.charCodeAt(i));
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, "0");
}

/**
 * Канонический дайджест входа поставщика (FS-15).
 *
 * Ключи сортируются, числа приводятся к фиксированной точности: порядок
 * полей в объекте не должен менять идентичность сборки. Значение нечисловое
 * помечается словом `nonfinite` — выкройка с такой меркой не должна молча
 * делить ключ с нормальной.
 */
export function canonicalSettingsDigest(input: CanonicalSettingsInput): string {
  const lines: string[] = [`program=${input.programId}`];
  for (const key of Object.keys(input.measurements).sort()) {
    lines.push(`m:${key}=${canonicalNumber(input.measurements[key])}`);
  }
  for (const key of Object.keys(input.options).sort()) {
    lines.push(`o:${key}=${canonicalNumber(input.options[key])}`);
  }
  return fnv1a64(lines.join("\n"));
}

/**
 * Чем теряем точность при сопоставлении мерок.
 *
 * Потеря точности — не ошибка, а факт: наша «длина спины» и theirs
 * `hpsToWaistBack` — разные вещи, и молчаливая подмена означает ошибку в
 * несколько сантиметров, проходящую все внутренние проверки.
 */
export const MeasurementLossSchema = z.object({
  /** Наша мерка, из которой получили. */
  from: z.string(),
  /** Мерка поставщика, в которую получили. */
  to: z.string(),
  /** Характер потери. */
  kind: z.enum(["unit", "direction", "approximation", "missing"]),
  /** Пояснение для человека. */
  detail: z.string(),
  /** Допустимое расхождение, миллиметры. */
  toleranceMm: z.number().nonnegative().optional(),
});

export type MeasurementLoss = z.infer<typeof MeasurementLossSchema>;

/**
 * Сопоставленные мерки (§2.3).
 *
 * `unmapped` — не «предупреждение», а блокер: дизайн, которому нужна мерка,
 * которой у человека нет, построить нельзя. `derived` — мерки, которые
 * поставщик выводит сам; их инъекция запрещена (FS-6), иначе поставщик
 * пересчитает наше значение по-своему.
 */
export const MappedMeasurementsSchema = z.object({
  /** Мерки поставщика в его единицах (миллиметры). */
  mapped: z.record(z.string(), z.number()),
  /** Мерки, которых не хватает: список для блокера. */
  unmapped: z.array(z.string()),
  /** Мерки, которые поставщик выводит сам: инъекция запрещена. */
  derived: z.array(z.string()),
  /** Что потеряло точность. */
  lossy: z.array(MeasurementLossSchema),
});

export type MappedMeasurements = z.infer<typeof MappedMeasurementsSchema>;

/**
 * Возможности поставщика по одному шаблону — измеряются скриптом (§4.0).
 *
 * Поля заполняются только результатом прогона: заявленное «мы умеем» — не
 * факт, а отсутствие измерения.
 */
export const SupplierCapabilitySchema = z.object({
  /** Умеет ли поставщик рисовать припуск: `sa: 0` против `sa: 10`. */
  saSupport: z.enum(["none", "partial", "full"]),
  /** Соблюдает ли поставщик `expand`. */
  expandHonored: z.boolean(),
  /** Подменяет ли поставщик смысл мерок груди (plugin-bust). */
  bustPlugin: z.boolean(),
  /** Опции, которые молча срезались до границ диапазона (FS-4). */
  optionsClamped: z.array(z.string()),
  /** Применяет ли поставщик объявленные диапазоны опций вообще. */
  optionsClampApplied: z.boolean(),
  /**
   * Процентные опции, диапазон которых поставщик не применяет.
   *
   * На 4.10.2 измерено: часть шаблонов (Brian, Bent) диапазоны игнорирует,
   * часть (Jaeger) применяет. Значит ограничивать опции обязаны мы — иначе
   * одна опция вне диапазона даёт выкройку-мусор.
   */
  optionsRangeNotEnforced: z.array(z.string()),
  /** Мерки, без которых шаблон не строится. */
  measurementsRequired: z.array(z.string()),
  /** Мерки, без которых шаблон строится, но иначе. */
  measurementsOptional: z.array(z.string()).default([]),
  /** Сколько деталей в комплекте. */
  partsCount: z.number().int().nonnegative(),
  /** Есть ли долевая. */
  hasGrainline: z.boolean(),
  /** Есть ли надсечки. */
  hasNotches: z.boolean(),
  /** Детали, кроящиеся по сгибу. */
  foldParts: z.array(z.string()),
  /** Статус огибающей по этому шаблону. */
  envelopeStatus: z.enum(["full", "provisional", "none"]),
});

export type SupplierCapability = z.infer<typeof SupplierCapabilitySchema>;

/**
 * Матрица возможностей: что умеет каждый шаблон каждого поставщика.
 *
 * Генерируется скриптом прогона, руками не пишется (§4.0). Пока прогон не
 * состоялся, `status` = «unprobed», и матрица пуста: заявлять поддержку того,
 * что не измерено, нельзя (гейт 24).
 */
export const CapabilityMatrixSchema = z.object({
  /** Скрипт-генератор. */
  generator: z.string().min(1),
  /** Статус генератора: «planned@iteration-2». */
  generatorStatus: z.string().optional(),
  /** Когда измерено; null — прогона не было. */
  probedAt: z.string().nullable(),
  /** Статус матрицы: «unprobed» или «probed». */
  status: z.enum(["unprobed", "probed"]),
  /** Версия формата матрицы. */
  version: z.string().optional(),
  /** Ключ: «freesewing@4.10.2» → шаблон → возможности. */
  suppliers: z.record(z.string(), z.record(z.string(), SupplierCapabilitySchema)),
  /** Пояснение для человека. */
  note: z.string().optional(),
});

export type CapabilityMatrix = z.infer<typeof CapabilityMatrixSchema>;

/**
 * Программа поставщика — указатель на программу в корпусе.
 *
 * Это не второй предметный IR: здесь нет ни мерок в миллиметрах, ни
 * правил построения, только имя шаблона и его параметры в словаре
 * поставщика. Программа ядра остаётся в `pattern/program.ts` (§1.5).
 */
export const SupplierProgramSchema = z.object({
  /** Поставщик, который строит. */
  supplierId: z.string().min(1),
  /** Шаблон в корпусе поставщика: «brian», «jaeger», «bent». */
  templateId: z.string().min(1),
  /**
   * Параметры в словаре поставщика (те же имена, что у опций дизайна).
   */
  options: z.record(z.string(), z.number()).default({}),
  /**
   * Припуск, который применяем мы к линии шва поставщика.
   *
   * Припуск — наш (владелец один), но величину задаёт запрос: это параметр
   * изделия, а не норма контролёра.
   */
  seamAllowanceMm: z.number().min(0).max(40).default(10),
});

export type SupplierProgram = z.infer<typeof SupplierProgramSchema>;

/**
 * Комплект геометрии поставщика.
 *
 * Детали — в нашем контракте `PatternPiece`, а не в чужом формате: иначе
 * проверки качества, печать и раскладка учат каждое чужое представление
 * отдельно, и на втором поставщике всё ломается.
 */
export interface GeometryBundle {
  /** Детали выкройки в нашем контракте. */
  pieces: PatternPiece[];
  /** Граф швов: явные пары рёбер (§Б.2). */
  seams: SeamInterface[];
  /**
   * Владелец припуска: ровно один (§CT-5).
   *
   * `supplier` — припуск нарисован поставщиком; `own` — припуск считаем мы
   * по линии шва. Два владельца дают двойной припуск, и это не ловится
   * никакой проверкой формы.
   */
  allowanceOwner: "supplier" | "own";
  /** Откуда взялась выкройка. */
  provenance: Provenance;
  /**
   * Прочитанные обратно опции (§FS-4).
   *
   * Кламп меняет результат при том же входе: без read-back два разных
   * запроса дают разные выкройки под одним и тем же хэшем.
   */
  achievedOptions: Record<string, number>;
  /** Что не удалось сопоставить или что требует внимания. */
  warnings: string[];
}

/** Здоровье поставщика: нужен для решения «идти к нему или деградировать» (§10.7). */
export const SupplierHealthSchema = z.object({
  ok: z.boolean(),
  /** 95-й перцентиль времени построения, мс. */
  p95ms: z.number().nonnegative(),
  /** Время холодного старта, мс. */
  coldStartMs: z.number().nonnegative(),
});

export type SupplierHealth = z.infer<typeof SupplierHealthSchema>;

/**
 * Поставщик формы.
 *
 * Реализация обязана пройти Contract Test Kit (§2.4): новый поставщик без
 * зелёного набора тестов не подключается.
 */
export interface SupplierAdapter {
  /** Идентификатор: «freesewing», «garmentcode», «own-base». */
  readonly id: string;
  /** Версия поставщика. */
  readonly version: string;
  /** Digest зафиксированного пакета или образа. */
  readonly digest: string;
  /** SPDX-лицензия кода. */
  readonly licenseCode: string;
  /** Права на данные и геометрию: «NOASSERTION», если не проверено. */
  readonly licenseData: string;
  /** Измеренные возможности: только из прогона (§4.0). */
  capabilities(): CapabilityMatrix;
  /**
   * Сопоставление мерок: что перевели, чего не хватило, что потеряло точность.
   *
   * Программа передаётся, потому что список необходимых мерок знает шаблон
   * поставщика, а не наш словарь: без программы «не хватает мерок» не из чего
   * вывести.
   */
  mapMeasurements(
    measurements: Record<string, number>,
    program?: SupplierProgram
  ): MappedMeasurements;
  /** Построение геометрии по программе поставщика. */
  compile(program: SupplierProgram, mapped: MappedMeasurements): GeometryBundle;
  /** Здоровье поставщика. */
  health(): SupplierHealth;
}
