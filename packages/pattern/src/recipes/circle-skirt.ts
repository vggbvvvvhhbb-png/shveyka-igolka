import type {
  DesignSpec,
  PatternPiece,
  Recipe,
  RecipeOptions,
} from "@shveyka/core/pattern/contracts";
import type { EditHandle } from "@shveyka/core/pattern/handles";
import { IN } from "@shveyka/core/pattern/units";

/**
 * Юбка-солнце и её варианты (полусолнце, четверть солнца).
 *
 * Источник: Esther K. Pivnick, «How to Design Beautiful Clothes», 1949,
 * глава IX «Skirts», печатные страницы 100–103 (в файле — маркеры
 * `===PAGE 108===`–`===PAGE 111===`).
 *
 * Книга даёт три приближённых правила радиуса и сама предупреждает, что дроби
 * неточные: «This is just an approximate radius, since the fractions used are
 * not exact» (стр. 100). В коде радиус считается точно: дуга талии детали
 * равна ровно `1/4`, `1/2` или всей талии — так же, как требует автор в шаге 8
 * («A new line will have to be drawn… until it measures exactly 1/4 of the
 * waistline»).
 *
 * Геометрия детали: четверть круга. Полный круг сшивается из четырёх
 * четвертей, полукруг — из двух, четверть солнца — из одной детали с одним
 * швом (стр. 103: «with just one seam which could be the center back seam»).
 */

/** Варианты круглой юбки. */
export type CircleSkirtKind = "circle" | "half-circle" | "quarter-circle";

/** Сколько четвертей круга в готовой юбке. */
const SECTOR_COUNT: Record<CircleSkirtKind, number> = {
  circle: 4,
  "half-circle": 2,
  "quarter-circle": 1,
};

/** Угол сектора: четверть круга, 90°. */
const SECTOR_ANGLE = Math.PI / 2;

/**
 * Припуски по рёбрам юбки, миллиметры.
 *
 * По талии 10 мм (3/8″ по Zeisler), по бокам 10 мм, по низу 30 мм — низ
 * подгибается и подшивается, там нужен запас. По сгибу припуска нет: там
 * ткань перегибается, а не сшивается.
 */
export const CIRCLE_SKIRT_ALLOWANCE = {
  default: 10,
  waist: 10,
  side: 10,
  hem: 30,
};

/**
 * Какую долю радиуса талии может съесть припуск по талии.
 *
 * Припуск по талии уходит внутрь круга: радиус дуги талии уменьшается на
 * величину припуска. Если припуск сравняется с радиусом, дуга схлопнется в
 * точку и линия припуска станет бессмысленной. Поэтому припуск не может
 * превышать половину радиуса: талия остаётся дугой, а не точкой.
 *
 * Для настоящей мерки правило не работает: при талии 840 мм радиус дуги
 * 133,7 мм, и припуск 10 мм — это меньше его седьмой части. Правило срабатывает
 * только на неправдоподобных мерках, где талия пришла в сантиметрах.
 */
export const WAIST_ALLOWANCE_RADIUS_RATIO = 0.5;

/** Ширина пояса в сложенном виде, миллиметры. */
export const WAISTBAND_WIDTH_MM = 50;

/** Запас пояса на застёжку, миллиметры. */
const WAISTBAND_OVERLAP_MM = 40;

/**
 * Современные прибавки к талии для круглой юбки, миллиметры.
 *
 * Книжная юбка не имеет свободы на талии: она висит с пояса. Современная
 * ткань и современная фигура требуют пары сантиметров, иначе юбка не
 * сойдётся по талии.
 */
export const CIRCLE_SKIRT_EASE = {
  fitted: { waistMm: 20, hipMm: 40 },
  classic: { waistMm: 40, hipMm: 80 },
  loose: { waistMm: 80, hipMm: 140 },
  knit: { waistMm: 10, hipMm: 30 },
} as const;

/**
 * Строит деталь круглой юбки.
 *
 * Деталь — сектор в четверть круга: талия внутренней дугой, низ внешней,
 * два радиальных ребра. Радиальные рёбра — это швы (или сгиб), их длина
 * равна длине юбки, поэтому все детали сшиваются между собой без натяжки.
 */
export function buildCircleSkirt(
  kind: CircleSkirtKind,
  measurements: Record<string, number>,
  spec: DesignSpec,
  options: RecipeOptions
): PatternPiece[] {
  const waistMeasure = measurements.waist;
  if (typeof waistMeasure !== "number") {
    throw new Error("Для круглой юбки нужна мерка обхвата талии.");
  }

  const ease = CIRCLE_SKIRT_EASE[spec.easeProfile] ?? CIRCLE_SKIRT_EASE.classic;
  const waistMm = waistMeasure + (options.modernEase.waistMm ?? ease.waistMm);
  const sectors = SECTOR_COUNT[kind];
  const lengthMm = spec.lengthMm;

  // Радиус сектора: дуга талии детали равна `талия / секторов`.
  // Точная формула вместо книжных 1/6, 1/3, 2/3: автор сам называл их
  // приближёнными и требовал доводить дугу до точной доли.
  const waistArc = waistMm / sectors;
  const radius = waistArc / SECTOR_ANGLE;
  const hemRadius = radius + lengthMm;

  const onFold = kind !== "quarter-circle";
  const edgeNames: [string, string] = onFold ? ["fold", "seam"] : ["seam-1", "seam-2"];

  // Припуск по талии ограничен половиной радиуса: иначе дуга талии
  // схлопывается и линия припуска превращается в чепуху.
  const waistAllowance = Math.min(
    CIRCLE_SKIRT_ALLOWANCE.waist,
    radius * WAIST_ALLOWANCE_RADIUS_RATIO
  );

  const center = { x: 0, y: 0 };
  const waistStart = { x: radius, y: 0 };
  const waistEnd = { x: 0, y: radius };
  const hemStart = { x: hemRadius, y: 0 };
  const hemEnd = { x: 0, y: hemRadius };

  const outline = [
    // Боковое ребро: от талии к низу по радиусу.
    { kind: "line" as const, a: waistStart, b: hemStart, name: edgeNames[0] },
    // Низ: дуга наружу, поэтому она идёт против часовой стрелки.
    {
      kind: "arc" as const,
      center,
      r: hemRadius,
      from: 0,
      to: SECTOR_ANGLE,
      name: "hem",
    },
    // Второе радиальное ребро: от низа к талии.
    { kind: "line" as const, a: hemEnd, b: waistEnd, name: edgeNames[1] },
    // Талия: вогнутая дуга, поэтому она идёт по часовой стрелке. Припуск на
    // талии уходит внутрь круга, а не наружу — иначе юбка стала бы шире.
    {
      kind: "arc" as const,
      center,
      r: radius,
      from: SECTOR_ANGLE,
      to: 0,
      name: "waist",
    },
  ];

  const mid = SECTOR_ANGLE / 2;
  const grain = {
    from: {
      x: radius * Math.cos(mid),
      y: radius * Math.sin(mid),
    },
    to: {
      x: hemRadius * Math.cos(mid),
      y: hemRadius * Math.sin(mid),
    },
  };

  const pieces: PatternPiece[] = [
    {
      id: `${kind}-body`,
      name:
        kind === "circle"
          ? "Юбка-солнце (четверть)"
          : kind === "half-circle"
            ? "Юбка-полусолнце (четверть)"
            : "Юбка-четверть солнца",
      outline,
      seamAllowance: {
        mm: options.seamAllowanceMm || CIRCLE_SKIRT_ALLOWANCE.default,
        perEdge: {
          waist: waistAllowance,
          // По сгибу шва нет: ткань перегибается, и припуск там не нужен.
          [edgeNames[0]]: onFold ? 0 : CIRCLE_SKIRT_ALLOWANCE.side,
          [edgeNames[1]]: CIRCLE_SKIRT_ALLOWANCE.side,
          hem: CIRCLE_SKIRT_ALLOWANCE.hem,
        },
      },
      grain,
      // Швы детали: радиальные рёбра, которые сшиваются с соседними
      // секторами. Ребро сгиба швом не является — по нему ткань просто
      // перегибается, и надсечки на сгибе вводили бы в заблуждение.
      seamEdges: onFold ? [edgeNames[1]] : [edgeNames[0], edgeNames[1]],
      // Надсечки у швов: по одной у талии и по одной у низа на каждом
      // радиальном ребре. Пары одинаковые — по ним детали сшиваются.
      notches: (onFold ? [edgeNames[1]] : [edgeNames[0], edgeNames[1]]).flatMap((edge) => [
        { edge, t: 0.04, pair: "waist" },
        { edge, t: 0.96, pair: "hem" },
      ]),
      darts: [],
      foldLine: onFold ? { from: waistStart, to: hemStart } : undefined,
      // Сколько деталей вырезать: полный круг — две детали по сгибу (четыре
      // сектора), полукруг — одна по сгибу (два сектора), четверть — одна.
      cutCount: kind === "circle" ? 2 : 1,
      onFold,
      pieceNumber: 1,
      recipeRef: {
        book: "Pivnick 1949",
        chapter: "IX",
        page: kind === "circle" ? 100 : kind === "half-circle" ? 102 : 103,
      },
    },
  ];

  if (spec.waistFinish === "band") {
    pieces.push(buildWaistband(waistMm, options, spec));
  }

  void lengthMm;
  return pieces;
}

/**
 * Пояс: прямоугольная полоса, сгибаемая вдоль.
 *
 * Длина равна талии с прибавкой плюс запас на застёжку, ширина в сложенном
 * виде — 50 мм. Чертёж показывает пояс уже сложенным: сгиб идёт по длинной
 * кромке «band-fold», поэтому полотно режется вдвое уже по ширине, а кромка
 * «band-top» остаётся открытой — её подгибают и отстрачивают.
 */
function buildWaistband(waistMm: number, options: RecipeOptions, _spec: DesignSpec): PatternPiece {
  const bandLength = waistMm + WAISTBAND_OVERLAP_MM;
  const bandWidth = WAISTBAND_WIDTH_MM;

  return {
    id: "waistband",
    name: "Пояс",
    // Имена рёбер пояса отличаются от рёбер юбки: пояс пришивается к талии
    // с нахлёстом, и сравнивать их длины как равные швы нельзя.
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
      mm: options.seamAllowanceMm || CIRCLE_SKIRT_ALLOWANCE.default,
      // По сгибу припуска нет: там ткань перегибается. Остальные кромки
      // подгибают и отстрачивают — припуск им нужен.
      perEdge: {
        "band-fold": 0,
        "band-top": CIRCLE_SKIRT_ALLOWANCE.side,
        "band-side": CIRCLE_SKIRT_ALLOWANCE.side,
      },
    },
    grain: { from: { x: 0, y: bandWidth / 2 }, to: { x: bandLength, y: bandWidth / 2 } },
    // Пояс кроится вдоль нити: сгиб параллелен долевой.
    grainReference: { edge: "band-fold", perpendicular: false },
    notches: [],
    darts: [],
    // Сгиб пояса — по длинной кромке «band-fold», а не поперёк пояса.
    foldLine: { from: { x: 0, y: 0 }, to: { x: bandLength, y: 0 } },
    // Пояс кроится по сгибу ткани: чертёж показывает его уже сложенным.
    cutCount: 1,
    onFold: true,
    pieceNumber: 2,
    recipeRef: null,
  };
}

/** Рецепт круглой юбки для каталога. */
export function circleSkirtRecipe(
  kind: CircleSkirtKind,
  garment: "circle-skirt" | "half-circle-skirt" | "quarter-circle-skirt"
): Recipe {
  return {
    id: garment,
    garment,
    version: "1.0.0",
    requiredMeasurements: ["waist"],
    requiredSpec: ["lengthMm", "waistFinish", "easeProfile", "seamAllowanceMm"],
    build: (measurements, spec, options) => buildCircleSkirt(kind, measurements, spec, options),
    ease: (spec) => CIRCLE_SKIRT_EASE[spec.easeProfile] ?? CIRCLE_SKIRT_EASE.classic,
    handles: (_measurements, spec, pieces) => circleSkirtHandles(kind, spec, pieces),
    source: {
      book: "Pivnick 1949",
      chapter: "IX",
      page: kind === "circle" ? 100 : kind === "half-circle" ? 102 : 103,
    },
  };
}

/**
 * Ручки круглой юбки.
 *
 * Одна ручка — длина: точка на середине низа. Тянем её наружу по радиусу —
 * длина юбки растёт на столько же миллиметров. Направление задано вектором
 * от центра сектора, поэтому ручка тянется только вдоль радиуса: вбок её
 * сдвинуть бессмысленно, там ничего не меняется.
 */
function circleSkirtHandles(
  kind: CircleSkirtKind,
  _spec: DesignSpec,
  pieces: PatternPiece[]
): EditHandle[] {
  const body = pieces.find((piece) => piece.id === `${kind}-body`);
  if (!body) return [];

  // Середина низа — самая дальняя от центра точка дуги.
  const hem = body.outline.find((segment) => segment.kind === "arc" && segment.name === "hem");
  if (!hem || hem.kind !== "arc") return [];

  const mid = (hem.from + hem.to) / 2;
  const point = {
    x: hem.center.x + Math.cos(mid) * hem.r,
    y: hem.center.y + Math.sin(mid) * hem.r,
  };
  const dir = { x: Math.cos(mid), y: Math.sin(mid) };

  return [
    {
      id: `${kind}-length`,
      label: "Длина юбки",
      pieceId: body.id,
      type: "arc-center",
      point,
      specPath: "lengthMm",
      axis: "free",
      dir,
      factor: 1,
      min: 50,
      max: 3000,
    },
  ];
}

/**
 * Ширина полотна для раскроя круглой юбки.
 *
 * Нужна ширина рулона: полотнище должно быть шире радиуса, иначе деталь
 * придётся кроить в два слоя.
 */
export function circleSkirtFabricWidthMm(kind: CircleSkirtKind, waistMm: number): number {
  const sectors = SECTOR_COUNT[kind];
  const radius = waistMm / sectors / SECTOR_ANGLE;
  return Math.ceil(radius + 10);
}

/** Дюйм из книги — для комментариев и справки. */
export const INCH = IN;
