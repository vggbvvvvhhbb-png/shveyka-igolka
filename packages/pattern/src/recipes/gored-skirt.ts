import type {
  DesignSpec,
  PatternPiece,
  Point,
  Recipe,
  RecipeOptions,
  Segment,
} from "@shveyka/core/pattern/contracts";
import type { EditHandle } from "@shveyka/core/pattern/handles";
import { IN } from "@shveyka/core/pattern/units";

/**
 * Клиньевая юбка: 4, 6 или 12 клиньев.
 *
 * ## Источники
 *
 * - Esther K. Pivnick, «How to Design Beautiful Clothes», 1949, глава IX
 *   «Gored or Paneled Skirts», печатные страницы 88–92;
 * - A. Z. Zeisler, «The Parisian Ladies' Tailoring System», 1917, глава XV
 *   «The Cutting of the Gored and Pleated Skirt», печатные страницы 56–58.
 *
 * ## Что задаёт книга
 *
 * - Pivnick, стр. 88: «A skirt may be divided into any number of gores or
 *   panels» — число клиньев выбирает мастер, а не чертёж.
 * - Pivnick, стр. 89: вытачки обычной юбки в клиньях не выкраиваются; их
 *   припуск делится между швами клиньев, причём из передних панелей берут не
 *   больше ширины передней вытачки.
 * - Pivnick, стр. 88–89 (шесть клиньев): верхняя линия A—E делится на шестые
 *   доли — 1/6, 2/6, 2/6, 1/6 (шаги 2–5: «compute 1/6 of the length», «Line N-E
 *   should now measure 1/6»), нижняя C—G делится так же («Divide the bottom
 *   line, C-G, in the same way»), швы клиньев идут L—O, M—P, N—Q.
 * - Pivnick, стр. 90: глубина бедра — 7 дюймов («From point L on the line L-O,
 *   measure down 7 inches (the hip depth)»); точки талии с отложенными
 *   вытачками (R, S у L; U, V у N; X, Y у M) соединяются с точкой бедра
 *   отрезками («Draw lines from point R to point T, and from point S to point
 *   T»).
 * - Pivnick, стр. 91–92 (двенадцать клиньев): «Divide the top line, A-E, and the
 *   bottom line, C-G, into six equal parts», а сумму трёх вытачек (передняя
 *   L—M, боковая B—F, задняя K—I) складывают и делят на 6: «Add the front dart,
 *   L-M, the side dart, B-F, and the back dart, K-I, together... Divide the total
 *   amount of the darts into six equal parts».
 * - Pivnick, стр. 32: «the minimum sweep for comfort is the width of the hip
 *   plus 6 inches» — минимальный размах низа.
 * - Zeisler, стр. 56: та же мысль иначе — «This point is the hip line 7 inches
 *   below the waist line»; четыре клипа: передний на сгибе, боковой, задний на
 *   сгибе, второй боковой; полу-талия модели 13 дюймов = 4½ + 4½ + 4.
 * - Zeisler, стр. 58: шестиклинная юбка — низ 2¼ ярда, вырезы у талии по
 *   ½ дюйма; «Adding the front and side waist line measurements we get 9
 *   inches. This plus the back gore gathered to four inches, gives 13 inches for
 *   half of the waist measurement» — арифметика книги: 9 + 4 = 13.
 *
 * Все цитаты выше сверены со сканами книг (Archive.org, печатные страницы
 * 32, 88–92 у Pivnick и 56–58 у Zeisler), а не только с OCR-текстом.
 *
 * ## Как построен клин
 *
 * Клин — трапеция с переломом по линии бедра: ширина по талии W/N, по линии
 * бедра Hp/N, по низу H/N, где N — число клиньев. Боковой шов — ломаная: от
 * угла талии к точке бедра и от неё к углу низа. Точка бедра — это вершина
 * вытачки, открытой в шов: в обычной юбке на этом месте стояла вытачка, а в
 * клиньевой её припуск ушёл в шов, поэтому шов здесь и переламывается
 * (Pivnick, стр. 89–90).
 *
 * ## Честные оговорки
 *
 * - **Отдельных вытачек нет.** Рецепт считает от мерок тела, а не от основы
 *   юбки (Pivnick, гл. IV), поэтому роль вытачек играет разница ширины клиня
 *   по линии бедра и по талии. Делёж суммы вытачек между швами (Pivnick,
 *   стр. 89) в коде нет: без основы считать не от чего, а делить поровну и так
 *   выходит — все клинья одинаковые.
 * - **Клинья одинаковые.** В книге деление своё у каждого варианта: у Pivnick
 *   для шести клиньев верхняя линия делится на шестые доли 1/6, 2/6, 2/6, 1/6
 *   (стр. 88–89), для двенадцати — на шесть равных частей (стр. 91); у Zeisler
 *   клины неравные (передний клин на сгибе 4½″, боковой 4½″, задний на сгибе
 *   4″, стр. 56). Здесь принят ровный крой: N равных клиньев, каждый кроится
 *   отдельно и сшивается с соседями.
 * - **Современных прибавок в книге нет** — там фигура была в корсете, а ткань
 *   без эластана. Прибавки задаются профилем свободы, как и в круглой юбке.
 */

/** Силуэты клиньевой юбки: сколько клиньев в изделии. */
export type GoredSilhouette = "gored-4" | "gored-6" | "gored-12";

/** Сколько клиньев в каждом силуэте (Pivnick 1949, стр. 88: любое число). */
export const GORE_COUNT: Record<GoredSilhouette, number> = {
  "gored-4": 4,
  "gored-6": 6,
  "gored-12": 12,
};

/**
 * Клиньев по умолчанию.
 *
 * Шесть — самый частый фасон и тот, что подробнее всего разобран в книге
 * (Pivnick 1949, стр. 88–90; Zeisler 1917, стр. 58).
 */
export const DEFAULT_GORE_COUNT = 6;

/**
 * Книжная глубина линии бедра: 7 дюймов, 177,8 мм.
 *
 * Pivnick 1949, стр. 90: «measure down 7 inches (the hip depth)».
 * Zeisler 1917, стр. 56: «This point is the hip line 7 inches below the waist
 * line».
 */
export const BOOK_HIP_DEPTH_MM = 7 * IN;

/**
 * Минимальный размах низа: обхват бёдер плюс 6 дюймов, 152,4 мм.
 *
 * Pivnick 1949, стр. 32: «the minimum sweep for comfort is the width of the
 * hip plus 6 inches».
 */
export const MINIMUM_SWEEP_MM = 6 * IN;

/**
 * Припуски на швы клиньевой юбки, миллиметры.
 *
 * По талии и по бокам 10 мм — это ⅜″ по Zeisler (стр. 58), округлено до
 * десятых миллиметра. По низу 30 мм: низ подгибается и подшивается, там нужен
 * запас. Как и в круглой юбке.
 */
export const GORED_SKIRT_ALLOWANCE = {
  default: 10,
  waist: 10,
  side: 10,
  hem: 30,
} as const;

/**
 * Современные прибавки к талии и бёдрам, миллиметры.
 *
 * Книжная юбка не имеет свободы на талии: она висит с пояса. Современная
 * ткань и современная фигура требуют пары сантиметров, иначе юбка не сойдётся
 * по талии.
 */
export const GORED_SKIRT_EASE = {
  fitted: { waistMm: 20, hipMm: 40 },
  classic: { waistMm: 40, hipMm: 80 },
  loose: { waistMm: 80, hipMm: 140 },
  knit: { waistMm: 10, hipMm: 30 },
} as const;

/** Ширина пояса в сложенном виде, миллиметры. */
export const GORED_WAISTBAND_WIDTH_MM = 50;

/** Запас пояса на застёжку, миллиметры. */
const WAISTBAND_OVERLAP_MM = 40;

/**
 * Сколько клиньев в изделии.
 *
 * Число клиньев задаёт силуэт спецификации: `gored-4`, `gored-6`, `gored-12`.
 * Если силуэт не клиньевый, берётся книжный фасон по умолчанию — шесть
 * клиньев.
 */
export function goreCount(silhouette: DesignSpec["silhouette"]): number {
  if (silhouette === "gored-4" || silhouette === "gored-6" || silhouette === "gored-12") {
    return GORE_COUNT[silhouette];
  }
  return DEFAULT_GORE_COUNT;
}

/** Размеры одного клиня, миллиметры. */
type GoreShape = {
  /** Ширина по талии. */
  topMm: number;
  /** Ширина по линии бедра. */
  hipMm: number;
  /** Ширина по низу. */
  hemMm: number;
  /** Глубина линии бедра от талии. */
  hipDepthMm: number;
  /** Длина юбки от талии. */
  lengthMm: number;
};

/**
 * Обхваты юбки, из которых строится клин.
 *
 * Считаются отдельно от построения: по ним видно, что получилось из мерок, и
 * их можно проверить арифметикой книги.
 */
export type GoredCircumferences = {
  /** Обхват талии с прибавкой. */
  waistMm: number;
  /** Обхват бёдер с прибавкой; равен талии, если мерки бёдер нет. */
  hipMm: number;
  /** Обхват низа. */
  hemMm: number;
  /** Глубина линии бедра от талии. */
  hipDepthMm: number;
  /** Сколько клиньев в юбке. */
  gores: number;
};

/**
 * Считает обхваты юбки.
 *
 * Порядок и источники:
 *
 * 1. Обхват талии — мерка плюс прибавка профиля свободы.
 * 2. Обхват бёдер — мерка плюс прибавка. Если мерки бёдер нет, обхват бёдер
 *    равен талии: юбка без мерки бёдер просто не знает, насколько широкой
 *    должна быть по линии бедра.
 * 3. Обхват низа — больше двух чисел: расклешение от талии или от бёдер и
 *    минимальный размах «бёдра плюс 6 дюймов» (Pivnick 1949, стр. 32).
 */
export function goredCircumferences(
  measurements: Record<string, number>,
  spec: DesignSpec,
  options: RecipeOptions
): GoredCircumferences {
  const waistMeasure = measurements.waist;
  if (typeof waistMeasure !== "number") {
    throw new Error("Для клиньевой юбки нужна мерка обхвата талии.");
  }

  const ease = GORED_SKIRT_EASE[spec.easeProfile] ?? GORED_SKIRT_EASE.classic;
  const waistMm = waistMeasure + (options.modernEase.waistMm ?? ease.waistMm);

  const hipMeasure = measurements.hip;
  const hasHip = typeof hipMeasure === "number";
  const hipMm = hasHip ? hipMeasure + (options.modernEase.hipMm ?? ease.hipMm) : waistMm;

  // Расклешение: поле `flare` говорит, от какой линии оно отсчитано. От
  // талии — прибавляем к обхвату талии, от бёдер — к обхвату бёдер. Без мерки
  // бёдер обе базы совпадают: обхват бёдер тогда равен талии.
  const flareMm = spec.flare?.mm ?? 0;
  const flareBase = spec.flare?.from === "hip" ? hipMm : waistMm;

  // Обхват низа: расклешение и минимальный размах для комфорта.
  // Pivnick 1949, стр. 32: «the minimum sweep for comfort is the width of the
  // hip plus 6 inches». Правило действует, только когда известен обхват
  // бёдер: без него размах считать не от чего.
  //
  // Раскладка низа у Zeisler (стр. 58) проверена по скану: книга пишет «The
  // bottom of the skirt is 2¼ yards wide, there being 20 inches each in front
  // and back gores, both of which are laid on folds, and 10 inches in each of
  // the side gores... This gives us a total of 80 inches». Сама арифметика
  // книги не сходится: четыре лекала в сумме дают 60 дюймов (20 + 20 + 10 + 10),
  // а с учётом лекал на сгибе — 100, и ни то ни другое не равно заявленным 80.
  // Чертёж Fig. 70 тоже не в масштабе текста. Поэтому числа размаха Zeisler в
  // коде не используются: размах считается по меркам и по правилу Pivnick.
  const hemFromFlare = flareBase + flareMm;
  const hemMm = hasHip ? Math.max(hemFromFlare, hipMm + MINIMUM_SWEEP_MM) : hemFromFlare;

  // Глубина линии бедра: 7 дюймов по книге (Pivnick 1949, стр. 90; Zeisler
  // 1917, стр. 56). Мерка «hipDepth» необязательна: если её нет, берём
  // книжное значение.
  const hipDepthMeasure = measurements.hipDepth;
  const hipDepthMm = typeof hipDepthMeasure === "number" ? hipDepthMeasure : BOOK_HIP_DEPTH_MM;

  return {
    waistMm,
    hipMm,
    hemMm,
    hipDepthMm,
    gores: goreCount(spec.silhouette),
  };
}

/**
 * Контур клина.
 *
 * Обход против часовой стрелки: внутренность детали остаётся слева от
 * движения. Боковой шов — ломаная с переломом в точке бедра: от угла талии к
 * точке бедра и от неё к углу низа (Pivnick 1949, стр. 89–90: «Draw lines from
 * point R to point T, and from point S to point T»).
 *
 * Если юбка короче глубины бедра, точки бедра на детали нет: тогда шов прямой,
 * от угла талии к углу низа, и перелома не будет.
 */
function buildGoreOutline(shape: GoreShape): Segment[] {
  const { topMm, hipMm, hemMm, hipDepthMm, lengthMm } = shape;
  const withHipBreak = lengthMm > hipDepthMm;

  const waistRight: Point = { x: topMm / 2, y: 0 };
  const waistLeft: Point = { x: -topMm / 2, y: 0 };
  const hipRight: Point = { x: hipMm / 2, y: -hipDepthMm };
  const hipLeft: Point = { x: -hipMm / 2, y: -hipDepthMm };
  const hemRight: Point = { x: hemMm / 2, y: -lengthMm };
  const hemLeft: Point = { x: -hemMm / 2, y: -lengthMm };

  const outline: Segment[] = [
    // Талия: справа налево, чтобы низ оставался слева от движения.
    { kind: "line", a: waistRight, b: waistLeft, name: "waist" },
  ];

  // Левый шов клиня: от угла талии к точке бедра, а от неё — к углу низа.
  if (withHipBreak) {
    outline.push({ kind: "line", a: waistLeft, b: hipLeft, name: "side-left" });
    outline.push({ kind: "line", a: hipLeft, b: hemLeft, name: "side-left#2" });
  } else {
    outline.push({ kind: "line", a: waistLeft, b: hemLeft, name: "side-left" });
  }

  // Низ: слева направо.
  outline.push({ kind: "line", a: hemLeft, b: hemRight, name: "hem" });

  // Правый шов клина: от угла низа к точке бедра и от неё — к углу талии.
  if (withHipBreak) {
    outline.push({ kind: "line", a: hemRight, b: hipRight, name: "side-right#2" });
    outline.push({ kind: "line", a: hipRight, b: waistRight, name: "side-right" });
  } else {
    outline.push({ kind: "line", a: hemRight, b: waistRight, name: "side-right" });
  }

  return outline;
}

/**
 * Строит комплект деталей клиньевой юбки.
 *
 * Клинья одинаковые: обхват талии, бёдер и низа делится на число клиньев, и
 * каждый клин сшивается с соседями по боковым швам. Все клинья строятся в
 * одной системе координат, поэтому их швы совпадают по длине: проверка
 * равенства швов (Pivnick, введение, печатная стр. 5) проходит.
 */
export function buildGoredSkirt(
  measurements: Record<string, number>,
  spec: DesignSpec,
  options: RecipeOptions
): PatternPiece[] {
  const circle = goredCircumferences(measurements, spec, options);
  const { waistMm, hipMm, hemMm, hipDepthMm, gores } = circle;

  // Ширина клиня по линии бедра не может быть меньше ширины по талии: иначе
  // шов клиня уходит внутрь детали и юбка пережимает бёдра. В книге такого не
  // бывает — бёдра всегда шире талии, — но при странных мерках («бёдра»
  // меньше «талии») берём большую из двух величин.
  const topWidth = waistMm / gores;
  const hipWidth = Math.max(hipMm / gores, topWidth);
  const hemWidth = hemMm / gores;

  const shape: GoreShape = {
    topMm: topWidth,
    hipMm: hipWidth,
    hemMm: hemWidth,
    hipDepthMm,
    lengthMm: spec.lengthMm,
  };

  const withHipBreak = spec.lengthMm > hipDepthMm;

  const pieces: PatternPiece[] = [];

  for (let index = 0; index < gores; index += 1) {
    const number = index + 1;
    // Надсечки: пара у талии и пара у низа на каждом боковом шве. На сгибе
    // шва нет, поэтому надсечек на сгибе тоже нет.
    const notches = withHipBreak
      ? [
          { edge: "side-left", t: 0.04, pair: "waist" },
          { edge: "side-left#2", t: 0.96, pair: "hem" },
          { edge: "side-right", t: 0.96, pair: "waist" },
          { edge: "side-right#2", t: 0.04, pair: "hem" },
        ]
      : [
          { edge: "side-left", t: 0.04, pair: "waist" },
          { edge: "side-left", t: 0.96, pair: "hem" },
          { edge: "side-right", t: 0.96, pair: "waist" },
          { edge: "side-right", t: 0.04, pair: "hem" },
        ];

    pieces.push({
      id: `gore-${number}`,
      name: `Клин ${number}`,
      outline: buildGoreOutline(shape),
      seamAllowance: {
        mm: options.seamAllowanceMm || GORED_SKIRT_ALLOWANCE.default,
        perEdge: {
          waist: GORED_SKIRT_ALLOWANCE.waist,
          "side-left": GORED_SKIRT_ALLOWANCE.side,
          "side-right": GORED_SKIRT_ALLOWANCE.side,
          hem: GORED_SKIRT_ALLOWANCE.hem,
        },
      },
      // Долевая — вдоль клиня: от середины талии к середине низа. Она же
      // перпендикулярна линии талии, как требует контролёр.
      grain: { from: { x: 0, y: 0 }, to: { x: 0, y: -spec.lengthMm } },
      notches,
      // Вытачек нет: их припуск ушёл в швы клиньев (Pivnick 1949, стр. 89).
      darts: [],
      // Швы детали: два боковых ребра, которые сшиваются с соседними
      // клиньями. Ребра сгиба у клина нет — клин кроится отдельно.
      seamEdges: ["side-left", "side-right"],
      // Клин кроится отдельно, по сгибу не кроится.
      cutCount: 1,
      onFold: false,
      pieceNumber: number,
      recipeRef: goreSource(spec.silhouette),
    });
  }

  if (spec.waistFinish === "band") {
    pieces.push(buildGoredWaistband(waistMm, options, gores + 1));
  }

  return pieces;
}

/**
 * Откуда взят крой для каждого числа клиньев.
 *
 * - 6 клиньев — Pivnick 1949, стр. 90: построение шестиклинной юбки с
 *   глубиной бедра 7 дюймов;
 * - 12 клиньев — Pivnick 1949, стр. 92: двенадцать клиньев, сумма вытачек
 *   делится на шесть;
 * - 4 клиния — Pivnick 1949, стр. 88: общее правило «любое число клиньев».
 */
function goreSource(silhouette: DesignSpec["silhouette"]): {
  book: string;
  chapter: string;
  page: number;
} {
  if (silhouette === "gored-12") return { book: "Pivnick 1949", chapter: "IX", page: 92 };
  if (silhouette === "gored-6") return { book: "Pivnick 1949", chapter: "IX", page: 90 };
  return { book: "Pivnick 1949", chapter: "IX", page: 88 };
}

/**
 * Пояс: прямоугольная полоса, сгибаемая вдоль.
 *
 * Тот же приём, что и в круглой юбке: чертёж показывает пояс уже сложенным,
 * сгиб идёт по длинной кромке «band-fold», поэтому полотно режется вдвое уже
 * по ширине, а кромка «band-top» остаётся открытой — её подгибают и
 * отстрачивают.
 */
function buildGoredWaistband(
  waistMm: number,
  options: RecipeOptions,
  pieceNumber: number
): PatternPiece {
  const bandLength = waistMm + WAISTBAND_OVERLAP_MM;
  const bandWidth = GORED_WAISTBAND_WIDTH_MM;

  return {
    id: "waistband",
    name: "Пояс",
    outline: [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: bandLength, y: 0 }, name: "band-fold" },
      {
        kind: "line",
        a: { x: bandLength, y: 0 },
        b: { x: bandLength, y: bandWidth },
        name: "band-side",
      },
      {
        kind: "line",
        a: { x: bandLength, y: bandWidth },
        b: { x: 0, y: bandWidth },
        name: "band-top",
      },
      { kind: "line", a: { x: 0, y: bandWidth }, b: { x: 0, y: 0 }, name: "band-side" },
    ],
    seamAllowance: {
      mm: options.seamAllowanceMm || GORED_SKIRT_ALLOWANCE.default,
      perEdge: {
        "band-fold": 0,
        "band-top": GORED_SKIRT_ALLOWANCE.side,
        "band-side": GORED_SKIRT_ALLOWANCE.side,
      },
    },
    grain: { from: { x: 0, y: bandWidth / 2 }, to: { x: bandLength, y: bandWidth / 2 } },
    // Пояс кроится вдоль нити: сгиб параллелен долевой.
    grainReference: { edge: "band-fold", perpendicular: false },
    notches: [],
    darts: [],
    foldLine: { from: { x: 0, y: 0 }, to: { x: bandLength, y: 0 } },
    cutCount: 1,
    onFold: true,
    pieceNumber,
    // Пояс в книгах не вычерчен отдельным чертежом, поэтому ссылка на страницу
    // не ставится: рецепт пояса — общий для круглой юбки.
    recipeRef: null,
  };
}

/**
 * Рецепт клиньевой юбки для каталога.
 *
 * Число клиньев берётся из спецификации (`silhouette`), поэтому один рецепт
 * покрывает и четыре, и шесть, и двенадцать клиньев.
 */
export function goredSkirtRecipe(): Recipe {
  return {
    id: "gored-skirt",
    garment: "gored-skirt",
    version: "1.0.0",
    requiredMeasurements: ["waist"],
    requiredSpec: [
      "silhouette",
      "lengthMm",
      "waistFinish",
      "easeProfile",
      "seamAllowanceMm",
      "flare",
    ],
    build: (measurements, spec, options) => buildGoredSkirt(measurements, spec, options),
    ease: (spec) => GORED_SKIRT_EASE[spec.easeProfile] ?? GORED_SKIRT_EASE.classic,
    handles: (_measurements, spec, pieces) => goredSkirtHandles(spec, pieces),
    source: { book: "Pivnick 1949", chapter: "IX", page: 88 },
  };
}

/**
 * Ручки клиньевой юбки.
 *
 * Две ручки, обе на правом углу низа:
 *
 * - «Длина» — тянем вниз: низ опускается, длина растёт. Ось Y в координатах
 *   детали направлена вверх, поэтому коэффициент отрицательный: движение
 *   вниз (y уменьшается) увеличивает `lengthMm`;
 * - «Расклешение» — тянем вбок: угол низа расходится, обхват низа растёт.
 *   Обхват низа делится на число клиньев, поэтому миллиметр сдвига угла
 *   прибавляет к обхвату низа столько миллиметров, сколько клиньев, умноженное
 *   на два.
 *
 * Расклешение показывается, только если в спецификации оно уже задано: иначе
 * нечего двигать, а поле `flare` без базы («от талии» или «от бёдер») не имеет
 * смысла.
 */
function goredSkirtHandles(spec: DesignSpec, pieces: PatternPiece[]): EditHandle[] {
  const gore = pieces.find((piece) => piece.id.startsWith("gore"));
  if (!gore) return [];

  const hem = gore.outline.find((segment) => segment.kind === "line" && segment.name === "hem");
  if (!hem || hem.kind !== "line") return [];

  const handles: EditHandle[] = [
    {
      id: "gored-length",
      label: "Длина юбки",
      pieceId: gore.id,
      type: "line-segment-endpoint",
      point: hem.b,
      specPath: "lengthMm",
      axis: "y",
      // Ось Y детали направлена вверх: опускание низа уменьшает y.
      factor: -1,
      min: 50,
      max: 3000,
    },
  ];

  if (spec.flare) {
    handles.push({
      id: "gored-flare",
      label: "Расклешение",
      pieceId: gore.id,
      type: "line-segment-endpoint",
      point: hem.b,
      specPath: "flare.mm",
      axis: "x",
      // Угол низа — это половина обхвата низа, делённая на клинья и на два.
      factor: 2 * goreCount(spec.silhouette),
      min: 0,
      max: 2000,
    });
  }

  return handles;
}
