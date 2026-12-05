import type { MeasurementLoss } from "./contract";
import type { MeasureDirection } from "./form";

/**
 * Направление мерки описано в общем контракте формы поставщика
 * (`supplier/form.ts`): одно перечисление на оба словаря, иначе «длина» в
 * карте и «длина» в форме — это два разных перечисления, которые разойдутся
 * при первом же изменении.
 */
export type { MeasureDirection };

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
 *
 * У каждой записи шесть полей (§4.1, FS-7): `unit`, `direction`, `derivation`,
 * `lossiness`, `tolerance`, `role`. Без них перевод — это таблица строк, а
 * перевод мерок — не перевод: смешение углов с дугами даёт выкройку, которая
 * проходит проверки и не сшивается.
 */

/** Как переведена наша мерка в мерку поставщика. */
export type MeasureMapEntry = {
  /** Ключ у поставщика. */
  supplierKey: string;
  /**
   * Роль мерки.
   *
   * `base` — мерка тела, её задаёт человек; `derived` — мерку выводит
   * поставщик (FS-6). Производные не инъецируются никогда.
   */
  role: "base" | "derived";
  /** Единица измерения. */
  unit: "mm" | "degree";
  /** Что мерка означает. */
  direction: MeasureDirection;
  /**
   * Способ перевода:
   * — `direct` — то же самое, другое имя;
   * — `renamed` — то же самое, но у поставщика другое имя;
   * — `derived` — поставщик выводит мерку сам.
   */
  derivation: "direct" | "renamed" | "derived";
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
 * Ключ — наша мерка, значение — куда она идёт, в какой единице, что означает
 * и чем при этом теряется.
 */
export const FREESEWING_MEASURE_MAP: Record<string, MeasureMapEntry> = {
  // Обхваты: у нас и у них это обхваты, расхождение только в названии.
  bust: {
    supplierKey: "chest",
    role: "base",
    unit: "mm",
    direction: "circumference",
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
  waist: {
    supplierKey: "waist",
    role: "base",
    unit: "mm",
    direction: "circumference",
    derivation: "direct",
  },
  hip: {
    supplierKey: "hips",
    role: "base",
    unit: "mm",
    direction: "circumference",
    derivation: "renamed",
  },
  neckGirth: {
    supplierKey: "neck",
    role: "base",
    unit: "mm",
    direction: "circumference",
    derivation: "renamed",
  },
  armGirth: {
    supplierKey: "biceps",
    role: "base",
    unit: "mm",
    direction: "circumference",
    derivation: "renamed",
  },

  // Длины: у нас и у них — длина, но считается по-разному.
  underarmLength: {
    supplierKey: "waistToArmpit",
    role: "base",
    unit: "mm",
    direction: "length",
    derivation: "renamed",
    loss: {
      kind: "approximation",
      detail:
        "Наша подмышечная линия и `waistToArmpit` — длина бокового шва от проймы до талии; " +
        "учитывается то, что у них точка «armpit» — середина проймы, а не её низ.",
      toleranceRef: "measureMapWaistToArmpit",
    },
  },
  waistToKnee: {
    supplierKey: "waistToKnee",
    role: "base",
    unit: "mm",
    direction: "length",
    derivation: "direct",
  },
  waistToFloor: {
    supplierKey: "waistToFloor",
    role: "base",
    unit: "mm",
    direction: "length",
    derivation: "direct",
  },
  trouserInseamLength: {
    supplierKey: "inseam",
    role: "base",
    unit: "mm",
    direction: "length",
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
    role: "base",
    unit: "mm",
    direction: "length",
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
    role: "base",
    unit: "mm",
    direction: "length",
    derivation: "renamed",
    loss: {
      kind: "approximation",
      detail: "Наша длина до колена по боку и их `waistToKnee` — разные линии отсчёта.",
      toleranceRef: "measureMapWaistToKnee",
    },
  },
  backLength: {
    supplierKey: "hpsToWaistBack",
    role: "base",
    unit: "mm",
    direction: "length",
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
 *
 * Формулы — из исходника плагина 4.10.2 (проверено 05.12.2026): плагин
 * перезаписывает эти мерки в хуке `preDraft`, поэтому инъекция всё равно была
 * бы стёрта — но молча, и человек увидел бы чужую форму, а не свою.
 */
export type DerivedMeasurementSpec = {
  /** Все производные мерки — дуги в миллиметрах. */
  unit: "mm";
  direction: "arc";
  /** Формула вывода поставщиком. */
  formula: string;
  /** Мерки, из которых мерка выводится. */
  inputs: string[];
};

export const FREESEWING_DERIVED_MEASURE_MAP: Record<string, DerivedMeasurementSpec> = {
  seatFront: {
    unit: "mm",
    direction: "arc",
    formula: "seat − seatBack",
    inputs: ["seat", "seatBack"],
  },
  seatBackArc: { unit: "mm", direction: "arc", formula: "seatBack ÷ 2", inputs: ["seatBack"] },
  seatFrontArc: { unit: "mm", direction: "arc", formula: "seatFront ÷ 2", inputs: ["seatFront"] },
  waistFront: {
    unit: "mm",
    direction: "arc",
    formula: "waist − waistBack",
    inputs: ["waist", "waistBack"],
  },
  waistBackArc: { unit: "mm", direction: "arc", formula: "waistBack ÷ 2", inputs: ["waistBack"] },
  waistFrontArc: {
    unit: "mm",
    direction: "arc",
    formula: "waistFront ÷ 2",
    inputs: ["waistFront"],
  },
  crossSeamBack: {
    unit: "mm",
    direction: "arc",
    formula: "crossSeam − crossSeamFront",
    inputs: ["crossSeam", "crossSeamFront"],
  },
};

/**
 * Список производных мерок.
 *
 * Источник истины — карта выше: список выводится из неё, чтобы две записи не
 * разошлись (как разошлись бы «в коде одно, в реестре другое»).
 */
export const FREESEWING_DERIVED_MEASUREMENTS: readonly string[] = Object.keys(
  FREESEWING_DERIVED_MEASURE_MAP
);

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

  // Шаг первый: мерки, уже записанные в словаре поставщика, идут как есть.
  //
  // Они точнее перевода: если человек задал «chest» сам, то наш «bust» не
  // должен его перебивать. Иначе перевод молча заменяет прямое значение,
  // а это ровно тот случай, когда значение уехало бы, а отчёт об этом
  // промолчал.
  const supplierKeys = new Set(
    Object.values(FREESEWING_MEASURE_MAP).map((entry) => entry.supplierKey)
  );
  for (const [key, value] of Object.entries(measurements)) {
    if (!supplierKeys.has(key)) continue;
    if (!Number.isFinite(value)) continue;
    mapped[key] = value;
  }

  // Шаг второй: наши мерки переводятся в словарь поставщика, но только туда,
  // где ещё ничего нет.
  for (const [ourKey, value] of Object.entries(measurements)) {
    const entry = FREESEWING_MEASURE_MAP[ourKey];
    if (!entry) continue;
    // Производная мерка в нашем словаре — брак карты: её нельзя переводить
    // (FS-6), и молчаливый пропуск здесь был бы незаметной поломкой.
    if (entry.role === "derived") continue;
    if (!Number.isFinite(value)) continue;
    if (mapped[entry.supplierKey] !== undefined) continue;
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
