import budgetsJson from "../../../registry/budgets.json";
import capEaseJson from "../../../registry/ease-tables/cap-ease.json";

/**
 * Нормы пакета — из реестра, а не из кода.
 *
 * Числовой литерал допуска в `qc/**` запрещён (конституция V5.1, инвариант 27
 * и дефект A7): дюймы, отмытые в миллиметры, и пороги, взятые «на глаз»,
 * выглядят как точные числа, но источника не имеют. Норма живёт в
 * `registry/budgets.json` вместе с таблицей, версией и строкой-источником —
 * здесь только ссылка на неё.
 *
 * Все значения в миллиметрах, если не указано иное.
 */

/** Реестр допусков целиком: нужен проверкам и отчётам о валидации. */
export const budgets = budgetsJson;

/** Таблица норм посадки оката по классам ткани. */
export const capEaseTable = capEaseJson;

/** Допуск разницы длин парных швов, мм (гейт 1). */
export const SEAM_TOLERANCE_MM = budgets.norms.pairedSeams.value;

/** Допуск незамкнутости контура детали, мм (гейт 6). */
export const CLOSURE_TOLERANCE_MM = budgets.norms.closure.value;

/** Допуск отклонения долевой от перпендикуляра к талии, градусы (гейт 14). */
export const GRAIN_ANGLE_TOLERANCE_DEG = budgets.norms.grain.value.angleToleranceDeg;

/** Порог, за которым долевую считают положенной поперёк, градусы (гейт 14). */
export const GRAIN_CROSS_THRESHOLD_DEG = budgets.norms.grain.value.crossThresholdDeg;

/** Запас на погрешность сравнения углов, градусы. */
export const GRAIN_EPSILON_DEG = budgets.norms.grain.value.epsilonDeg;

/** Минимальный размах низа сверх обхвата бёдер, мм (Pivnick 1949, стр. 32). */
export const HEM_MIN_EXTRA_MM = budgets.norms.hem.value;

/**
 * Допуск равенства ног вытачки на уровне геометрии, мм.
 *
 * Геометрия вытачки бросает ошибку, если ноги разошлись: кривая вытачки
 * получится неровной, и на сгибе будет перекос.
 */
export const DART_LEG_TOLERANCE_MM = budgets.norms.darts.value.geometryToleranceMm;

/** Допуск равенства ног вытачки на уровне контролёра, мм (Zeisler 1917, стр. 26). */
export const DART_LEGS_TOLERANCE_MM = budgets.norms.darts.value.qcToleranceMm;

/** Допуск сходимости длины ребра со складками, мм (Pivnick 1949, стр. 96). */
export const PLEAT_TOLERANCE_MM = budgets.norms.pleat.value;

/** Допуск расхождения суммы деталей по талии с меркой, мм (A6). */
export const WAIST_SUM_TOLERANCE_MM = budgets.norms.waistSum.value;

/** Допуск равенства шаговых швов брюк, мм (Pivnick 1949, стр. 268). */
export const TROUSERS_INSEAM_TOLERANCE_MM = budgets.norms.trousers.value.inseamMm;

/** Допуск расхождения боковых швов брюк, мм (Pivnick 1949, стр. 263). */
export const TROUSERS_SIDE_TOLERANCE_MM = budgets.norms.trousers.value.sideMm;

/** Допуск расхождения кривых сиденья брюк, мм (Pivnick 1949, стр. 266). */
export const TROUSERS_CROTCH_TOLERANCE_MM = budgets.norms.trousers.value.crotchMm;

/**
 * Нормы посадки оката для ткани.
 *
 * Жёсткая ткань (без растяжения) — своя строка таблицы: окат не тянется,
 * посадки нужно меньше. Остальные ткани идут по тканой норме. Строка
 * трикотажа пока не применяется: у неё нет абсолютной нормы (§8.1, гейт 2).
 */
export function capEaseFor(stretch: string | undefined): { minMm: number; maxMm: number } {
  if (stretch === "none") {
    const row = capEaseTable.rows.rigid;
    return { minMm: row.minMm, maxMm: row.maxMm };
  }
  const row = capEaseTable.rows.woven;
  return { minMm: row.minMm, maxMm: row.maxMm };
}
