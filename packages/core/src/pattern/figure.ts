import {
  checkProfile,
  HIP_DEPTH_HIGH_MM,
  HIP_DEPTH_STANDARD_MM,
  PROFILE_SPECS,
  recipeMeasurementsFromProfile,
  type ProfileIssue,
} from "./profile";
import { toMillimeters } from "./units";

export type { ProfileIssue } from "./profile";

/**
 * Калькулятор фигуры: перевод мерок человека в профиль, пригодный для
 * построения выкроек.
 *
 * Человек приходит с числами в разных единицах и в разном виде: обхват
 * талии 76 см или полуобхват 38 см, рост в дюймах, вес в килограммах.
 * Выкройка считается по полным обхватам в миллиметрах, поэтому на границе
 * «человек → расчёт» всё приводится к одному виду.
 *
 * Модуль решает три задачи:
 * 1. Переводит полный обхват ⇄ полуобхват: это одно и то же число, но
 *    записанное по-разному, и дальше по коду должно быть одно.
 * 2. Приводит мерки к каноническим ключам профиля (`waist` → `waistFull`),
 *    чтобы дальше не спорить об именах.
 * 3. Считает производные мерки — те, что выводятся из обхватов, а не
 *    меряются сантиметром.
 */

/** Во столько раз полуобхват меньше полного обхвата. */
export const HALF_CIRCUMFERENCE_FACTOR = 0.5;

/**
 * Полный обхват → полуобхват.
 *
 * Округления нет: перевод пополам точен в double, а округление накапливало
 * бы ошибку в миллиметры на длинных рядах мерок.
 */
export function fullToHalfCircumference(mm: number): number {
  return mm * HALF_CIRCUMFERENCE_FACTOR;
}

/** Полуобхват → полный обхват. */
export function halfToFullCircumference(mm: number): number {
  return mm / HALF_CIRCUMFERENCE_FACTOR;
}

/**
 * Приводит обхват к полному.
 *
 * `kind` — как записан обхват во входных данных: целиком или половиной.
 */
export function toFullCircumference(mm: number, kind: "full" | "half"): number {
  return kind === "half" ? halfToFullCircumference(mm) : mm;
}

/**
 * Мерки фигуры, как их даёт человек.
 *
 * `circumference` — как записаны обхваты: целиком (`full`) или половиной
 * (`half`). `units` — единицы длин. Вес всегда в килограммах: это не
 * длина, и переводить его в миллиметры нельзя.
 */
export type FigureInput = {
  height?: number;
  bust?: number;
  waist?: number;
  hip?: number;
  weight?: number;
  circumference: "full" | "half";
  units: "mm" | "cm" | "inch";
};

/**
 * Профиль фигуры в том виде, в котором его хранит форма и база.
 *
 * `values` — мерки в миллиметрах, обхваты полные.
 */
export type FigureProfile = {
  /** Значения в мм, полные обхваты. */
  values: Record<string, number>;
};

/**
 * Приводит мерки человека к профилю: миллиметры, полные обхваты, канонические
 * ключи.
 *
 * Ключи соответствуют `PROFILE_KEYS`: `bust` → `bustFull`, `waist` →
 * `waistFull`, `hip` → `hipFull`, `height` → `height`. Вес кладём как есть:
 * в `PROFILE_KEYS` такого ключа нет, но словарь значений профиля не закрыт —
 * рецепт вправе спросить и вес.
 *
 * Недостающие мерки не выдумываются: в результате их просто нет. Заполняет их
 * `deriveFigureValues` — но уже как вычисленные значения, а не как измеренные.
 */
export function figureProfile(input: FigureInput): Record<string, number> {
  const values: Record<string, number> = {};
  const toMm = (value: number | undefined): number | undefined =>
    typeof value === "number" && Number.isFinite(value)
      ? toMillimeters(value, input.units)
      : undefined;

  const bust = toMm(input.bust);
  const waist = toMm(input.waist);
  const hip = toMm(input.hip);
  const height = toMm(input.height);

  // Обхваты приводим к полному: рецепты ждут полный обхват, и полуобхват
  // в них означал бы вдвое меньшую выкройку. Рост и вес полными не бывают.
  if (bust !== undefined) values.bustFull = toFullCircumference(bust, input.circumference);
  if (waist !== undefined) values.waistFull = toFullCircumference(waist, input.circumference);
  if (hip !== undefined) values.hipFull = toFullCircumference(hip, input.circumference);
  if (height !== undefined) values.height = height;

  const weight = input.weight;
  if (typeof weight === "number" && Number.isFinite(weight)) values.weight = weight;

  return values;
}

/**
 * Замечания к профилю фигуры.
 *
 * Обёртка над `checkProfile`: список тот же, что у профиля из формы, — чтобы
 * калькулятор и форма говорили об одном и том же одними словами.
 */
export function figureIssues(values: Record<string, number>): ProfileIssue[] {
  return checkProfile(values);
}

/**
 * Разница обхватов бёдер и талии, при которой бедро считается заметно
 * шире талии, миллиметры.
 *
 * Порог тот же, что и в `checkProfile`: при разнице больше 25 см профиль
 * говорит о вытачках — а значит, глубину бедра надо ставить ниже табличной.
 */
export const HIP_DEPTH_WAIST_GAP_MM = 250;

/**
 * Доля роста, из которой оценивается длина спины до талии.
 *
 * У разных фигур она колеблется, но 30 % роста — разумное среднее: при росте
 * 165 см это около 49,5 см, столько же, сколько даёт замер по позвоночнику у
 * большинства.
 */
export const BACK_LENGTH_HEIGHT_RATIO = 0.3;

/** Шаг округления длины спины, миллиметры. */
export const BACK_LENGTH_ROUNDING_MM = 5;

/** Глубина верхнего бедра от талии, миллиметры. */
export const UPPER_HIP_DEPTH_MM = 90;

/**
 * Считает мерки, которые выводятся из обхватов, а не меряются сантиметром.
 *
 * Возвращает только вычисленные значения: измеренные мерки в результат не
 * попадают, иначе нельзя было бы отличить «сняли сантиметром» от
 * «посчитали». Правило одно: мерка точнее расчёта, поэтому измеренное всегда
 * побеждает и в выкройку попадает оно.
 */
export function deriveFigureValues(values: Record<string, number>): Record<string, number> {
  const derived: Record<string, number> = {};
  const get = (key: string): number | undefined => {
    const value = values[key];
    return typeof value === "number" && Number.isFinite(value) ? value : undefined;
  };

  // Глубина бедра: в таблицах книг линия бёдер стоит на 18 см ниже талии. У
  // фигуры с бёдрами заметно шире талии бедро глубже (20 см) — иначе боковой
  // шов юбки, поставленный по таблице, встанет винтом.
  if (get("hipDepth") === undefined) {
    const waist = get("waistFull");
    const hip = get("hipFull");
    const wide = waist !== undefined && hip !== undefined && hip - waist > HIP_DEPTH_WAIST_GAP_MM;
    derived.hipDepth = wide ? HIP_DEPTH_HIGH_MM : HIP_DEPTH_STANDARD_MM;
  }

  // Длина спины до талии: без замера оцениваем по росту — около 30 % роста.
  // Округляем по 5 мм: замер сантиметровой лентой такую точность и имеет.
  if (get("backLengthToWaist") === undefined) {
    const height = get("height");
    const heightRange = PROFILE_SPECS.height.range;
    if (height !== undefined && height >= heightRange.min && height <= heightRange.max) {
      derived.backLengthToWaist =
        Math.round((height * BACK_LENGTH_HEIGHT_RATIO) / BACK_LENGTH_ROUNDING_MM) *
        BACK_LENGTH_ROUNDING_MM;
    }
  }

  // Глубина верхнего бедра: точка, в которую прямая юбка упирается раньше
  // самого широкого места бёдер.
  if (get("upperHipDepth") === undefined) {
    derived.upperHipDepth = UPPER_HIP_DEPTH_MM;
  }

  return derived;
}

/**
 * Мерки профиля в том виде, в котором их ждут рецепты.
 *
 * Рецепты знают короткие имена (`waist`, `hip`, `bust`), профиль хранит
 * полные (`waistFull`, `hipFull`). Здесь одно превращается в другое — только
 * для тех мерок, которые означают одно и то же.
 */
export function figureMeasurements(values: Record<string, number>): Record<string, number> {
  return recipeMeasurementsFromProfile(values);
}

/**
 * Тестовый профиль матери: реальные мерки, на которых проверяется калькулятор.
 *
 * Обхват талии 76 см, бёдер 102 см, груди 88 см, рост 155 см, вес 65 кг.
 */
export const SAMPLE_FIGURE: FigureInput = {
  height: 155,
  bust: 88,
  waist: 76,
  hip: 102,
  weight: 65,
  circumference: "full",
  units: "cm",
};

/**
 * Тот же профиль, записанный полуобхватами: грудь 44 см, талия 38 см,
 * бёдра 51 см.
 *
 * Полуобхват берётся от тех же полных значений, поэтому результат
 * калькулятора должен совпасть с `SAMPLE_FIGURE` до миллиметра. Обхват груди
 * здесь тоже половиной: иначе это был бы уже другой человек.
 */
export const SAMPLE_FIGURE_HALF: FigureInput = {
  ...SAMPLE_FIGURE,
  bust: 44,
  waist: 38,
  hip: 51,
  circumference: "half",
};
