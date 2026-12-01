import { z } from "zod";

/**
 * Передача мерок в OpenSloper: наши ключи → их ключи.
 *
 * Наша геометрия в OpenSloper не переносится: движок строит свою основу сам.
 * Переносятся только мерки — и только те, у которых есть **ровное** соответствие
 * в каталоге OpenSloper (`data/measurement-catalogue.json`, ветка `development`).
 *
 * Правило честности: если смысл мерки у нас и у них разный, она не переносится
 * вовсе. Например:
 *
 * - `backWidth` — у нас ширина спины «поперёк лопаток», у них `across_back` —
 *   «поперёк спины»; уровень снятия может различаться, и подставленное число
 *   построит у них другую основу, чем мы имели в виду;
 * - `underarmLength` и `underarmToDart` — соответствия в каталоге нет;
 * - мерки Пивника (`pivnick*`) — плоские ширины «от бока до бока», а в OpenSloper
 *   те же величины названы обхватами; смешивать их — значит врать движку.
 *
 * Неперенесённые мерки не теряются молча: они попадают в отчёт отдельным
 * списком, чтобы человек видел, что второе мнение считалось не по всем данным.
 */

/**
 * Ключи каталога OpenSloper, которыми мы пользуемся.
 *
 * Список — выдержка из `data/measurement-catalogue.json` проекта OpenSloper
 * (версия 0.10.0, ветка `development`, проверено 01.12.2026).
 */
export const OPENSLOPER_MEASUREMENT_KEYS = [
  "height",
  "bust_circumference",
  "waist_circumference",
  "hip_circumference",
  "neck_circumference",
  "shoulder_length",
  "neck_back_to_waist",
  "armpit_to_waist",
  "waist_to_knee",
  "waist_to_floor",
] as const;

/** Ключ мерки в каталоге OpenSloper. */
export type OpenSloperMeasurementKey = (typeof OPENSLOPER_MEASUREMENT_KEYS)[number];

/** Наша мерка и её точный перевод в OpenSloper. */
export type MeasurementMapping = {
  /** Наш канонический ключ. */
  ours: string;
  /** Имя в каталоге OpenSloper. */
  theirs: OpenSloperMeasurementKey;
  /**
   * Короткое имя из учебных примеров OpenSloper.
   *
   * Учебные блоки ждут не каталожные имена, а короткие (`waist`, `hip` — так
   * выглядит `examples/skirt-block/skirt.slm`). Поэтому для обхватов мы шлём
   * оба имени: блок возьмёт то, которое знает, а лишнее имя — просто число в
   * наборе мерок.
   */
  alias?: string;
  /** Почему переносим именно так. */
  note: string;
};

/**
 * Таблица соответствия.
 *
 * Порядок важен: файл `.slm` пишется в этом порядке, и так отчёт читается
 * глазами без сортировки.
 */
export const MEASUREMENT_MAPPING: readonly MeasurementMapping[] = [
  {
    ours: "height",
    theirs: "height",
    note: "рост — в обеих системах одно и то же",
  },
  {
    ours: "bust",
    theirs: "bust_circumference",
    alias: "bust",
    note: "обхват груди",
  },
  {
    ours: "waist",
    theirs: "waist_circumference",
    alias: "waist",
    note: "обхват талии",
  },
  {
    ours: "hip",
    theirs: "hip_circumference",
    alias: "hip",
    note: "обхват бёдер",
  },
  {
    ours: "neckGirth",
    theirs: "neck_circumference",
    note: "обхват шеи",
  },
  {
    ours: "shoulderLength",
    theirs: "shoulder_length",
    note: "длина плеча",
  },
  {
    ours: "backLength",
    theirs: "neck_back_to_waist",
    note: "длина от шеи до талии сзади",
  },
  {
    ours: "armholeDepth",
    theirs: "armpit_to_waist",
    note: "глубина проймы: от подмышки до талии",
  },
  {
    ours: "waistToKnee",
    theirs: "waist_to_knee",
    note: "от талии до колена",
  },
  {
    ours: "waistToFloor",
    theirs: "waist_to_floor",
    note: "от талии до пола",
  },
];

/**
 * Мерка, у которой нет соответствия в OpenSloper.
 *
 * Это ошибка данных, а не падение: вызывающий код решает, пропустить мерку или
 * отказать.
 */
export class UnknownMeasurementError extends Error {
  readonly key: string;

  constructor(key: string) {
    super(`Мерку «${key}» нельзя передать в OpenSloper: такого ключа нет в сопоставлении.`);
    this.name = "UnknownMeasurementError";
    this.key = key;
  }
}

/**
 * Имя мерки OpenSloper по нашему ключу.
 *
 * Бросает `UnknownMeasurementError`, если соответствия нет: угадывать нельзя.
 */
export function openSloperKeyFor(ours: string): OpenSloperMeasurementKey {
  const mapping = MEASUREMENT_MAPPING.find((item) => item.ours === ours);
  if (!mapping) throw new UnknownMeasurementError(ours);
  return mapping.theirs;
}

/** Мерка в файле `.slm`. */
export type SlmMeasurement = {
  key: string;
  value: number;
};

/** Что удалось перенести, а что — нет. */
export type MappedMeasurements = {
  /** Мерки для файла `.slm`. */
  measurements: SlmMeasurement[];
  /** Наши мерки, которые перенести нельзя: почему — в `reason`. */
  skipped: { key: string; reason: string }[];
};

/**
 * Почему конкретную нашу мерку не переносят.
 *
 * Список явный: когда в него попадает новая мерка, её место видно сразу, а не
 * по факту «движок чего-то не понял».
 */
const NOT_TRANSFERRED: Record<string, string> = {
  backWidth:
    "у нас это ширина спины «поперёк лопаток», у OpenSloper `across_back` — «поперёк спины»: уровень снятия может различаться",
  armGirth:
    "обхват руки снимают в разных местах, а в каталоге OpenSloper есть только обхват верхней части руки",
  underarmLength: "в каталоге OpenSloper нет соответствия длине подмышечной линии",
  underarmToDart: "в каталоге OpenSloper нет соответствия расстоянию до вытачки",
};

/**
 * Переносит наши мерки в набор OpenSloper.
 *
 * `overrides` задаёт имена для конкретной нашей мерки: иногда блок ждёт своё
 * имя, и переопределение позволяет обойтись без правки кода. Ключ — наш ключ,
 * значение — список имён, которые уйдут в файл.
 */
export function mapMeasurements(
  values: Record<string, number>,
  overrides?: Record<string, string[]>
): MappedMeasurements {
  const measurements: SlmMeasurement[] = [];
  const skipped: { key: string; reason: string }[] = [];

  for (const mapping of MEASUREMENT_MAPPING) {
    const value = values[mapping.ours];
    const override = overrides?.[mapping.ours];
    if (override && override.length > 0) {
      if (typeof value !== "number" || !Number.isFinite(value)) continue;
      for (const key of override) measurements.push({ key, value });
      continue;
    }
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    measurements.push({ key: mapping.theirs, value });
    if (mapping.alias) measurements.push({ key: mapping.alias, value });
  }

  for (const [key, reason] of Object.entries(NOT_TRANSFERRED)) {
    const value = values[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      skipped.push({ key, reason });
    }
  }

  return { measurements, skipped };
}

/** Схема файла `.slm`: формат OpenSloper для набора мерок. */
export const SlmDocumentSchema = z.object({
  format: z.literal("measurements"),
  version: z.literal(1),
  units: z.literal("mm"),
  name: z.string().min(1),
  measurements: z
    .array(
      z.object({
        key: z.string().min(1),
        value: z.number().finite(),
      })
    )
    .min(1),
});

/** Файл `.slm` в виде объекта. */
export type SlmDocument = z.infer<typeof SlmDocumentSchema>;

/**
 * Собирает документ `.slm` и проверяет его схемой.
 *
 * Проверка здесь, а не в движке: файл наш, и если в нём опечатка, узнать об
 * этом дешевле, чем разбирать сообщение чужой программы.
 */
export function buildSlmDocument(input: {
  name: string;
  measurements: SlmMeasurement[];
}): SlmDocument {
  const parsed = SlmDocumentSchema.safeParse({
    format: "measurements",
    version: 1,
    units: "mm",
    name: input.name,
    measurements: input.measurements,
  });
  if (!parsed.success) {
    throw new Error("Набор мерок не проходит проверку формата OpenSloper.");
  }
  return parsed.data;
}

/** Текст файла `.slm`: UTF-8 JSON с переводом строки в конце. */
export function serializeSlm(document: SlmDocument): string {
  return `${JSON.stringify(document, null, 2)}\n`;
}
