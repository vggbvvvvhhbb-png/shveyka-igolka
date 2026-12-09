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

/**
 * Допуск отождествления точки, мм.
 *
 * Именованная точка конструкции и конец ребра — это одна и та же точка, но
 * приходят они из разных вычислений, и расхождение укладывается в общий
 * бюджет допуска геометрической цепочки (§4.3, CL-2). Отдельной таблицы на
 * отождествление точек в реестре нет, поэтому скрипт берёт этот бюджет, а не
 * заводит своё число «на глаз» (инвариант 27).
 */
export const POINT_IDENTITY_TOLERANCE_MM = budgets.norms.clipperTotalError.value;

/** Допуск отклонения долевой от перпендикуляра к талии, градусы (гейт 14). */
export const GRAIN_ANGLE_TOLERANCE_DEG = budgets.norms.grain.value.angleToleranceDeg;

/** Порог, за которым долевую считают положенной поперёк, градусы (гейт 14). */
export const GRAIN_CROSS_THRESHOLD_DEG = budgets.norms.grain.value.crossThresholdDeg;

/** Запас на погрешность сравнения углов, градусы. */
export const GRAIN_EPSILON_DEG = budgets.norms.grain.value.epsilonDeg;

/** Минимальная длина долевой стрелки, мм: короче — стрелки нет. */
export const GRAIN_MIN_ARROW_MM = budgets.norms.grain.value.minArrowMm;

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
export const PLEAT_TOLERANCE_MM = budgets.norms.pleat.value.toleranceMm;

/** Множитель расхода ткани на складку: складка сложена втрое (Pivnick, стр. 96). */
export const PLEAT_FABRIC_MULTIPLIER = budgets.norms.pleat.value.fabricMultiplier;

/** Допуск расхождения суммы деталей по талии с меркой, мм (A6). */
export const WAIST_SUM_TOLERANCE_MM = budgets.norms.waistSum.value;

/**
 * Стандартный припуск на швы, мм.
 *
 * Единый припуск по умолчанию: и пробники, и мутационный стенд, и сборка
 * на форме поставщика берут его отсюда. Число в коде — это норма, которой
 * позже могут не заметить.
 */
export const DEFAULT_SEAM_ALLOWANCE_MM = budgets.norms.defaultSeamAllowance.value;

/** Допуск равенства шаговых швов брюк, мм (Pivnick 1949, стр. 268). */
export const TROUSERS_INSEAM_TOLERANCE_MM = budgets.norms.trousers.value.inseamMm;

/** Допуск расхождения боковых швов брюк, мм (Pivnick 1949, стр. 263). */
export const TROUSERS_SIDE_TOLERANCE_MM = budgets.norms.trousers.value.sideMm;

/** Допуск расхождения кривых сиденья брюк, мм (Pivnick 1949, стр. 266). */
export const TROUSERS_CROTCH_TOLERANCE_MM = budgets.norms.trousers.value.crotchMm;

/** Пределы угла выреза у бока шеи, градусы (гейт 19). */
export const NECK_ANGLE_MIN_DEG = budgets.norms.neckCutAngle.value.minDeg;

/** Пределы угла выреза у бока шеи, градусы (гейт 19). */
export const NECK_ANGLE_MAX_DEG = budgets.norms.neckCutAngle.value.maxDeg;

/** Допуск «вырез воротника лежит на кривой горловины», мм (гейт 20). */
export const LAPEL_NOTCH_TOLERANCE_MM = budgets.norms.collarCut.value.toleranceMm;

/** Допуск доли дуги горловины, на которой стоит вырез воротника (гейт 20). */
export const LAPEL_NOTCH_SHARE_TOLERANCE = budgets.norms.collarCut.value.shareTolerance;

/** Допуск митера вогнутой вершины до границы припуска, мм (гейт 18). */
export const ALLOWANCE_MITER_TOLERANCE_MM = budgets.norms.allowanceMiter.value.toleranceMm;

/** Наименьший поворот, который считается настоящим вогнутым углом, градусы (гейт 18). */
export const MIN_CONCAVE_TURN_DEG = budgets.norms.allowanceMiter.value.minConcaveTurnDeg;

/**
 * Пороги расхождения против второго мнения, мм.
 *
 * Сравниваем не формулы, а числа: наша геометрия против их расчёта. Расхождение
 * до `okMm` — совпадение, до `warnMm` — заметное, дальше — расхождение.
 */
export const SECOND_OPINION_DIFF_OK_MM = budgets.norms.secondOpinionDiff.value.okMm;

/** Порог, за которым расхождение против второго мнения считается серьёзным, мм. */
export const SECOND_OPINION_DIFF_WARN_MM = budgets.norms.secondOpinionDiff.value.warnMm;

/**
 * Параметры каталога мутаций для прогона gate-efficacy (§8.6).
 *
 * Каталог дефектов — тоже норма: величина сдвига определяет, какой дефект мы
 * вообще подкладываем. В прозе названы сдвиг надсечки, поворот долевой,
 * укорочение шва, удвоение припуска и масштаб; остальное — выбор прогона,
 * зафиксированный здесь, чтобы он не расползался по коду.
 */
export const MUTATION_CATALOG = budgets.norms.mutationCatalog.value;

/**
 * Порог DR, ниже которого гейт понижается до metric (§8.6).
 *
 * Понижение применяется только при достаточной выборке: иначе рабочий гейт
 * понизили бы по шуму.
 */
export const GATE_DEMOTE_BELOW_DR = budgets.settings.gateEfficacy.demoteBelowDr;

/** Минимальное число инъекций на класс, после которого вывод о DR законен (§8.6). */
export const GATE_MIN_INJECTIONS = budgets.settings.gateEfficacy.minInjectionsPerClass;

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
