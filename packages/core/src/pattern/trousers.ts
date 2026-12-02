/**
 * Мерки мужских классических брюк по Пивник.
 *
 * Источник: Esther K. Pivnick, «How to Design Beautiful Clothes», 1949,
 * глава XX «TROUSERS, SLACKS OR SHORTS», печатные страницы 261–262
 * (в файле `pivnickdesignclothes1949.txt` — маркеры `===PAGE 269===`–`===PAGE 270===`,
 * смещение печатных страниц +8).
 *
 * ## Что важно не перепутать
 *
 * Восемь мерок главы — это четыре обхвата и четыре длины, и половина из них
 * **выводится из остальных**, а не снимается с человека:
 *
 * - `trouserSideLength` = длина бока = длина переда + 1 дюйм («The side length
 *   of the trouser is 1 inch longer than the center front length, for all
 *   sizes», стр. 262);
 * - `trouserBackLength` = длина центра спинки = длина переда + 1½ дюйма
 *   (там же).
 *
 * Две эти величины в словаре помечены `derived: true`: человек их не
 * снимает, а код получает из длины переда. Остальные шесть — настоящие
 * обмеры, и без них крой невозможен.
 *
 * ## Обходной путь для «шага»
 *
 * В русской швейной традиции длину ноги от сидения до низа называют «шагом»,
 * и меряют её чаще, чем «длину переда от талии». Поэтому в словаре есть
 * необязательная мерка `trouserInseamLength`: если человек дал шаг, а длину
 * переда не дал, код считает длину переда как `шаг + глубина сидения`
 * (см. `trouserFrontLengthMm`). Это единственное место, где система
 * додумывает мерку, — и додумывает она ровно то, что следует из рисунка
 * главы XX: подъём находится на высоте глубины сидения от талии.
 *
 * ## Про прибавки
 *
 * Книга обхваты меряет «без прибавки» (талия) и «с небольшой прибавкой»
 * (бёдра, стр. 262): «allowing no ease», «allowing slight ease. (Further ease
 * will be allowed in the draft.)». Дальнейшую свободу книга закладывает
 * в построение, а не в мерку. Поэтому мерки здесь — чистые обхваты
 * человека, и добавочная свобода задаётся профилем посадки рецепта.
 */

/** Ключ мерки брюк. */
export type TrousersMeasurementKey = (typeof TROUSERS_MEASUREMENT_KEYS)[number];

/** Источник мерки в книге. */
export type TrousersMeasurementSource = {
  book: string;
  chapter: string;
  page: number;
};

/** Описание одной мерки брюк. */
export type TrousersMeasurementDef = {
  /** Канонический ключ мерки. */
  key: string;
  /** Подпись для человека. */
  labelRu: string;
  /** Как снимать мерку — по книге, своими словами. */
  howToRu: string;
  /** Единицы хранения. */
  units: "mm";
  /** Правдоподобные пределы, миллиметры (мягкий флаг). */
  range: { min: number; max: number };
  /** Обязательна ли для построения. */
  required: boolean;
  /** Выводится ли из других мерок. */
  derived?: boolean;
  /** Откуда взята мерка. */
  source: TrousersMeasurementSource;
};

/**
 * Ключи мерок брюк.
 *
 * Объявлены литералом: из них собирается общий словарь `MEASUREMENT_KEYS`,
 * и типы ключей должны оставаться литеральными.
 */
export const TROUSERS_MEASUREMENT_KEYS = [
  "trouserFrontLength",
  "trouserKneeLength",
  "trouserBottomWidth",
  "trouserCrotchDepth",
  "trouserInseamLength",
  "trouserSideLength",
  "trouserBackLength",
] as const;

/** Где в книге описаны мерки брюк. */
const SOURCE_MEASUREMENTS: TrousersMeasurementSource = {
  book: "Pivnick 1949",
  chapter: "XX",
  page: 261,
};

/** Где в книге описаны выводимые длины. */
const SOURCE_DERIVED: TrousersMeasurementSource = {
  book: "Pivnick 1949",
  chapter: "XX",
  page: 262,
};

/**
 * Мерки брюк.
 *
 * Границы диапазонов — мягкие флаги правдоподобия, а не размерные сетки:
 * они отсекают опечатки (например, «обхват талии 1000 мм» вместо 1000 см)
 * и ничего не запрещают.
 */
export const TROUSERS_MEASUREMENTS = [
  {
    key: "trouserFrontLength",
    labelRu: "Длина переда от талии до низа",
    howToRu:
      "От линии талии вниз по центру переда ноги до низа штанины. Это длина всей передней половинки: от пояса до подола. Не до колена — до низа.",
    units: "mm",
    range: { min: 500, max: 1250 },
    required: true,
    source: SOURCE_MEASUREMENTS,
  },
  {
    key: "trouserKneeLength",
    labelRu: "Длина от талии до колена",
    howToRu:
      "От линии талии вниз по центру переда ноги до середины колена. Меряется по той же траектории, что и длина переда, — до колена, а не до низа.",
    units: "mm",
    range: { min: 300, max: 800 },
    required: true,
    source: SOURCE_MEASUREMENTS,
  },
  {
    key: "trouserBottomWidth",
    labelRu: "Ширина низа брюк",
    howToRu:
      "Ширина низа штанины в сложенном виде — обе ноги вместе, от одного края до другого. Для классических брюк это примерно 56–61 см.",
    units: "mm",
    range: { min: 300, max: 900 },
    required: true,
    source: SOURCE_MEASUREMENTS,
  },
  {
    key: "trouserCrotchDepth",
    labelRu: "Глубина сидения",
    howToRu:
      "Сядьте на стул и измерьте от линии талии через бедро до сиденья стула. Мерка снимается сидя: без этого глубина сидения получается заниженной.",
    units: "mm",
    range: { min: 180, max: 400 },
    required: true,
    source: SOURCE_MEASUREMENTS,
  },
  {
    key: "trouserInseamLength",
    labelRu: "Внутренняя длина шага",
    howToRu:
      "От подъёма (места, где нога отходит от тела) вниз по внутреннему шву до низа штанины. Если эту мерку дали, а длину переда — нет, длина переда считается как шаг плюс глубина сидения.",
    units: "mm",
    range: { min: 350, max: 1100 },
    required: false,
    source: SOURCE_MEASUREMENTS,
  },
  {
    key: "trouserSideLength",
    labelRu: "Длина бока",
    howToRu: "Не снимается: по книге длина бока на 1 дюйм (25,4 мм) больше длины переда.",
    units: "mm",
    range: { min: 500, max: 1300 },
    required: false,
    derived: true,
    source: SOURCE_DERIVED,
  },
  {
    key: "trouserBackLength",
    labelRu: "Длина центра спинки",
    howToRu:
      "Не снимается: по книге длина центра спинки на 1½ дюйма (38,1 мм) больше длины переда.",
    units: "mm",
    range: { min: 500, max: 1350 },
    required: false,
    derived: true,
    source: SOURCE_DERIVED,
  },
] as const satisfies readonly TrousersMeasurementDef[];

/** Мерки брюк, без которых крой невозможен. */
export const TROUSERS_REQUIRED_MEASUREMENTS: string[] = TROUSERS_MEASUREMENTS.filter(
  (def) => def.required
).map((def) => def.key);

/** Описание мерки брюк по ключу. */
export function trousersMeasurement(key: string): TrousersMeasurementDef | undefined {
  return TROUSERS_MEASUREMENTS.find((def) => def.key === key);
}

/** Подписи мерок брюк: ключ → подпись. */
export function trousersLabels(): Record<TrousersMeasurementKey, string> {
  const labels: Partial<Record<TrousersMeasurementKey, string>> = {};
  for (const def of TROUSERS_MEASUREMENTS) {
    labels[def.key] = def.labelRu;
  }
  // Список объявлен целиком, поэтому каждая подпись на месте: приведение типа
  // здесь только чтобы собрать словарь с литеральными ключами.
  return labels as Record<TrousersMeasurementKey, string>;
}

/** Диапазоны мерок брюк: ключ → пределы. */
export function trousersRanges(): Record<TrousersMeasurementKey, { min: number; max: number }> {
  const ranges: Partial<Record<TrousersMeasurementKey, { min: number; max: number }>> = {};
  for (const def of TROUSERS_MEASUREMENTS) {
    ranges[def.key] = def.range;
  }
  return ranges as Record<TrousersMeasurementKey, { min: number; max: number }>;
}

/** Дюйм из книги — 25,4 мм. */
export const INCH_MM = 25.4;

/**
 * Длина бока: длина переда плюс дюйм (стр. 262).
 *
 * «The side length of the trouser is 1 inch longer than the center front
 * length, for all sizes».
 */
export function trouserSideLengthMm(frontLengthMm: number): number {
  return frontLengthMm + INCH_MM;
}

/**
 * Длина центра спинки: длина переда плюс полтора дюйма (стр. 262).
 *
 * «The center back length of the trouser is 1½ inches longer than the center
 * front length, for all sizes».
 */
export function trouserBackLengthMm(frontLengthMm: number): number {
  return frontLengthMm + 1.5 * INCH_MM;
}

/**
 * Длина переда для построения.
 *
 * Берётся мерка человека; если её нет, но есть внутренний шаг, длина
 * переда считается как шаг плюс глубина сидения: подъём ноги находится на
 * высоте глубины сидения от талии.
 */
export function trouserFrontLengthMm(
  measurements: Record<string, number>,
  crotchDepthMm: number
): number | undefined {
  const front = measurements.trouserFrontLength;
  if (typeof front === "number" && Number.isFinite(front)) return front;
  const inseam = measurements.trouserInseamLength;
  if (typeof inseam === "number" && Number.isFinite(inseam)) return inseam + crotchDepthMm;
  return undefined;
}

/**
 * Мерки брюк с добавленными выводимыми длинами.
 *
 * Длина бока и длина центра спинки не снимаются с человека: их выводит код
 * (по книге — длина переда плюс дюйм и полтора дюйма). Здесь они
 * подставляются в набор мерок, чтобы программа могла сослаться на них тем же
 * именем, что и словарь, — и чтобы человек видел в плане, откуда взялась
 * цифра.
 *
 * Если мерок не хватает, набор возвращается без изменений: додумывать длины
 * без длины переда нельзя.
 */
export function withDerivedTrouserMeasures(
  measurements: Record<string, number>
): Record<string, number> {
  const result: Record<string, number> = { ...measurements };
  const crotchDepth = measurements.trouserCrotchDepth;
  if (typeof crotchDepth !== "number" || !Number.isFinite(crotchDepth)) return result;
  const frontLength = trouserFrontLengthMm(measurements, crotchDepth);
  if (frontLength === undefined) return result;
  result.trouserFrontLength = frontLength;
  result.trouserSideLength = trouserSideLengthMm(frontLength);
  result.trouserBackLength = trouserBackLengthMm(frontLength);
  return result;
}
