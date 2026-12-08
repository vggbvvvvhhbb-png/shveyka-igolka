import type { DeclaredEdge } from "./contour-edges";

/**
 * Таблица соответствия швов формы поставщика.
 *
 * FreeSewing не строит граф швов: у дизайна есть точки конструкции и надсечки,
 * а какие точки сшиваются между собой — знает только сам дизайн. Поэтому граф
 * объявляется здесь, по исходникам дизайна, и **проверяется измерением** при
 * сборке: если заявленные рёбра не сходятся по длине, шов не попадает в граф,
 * а в отчёт идёт предупреждение с числами.
 *
 * Проверка измерением — обязательная часть таблицы, а не страховка. Без неё
 * таблица остаётся декларацией: ошибку в ней никто не заметил бы, а человек
 * получил бы на стол шов, которого в изделии нет.
 *
 * Источники прибавки и соответствия — не украшения: без них проверка парности
 * превращается в тождество «|L₁−L₂| ≤ |L₁−L₂|» (дефект A1 из отчёта).
 *
 * Все числа таблицы измерены на эталонном теле пробником
 * `packages/pattern/scripts/seam-probe.ts` (05.12.2026).
 */

/** Ссылка на ребро детали. */
export type SeamSideEdge = {
  /** Деталь у поставщика: «sven.front». */
  part: string;
  /** Имя ребра в нашем словаре. */
  edge: string;
  /**
   * Сколько раз ребро входит в шов.
   *
   * Деталь по сгибу даёт две копии: низ переда в свитере кроится по сгибу, и в
   * поясе участвуют обе половины. Без этого числа стороны шва сравнивались бы
   * в разных единицах: пояс 881 мм, а низ переда и спинки — 518 мм.
   */
  copies?: number;
};

/** Ссылка на надсечку. */
export type SeamNotchRef = {
  /** Деталь у поставщика: «sven.front». */
  part: string;
  /** Имя надсечки у поставщика: «armholePitchNotch». */
  notch: string;
  /**
   * От какого края ребра отсчитывать надсечку при сверке с парной.
   *
   * Сшиваемые рёбра обходятся иногда навстречу друг другу: бок переда идёт
   * снизу вверх, а боковая деталь — сверху вниз. Тогда расстояния от «начала»
   * ребра до надсечки не равны, хотя надсечки стоят напротив. Направление
   * объявляется здесь — по геометрии контура, а не на глаз.
   */
  from?: "start" | "end";
  /**
   * Ребро, которому надсечка принадлежит.
   *
   * Нужна для надсечек в углу: там, где сходятся две стороны детали,
   * надсечка стоит на обеих, и «ближайшее ребро» выбирало бы по порядку
   * обхода, а не по смыслу шва. Таблица говорит, к какой стороне надсечка
   * относится, — иначе одна и та же надсечка попадает в чужой шов.
   */
  edge?: string;
};

/** Пара надсечек: какая надсечка с какой сшивается. */
export type SeamNotchPair = {
  /** Имя пары в нашем словаре. */
  pair: string;
  /** Надсечка на стороне A. */
  a: SeamNotchRef;
  /** Надсечка на стороне B. */
  b: SeamNotchRef;
};

/** Шов формы поставщика. */
export type SupplierSeam = {
  /** Имя шва в нашем словаре. */
  id: string;
  /** Рёбра одной стороны. */
  a: SeamSideEdge[];
  /** Рёбра другой стороны. */
  b: SeamSideEdge[];
  /** Заявленная прибавка, миллиметры. */
  declaredEaseMm: number;
  /** Откуда взялась прибавка. */
  declaredEaseSource: string | null;
  /**
   * Объявленное растяжение шва: доля от длинной стороны.
   *
   * Только для швов с растяжением (`eased`) и сборкой (`gathered`): резинка
   * кроется короче пришиваемой стороны и растягивается при стачивании, и её
   * правило — растяжение, а не равенство.
   */
  declaredEaseFraction?: number;
  /** Откуда взялось соответствие точек шва. */
  correspondenceSource: string | null;
  /**
   * Допуск расхождения надсечек пары по длине дуги, миллиметры.
   *
   * Общий допуск набора — полмиллиметра, и он рассчитан на наши рецепты. У
   * формы поставщика надсечки ставятся по шагу конструкции и округляются до
   * миллиметра, поэтому расхождение в миллиметр — норма для чужой формы.
   */
  notchToleranceMm?: number;
  /** Откуда взят допуск надсечек. */
  notchToleranceSource?: string | null;
  /** Пары надсечек этого шва. */
  notches: SeamNotchPair[];
  /**
   * Как соответствуют друг другу точки шва.
   *
   * `eased` — шов с растяжением: резинка или манжета кроется короче, чем
   * пришиваемая сторона, и растягивается при стачивании. Равенство длин для
   * такого шва не проверяется: его правило — растяжение, а не совпадение.
   */
  mode?: "arc-length" | "eased" | "gathered";
};

/** Таблица по одному шаблону. */
export type SeamTable = {
  /** Рёбра по деталям: деталь → рёбра в порядке обхода контура. */
  edges: Record<string, DeclaredEdge[]>;
  /** Швы шаблона. */
  seams: SupplierSeam[];
};

/**
 * Источник нулевой прибавки для шва, который поставщик строит по одним и тем же
 * меркам с обеих сторон.
 *
 * Формулировка важна: «прибавки нет» — это утверждение о построении, а не
 * результат измерения. Если бы прибавка бралась из разности длин, проверка
 * парности стала бы тождеством.
 */
export const SHARED_CONTOUR_EASE_SOURCE =
  "FreeSewing: обе стороны шва построены по одним и тем же точкам конструкции";

/**
 * Источник растяжения резинки.
 *
 * Доля 15 % — это опция `ribbingStretch` из исходников поставщика
 * (`pct: 15`), а не число, посчитанное из наших измерений: объявленная доля
 * приходит извне, и проверка по ней настоящая.
 */
export const RIBBING_STRETCH_SOURCE =
  "FreeSewing: опция ribbingStretch = 15 % — резинка кроется на 15 % короче и растягивается при стачивании";

/**
 * Допуск надсечек формы поставщика.
 *
 * Надсечки ставятся по шагу конструкции (`armholeToArmholePitch`) и
 * округляются до миллиметра: расхождение в 1 мм между окатом и проймой — норма
 * чужой формы, а не дефект. Допуск объявлен в таблице, а не взят из общего
 * полумиллиметрового допуска набора, который рассчитан на наши рецепты.
 */
export const SUPPLIER_NOTCH_TOLERANCE_MM = 1.5;
export const SUPPLIER_NOTCH_TOLERANCE_SOURCE =
  "FreeSewing: надсечки ставятся по шагу конструкции и округляются до миллиметра — " +
  "расхождение до 1.5 мм (замерено 05.12.2026)";

/**
 * Допуск надсечек, стоящих в точках конструкции.
 *
 * У Cornelius надсечки стоят не «по шагу», а точно в вершинах построения
 * (угол шагового шва, край кармана, низ штанины). Стороны таких швов равны по
 * построению поставщика, поэтому расхождение по дуге — это погрешность нашего
 * измерения (кривая разбита хордами), а не разница в выкройке.
 */
export const SUPPLIER_CORNER_NOTCH_TOLERANCE_MM = 1.5;
export const SUPPLIER_CORNER_NOTCH_TOLERANCE_SOURCE =
  "FreeSewing: надсечки стоят в точках построения (pK/p10, pJ/p11, " +
  "pocketWaist/mpocketWaist) — стороны швов равны по построению поставщика, " +
  "расхождение по дуге до 1.5 мм (замерено 06.12.2026)";

/** Свитер Sven: форма на базе рубашки Brian, трикотаж с резинкой. */
const svenTable: SeamTable = {
  edges: {
    "sven.front": [
      { name: "hem-front", from: "cfHem", to: "hem" },
      { name: "side-front", from: "hem", to: "armhole" },
      { name: "armhole-front", from: "armhole", to: "shoulder" },
      { name: "shoulder-front", from: "shoulder", to: "neck" },
      { name: "neck-front", from: "neck", to: "cfNeck" },
      { name: "center-front", from: "cfNeck", to: "cfHem" },
    ],
    "sven.back": [
      { name: "hem-back", from: "cbHem", to: "hem" },
      { name: "side-back", from: "hem", to: "armhole" },
      { name: "armhole-back", from: "armhole", to: "shoulder" },
      { name: "shoulder-back", from: "shoulder", to: "neck" },
      { name: "neck-back", from: "neck", to: "cbNeck" },
      { name: "center-back", from: "cbNeck", to: "cbHem" },
    ],
    "sven.sleeve": [
      { name: "sleeve-cap", from: "bicepsRight", to: "bicepsLeft" },
      { name: "sleeve-under-back", from: "bicepsLeft", to: "wristLeft" },
      { name: "wrist", from: "wristLeft", to: "wristRight" },
      { name: "sleeve-under-front", from: "wristRight", to: "bicepsRight" },
    ],
    "sven.cuff": [
      { name: "cuff-wrist", from: "topLeft", to: "bottomLeft" },
      { name: "cuff-bottom", from: "bottomLeft", to: "bottomRight" },
      { name: "cuff-loop", from: "bottomRight", to: "topRight" },
      { name: "cuff-top", from: "topRight", to: "topLeft" },
    ],
    "sven.waistband": [
      { name: "waistband-waist", from: "topLeft", to: "bottomLeft" },
      { name: "waistband-bottom", from: "bottomLeft", to: "bottomRight" },
      { name: "waistband-loop", from: "bottomRight", to: "topRight" },
      { name: "waistband-top", from: "topRight", to: "topLeft" },
    ],
  },
  seams: [
    {
      id: "sven:side",
      a: [{ part: "sven.front", edge: "side-front" }],
      b: [{ part: "sven.back", edge: "side-back" }],
      declaredEaseMm: 0,
      declaredEaseSource: SHARED_CONTOUR_EASE_SOURCE,
      correspondenceSource: SHARED_CONTOUR_EASE_SOURCE,
      notches: [],
    },
    {
      id: "sven:shoulder",
      a: [{ part: "sven.front", edge: "shoulder-front" }],
      b: [{ part: "sven.back", edge: "shoulder-back" }],
      declaredEaseMm: 0,
      declaredEaseSource: SHARED_CONTOUR_EASE_SOURCE,
      correspondenceSource: SHARED_CONTOUR_EASE_SOURCE,
      notches: [],
    },
    {
      id: "sven:sleeve-cap",
      a: [{ part: "sven.sleeve", edge: "sleeve-cap" }],
      b: [
        { part: "sven.front", edge: "armhole-front" },
        { part: "sven.back", edge: "armhole-back" },
      ],
      declaredEaseMm: 0,
      declaredEaseSource:
        "FreeSewing: окат подогнан под проймы (libraryFitSleeve), посадка объявлена нулём",
      correspondenceSource:
        "FreeSewing: надсечки ставятся на расстоянии frontArmholeToArmholePitch и backArmholeToArmholePitch от низа проймы",
      notchToleranceMm: SUPPLIER_NOTCH_TOLERANCE_MM,
      notchToleranceSource: SUPPLIER_NOTCH_TOLERANCE_SOURCE,
      notches: [
        {
          pair: "sleeve-cap-front",
          // Окат обходится от плеча переда, пройма переда — от низа проймы: это
          // один и тот же край, поэтому обе надсечки считаем от начала ребра.
          a: { part: "sven.sleeve", notch: "frontNotch", from: "start" },
          b: { part: "sven.front", notch: "armholePitchNotch", from: "start" },
        },
        {
          pair: "sleeve-cap-back",
          // Окат обходится от плеча переда, а пройма спинки — от низа проймы:
          // это противоположные краи, поэтому надсечка на окате считается от
          // конца ребра.
          a: { part: "sven.sleeve", notch: "backNotch", from: "end" },
          b: { part: "sven.back", notch: "armholePitchNotch", from: "start" },
        },
      ],
    },
    {
      id: "sven:cuff",
      a: [{ part: "sven.cuff", edge: "cuff-wrist" }],
      b: [{ part: "sven.sleeve", edge: "wrist" }],
      declaredEaseMm: 0,
      declaredEaseSource: RIBBING_STRETCH_SOURCE,
      declaredEaseFraction: 0.15,
      correspondenceSource:
        "FreeSewing: манжета кроется короче запястья на ribbingStretch и растягивается при стачивании",
      mode: "eased",
      notches: [],
    },
    {
      id: "sven:waistband",
      a: [{ part: "sven.waistband", edge: "waistband-waist" }],
      b: [
        // Перед и спинка кроятся по сгибу: в поясе участвуют обе половины
        // низа, поэтому ребро входит в шов дважды.
        { part: "sven.front", edge: "hem-front", copies: 2 },
        { part: "sven.back", edge: "hem-back", copies: 2 },
      ],
      declaredEaseMm: 0,
      declaredEaseSource: RIBBING_STRETCH_SOURCE,
      declaredEaseFraction: 0.15,
      correspondenceSource:
        "FreeSewing: пояс кроется короче обхвата бёдер на ribbingStretch и растягивается при стачивании",
      mode: "eased",
      notches: [],
    },
  ],
};

/**
 * Рубашка Brian: база, на которой построены и другие дизайны.
 *
 * Единая таблица нужна и для контроля: рубашка — самый простой якорь, и если
 * её швы не сходятся, то дело не в сложности жакета, а в таблице.
 */
const brianTable: SeamTable = {
  edges: {
    "brian.front": [
      { name: "center-front", from: "cfNeck", to: "cfHem" },
      { name: "hem-front", from: "cfHem", to: "hem" },
      { name: "side-front", from: "hem", to: "armhole" },
      { name: "armhole-front", from: "armhole", to: "shoulder" },
      { name: "shoulder-front", from: "shoulder", to: "neck" },
      { name: "neck-front", from: "neck", to: "cfNeck" },
    ],
    "brian.back": [
      { name: "center-back", from: "cbNeck", to: "cbHem" },
      { name: "hem-back", from: "cbHem", to: "hem" },
      { name: "side-back", from: "hem", to: "armhole" },
      { name: "armhole-back", from: "armhole", to: "shoulder" },
      { name: "shoulder-back", from: "shoulder", to: "neck" },
      { name: "neck-back", from: "neck", to: "cbNeck" },
    ],
    "library.sleeve": [
      { name: "sleeve-under-back", from: "bicepsLeft", to: "wristLeft" },
      { name: "wrist", from: "wristLeft", to: "wristRight" },
      { name: "sleeve-under-front", from: "wristRight", to: "bicepsRight" },
      { name: "sleeve-cap", from: "bicepsRight", to: "bicepsLeft" },
    ],
  },
  seams: [
    {
      id: "brian:side",
      a: [{ part: "brian.front", edge: "side-front" }],
      b: [{ part: "brian.back", edge: "side-back" }],
      declaredEaseMm: 0,
      declaredEaseSource: SHARED_CONTOUR_EASE_SOURCE,
      correspondenceSource: SHARED_CONTOUR_EASE_SOURCE,
      notches: [],
    },
    {
      id: "brian:shoulder",
      a: [{ part: "brian.front", edge: "shoulder-front" }],
      b: [{ part: "brian.back", edge: "shoulder-back" }],
      declaredEaseMm: 0,
      declaredEaseSource: SHARED_CONTOUR_EASE_SOURCE,
      correspondenceSource: SHARED_CONTOUR_EASE_SOURCE,
      notches: [],
    },
    {
      id: "brian:sleeve-cap",
      a: [{ part: "library.sleeve", edge: "sleeve-cap" }],
      b: [
        { part: "brian.front", edge: "armhole-front" },
        { part: "brian.back", edge: "armhole-back" },
      ],
      declaredEaseMm: 0,
      declaredEaseSource:
        "FreeSewing: окат подогнан под проймы (libraryFitSleeve), посадка объявлена нулём",
      correspondenceSource:
        "FreeSewing: надсечки ставятся на расстоянии frontArmholeToArmholePitch и backArmholeToArmholePitch от низа проймы",
      notchToleranceMm: SUPPLIER_NOTCH_TOLERANCE_MM,
      notchToleranceSource: SUPPLIER_NOTCH_TOLERANCE_SOURCE,
      notches: [
        {
          pair: "sleeve-cap-front",
          a: { part: "library.sleeve", notch: "frontNotch", from: "start" },
          b: { part: "brian.front", notch: "armholePitchNotch", from: "start" },
        },
        {
          pair: "sleeve-cap-back",
          a: { part: "library.sleeve", notch: "backNotch", from: "end" },
          b: { part: "brian.back", notch: "armholePitchNotch", from: "start" },
        },
      ],
    },
  ],
};

/**
 * Жакет Jaeger: тканый пиджак на базе рубашки Brian, 17 деталей.
 *
 * Заявлены швы, которые видно по исходникам дизайна и по измерению: боковые
 * швы (перед → боковая деталь → спинка) и плечевой шов. Остальные швы жакета
 * (воротник со стойкой, лацкан, карманы, подкладка, двухдетальный рукав) в
 * таблице не заявлены, и комплект макета честно перечисляет детали, не
 * связанные швами: дорисовывать их по догадке нельзя, а молча пропустить —
 * значит отдать неверный порядок сборки.
 *
 * Боковая деталь жакета построена зеркально от боковой линии корпуса, а низ
 * спинки — от своей линии талии, поэтому у этих двух швов есть расхождение
 * построения около 2 мм (замерено 05.12.2026). Оно укладывается в допуск
 * парных швов (2 мм) и не объявляется прибавкой: прибавки у шва нет.
 */
const jaegerTable: SeamTable = {
  edges: {
    "jaeger.front": [
      { name: "side-front", from: "hem", to: "fsArmhole" },
      { name: "armhole-front", from: "fsArmhole", to: "shoulder" },
      { name: "shoulder-front", from: "shoulder", to: "neck" },
      { name: "neck-front", from: "neck", to: "cfNeck" },
      { name: "center-front", from: "cfNeck", to: "neckEdge" },
      { name: "lapel-front", from: "neckEdge", to: "cutawayPoint" },
      { name: "hem-front", from: "cutawayPoint", to: "hem" },
    ],
    "jaeger.back": [
      { name: "side-back", from: "hem", to: "bsArmholeHollow" },
      { name: "armhole-back", from: "bsArmholeHollow", to: "shoulder" },
      { name: "shoulder-back", from: "shoulder", to: "neck" },
      { name: "neck-back", from: "neck", to: "cbNeck" },
      { name: "center-back", from: "cbNeck", to: "cbHem" },
      { name: "hem-back", from: "cbHem", to: "hem" },
    ],
    "jaeger.side": [
      { name: "side-back-panel", from: "bsHem", to: "bsArmholeHollow" },
      { name: "top-panel", from: "bsArmholeHollow", to: "fsArmhole" },
      { name: "side-front-panel", from: "fsArmhole", to: "sideHem" },
      { name: "hem-panel", from: "sideHem", to: "bsHem" },
    ],
  },
  seams: [
    {
      id: "jaeger:side-front",
      a: [{ part: "jaeger.front", edge: "side-front" }],
      b: [{ part: "jaeger.side", edge: "side-front-panel" }],
      declaredEaseMm: 0,
      declaredEaseSource: SHARED_CONTOUR_EASE_SOURCE,
      correspondenceSource:
        "FreeSewing: надсечка на линии талии переда и надсечка боковой детали «sideNotchFront» — одна и та же точка",
      notches: [
        {
          pair: "side-front-waist",
          // Бок переда обходится снизу вверх, а боковая деталь — сверху вниз:
          // это один и тот же край, поэтому надсечка на боковой детали считается
          // от конца ребра.
          a: { part: "jaeger.front", notch: "waist-notch", from: "start" },
          b: { part: "jaeger.side", notch: "sideNotchFront", from: "end" },
        },
      ],
    },
    {
      id: "jaeger:side-back",
      a: [{ part: "jaeger.side", edge: "side-back-panel" }],
      b: [{ part: "jaeger.back", edge: "side-back" }],
      declaredEaseMm: 0,
      declaredEaseSource: SHARED_CONTOUR_EASE_SOURCE,
      correspondenceSource:
        "FreeSewing: надсечка на линии талии спинки и надсечка боковой детали «sideNotchBack» — одна и та же точка",
      notches: [
        {
          pair: "side-back-waist",
          // Обе стороны обходятся снизу вверх, поэтому надсечки считаются от
          // начала ребра.
          a: { part: "jaeger.side", notch: "sideNotchBack", from: "start" },
          b: { part: "jaeger.back", notch: "waist-notch", from: "start" },
        },
      ],
    },
    {
      id: "jaeger:shoulder",
      a: [{ part: "jaeger.front", edge: "shoulder-front" }],
      b: [{ part: "jaeger.back", edge: "shoulder-back" }],
      declaredEaseMm: 0,
      declaredEaseSource: SHARED_CONTOUR_EASE_SOURCE,
      correspondenceSource:
        "FreeSewing: надсечки «shoulder-notch» и «neck-notch» стоят на обоих плечах и у горловины",
      notches: [
        {
          pair: "shoulder-neck",
          a: { part: "jaeger.front", notch: "neck-notch", from: "start" },
          b: { part: "jaeger.back", notch: "neck-notch", from: "start" },
        },
        {
          pair: "shoulder-shoulder",
          a: { part: "jaeger.front", notch: "shoulder-notch", from: "start" },
          b: { part: "jaeger.back", notch: "shoulder-notch", from: "start" },
        },
      ],
    },
  ],
};

/**
 * Велосипедные брюки Cornelius: шесть деталей, пять швов.
 *
 * Дизайн сложнее рубашки: у него летка с вылетом, карман-мешок, который
 * вшивается в перед, и манжета, которая замыкает штанину. Объявлены только
 * те швы, у которых обе стороны построены поставщиком из одного расчёта и
 * потому сходятся по длине; остальные швы (боковой, кройный, пояс, обтачка
 * кармана) в таблицу не внесены — причины перечислены в отчёте.
 *
 * Числа таблицы измерены на эталонном теле пробником
 * `packages/pattern/scripts/fs-edges.ts` (06.12.2026):
 *
 * — шаговый шов переда 431,8 мм и спинки 431,8 мм;
 * — низ штанины переда 275,8 мм, спинки 298,7 мм, манжеты 275,8 + 298,7 мм;
 * — проём кармана переда 167,1 мм и мешка 167,1 мм;
 * — летка переда 122,0 мм и планка молнии 122,0 мм.
 */
const corneliusTable: SeamTable = {
  edges: {
    "cornelius.front": [
      { name: "waist-front-pocket", from: "pocketWaist", to: "pD" },
      { name: "waist-front", from: "pD", to: "pW" },
      { name: "fly-top-front", from: "pW", to: "flyTop" },
      { name: "fly-front", from: "flyTop", to: "flyBottom" },
      { name: "fly-bottom-front", from: "flyBottom", to: "pZ" },
      { name: "crotch-front", from: "pZ", to: "pR" },
      { name: "inside-front", from: "pR", to: "pK" },
      { name: "leg-front", from: "pK", to: "pJ" },
      { name: "side-front", from: "pJ", to: "pAextra" },
      { name: "side-front-pocket", from: "pAextra", to: "pocketSide" },
      { name: "pocket-front", from: "pocketSide", to: "pocketWaist" },
    ],
    "cornelius.back": [
      { name: "waist-back", from: "p4", to: "p2" },
      { name: "crotch-back-upper", from: "p2", to: "p5" },
      { name: "crotch-back", from: "p5", to: "p3" },
      { name: "inside-back", from: "p3", to: "p10" },
      { name: "leg-back", from: "p10", to: "p11" },
      { name: "side-back", from: "p11", to: "p7" },
      { name: "side-back-upper", from: "p7", to: "p4" },
    ],
    "cornelius.legband": [
      { name: "legband-front", from: "pA", to: "pB" },
      { name: "legband-back", from: "pB", to: "pC" },
      { name: "legband-cuff", from: "pC", to: "pD" },
      { name: "legband-turn-back", from: "pD", to: "pE" },
      { name: "legband-turn-front", from: "pE", to: "pF" },
      { name: "legband-flap-right", from: "pF", to: "pFout" },
      { name: "legband-flap-tip", from: "pFout", to: "pG" },
      { name: "legband-flap-left", from: "pG", to: "pAout" },
      { name: "legband-flap-top", from: "pAout", to: "pA" },
    ],
    "cornelius.pocket": [
      { name: "pocket-waist-front", from: "pU", to: "pD" },
      { name: "pocket-waist-fold", from: "pD", to: "pocketFacingTL" },
      { name: "pocket-waist-back", from: "pocketFacingTL", to: "mpocketWaist" },
      { name: "pocket-mouth", from: "mpocketWaist", to: "mpocketSide" },
      { name: "pocket-mouth-side", from: "mpocketSide", to: "mpocketFacingBR" },
      { name: "pocket-bottom", from: "mpocketFacingBR", to: "pocketBL" },
      { name: "pocket-bottom-return", from: "pocketBL", to: "pocketFacingBR" },
      { name: "pocket-side", from: "pocketFacingBR", to: "pU" },
    ],
    "cornelius.pocketFacing": [
      { name: "facing-waist-front", from: "pU", to: "pD" },
      { name: "facing-waist-fold", from: "pD", to: "pocketFacingTL" },
      { name: "facing-mouth", from: "pocketFacingTL", to: "pocketFacingBR" },
      { name: "facing-side", from: "pocketFacingBR", to: "pU" },
    ],
    "cornelius.zipperguard": [
      { name: "guard-top", from: "pA", to: "pB" },
      { name: "guard-flap", from: "pB", to: "pC" },
      { name: "guard-fold", from: "pC", to: "pD" },
      { name: "guard-fold-edge", from: "pD", to: "pA" },
    ],
    "cornelius.waistband": [
      { name: "waistband-edge", from: "pB", to: "pA" },
      { name: "waistband-end", from: "pA", to: "pD" },
      { name: "waistband-fold-edge", from: "pD", to: "pC" },
      { name: "waistband-top", from: "pC", to: "pB" },
    ],
  },
  seams: [
    {
      id: "cornelius:inside",
      a: [{ part: "cornelius.front", edge: "inside-front" }],
      b: [{ part: "cornelius.back", edge: "inside-back" }],
      declaredEaseMm: 0,
      declaredEaseSource:
        "FreeSewing: шаговый шов спинки подгоняется под шаговый шов переда — " +
        "rotateDistanceForP3 ищет точку p3 по длине insideSeam",
      correspondenceSource:
        "FreeSewing: надсечка «n1» переда (pK) и надсечка «n1» спинки (p10) — " +
        "низ шагового шва с обеих сторон",
      notchToleranceMm: SUPPLIER_CORNER_NOTCH_TOLERANCE_MM,
      notchToleranceSource: SUPPLIER_CORNER_NOTCH_TOLERANCE_SOURCE,
      notches: [
        {
          pair: "inside-crotch",
          a: { part: "cornelius.front", notch: "n1", edge: "inside-front", from: "start" },
          b: { part: "cornelius.back", notch: "n1", edge: "inside-back", from: "start" },
        },
      ],
    },
    {
      id: "cornelius:legband-front",
      a: [{ part: "cornelius.front", edge: "leg-front" }],
      b: [{ part: "cornelius.legband", edge: "legband-front" }],
      declaredEaseMm: 0,
      declaredEaseSource:
        "FreeSewing: манжета строится по длине шагового шва переда (store frontLegSeam)",
      correspondenceSource:
        "FreeSewing: надсечка «n2» переда (pJ, низ штанины) и надсечка «n1» манжеты (pA)",
      notchToleranceMm: SUPPLIER_CORNER_NOTCH_TOLERANCE_MM,
      notchToleranceSource: SUPPLIER_CORNER_NOTCH_TOLERANCE_SOURCE,
      notches: [
        {
          pair: "legband-front-hem",
          a: { part: "cornelius.front", notch: "n2", edge: "leg-front", from: "start" },
          b: { part: "cornelius.legband", notch: "n1", edge: "legband-front", from: "end" },
        },
      ],
    },
    {
      id: "cornelius:legband-back",
      a: [{ part: "cornelius.back", edge: "leg-back" }],
      b: [{ part: "cornelius.legband", edge: "legband-back" }],
      declaredEaseMm: 0,
      declaredEaseSource:
        "FreeSewing: манжета строится по длине шагового шва спинки (store backLegSeam)",
      correspondenceSource:
        "FreeSewing: надсечка «n2» спинки (p11, низ штанины) и надсечка «n3» манжеты (pC)",
      notchToleranceMm: SUPPLIER_CORNER_NOTCH_TOLERANCE_MM,
      notchToleranceSource: SUPPLIER_CORNER_NOTCH_TOLERANCE_SOURCE,
      notches: [
        {
          pair: "legband-back-hem",
          a: { part: "cornelius.back", notch: "n2", edge: "leg-back", from: "start" },
          b: { part: "cornelius.legband", notch: "n3", edge: "legband-back", from: "start" },
        },
      ],
    },
    {
      id: "cornelius:pocket",
      a: [{ part: "cornelius.front", edge: "pocket-front" }],
      b: [{ part: "cornelius.pocket", edge: "pocket-mouth" }],
      declaredEaseMm: 0,
      declaredEaseSource:
        "FreeSewing: край кармана переда — зеркальное отражение края кармана (flipX по pocketTL)",
      correspondenceSource:
        "FreeSewing: надсечки «n3»/«n4» переда (pocketWaist, pocketSide) и " +
        "«n3»/«n4» кармана (mpocketWaist, mpocketSide) — края проёма кармана",
      notchToleranceMm: SUPPLIER_CORNER_NOTCH_TOLERANCE_MM,
      notchToleranceSource: SUPPLIER_CORNER_NOTCH_TOLERANCE_SOURCE,
      notches: [
        {
          pair: "pocket-waist",
          a: { part: "cornelius.front", notch: "n3", edge: "pocket-front", from: "start" },
          b: { part: "cornelius.pocket", notch: "n3", edge: "pocket-mouth", from: "end" },
        },
        {
          pair: "pocket-side",
          a: { part: "cornelius.front", notch: "n4", edge: "pocket-front", from: "start" },
          b: { part: "cornelius.pocket", notch: "n4", edge: "pocket-mouth", from: "end" },
        },
      ],
    },
    {
      id: "cornelius:fly",
      a: [{ part: "cornelius.front", edge: "fly-front" }],
      b: [{ part: "cornelius.zipperguard", edge: "guard-flap" }],
      declaredEaseMm: 0,
      declaredEaseSource:
        "FreeSewing: летка переда и планка молнии строятся от одной длины летки " +
        "(store flyLength минус летка)",
      correspondenceSource:
        "FreeSewing: планка молнии (pB→pC) ложится на летку переда (flyTop→flyBottom) — " +
        "обе стороны от одной длины",
      notchToleranceMm: SUPPLIER_CORNER_NOTCH_TOLERANCE_MM,
      notchToleranceSource: SUPPLIER_CORNER_NOTCH_TOLERANCE_SOURCE,
      notches: [],
    },
  ],
};

/**
 * Юбка Sarah: две детали (перед, спинка) с боковыми швами и тальей.
 *
 * Контур разбит на смысловые пути, нет единого пути `seam`.
 * Рёбра объявлены на основе имён путей из отладочного вывода.
 * Надсечки не измерены — шаг будет `unverifiable`.
 */
const sarahTable: SeamTable = {
  edges: {
    "sarah.front": [
      { name: "center-front", from: "cfTop", to: "cfBottom" },
      { name: "side-front", from: "cfBottom", to: "sideBottom" },
      { name: "hem-front", from: "sideBottom", to: "sfWaist" },
      { name: "waist-front", from: "sfWaist", to: "cfTop" },
    ],
    "sarah.back": [
      { name: "center-back", from: "cbTop", to: "cbBottom" },
      { name: "side-back", from: "cbBottom", to: "sideBottom" },
      { name: "hem-back", from: "sideBottom", to: "sbWaist" },
      { name: "waist-back", from: "sbWaist", to: "cbTop" },
    ],
  },
  seams: [
    {
      id: "sarah:side",
      a: [{ part: "sarah.front", edge: "side-front" }],
      b: [{ part: "sarah.back", edge: "side-back" }],
      declaredEaseMm: 0,
      declaredEaseSource: SHARED_CONTOUR_EASE_SOURCE,
      correspondenceSource: "FreeSewing: боковые швы перед и спинки построены по одним точкам",
      notches: [],
    },
    {
      id: "sarah:waist",
      a: [{ part: "sarah.front", edge: "waist-front" }],
      b: [{ part: "sarah.back", edge: "waist-back" }],
      declaredEaseMm: 0,
      declaredEaseSource: SHARED_CONTOUR_EASE_SOURCE,
      correspondenceSource: "FreeSewing: талевые швы перед и спинки построены по одним точкам",
      notches: [],
    },
  ],
};

/**
 * Комбинезон Opal: 12 деталей.
 *
 * Базовые швы: боковые, шаговые, талевые, лацкан/биб, карманы.
 * Рёбра основаны на именах путей из отладочного вывода.
 * Надсечки не измерены — шаги будут `unverifiable`.
 */
const opalTable: SeamTable = {
  edges: {
    "opal.front": [
      { name: "center-front", from: "cfTop", to: "cfBottom" },
      { name: "side-front", from: "cfBottom", to: "sideBottom" },
      { name: "inseam-front", from: "sideBottom", to: "crotchFront" },
      { name: "crotch-front", from: "crotchFront", to: "cfTop" },
    ],
    "opal.back": [
      { name: "center-back", from: "cbTop", to: "cbBottom" },
      { name: "side-back", from: "cbBottom", to: "sideBottom" },
      { name: "inseam-back", from: "sideBottom", to: "crotchBack" },
      { name: "crotch-back", from: "crotchBack", to: "cbTop" },
    ],
    "opal.bib": [
      { name: "bib-top", from: "bibTopLeft", to: "bibTopRight" },
      { name: "bib-side-left", from: "bibTopLeft", to: "bibBottomLeft" },
      { name: "bib-side-right", from: "bibTopRight", to: "bibBottomRight" },
      { name: "bib-bottom", from: "bibBottomLeft", to: "bibBottomRight" },
    ],
    "opal.waistband": [
      { name: "waistband-top", from: "wbTopLeft", to: "wbTopRight" },
      { name: "waistband-bottom", from: "wbBottomLeft", to: "wbBottomRight" },
      { name: "waistband-side-left", from: "wbTopLeft", to: "wbBottomLeft" },
      { name: "waistband-side-right", from: "wbTopRight", to: "wbBottomRight" },
    ],
    "opal.pocketSlash": [
      { name: "slash-mouth", from: "slashTop", to: "slashBottom" },
      { name: "slash-side", from: "slashBottom", to: "slashTop" },
    ],
    "opal.pocketSlashShield": [{ name: "shield-edge", from: "shieldStart", to: "shieldEnd" }],
    "opal.pocketBib": [
      { name: "bib-pocket-top", from: "bpTopLeft", to: "bpTopRight" },
      { name: "bib-pocket-side", from: "bpTopRight", to: "bpBottomRight" },
      { name: "bib-pocket-bottom", from: "bpBottomRight", to: "bpBottomLeft" },
      { name: "bib-pocket-side2", from: "bpBottomLeft", to: "bpTopLeft" },
    ],
    "opal.pocketBack": [
      { name: "back-pocket-top", from: "bkpTopLeft", to: "bkpTopRight" },
      { name: "back-pocket-side", from: "bkpTopRight", to: "bkpBottomRight" },
      { name: "back-pocket-bottom", from: "bkpBottomRight", to: "bkpBottomLeft" },
      { name: "back-pocket-side2", from: "bkpBottomLeft", to: "bkpTopLeft" },
    ],
    "opal.pocketCarpenter": [
      { name: "carp-top", from: "cpTopLeft", to: "cpTopRight" },
      { name: "carp-side", from: "cpTopRight", to: "cpBottomRight" },
      { name: "carp-bottom", from: "cpBottomRight", to: "cpBottomLeft" },
      { name: "carp-side2", from: "cpBottomLeft", to: "cpTopLeft" },
    ],
    "opal.pocketCarpenterExtra": [
      { name: "carpe-top", from: "cpeTopLeft", to: "cpeTopRight" },
      { name: "carpe-side", from: "cpeTopRight", to: "cpeBottomRight" },
      { name: "carpe-bottom", from: "cpeBottomRight", to: "cpeBottomLeft" },
      { name: "carpe-side2", from: "cpeBottomLeft", to: "cpeTopLeft" },
    ],
    "opal.hammerLoop": [{ name: "loop-main", from: "loopStart", to: "loopEnd" }],
    "opal.bibPlacket": [{ name: "placket-fold", from: "plTop", to: "plBottom" }],
  },
  seams: [
    {
      id: "opal:side-front",
      a: [{ part: "opal.front", edge: "side-front" }],
      b: [{ part: "opal.back", edge: "side-back" }],
      declaredEaseMm: 0,
      declaredEaseSource: SHARED_CONTOUR_EASE_SOURCE,
      correspondenceSource: "FreeSewing: боковые швы перед и спинки",
      notches: [],
    },
    {
      id: "opal:inseam",
      a: [{ part: "opal.front", edge: "inseam-front" }],
      b: [{ part: "opal.back", edge: "inseam-back" }],
      declaredEaseMm: 0,
      declaredEaseSource: SHARED_CONTOUR_EASE_SOURCE,
      correspondenceSource: "FreeSewing: шаговые швы",
      notches: [],
    },
    {
      id: "opal:crotch",
      a: [{ part: "opal.front", edge: "crotch-front" }],
      b: [{ part: "opal.back", edge: "crotch-back" }],
      declaredEaseMm: 0,
      declaredEaseSource: SHARED_CONTOUR_EASE_SOURCE,
      correspondenceSource: "FreeSewing: кройной шов",
      notches: [],
    },
    {
      id: "opal:bib-front",
      a: [{ part: "opal.bib", edge: "bib-bottom" }],
      b: [{ part: "opal.front", edge: "center-front" }],
      declaredEaseMm: 0,
      declaredEaseSource: SHARED_CONTOUR_EASE_SOURCE,
      correspondenceSource: "FreeSewing: биб вшивается в перед",
      notches: [],
    },
    {
      id: "opal:waistband",
      a: [{ part: "opal.waistband", edge: "waistband-top" }],
      b: [
        { part: "opal.front", edge: "waist-front", copies: 2 },
        { part: "opal.back", edge: "waist-back", copies: 2 },
      ],
      declaredEaseMm: 0,
      declaredEaseSource: RIBBING_STRETCH_SOURCE,
      declaredEaseFraction: 0.15,
      correspondenceSource: "FreeSewing: пояс на резинке",
      mode: "eased",
      notches: [],
    },
    {
      id: "opal:pocket-slash",
      a: [{ part: "opal.pocketSlash", edge: "slash-mouth" }],
      b: [{ part: "opal.front", edge: "slash-opening" }],
      declaredEaseMm: 0,
      declaredEaseSource: SHARED_CONTOUR_EASE_SOURCE,
      correspondenceSource: "FreeSewing: косый карман",
      notches: [],
    },
  ],
};

/** Таблицы соответствия по шаблонам FreeSewing. */
export const FREESEWING_SEAM_TABLE: Record<string, SeamTable> = {
  brian: brianTable,
  jaeger: jaegerTable,
  sven: svenTable,
  cornelius: corneliusTable,
  sarah: sarahTable,
  opal: opalTable,
};

/** Таблица по шаблону или пустая, если шаблона в таблице нет. */
export function seamTableFor(templateId: string): SeamTable | undefined {
  return FREESEWING_SEAM_TABLE[templateId];
}
