import { toMillimeters } from "./units";
import {
  PIVNICK_MEASUREMENT_KEYS,
  pivnickLabels,
  pivnickRanges,
  type PivnickMeasurementKey,
} from "./pivnick";
import {
  TROUSERS_MEASUREMENT_KEYS,
  trousersLabels,
  trousersRanges,
  type TrousersMeasurementKey,
} from "./trousers";

/**
 * Мерки пользователя: канонические ключи, подписи и проверки.
 *
 * Ключи — английские идентификаторы (их используют рецепты и агент-«Мерщик»),
 * подписи — русские (их видит человек в форме). Мерки нужны не «все сразу»:
 * каждый рецепт объявляет свои `requiredMeasurements`, а недостающая мерка —
 * это ошибка схемы, а не падение в середине расчёта.
 */

/**
 * Канонические ключи мерок, которые умеет понимать ядро.
 *
 * Мерки основа лифа (Пивник, плоские ширины «от бока до бока») живут в этом
 * же словаре: рецепт объявляет нужные ключи, и «не хватает мерки» остаётся
 * ошибкой данных, а не падением в середине расчёта.
 */
export const MEASUREMENT_KEYS = [
  "height",
  "bust",
  "waist",
  "hip",
  "backLength",
  "backWidth",
  "shoulderLength",
  "armholeDepth",
  "neckGirth",
  "armGirth",
  "underarmLength",
  "underarmToDart",
  "waistToKnee",
  "waistToFloor",
  ...PIVNICK_MEASUREMENT_KEYS,
  ...TROUSERS_MEASUREMENT_KEYS,
] as const;

export type MeasurementKey = (typeof MEASUREMENT_KEYS)[number];

/**
 * Подписи мерок для интерфейса.
 *
 * Словарь разделён на три части: обычные мерки, мерки основы лифа (Пивник) и
 * мерки брюк (Пивник, глава XX). Разделение нужно для проверки полноты:
 * TypeScript требует подпись у каждого ключа, и забыть про новую мерку
 * невозможно.
 */
type BaseMeasurementKey = Exclude<MeasurementKey, PivnickMeasurementKey | TrousersMeasurementKey>;

const BASE_LABELS: Record<BaseMeasurementKey, string> = {
  height: "Рост",
  bust: "Обхват груди",
  waist: "Обхват талии",
  hip: "Обхват бёдер",
  backLength: "Длина спины (от шеи до талии)",
  backWidth: "Ширина спины (поперёк лопаток)",
  shoulderLength: "Длина плеча",
  armholeDepth: "Глубина проймы",
  neckGirth: "Обхват шеи",
  armGirth: "Обхват руки",
  underarmLength: "Длина подмышечной линии",
  underarmToDart: "От подмышки до линии вытачки",
  waistToKnee: "От талии до колена",
  waistToFloor: "От талии до пола",
};

export const MEASUREMENT_LABELS: Record<MeasurementKey, string> = {
  ...BASE_LABELS,
  // Мерки основы лифа (Пивник) — плоские ширины, не обхваты.
  ...pivnickLabels(),
  // Мерки брюк (Пивник, глава XX).
  ...trousersLabels(),
};

/**
 * Разумные диапазоны мерок в миллиметрах.
 *
 * Это не «размерные сетки», а границы правдоподобия: мерка вне диапазона —
 * почти наверняка опечатка (например, обхват груди 350 мм), и такой набор
 * мерок лучше показать пользователю как требующий проверки, чем молча
 * построить по нему выкройку.
 */
const BASE_RANGES: Record<BaseMeasurementKey, { min: number; max: number }> = {
  height: { min: 900, max: 2000 },
  bust: { min: 500, max: 1600 },
  waist: { min: 400, max: 1500 },
  hip: { min: 500, max: 1700 },
  backLength: { min: 250, max: 700 },
  backWidth: { min: 150, max: 500 },
  shoulderLength: { min: 90, max: 180 },
  armholeDepth: { min: 120, max: 350 },
  neckGirth: { min: 280, max: 600 },
  armGirth: { min: 200, max: 700 },
  underarmLength: { min: 150, max: 500 },
  underarmToDart: { min: 250, max: 600 },
  waistToKnee: { min: 350, max: 900 },
  waistToFloor: { min: 600, max: 1600 },
};

export const MEASUREMENT_RANGES: Record<MeasurementKey, { min: number; max: number }> = {
  ...BASE_RANGES,
  // Мерки основы лифа (Пивник): плоские ширины, границы правдоподобия.
  ...pivnickRanges(),
  // Мерки брюк (Пивник, глава XX).
  ...trousersRanges(),
};

/** Что не так с меркой: вне диапазона или мерка невозможна в сочетании с другой. */
export type MeasurementIssue = {
  key: MeasurementKey;
  level: "error" | "warn" | "info";
  human: string;
};

/**
 * Значения мерок, приведённые к миллиметрам.
 *
 * Ключ — канонический ключ мерки, значение — миллиметры.
 */
export type MeasurementValuesMm = Partial<Record<MeasurementKey, number>>;

/**
 * Приводит набор мерок к миллиметрам и отбрасывает нечисловые значения.
 *
 * Неизвестные ключи сохраняются: рецепт может попросить мерку, которую ядро
 * ещё не знает (например, обхват запястья), и она придёт из формы.
 */
export function toMillimeterValues(
  values: Record<string, number>,
  units: "mm" | "cm" | "inch"
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const [key, value] of Object.entries(values)) {
    if (typeof value === "number" && Number.isFinite(value)) {
      result[key] = toMillimeters(value, units);
    }
  }
  return result;
}

/** Достаёт мерку в миллиметрах; undefined — если мерки нет. */
export function measurementMm(
  values: Record<string, number>,
  key: MeasurementKey
): number | undefined {
  const value = values[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/**
 * Проверяет мерки и возвращает список замечаний.
 *
 * Проверки двух видов: одиночная мерка вне правдоподобного диапазона и
 * невозможные соотношения между мерками (обхват талии больше обхвата груди —
 * так не бывает). Второе ловит опечатки, которые диапазон не ловит.
 */
export function checkMeasurements(values: MeasurementValuesMm): MeasurementIssue[] {
  const issues: MeasurementIssue[] = [];

  for (const key of MEASUREMENT_KEYS) {
    const value = values[key];
    if (value === undefined) continue;
    const range = MEASUREMENT_RANGES[key];
    if (value < range.min || value > range.max) {
      issues.push({
        key,
        level: "warn",
        human: `${MEASUREMENT_LABELS[key]} — ${Math.round(value)} мм: значение выходит за обычные пределы (${range.min}–${range.max} мм). Проверьте, не перепутали ли вы единицы измерения.`,
      });
    }
  }

  const { bust, waist, hip } = values;
  if (bust !== undefined && waist !== undefined && waist > bust) {
    issues.push({
      key: "waist",
      level: "error",
      human: `Обхват талии (${Math.round(waist)} мм) больше обхвата груди (${Math.round(bust)} мм). Похоже, значения перепутаны местами.`,
    });
  }
  if (hip !== undefined && waist !== undefined && hip < waist - 20) {
    issues.push({
      key: "hip",
      level: "warn",
      human: `Обхват бёдер (${Math.round(hip)} мм) заметно меньше обхвата талии (${Math.round(waist)} мм). Если это не осознанный выбор, проверьте значения.`,
    });
  }
  if (bust !== undefined && hip !== undefined && hip < bust - 30) {
    issues.push({
      key: "hip",
      level: "warn",
      human: `Обхват бёдер (${Math.round(hip)} мм) меньше обхвата груди (${Math.round(bust)} мм) — проверьте, не перепутаны ли мерки.`,
    });
  }
  if (values.height !== undefined && values.height < 1100) {
    issues.push({
      key: "height",
      level: "info",
      human:
        "Рост меньше 110 см: проверьте единицы измерения — возможно, рост указан в сантиметрах, а нужно в миллиметрах.",
    });
  }

  return issues;
}

/**
 * Отсутствующие мерки, которые нужны рецепту.
 *
 * «Не хватает меры» — это ошибка данных, а не исключение в середине расчёта:
 * список можно показать пользователю до построения.
 */
export function missingMeasurements(
  values: Record<string, number>,
  required: readonly string[]
): string[] {
  return required.filter((key) => {
    const value = values[key];
    return typeof value !== "number" || !Number.isFinite(value);
  });
}
