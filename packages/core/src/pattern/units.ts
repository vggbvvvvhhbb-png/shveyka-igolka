/**
 * Единицы измерения внутри ядра.
 *
 * Внутри расчётов всё в миллиметрах (float64). Дюймы нужны только для перевода
 * книжных формул: книги XIX–XX веков дают размеры в дюймах, и их дроби
 * («five-eights») должны читаться в коде так же, как в оригинале.
 */

/** Дюйм в миллиметрах — единственная точка перевода дюймовых констант. */
export const IN = 25.4;

/** Сантиметр в миллиметрах. */
export const CM = 10;

/** Пункт в миллиметрах: PDF считает в пунктах, печать — в миллиметрах. */
export const PT_PER_MM = 72 / 25.4;

/** Дюйм в пунктах PDF. */
export const PT_PER_INCH = 72;

/**
 * Округление вычислений: до сотой миллиметра.
 *
 * Внутри расчётов числа не округляются — округление идёт на выводе, иначе
 * накапливается ошибка в несколько десятых миллиметра на длинных дугах.
 */
export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Округление для вывода: до десятой миллиметра. */
export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Перевод миллиметров в пункты PDF. */
export function mmToPt(mm: number): number {
  return mm * PT_PER_MM;
}

/** Перевод миллиметров в сантиметры. */
export function mmToCm(mm: number): number {
  return mm / CM;
}

/** Перевод миллиметров в дюймы. */
export function mmToInch(mm: number): number {
  return mm / IN;
}

/** Перевод дюймов в миллиметры. */
export function inchToMm(inch: number): number {
  return inch * IN;
}

/** Перевод сантиметров в миллиметры. */
export function cmToMm(cm: number): number {
  return cm * CM;
}

/**
 * Перевод значения из указанных единиц в миллиметры.
 *
 * Единицы мерок задаются один раз для всего набора, поэтому конвертация
 * делается на границе «человек → расчёт», а не внутри формул.
 */
export function toMillimeters(value: number, units: "mm" | "cm" | "inch"): number {
  switch (units) {
    case "mm":
      return value;
    case "cm":
      return cmToMm(value);
    case "inch":
      return inchToMm(value);
  }
}

/**
 * Формат для интерфейса: «612,4 мм» без лишних нулей.
 *
 * Пустая строка вместо «0 мм» — чтобы в подсказках не было вида «0 мм» там,
 * где мерки нет.
 */
export function formatMm(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return "—";
  const rounded = round1(value);
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace(".", ",");
  return `${text} мм`;
}

/** Формат в сантиметрах: «61,2 см». */
export function formatCm(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return "—";
  const cm = round1(mmToCm(value));
  const text = Number.isInteger(cm) ? String(cm) : cm.toFixed(1).replace(".", ",");
  return `${text} см`;
}
