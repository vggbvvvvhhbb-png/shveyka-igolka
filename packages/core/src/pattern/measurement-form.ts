import { MEASUREMENT_LABELS } from "./measurements";
import { TROUSERS_MEASUREMENTS, TROUSERS_REQUIRED_MEASUREMENTS } from "./trousers";

/**
 * Форма мерок по изделию.
 *
 * Форма спрашивает ровно то, что нужно построению, и не больше: обхват груди
 * у брюк — лишний вопрос, а длина шага и глубина сидения — необходимые. Набор
 * полей определяется изделием, а не «всегда четыре мерки».
 *
 * Мягкие флаги — это подсказки, а не отказ: мерки снимает человек, и подозрительное
 * значение стоит показать, а не запретить.
 */

/** Поле формы: одна мерка и всё, что человеку нужно про неё знать. */
export type MeasurementField = {
  /** Канонический ключ мерки. */
  key: string;
  /** Подпись для человека. */
  label: string;
  /** Как мерить — если методика это описывает. */
  hint?: string;
  /** Обязательна ли для построения. */
  required: boolean;
};

/** Форма мерок одного изделия. */
export type GarmentMeasurementForm = {
  /** Ключ изделия. */
  garmentKey: string;
  /** Подпись изделия для человека. */
  label: string;
  /** Поля формы — в том порядке, в котором их удобно снимать. */
  fields: MeasurementField[];
  /** Мерки, которые для этого изделия не используются. */
  unused: string[];
};

/** Ключ изделия «брюки». */
export const TROUSERS_GARMENT_KEY = "trousers";

/** Ключ изделия «по замыслу» — всё, для чего отдельного набора мерок нет. */
export const CUSTOM_GARMENT_KEY = "custom";

/**
 * Мерки, которые нужны любому изделию с талией: обхват талии и обхват бёдер.
 */
const BASE_FIELDS = ["waist", "hip"] as const;

/** Мерки по замыслу: талия, бёдра, грудь, талия–колено, длина спины, обхват руки, подмышечная длина, обхват шеи. */
const CUSTOM_FIELDS = [
  ...BASE_FIELDS,
  "bust",
  "waistToKnee",
  "backLength",
  "armGirth",
  "underarmLength",
  "neckGirth",
] as const;

/** Подсказка «как мерить» из словаря брюк. */
function trousersHint(key: string): string | undefined {
  return TROUSERS_MEASUREMENTS.find((def) => def.key === key)?.howToRu;
}

/**
 * Поля формы для изделия.
 *
 * Для брюк набор взят из словаря мерок брюк: шесть обязательных мерок плюс
 * необязательный внутренний шаг. Для остальных изделий — базовый набор.
 */
export function measurementFormFor(garmentKey: string | null): GarmentMeasurementForm {
  if (garmentKey === TROUSERS_GARMENT_KEY) {
    const optional = TROUSERS_MEASUREMENTS.filter((def) => !def.required).map((def) => def.key);
    const keys = [...BASE_FIELDS, ...TROUSERS_REQUIRED_MEASUREMENTS, ...optional];
    return {
      garmentKey: TROUSERS_GARMENT_KEY,
      label: "Брюки",
      fields: keys.map((key) => ({
        key,
        label: MEASUREMENT_LABELS[key as keyof typeof MEASUREMENT_LABELS] ?? key,
        ...(trousersHint(key) ? { hint: trousersHint(key) } : {}),
        required: TROUSERS_REQUIRED_MEASUREMENTS.includes(key),
      })),
      unused: ["bust", "waistToKnee"],
    };
  }

  return {
    garmentKey: garmentKey ?? CUSTOM_GARMENT_KEY,
    label: "Изделие по замыслу",
    fields: CUSTOM_FIELDS.map((key) => ({
      key,
      label: MEASUREMENT_LABELS[key],
      required: true,
    })),
    unused: [],
  };
}

/**
 * Изделие, о котором говорит замысел.
 *
 * Определение нужно форме: пока человек не описал изделие, набор мерок не
 * известен, а спросить «обхват груди» у человека, который шьёт брюки, — лишний
 * вопрос. Определение по слову — грубое, поэтому всерьёз воспринимать его не
 * стоит: сервер всё равно проверяет план по меркам.
 */
export function detectGarmentKey(intent: string): string | null {
  if (/брюк|штаны|шорты|джинс/i.test(intent)) return TROUSERS_GARMENT_KEY;
  return null;
}

/**
 * Мягкие флаги по набору мерок.
 *
 * Это подсказки, а не отказ: сборка от них не блокируется.
 */
export function measurementFlags(
  values: Record<string, number>,
  garmentKey: string | null
): string[] {
  const flags: string[] = [];
  const waist = values.waist;
  const hip = values.hip;

  if (typeof waist === "number" && typeof hip === "number" && Math.abs(waist - hip) < 20) {
    flags.push(
      `Проверьте: талия (${Math.round(waist)} мм) почти равна бёдрам (${Math.round(hip)} мм). ` +
        `У брюк это бывает, у юбок — почти никогда.`
    );
  }

  const waistToKnee = values.waistToKnee;
  if (typeof waistToKnee === "number" && waistToKnee < 450) {
    flags.push(
      `Проверьте длину: от талии до колена ${Math.round(waistToKnee)} мм — это меньше ` +
        `450 мм, то есть примерно до середины бедра.`
    );
  }

  if (garmentKey === TROUSERS_GARMENT_KEY && typeof values.bust === "number") {
    flags.push("Обхват груди для брюк не используется — эту мерку можно убрать.");
  }

  return flags;
}
