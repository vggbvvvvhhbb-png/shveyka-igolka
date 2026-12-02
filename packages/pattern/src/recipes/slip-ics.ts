import type {
  Dart,
  DesignSpec,
  PatternPiece,
  Point,
  ProjectStep,
  Recipe,
  RecipeOptions,
  Segment,
} from "@shveyka/core/pattern/contracts";
import { IN } from "@shveyka/core/pattern/units";

/**
 * Комбинация (слип) по International Educational Society,
 * «Underwear and Lingerie, Part 2», 1926, печатные страницы 3–6,
 * раздел «Two-Piece Slip».
 *
 * ## Что задаёт книга
 *
 * - стр. 3: «Since this slip may be cut without the aid of a pattern, it is
 *   necessary to know four measurements; the bust, the hip, the length from
 *   under the arm to the position of the side darts, which is called the
 *   under-arm measurement, and the length».
 * - стр. 4: «To determine the size of the slip at the top, measure from a on
 *   the crosswise folds a distance equal to one-fourth the bust measure, plus
 *   ½ inch, and locate point b» — ширина верха от центра до бока.
 * - стр. 4: «Place point c to the left of a, on the lengthwise folds, a
 *   distance equal to the under-arm measurement plus 1 inch» — уровень вытачки
 *   на сгибе.
 * - стр. 4: «Now from c, measure toward you a distance equal to one-fourth the
 *   hip measure, plus ½ inch, and place point d, at the same time marking the
 *   dart line about 5 inches long both sides of d» — вершина вытачки на линии
 *   бёдер.
 * - стр. 4: «On the lower part of this line, locate point e 4 to 5 inches
 *   beyond d, depending on the amount of fullness you wish to have through the
 *   lower portion of the slip, and on the upper part locate f, usually about
 *   5 inches from d» — вытачка: вершина, глубина и fullness.
 * - стр. 4: «It will be found, when the hip measurement is large in proportion
 *   to the bust, that the line db slants awkwardly… Make the distance from c
 *   to d equal one-fourth the bust measure plus 1 to 1½ inches».
 * - стр. 5: «place point g about 1 inch to the left of f and then connect
 *   points e and g with a dotted line» — наклон передней вытачки.
 * - стр. 5: «the depth of the hem, which may be from 4 to 18 inches».
 * - стр. 5: «if you wish to have the finished length of your slip 40 inches
 *   and the under-arm length is 14 inches, then the distance from e to h will
 *   be 40 inches minus 14 inches, or 26 inches» — длина изделия отсчитывается
 *   от верхней кромки: a→c + e→h.
 * - стр. 5: «using French seams that will measure about ¼ inch wide when
 *   finished» — отсюда сырой припуск ½ дюйма.
 * - стр. 5: «Place two rows of gathering threads, ¼ inch apart, just below the
 *   cut edge of the lower section of the dart, and draw them up until both
 *   dart edges correspond in length» — вытачка именно **собирается**, а не
 *   заутюживается.
 * - стр. 6: «To finish the top of the slip, turn and stitch a 1-inch hem,
 *   first making an eyelet» — чехол для ленты наверху.
 * - стр. 6: «Prepare shoulder straps that will be 1 inch wide, finished, and
 *   15 to 17 inches long».
 * - стр. 4: «Multiply the length by two, add seam and hem allowances, and
 *   supply this amount of the material» — расход ткани вдвое по длине.
 *
 * ## Как это переведено в чертёж
 *
 * Книга чертит комбинацию прямо на ткани, без лекал: полотно складывают вдоль
 * и поперёк, и строят точки a—i на сложенном куске. Здесь тот же крой
 * переведён в обычную выкройку — две детали, каждая кроится по сгибу ткани
 * (сгиб = центр переда и центр спинки).
 *
 * Соответствие точек:
 *
 * | Книга | Чертёж | Что это |
 * |---|---|---|
 * | a | (0, 0) | центр верха: начало линии сгиба |
 * | b | (ширина верха, 0) | верхний угол: плечевая линия до бока |
 * | c | (0, подмышечная + 1″) | уровень вытачки на линии сгиба |
 * | d | (¼ бёдер + ½″, уровень вытачки) | вершина вытачки |
 * | e | (вершина + 4–5″, уровень вытачки) | край вытачки на боковом шве |
 * | f | (вершина − 5″, уровень вытачки) | конец прямой линии вытачки (спинка) |
 * | g | (вершина − 5″, уровень вытачки + 1″) | конец наклонной линии (перед) |
 * | h | (бок, длина изделия) | угол низа по линии шва |
 * | i | (бок, длина + подгибка) | угол низа по обрезу ткани |
 *
 * ## Про книжную «подмышечную мерку»
 *
 * Книга (стр. 3) называет четвёртую мерку «the length from under the arm to
 * the position of the side darts» — это расстояние от подмышки до положения
 * боковых вытачек. Вытачка стоит на линии бёдер, поэтому мерка равна
 * «подмышка → талия» + «талия → бедро». Это **не** `underarmLength` проекта
 * («длина подмышечной линии», от подмышки до талии): у книги в примере
 * 14 дюймов (стр. 5), а боковая длина до талии — около 8½ дюймов. Поэтому у
 * рецепта своя мерка `underarmToDart`, а ядро считает её из двух измеренных
 * величин профиля.
 *
 * Верхняя кромка комбинации — это линия подмышки: расстояние от неё до линии
 * вытачки и есть книжная мерка (плюс дюйм запаса, который книга берёт при
 * разметке). Длина изделия тоже отсчитывается от верхней кромки:
 * «40 inches… the distance from e to h will be 40 inches minus 14 inches, or
 * 26 inches» (стр. 5) — то есть длина = a→c + e→h.
 *
 * ## Честные оговорки
 *
 * - **Вытачка собирается, а не заутюживается.** Поэтому её ноги по книге
 *   разной длины (у передней наклон больше, чем у спинки), и проверка «ноги
 *   вытачки равны» к ней не применяется: разницу съедает сборка.
 * - **Припуски в чертеже — линия шва.** Книга прибавляет ½ дюйма прямо в
 *   размеры («¼ груди плюс ½ дюйма»): это припуск на французский шов, а не
 *   свобода. Поэтому в чертеже ширина верха равна чистой четверти обхвата, а
 *   ½ дюйма уходят в припуск.
 * - **Ширина сборки — это «запас» бокового шва.** Книга кладёт e на 4–5 дюймов
 *   дальше вершины вытачки, а шов ниже вытачки идёт по кромке: после сборки
 *   боковой шов становится ровным, и обхват выходит на ¼ обхвата бёдер плюс
 *   припуск. Поэтому деталь шире готового изделия ровно на ширину сборки.
 * - **Книга не даёт размерных ограничений для этого кроя.** Предел в 44 дюйма
 *   по бёдрам взят из соседнего кроя той же книги (стр. 7, «if it is larger
 *   than 44 inches, this type of slip is not appropriate») и относится к
 *   комбинации на крест-накрест; здесь он поставлен как честная граница
 *   «больше не сядет».
 * - **Современных прибавок в книге нет** — ткань была без эластана, а фигура
 *   в корсете. Свобода задаётся профилем посадки, как и в остальных рецептах.
 * - **Бретели** (стр. 6) даны отдельной деталью: 1 дюйм в сложенном виде,
 *   16 дюймов длиной, четыре штуки.
 */

const INCH = IN;

/** Сырой припуск на французский шов: ¼ дюйма в готовом виде — значит ½ сырого. */
export const SLIP_SEAM_ALLOWANCE_MM = 0.5 * INCH;

/** Чехол для ленты наверху: 1 дюйм (стр. 6). */
export const SLIP_TOP_CASING_MM = 1 * INCH;

/** Глубина низа по умолчанию: 6 дюймов (книга даёт от 4 до 18, стр. 5). */
export const SLIP_HEM_DEPTH_MM = 6 * INCH;

/** Глубина низа: меньше 4 дюймов подгибка не получится. */
export const SLIP_HEM_MIN_MM = 4 * INCH;

/** Глубина низа: больше 18 дюймов книга не советует (стр. 5). */
export const SLIP_HEM_MAX_MM = 18 * INCH;

/** Ширина вытачки (сборки) на боку: 4–5 дюймов (стр. 4). */
export const SLIP_DART_FULLNESS_MM = 4.5 * INCH;

/** Глубина вытачки от вершины: 5 дюймов (стр. 4). */
export const SLIP_DART_DEPTH_MM = 5 * INCH;

/** Наклон передней вытачки: g на 1 дюйм ниже f (стр. 5). */
export const SLIP_DART_SLANT_MM = 1 * INCH;

/**
 * Дюйм запаса к подмышечной мерке: столько от верхней кромки до линии
 * вытачки (стр. 4, «the under-arm measurement plus 1 inch»).
 */
export const SLIP_UNDERARM_PLUS_MM = 1 * INCH;

/** Предел по бёдрам: 44 дюйма (ICS 1926, стр. 7). */
export const SLIP_MAX_HIP_MM = 44 * INCH;

/** Ширина бретели в сложенном виде: 1 дюйм (стр. 6). */
export const SLIP_STRAP_WIDTH_MM = 1 * INCH;

/** Длина бретели: 15–17 дюймов (стр. 6), берём середину. */
export const SLIP_STRAP_LENGTH_MM = 16 * INCH;

/**
 * Современные прибавки к обхватам груди и бёдер, миллиметры.
 *
 * Книжная комбинация сидит без свободы: ½ дюйма в её размерах — это припуск
 * на шов, а не свобода. Современной ткани нужна пара сантиметров, иначе
 * комбинация не налезает.
 */
export const SLIP_EASE = {
  fitted: { bustMm: 20, hipMm: 20 },
  classic: { bustMm: 40, hipMm: 40 },
  loose: { bustMm: 80, hipMm: 80 },
  knit: { bustMm: 10, hipMm: 10 },
} as const;

/** Размеры комбинации, посчитанные по меркам. */
export type SlipDimensions = {
  /** Обхват груди с прибавкой. */
  bustMm: number;
  /** Обхват бёдер с прибавкой. */
  hipMm: number;
  /** Ширина верха от центра до бока, по линии шва. */
  topWidthMm: number;
  /** Вершина вытачки: расстояние от центра до линии бёдер. */
  dartApexMm: number;
  /** Ширина вытачки (сборки) на боку. */
  dartMouthMm: number;
  /** Глубина вытачки от вершины. */
  dartDepthMm: number;
  /** Наклон передней вытачки. */
  dartSlantMm: number;
  /** Уровень вытачки: книжная подмышечная мерка плюс дюйм запаса. */
  dartLevelMm: number;
  /** Ширина детали по линии бёдер, по линии шва. */
  sideWidthMm: number;
  /** Глубина низа. */
  hemDepthMm: number;
  /** Длина изделия от верха до низа. */
  lengthMm: number;
};

/**
 * Считает размеры комбинации по меркам.
 *
 * Все числа — по линии шва. Припуски добавляются при отрисовке детали, иначе
 * книжные «¼ обхвата плюс ½ дюйма» смешались бы с припуском и свободой.
 */
export function slipDimensions(
  measurements: Record<string, number>,
  spec: DesignSpec,
  options: RecipeOptions
): SlipDimensions {
  const bustMeasure = measurements.bust;
  const hipMeasure = measurements.hip;
  // Книжная «подмышечная мерка»: от подмышки до положения боковых вытачек
  // (ICS 1926, стр. 3). Не путать с `underarmLength` — это от подмышки до
  // талии, другой размер.
  const underarmToDart = measurements.underarmToDart;
  if (
    typeof bustMeasure !== "number" ||
    typeof hipMeasure !== "number" ||
    typeof underarmToDart !== "number"
  ) {
    throw new Error(
      "Для комбинации нужны мерки: обхват груди, обхват бёдер и расстояние от подмышки до линии вытачки."
    );
  }

  const ease = SLIP_EASE[spec.easeProfile] ?? SLIP_EASE.classic;
  const bustMm = bustMeasure + (options.modernEase.bustMm ?? ease.bustMm);
  const hipMm = hipMeasure + (options.modernEase.hipMm ?? ease.hipMm);

  // Ширина верха: четверть обхвата груди (стр. 4, «one-fourth the bust
  // measure»). Полдюйма сверху в книге — это припуск на французский шов, он
  // уходит в perEdge, а не в ширину детали.
  const topWidthMm = bustMm / 4;

  // Вершина вытачки: четверть обхвата бёдер (стр. 4, «one-fourth the hip
  // measure»). Вытачка стоит на подмышечной мерке плюс дюйм.
  const dartApexMm = hipMm / 4;
  const dartLevelMm = underarmToDart + SLIP_UNDERARM_PLUS_MM;

  // Ширина сборки: 4–5 дюймов (стр. 4). Берём середину — это fullness,
  // которая уходит в сборку на боку.
  const dartMouthMm = SLIP_DART_FULLNESS_MM;

  return {
    bustMm,
    hipMm,
    topWidthMm,
    dartApexMm,
    dartMouthMm,
    dartDepthMm: SLIP_DART_DEPTH_MM,
    dartSlantMm: SLIP_DART_SLANT_MM,
    dartLevelMm,
    // Ширина детали по линии бёдер: до края сборки.
    sideWidthMm: dartApexMm + dartMouthMm,
    hemDepthMm: SLIP_HEM_DEPTH_MM,
    lengthMm: spec.lengthMm,
  };
}

/**
 * Строит деталь комбинации.
 *
 * `front` отличает перед от спинки: у передней вытачка наклонена (книга
 * стр. 5), у спинки — прямая (стр. 5, «on the back, cut in beyond d to f on
 * the straight line»). Сборка в обоих случаях одна и та же.
 */
function buildSlipPiece(
  dimensions: SlipDimensions,
  options: RecipeOptions,
  front: boolean,
  pieceNumber: number
): PatternPiece {
  const { topWidthMm, dartApexMm, dartMouthMm, dartDepthMm, dartSlantMm, dartLevelMm } = dimensions;
  const sideWidthMm = dimensions.sideWidthMm;
  const lengthMm = dimensions.lengthMm;
  const hemDepthMm = dimensions.hemDepthMm;

  // Точки по книге (см. таблицу в шапке файла).
  const a: Point = { x: 0, y: 0 };
  const b: Point = { x: topWidthMm, y: 0 };
  const d: Point = { x: dartApexMm, y: dartLevelMm };
  const e: Point = { x: dartApexMm + dartMouthMm, y: dartLevelMm };
  const i: Point = { x: sideWidthMm, y: lengthMm + hemDepthMm };
  const hemCenter: Point = { x: 0, y: lengthMm + hemDepthMm };
  // f — конец прямой линии вытачки (спинка), g — конец наклонной (перед).
  const f: Point = { x: dartApexMm - dartDepthMm, y: dartLevelMm };
  const g: Point = { x: dartApexMm - dartDepthMm, y: dartLevelMm + dartSlantMm };

  const outline: Segment[] = [
    // Верх: плечевая линия от центра до бока.
    { kind: "line", a, b, name: "top" },
    // Боковой шов выше вытачки: от верхнего угла к вершине вытачки.
    { kind: "line", a: b, b: d, name: "side-upper" },
    // Рот вытачки: разрез на боковом шве, в него уходит сборка.
    { kind: "line", a: d, b: e, name: "dart-mouth" },
    // Боковой шов ниже вытачки: до угла низа по обрезу ткани.
    { kind: "line", a: e, b: i, name: "side-lower" },
    // Низ: обрез ткани, подгибка идёт по линии шва.
    { kind: "line", a: i, b: hemCenter, name: "hem" },
    // Сгиб: центр переда или центр спинки.
    { kind: "line", a: hemCenter, b: a, name: "fold" },
  ];

  // Вытачка: вершина в d, ноги — край сборки на боку и разрез по линии
  // вытачки. Сборка, а не заутюженная вытачка: разницу ног съедает сборка.
  const dart: Dart = {
    apex: d,
    legs: [e, front ? g : f],
    widthMm: dartMouthMm,
    gathered: true,
  };

  const allowance = options.seamAllowanceMm || SLIP_SEAM_ALLOWANCE_MM;

  return {
    id: front ? "slip-front" : "slip-back",
    name: front ? "Перед комбинации" : "Спинка комбинации",
    outline,
    seamAllowance: {
      mm: allowance,
      perEdge: {
        // Верх: чехол для ленты, дюйм.
        top: SLIP_TOP_CASING_MM,
        // Бока: французский шов, полдюйма сырого припуска.
        "side-upper": SLIP_SEAM_ALLOWANCE_MM,
        "side-lower": SLIP_SEAM_ALLOWANCE_MM,
        // Рот вытачки: та же кромка, что и боковой шов.
        "dart-mouth": SLIP_SEAM_ALLOWANCE_MM,
        // Низ: подгибка (глубина низа по книге).
        hem: hemDepthMm,
        // Сгиб: припуска нет, ткань перегибается.
        fold: 0,
      },
    },
    // Долевая — вдоль длины, по нити основы: комбинация кроится вдоль кромки.
    grain: {
      from: { x: sideWidthMm / 2, y: 0 },
      to: { x: sideWidthMm / 2, y: lengthMm + hemDepthMm },
    },
    // Тело комбинации кроится поперёк нити: верхний край поперёк долевой.
    grainReference: { edge: "top", perpendicular: true },
    // Надсечки: пара у начала бокового шва сверху и пара у низа. Рот вытачки
    // швом не является — по нему ткань собирается, а не сшивается.
    notches: [
      { edge: "side-upper", t: 0.06, pair: "underarm" },
      { edge: "side-lower", t: 0.94, pair: "hem" },
    ],
    darts: [dart],
    // Швы детали: два боковых ребра. Рот вытачки и сгиб швами не являются.
    seamEdges: ["side-upper", "side-lower"],
    // Линия сгиба: центр переда или центр спинки.
    foldLine: { from: a, to: hemCenter },
    // Деталь кроится по сгибу ткани: сгиб — это центр переда или спинки.
    cutCount: 1,
    onFold: true,
    pieceNumber,
    recipeRef: { book: "ICS 1926", chapter: "Two-Piece Slip", page: 3 },
  };
}

/**
 * Бретели: полоска в сложенном виде, 1 дюйм шириной и 16 дюймов длиной
 * (стр. 6). Их четыре: две через плечо и две крест-накрест на спине.
 */
function buildStrapPiece(pieceNumber: number): PatternPiece {
  const width = SLIP_STRAP_WIDTH_MM;
  const length = SLIP_STRAP_LENGTH_MM;

  return {
    id: "slip-strap",
    name: "Бретель комбинации",
    outline: [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: length, y: 0 }, name: "strap-fold" },
      { kind: "line", a: { x: length, y: 0 }, b: { x: length, y: width }, name: "strap-end" },
      { kind: "line", a: { x: length, y: width }, b: { x: 0, y: width }, name: "strap-edge" },
      { kind: "line", a: { x: 0, y: width }, b: { x: 0, y: 0 }, name: "strap-end" },
    ],
    seamAllowance: {
      mm: SLIP_SEAM_ALLOWANCE_MM,
      perEdge: {
        "strap-fold": 0,
        "strap-edge": SLIP_SEAM_ALLOWANCE_MM,
        "strap-end": SLIP_SEAM_ALLOWANCE_MM,
      },
    },
    grain: { from: { x: 0, y: width / 2 }, to: { x: length, y: width / 2 } },
    // Бретель кроится вдвое уже: полотно складывают вдоль и режут поперёк.
    grainReference: { edge: "strap-fold", perpendicular: false },
    notches: [],
    darts: [],
    // Бретель кроится вдвое уже: полотно складывают вдоль и режут поперёк.
    foldLine: { from: { x: 0, y: 0 }, to: { x: length, y: 0 } },
    cutCount: 4,
    onFold: true,
    pieceNumber,
    recipeRef: { book: "ICS 1926", chapter: "Two-Piece Slip", page: 6 },
  };
}

/**
 * Строит комплект деталей комбинации.
 *
 * Перед и спинка — детали по сгибу (сгиб = центр изделия), плюс бретели.
 */
export function buildIcsSlip(
  measurements: Record<string, number>,
  spec: DesignSpec,
  options: RecipeOptions
): PatternPiece[] {
  const dimensions = slipDimensions(measurements, spec, options);
  return [
    buildSlipPiece(dimensions, options, true, 1),
    buildSlipPiece(dimensions, options, false, 2),
    buildStrapPiece(3),
  ];
}

/**
 * Шаги пошива комбинации (ICS 1926, стр. 5–6, Arts. 10–12).
 *
 * Текст пересказан по-русски, суть книги сохранена: французский шв, сборка
 * вытачки в два ряда, чехол с люверстом, подгибка низа, бретели. Ссылки на
 * швы — на записи каталога швов, чтобы инструкцию можно было дочитать
 * подробнее.
 */
export const SLIP_SEWING_STEPS: ProjectStep[] = [
  {
    order: 1,
    title: "Раскрой",
    description:
      "Выкроите перед и спинку по сгибу ткани, бретели — отдельно. Вытачку режьте по пунктиру: на переде по наклонной линии, на спинке по прямой.",
    estimated_minutes: 20,
    tip: "Пунктир на чертеже — это разница между передом и спинкой. По нему вытачка садится ровно.",
  },
  {
    order: 2,
    title: "Боковые швы",
    description:
      "Сшейте боковые линии выше и ниже вытачки французским швом: в готовом виде он должен быть шириной в четверть дюйма.",
    seam_ref: "french-seam",
    estimated_minutes: 30,
    tip: "Французский шв: первый припуск подгибают, второй заутюживают и подшивают. Если он кажется грубым, сшейте вытачку обычным швом и обметайте срезы.",
  },
  {
    order: 3,
    title: "Сборка вытачки",
    description:
      "По нижней стороне вытачки проложите два ряда сборочных стежков в четверть дюйма друг от друга и стяните их, пока края вытачки не сравняются.",
    seam_ref: "gathering-two-rows",
    estimated_minutes: 20,
    tip: "Сначала приметайте вытачку на живую нитку и проверьте, что сгиб ложится ровно, и только потом закрепляйте.",
  },
  {
    order: 4,
    title: "Верх",
    description: "Подшейте верхний край подгибкой в дюйм, предварительно пробив люверст для ленты.",
    estimated_minutes: 15,
    tip: "В чехол проденьте тонкую ленту или резинку — так верх собирается по фигуре.",
  },
  {
    order: 5,
    title: "Низ",
    description: "Подшейте низ подгибкой той глубины, которую вы запланировали: от 4 до 18 дюймов.",
    seam_ref: "hem-double-fold",
    estimated_minutes: 20,
    tip: "Сделайте комбинацию на дюйм короче платья, под которое вы будете её носить.",
  },
  {
    order: 6,
    title: "Бретели",
    description:
      "Сделайте бретели шириной в дюйм в готовом виде и длиной от 15 до 17 дюймов, пришейте их на свои места.",
    estimated_minutes: 15,
    tip: "Если низ обработан машинной строчкой, пропустите ряд этой строчки через центр бретелей.",
  },
];

/** Рецепт комбинации для каталога. */
export const slipRecipe: Recipe = {
  id: "slip-ics",
  garment: "slip",
  requiredMeasurements: ["bust", "hip", "underarmToDart"],
  requiredSpec: ["lengthMm", "easeProfile", "seamAllowanceMm"],
  build: (measurements, spec, options) => buildIcsSlip(measurements, spec, options),
  ease: (spec) => SLIP_EASE[spec.easeProfile] ?? SLIP_EASE.classic,
  sizeLimits: {
    max: { hip: SLIP_MAX_HIP_MM },
    human:
      "Комбинация по этому крою рассчитана на бёдра не больше 44 дюймов " +
      "(ICS 1926, стр. 7). Сначала сшейте макет из бязи.",
  },
  source: { book: "ICS 1926", chapter: "Two-Piece Slip", page: 3 },
  steps: SLIP_SEWING_STEPS,
};

/**
 * Расход ткани по книжному крою.
 *
 * Крой «без лекал» требует полотна, которое шире детали вдвое: материал
 * складывают вдоль, и перед со спинкой оказываются на одном сгибе. Поэтому
 * нужна ширина `2 × ширина детали по линии бёдер`, а по длине — вдвое больше
 * длины детали с подгибкой (стр. 4: «Multiply the length by two, add seam and
 * hem allowances»).
 */
export function slipFabricRequirement(
  measurements: Record<string, number>,
  spec: DesignSpec,
  options: RecipeOptions
): { widthMm: number; lengthMm: number } {
  const dimensions = slipDimensions(measurements, spec, options);
  const pieceWidthMm = dimensions.sideWidthMm + SLIP_SEAM_ALLOWANCE_MM + SLIP_TOP_CASING_MM;
  return {
    // Вдвое по ширине: перед и спинка на одном сгибе.
    widthMm: pieceWidthMm * 2,
    // Вдвое по длине: материал складывают поперёк.
    lengthMm: (dimensions.lengthMm + dimensions.hemDepthMm + SLIP_TOP_CASING_MM) * 2,
  };
}
