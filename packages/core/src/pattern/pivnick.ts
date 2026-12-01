/**
 * Мерки для основы лифа (sloper) по Пивник.
 *
 * Источник: Esther K. Pivnick, «How to Design Beautiful Clothes», 1949,
 * глава I «Measurements», печатные страницы 9–14 (в файле
 * `pivnickdesignclothes1949.txt` — маркеры `===PAGE 17===`–`===PAGE 22===`,
 * смещение печатных страниц +8).
 *
 * Важное отличие от обычных мерок Shveyka: у Пивник это **плоские ширины**
 * «от бока до бока», а не обхваты. Обхват груди и обхват талии в системе
 * живут отдельными ключами (`bust`, `waist`), поэтому здесь у каждой мерки
 * своё имя с префиксом `pivnick` — иначе обхват и ширина молча смешались бы
 * в одной колонке чисел.
 *
 * Правила честности:
 * - числа таблицы приложения не становятся мерками человека (красная линия
 *   промта): таблица даёт размеры одежды, а не фигуры;
 * - диапазоны — мягкие флаги правдоподобия, а не размерные сетки: они
 *   выведены из таблицы приложения (печатная стр. 304) с запасом на
 *   погрешность распознавания дробей, поэтому помечают сомнение, а не
 *   отказывают;
 * - «Slope of Shoulder» — это длина (от конца плеча у проймы до центра
 *   переда на линии талии), а не угол: так её снимают на фигуре (стр. 12–13).
 *
 * ## Почему мерок спинки больше, чем мерок переда
 *
 * Книга снимает мерки спинки «точно так же, как мерки переда, кроме двух
 * отличий» (печатная стр. 14): «так же» — про способ снятия, а не про числа.
 * У спинки своя полная ширина и своя ширина от проймы до проймы (эти две
 * обязательны), а остальные величины в таблице приложения у переда и спинки
 * различаются — например, центральная длина у спинки на дюйм больше, потому
 * что горловина спинки выше.
 *
 * Мерки спинки со «Back» на конце необязательны: если человек их не снял,
 * рецепт берёт значение переда и честно сообщает об этом в проверке
 * сходимости (см. `packages/pattern/src/recipes/bodice-sloper.ts`). Обязательны
 * только те, у которых нет соответствия на другой стороне.
 */

/** Группа мерки: перед, спина или общая для обеих частей. */
export type PivnickMeasurementGroup = "front" | "back" | "shared";

/** Ключ мерки основа лифа. */
export type PivnickMeasurementKey = (typeof PIVNICK_MEASUREMENT_KEYS)[number];

/**
 * Описание одной мерки основа лифа.
 *
 * Ключ мерки в описании — литеральный: список объявлен через `as const`,
 * поэтому по нему можно построить словарь `Record<ключ, значение>` без
 * «размытых» строковых индексов.
 */
export type PivnickMeasurementDef = {
  /** Канонический ключ мерки. */
  key: string;
  /** Подпись для человека. */
  labelRu: string;
  /** Как снимать мерку — по книге, своими словами. */
  howToRu: string;
  /** Единицы хранения. */
  units: "mm";
  /** Часть основы, к которой относится мерка. */
  group: PivnickMeasurementGroup;
  /** Правдоподобные пределы, миллиметры (мягкий флаг). */
  range: { min: number; max: number };
  /** Обязательна ли для построения. */
  required: boolean;
  /** Откуда взята мерка. */
  source: { book: string; chapter: string; page: number };
};

/**
 * Ключи мерок основа лифа.
 *
 * Объявлены литералом: из них собирается общий словарь `MEASUREMENT_KEYS`,
 * и типы ключей должны оставаться литеральными.
 */
export const PIVNICK_MEASUREMENT_KEYS = [
  "pivnickFullWidth",
  "pivnickAboveBustWidth",
  "pivnickBustPointsDistance",
  "pivnickBustDepth",
  "pivnickFullLength",
  "pivnickCenterLength",
  "pivnickAcrossChest",
  "pivnickShoulderSlope",
  "pivnickShouldersWidth",
  "pivnickShoulderWidth",
  "pivnickBaseOfNeck",
  "pivnickFullSideLength",
  "pivnickCenterSideLength",
  "pivnickWaistFlat",
  "pivnickFullWidthBack",
  "pivnickAcrossBack",
  "pivnickFullLengthBack",
  "pivnickCenterLengthBack",
  "pivnickShoulderSlopeBack",
  "pivnickShouldersWidthBack",
  "pivnickShoulderWidthBack",
  "pivnickFullSideLengthBack",
  "pivnickCenterSideLengthBack",
] as const;

/** Где в книге описаны мерки. */
const SOURCE_FRONT: PivnickMeasurementDef["source"] = {
  book: "Pivnick 1949",
  chapter: "I",
  page: 12,
};

const SOURCE_BACK: PivnickMeasurementDef["source"] = {
  book: "Pivnick 1949",
  chapter: "I",
  page: 14,
};

/**
 * Мерки основа лифа.
 *
 * Границы диапазонов выведены из таблицы приложения «Ladies' Sizes»
 * (печатная стр. 304, размеры 34–46) с запасом 25 мм на погрешность
 * распознавания дробей: точность этих чисел не нужна, нужна честная
 * прикидка «похоже на правду».
 */
export const PIVNICK_MEASUREMENTS = [
  {
    key: "pivnickFullWidth",
    labelRu: "Полная ширина переда от бока до бока",
    howToRu:
      "Измерьте поперёк переда от бокового шва до бокового шва, на 1½ дюйма ниже проймы, по самым выступающим точкам груди.",
    units: "mm",
    group: "front",
    range: { min: 410, max: 685 },
    required: true,
    source: SOURCE_FRONT,
  },
  {
    key: "pivnickAboveBustWidth",
    labelRu: "Ширина над грудью от бока до бока",
    howToRu:
      "Измерьте поперёк переда от бокового шва до бокового шва, начиная сразу под проймой и продолжая 2½ дюйма выше высшей точки груди.",
    units: "mm",
    group: "front",
    range: { min: 460, max: 660 },
    required: true,
    source: SOURCE_FRONT,
  },
  {
    key: "pivnickBustPointsDistance",
    labelRu: "Расстояние между высшими точками груди",
    howToRu:
      "Измерьте расстояние между высшими точками груди — по самой высокой точке одной груди и самой высокой точке другой. Мерку снимают сантиметровой лентой, а не обхватом.",
    units: "mm",
    group: "front",
    range: { min: 180, max: 270 },
    required: true,
    source: SOURCE_FRONT,
  },
  {
    key: "pivnickBustDepth",
    labelRu: "Глубина груди",
    howToRu: "Измерьте от бока шеи и плечевого шва вниз до высшей точки груди.",
    units: "mm",
    group: "front",
    range: { min: 250, max: 360 },
    required: true,
    source: SOURCE_FRONT,
  },
  {
    key: "pivnickFullLength",
    labelRu: "Полная длина до талии (от плеча)",
    howToRu: "Измерьте от бока шеи и плечевого шва вниз до линии талии.",
    units: "mm",
    group: "shared",
    range: { min: 400, max: 535 },
    required: true,
    source: SOURCE_FRONT,
  },
  {
    key: "pivnickCenterLength",
    labelRu: "Центральная длина до талии",
    howToRu: "Измерьте от основания шеи по центру переда вниз до линии талии.",
    units: "mm",
    group: "shared",
    range: { min: 360, max: 480 },
    required: true,
    source: SOURCE_FRONT,
  },
  {
    key: "pivnickAcrossChest",
    labelRu: "Ширина груди (от проймы до проймы)",
    howToRu: "От точки на 3 дюйма ниже основания шеи измерьте поперёк переда от проймы до проймы.",
    units: "mm",
    group: "front",
    range: { min: 320, max: 460 },
    required: true,
    source: SOURCE_FRONT,
  },
  {
    key: "pivnickShoulderSlope",
    labelRu: "Наклон плеча (длина от плеча до центра переда)",
    howToRu:
      "Измерьте от конца плеча у проймы вниз до центра переда на линии талии. Это длина, а не угол.",
    units: "mm",
    group: "shared",
    range: { min: 410, max: 540 },
    required: true,
    source: SOURCE_FRONT,
  },
  {
    key: "pivnickShouldersWidth",
    labelRu: "Ширина плеч от плеча до плеча",
    howToRu:
      "Измерьте от конца одного плечевого шва у проймы до конца другого, проходя через центр переда шеи.",
    units: "mm",
    group: "shared",
    range: { min: 335, max: 480 },
    required: true,
    source: SOURCE_FRONT,
  },
  {
    key: "pivnickShoulderWidth",
    labelRu: "Длина плеча (от проймы до шеи)",
    howToRu: "Измерьте длину плеча от проймы до бока шеи.",
    units: "mm",
    group: "shared",
    range: { min: 100, max: 160 },
    required: true,
    source: SOURCE_FRONT,
  },
  {
    key: "pivnickBaseOfNeck",
    labelRu: "Основание шеи от плеча до плеча",
    howToRu: "Измерьте основание шеи от плечевого шва до плечевого шва.",
    units: "mm",
    group: "shared",
    range: { min: 140, max: 270 },
    required: false,
    source: SOURCE_FRONT,
  },
  {
    key: "pivnickFullSideLength",
    labelRu: "Полная длина бока (через пройму)",
    howToRu:
      "От плечевого шва у проймы отложите 4 дюйма вокруг проймы и ведите ленту вниз до бокового шва на линии талии.",
    units: "mm",
    group: "shared",
    range: { min: 360, max: 495 },
    required: true,
    source: SOURCE_FRONT,
  },
  {
    key: "pivnickCenterSideLength",
    labelRu: "Центральная длина бока до талии",
    howToRu: "Измерьте от проймы вниз по центру бокового шва до линии талии.",
    units: "mm",
    group: "shared",
    range: { min: 165, max: 235 },
    required: true,
    source: SOURCE_FRONT,
  },
  {
    key: "pivnickWaistFlat",
    labelRu: "Талия от бока до бока (плоская ширина)",
    howToRu: "Измерьте поперёк талии от бокового шва до бокового шва. Это ширина, а не обхват.",
    units: "mm",
    group: "shared",
    range: { min: 335, max: 570 },
    required: true,
    source: SOURCE_FRONT,
  },
  {
    key: "pivnickFullWidthBack",
    labelRu: "Полная ширина спины от бока до бока",
    howToRu: "Измерьте поперёк спины от бокового шва до бокового шва, сразу под проймой.",
    units: "mm",
    group: "back",
    range: { min: 410, max: 685 },
    required: true,
    source: SOURCE_BACK,
  },
  {
    key: "pivnickAcrossBack",
    labelRu: "Ширина спины (от проймы до проймы)",
    howToRu:
      "Измерьте поперёк спины от проймы до проймы на 4 дюйма ниже основания шеи — это соответствует замеру ширины груди спереди, но на дюйм ниже.",
    units: "mm",
    group: "back",
    range: { min: 320, max: 460 },
    required: true,
    source: SOURCE_BACK,
  },
  {
    key: "pivnickFullLengthBack",
    labelRu: "Полная длина спинки (от плеча)",
    howToRu:
      "Измерьте от бока шеи и плечевого шва спинки вниз до линии талии. Снимается так же, как длина переда, но на спинке своё число.",
    units: "mm",
    group: "back",
    range: { min: 400, max: 535 },
    required: false,
    source: SOURCE_BACK,
  },
  {
    key: "pivnickCenterLengthBack",
    labelRu: "Центральная длина спинки (до талии)",
    howToRu:
      "Измерьте от основания шеи по центру спины вниз до линии талии. У спинки горловина выше, чем у переда, поэтому центральная длина здесь больше.",
    units: "mm",
    group: "back",
    range: { min: 360, max: 480 },
    required: false,
    source: SOURCE_BACK,
  },
  {
    key: "pivnickShoulderSlopeBack",
    labelRu: "Наклон плеча спинки",
    howToRu:
      "Измерьте от конца плечевого шва у проймы вниз до центра спи на линии талии. Это длина, а не угол.",
    units: "mm",
    group: "back",
    range: { min: 410, max: 540 },
    required: false,
    source: SOURCE_BACK,
  },
  {
    key: "pivnickShouldersWidthBack",
    labelRu: "Ширина плеч спинки",
    howToRu:
      "Измерьте от конца одного плечевого шва у проймы до конца другого, проходя через центр спи у шеи.",
    units: "mm",
    group: "back",
    range: { min: 335, max: 480 },
    required: false,
    source: SOURCE_BACK,
  },
  {
    key: "pivnickShoulderWidthBack",
    labelRu: "Длина плеча спинки",
    howToRu: "Измерьте длину плеча спинки от проймы до бока шеи.",
    units: "mm",
    group: "back",
    range: { min: 100, max: 160 },
    required: false,
    source: SOURCE_BACK,
  },
  {
    key: "pivnickFullSideLengthBack",
    labelRu: "Полная длина бока спинки (через пройму)",
    howToRu:
      "От плечевого шва у проймы отложите 4 дюйма вокруг проймы и ведите ленту вниз до бокового шва на линии талии.",
    units: "mm",
    group: "back",
    range: { min: 360, max: 495 },
    required: false,
    source: SOURCE_BACK,
  },
  {
    key: "pivnickCenterSideLengthBack",
    labelRu: "Центральная длина бока спинки",
    howToRu: "Измерьте от проймы вниз по центру бокового шва спинки до линии талии.",
    units: "mm",
    group: "back",
    range: { min: 165, max: 235 },
    required: false,
    source: SOURCE_BACK,
  },
] as const satisfies readonly PivnickMeasurementDef[];

/** Мерки, без которых основу лифа построить нельзя. */
export const PIVNICK_REQUIRED_MEASUREMENTS: string[] = PIVNICK_MEASUREMENTS.filter(
  (def) => def.required
).map((def) => def.key);

/** Описание мерки по ключу. */
export function pivnickMeasurement(key: string): PivnickMeasurementDef | undefined {
  return PIVNICK_MEASUREMENTS.find((def) => def.key === key);
}

/** Подписи мерок основа лифа: ключ → подпись. */
export function pivnickLabels(): Record<PivnickMeasurementKey, string> {
  const labels: Partial<Record<PivnickMeasurementKey, string>> = {};
  for (const def of PIVNICK_MEASUREMENTS) {
    labels[def.key] = def.labelRu;
  }
  // Список мерок объявлен целиком, поэтому каждая подпись на месте: приведение
  // типа здесь только чтобы собрать словарь с литеральными ключами.
  return labels as Record<PivnickMeasurementKey, string>;
}

/** Диапазоны мерок основа лифа: ключ → пределы. */
export function pivnickRanges(): Record<PivnickMeasurementKey, { min: number; max: number }> {
  const ranges: Partial<Record<PivnickMeasurementKey, { min: number; max: number }>> = {};
  for (const def of PIVNICK_MEASUREMENTS) {
    ranges[def.key] = def.range;
  }
  return ranges as Record<PivnickMeasurementKey, { min: number; max: number }>;
}
