import type { MeasurementLoss } from "./contract";

/**
 * Карта мерок: наш словарь → словарь поставщика.
 *
 * У нас мерки живут в книжной традиции (Пивник): плоские ширины, длины по
 * линиям сгиба, «наклон плеча» — это длина, а не угол. У FreeSewing — свой
 * словарь обхватов и вертикалей: `chest`, `hips`, `hpsToWaistBack`,
 * `shoulderSlope` (угол в градусах). Словари не совпадают, и молчаливая
 * подстановка даёт ошибку в сантиметры, проходящую все внутренние проверки
 * (FS-7).
 *
 * Правила карты:
 * — переводим только то, что переводится без потери смысла;
 * — всё, что переводится с потерей, помечаем явно, с допуском;
 * — всё, что не переводится, остаётся `unmapped` и блокирует построение;
 * — производные мерки поставщика не инъецируем никогда (FS-6).
 */

/** Как переведена наша мерка в мерку поставщика. */
export type MeasureMapEntry = {
  /** Ключ у поставщика. */
  supplierKey: string;
  /**
   * Способ перевода:
   * — `direct` — то же самое, другое имя;
   * — `renamed` — то же самое, но у поставщика другое имя.
   */
  derivation: "direct" | "renamed";
  /** Чем теряем точность. Не задано — перевод точный. */
  loss?: {
    kind: "unit" | "direction" | "approximation";
    detail: string;
    /**
     * Строка таблицы прибавок в `registry/budgets.json`, где живёт допуск.
     *
     * Числа норм — в реестре, не в коде (§17.4): код ссылается на строку.
     */
    toleranceRef?: string;
  };
};

/**
 * Наши мерки, которые переводятся в словарь FreeSewing.
 *
 * Ключ — наша мерка, значение — куда она идёт и чем при этом теряется.
 */
export const FREESEWING_MEASURE_MAP: Record<string, MeasureMapEntry> = {
  // Обхваты: у нас и у них это обхваты, расхождение только в названии.
  bust: {
    supplierKey: "chest",
    derivation: "direct",
    loss: {
      kind: "direction",
      detail:
        "FreeSewing читает `chest` как обхват груди в самом полном месте — это наш `bust`. " +
        "Значение `bust` передаём явно и никогда не передаём `highBust`: плагин plugin-bust " +
        "меняет смысл мерок только если включён `draftForHighBust` И задана `highBust`, " +
        "И `bust` не задан (проверено на 4.10.2). Явный `bust` отключает подмену — " +
        "иначе ошибка 5–10 см проходит все гейты.",
      toleranceRef: "measureMapChest",
    },
  },
  waist: { supplierKey: "waist", derivation: "direct" },
  hip: { supplierKey: "hips", derivation: "renamed" },
  neckGirth: { supplierKey: "neck", derivation: "renamed" },
  armGirth: { supplierKey: "biceps", derivation: "renamed" },

  // Длины: у нас и у них — длина, но считается по-разному.
  underarmLength: {
    supplierKey: "waistToArmpit",
    derivation: "renamed",
    loss: {
      kind: "approximation",
      detail:
        "Наша подмышечная линия и `waistToArmpit` — длина бокового шва от проймы до талии; " +
        "учитывается то, что у них точка «armpit» — середина проймы, а не её низ.",
      toleranceRef: "measureMapWaistToArmpit",
    },
  },
  waistToKnee: { supplierKey: "waistToKnee", derivation: "direct" },
  waistToFloor: { supplierKey: "waistToFloor", derivation: "direct" },
  trouserInseamLength: {
    supplierKey: "inseam",
    derivation: "renamed",
    loss: {
      kind: "approximation",
      detail:
        "Наш inseam — от промежности до пола по внутреннему шву; у них inseam — от вилка " +
        "до пола. Расхождение — положение вилка по высоте.",
      toleranceRef: "measureMapInseam",
    },
  },
  trouserCrotchDepth: {
    supplierKey: "crotchDepth",
    derivation: "renamed",
    loss: {
      kind: "approximation",
      detail:
        "Обамерки — глубина посадки сиденья от талии до промежности, но их глубина считается " +
        "по поверхности сидящей фигуры.",
      toleranceRef: "measureMapCrotchDepth",
    },
  },
  trouserKneeLength: {
    supplierKey: "waistToKnee",
    derivation: "renamed",
    loss: {
      kind: "approximation",
      detail: "Наша длина до колена по боку и их `waistToKnee` — разные линии отсчёта.",
      toleranceRef: "measureMapWaistToKnee",
    },
  },
  backLength: {
    supplierKey: "hpsToWaistBack",
    derivation: "renamed",
    loss: {
      kind: "approximation",
      detail:
        "Наша длина спины — от шеи до талии; `hpsToWaistBack` — от плеча (HPS) до талии. " +
        "Разница — длина от шеи до плеча, около 40 мм.",
      toleranceRef: "measureMapHpsToWaistBack",
    },
  },
};

/**
 * Мерки, которые FreeSewing выводит сам (плагин plugin-measurements).
 *
 * Их нельзя инъецировать: поставщик пересчитает наше значение по-своему, и
 * расхождение будет выглядеть как «точность», а на деле — как ошибка (FS-6).
 */
export const FREESEWING_DERIVED_MEASUREMENTS = [
  "seatFront",
  "seatBackArc",
  "seatFrontArc",
  "waistFront",
  "waistBackArc",
  "waistFrontArc",
  "crossSeamBack",
] as const;

/**
 * Наши мерки, которые в словарь FreeSewing не переводятся.
 *
 * Список нужен не для красоты: он объясняет человеку, почему форма студии
 * спрашивает лишнее, и какие мерки ещё нужно добавить в форму. Плоские
 * ширины Пивника у поставщика просто отсутствуют.
 */
export const OUR_ONLY_MEASUREMENTS = [
  "height",
  "backWidth",
  "shoulderLength",
  "armholeDepth",
  "underarmToDart",
  "pivnickShoulderSlope",
  "pivnickShoulderSlopeBack",
] as const;

/**
 * Почему «наклон плеча» не переводится.
 *
 * Отдельно, потому что это самая коварная пара в двух словарях: у нас это
 * длина от конца плеча до центра переда (так её снимают на фигуре, Пивник
 * стр. 12–13), у FreeSewing — угол в градусах. Перевод «по совпадению имён» дал бы
 * выкройку с плечом, уехавшим на десятки сантиметров.
 */
export const SHOULDER_SLOPE_MISMATCH =
  "«Наклон плеча» у нас — длина (Пивник, стр. 12–13), у FreeSewing `shoulderSlope` — угол в градусах. " +
  "Мерки не переводятся; перевод дал бы ошибку в десятки сантиметров.";

/** Результат сопоставления мерок с поставщиком. */
export type MeasureMapping = {
  /** Мерки поставщика в миллиметрах. */
  mapped: Record<string, number>;
  /** Мерки поставщика, которые он выводит сам. */
  derived: string[];
  /** Чем потеряли точность. */
  lossy: MeasurementLoss[];
};

/**
 * Перевод наших мерок в словарь FreeSewing.
 *
 * Мерки приходят в миллиметрах: единицы — забота формы, а не перевода.
 *
 * `tolerances` — допуски потерь точности из `registry/budgets.json`
 * (таблица `measureMap`), по ключу строки. Числа норм живут в реестре, а не
 * в коде (§17.4), поэтому вызывающий код передаёт их сюда.
 */
export function mapMeasurementsToFreesewing(
  measurements: Record<string, number>,
  tolerances: Record<string, number> = {}
): MeasureMapping {
  const mapped: Record<string, number> = {};
  const lossy: MeasureMapping["lossy"] = [];

  for (const [ourKey, value] of Object.entries(measurements)) {
    const entry = FREESEWING_MEASURE_MAP[ourKey];
    if (!entry) continue;
    if (!Number.isFinite(value)) continue;
    mapped[entry.supplierKey] = value;
    if (entry.loss) {
      const toleranceMm = entry.loss.toleranceRef ? tolerances[entry.loss.toleranceRef] : undefined;
      lossy.push({
        from: ourKey,
        to: entry.supplierKey,
        kind: entry.loss.kind,
        detail: entry.loss.detail,
        ...(toleranceMm === undefined ? {} : { toleranceMm }),
      });
    }
  }

  // Обхват груди отдаём и под именем `bust`: часть дизайнов читает именно его,
  // а подменять смысл мерок нельзя (FS-5).
  if (mapped.chest !== undefined) mapped.bust = mapped.chest;

  return {
    mapped,
    derived: [...FREESEWING_DERIVED_MEASUREMENTS],
    lossy,
  };
}
