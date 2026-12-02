import type { DesignSpec, PatternPiece, Point, Segment } from "@shveyka/core/pattern/contracts";
import type { ResolvedPart } from "@shveyka/core/pattern/program";
import { MissingMeasurementsError } from "../build";
import {
  buildTrousers,
  missingTrouserMeasurements,
  TROUSERS_ALLOWANCE,
  TROUSERS_EASE,
} from "../recipes/trousers-pivnick";

/**
 * Построители архетипов: геометрия деталей.
 *
 * Каждый архетип — чистая функция: на входе посчитанные параметры (миллиметры
 * и счётчики), на выходе — деталь выкройки. Никаких «примерно» и никаких
 * значений, пришедших извне: всё, что попало в параметры, уже проверено
 * компилятором программы.
 *
 * Все детали строятся в миллиметрах, ось Y направлена вверх, контур обходится
 * против часовой стрелки — так его понимает расчёт припусков.
 */

/** Что нужно построителю помимо параметров. */
export type BuildContext = {
  /** Спецификация изделия. */
  spec: DesignSpec;
  /** Мерки человека, миллиметры. */
  measurements: Record<string, number>;
};

/** Построитель одного архетипа. */
export type ArchetypeBuilder = (part: ResolvedPart, context: BuildContext) => PatternPiece[];

/** Числовой параметр детали. */
function num(part: ResolvedPart, name: string): number {
  const value = part.params[name];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`У детали «${part.role}» нет числового параметра «${name}».`);
  }
  return value;
}

/** Кусочная кривая Безье: удобный способ провести плавную сторону детали. */
function curve(a: Point, c1: Point, c2: Point, b: Point, name: string): Segment {
  return { kind: "bezier", a, c1, c2, b, name };
}

/** Прямая. */
function line(a: Point, b: Point, name: string): Segment {
  return { kind: "line", a, b, name };
}

/** Долевая вдоль детали: вертикальная стрелка по середине. */
function verticalGrain(fromY: number, toY: number): { from: Point; to: Point } {
  return { from: { x: 0, y: fromY }, to: { x: 0, y: toY } };
}

/**
 * Расклёшенная деталь: полочка или спинка юбки, передник.
 *
 * Сверху — прямой край (пояс или грудь), книзу деталь расходится на
 * `flareMm`. Боковой шов слегка выгнут: ровная трапеция выглядит «бумажной»,
 * а настоящий расклешённый подол кроится по плавной линии.
 */
function buildFlarePanel(part: ResolvedPart): PatternPiece[] {
  const topWidth = num(part, "topWidthMm");
  const length = num(part, "lengthMm");
  const flare = num(part, "flareMm");

  const halfTop = topWidth / 2;
  const halfHem = (topWidth + flare) / 2;

  const topLeft = { x: -halfTop, y: 0 };
  const topRight = { x: halfTop, y: 0 };
  const hemLeft = { x: -halfHem, y: -length };
  const hemRight = { x: halfHem, y: -length };

  const outline: Segment[] = [
    curve(
      topLeft,
      { x: -halfTop, y: -length * 0.35 },
      { x: -halfHem - flare * 0.08, y: -length * 0.75 },
      hemLeft,
      "side-left"
    ),
    line(hemLeft, hemRight, "hem"),
    curve(
      hemRight,
      { x: halfHem + flare * 0.08, y: -length * 0.75 },
      { x: halfTop, y: -length * 0.35 },
      topRight,
      "side-right"
    ),
    line(topRight, topLeft, "top"),
  ];

  return [
    {
      id: part.id,
      name: part.role,
      outline,
      seamAllowance: { mm: part.seamAllowanceMm },
      grain: verticalGrain(-length * 0.12, -length * 0.88),
      // У панели нет ребра «талия» — верхнее ребро и есть талия.
      grainReference: { edge: "top", perpendicular: true },
      notches: [],
      darts: [],
      cutCount: part.cutCount,
      onFold: part.onFold,
      pieceNumber: 0,
      recipeRef: null,
    },
  ];
}

/**
 * Сужающаяся деталь: полочка или спинка.
 *
 * Сверху шире, по талии уже. Боковой шов слегка вогнут — так полочка
 * облегает фигуру, а не свисает мешком.
 */
function buildTaperedPanel(part: ResolvedPart): PatternPiece[] {
  const topWidth = num(part, "topWidthMm");
  const waistWidth = num(part, "waistWidthMm");
  const length = num(part, "lengthMm");

  const halfTop = topWidth / 2;
  const halfWaist = waistWidth / 2;
  // Сужение распределяется между боками и серединой детали.
  const sideInset = (topWidth - waistWidth) * 0.08;

  const topLeft = { x: -halfTop, y: 0 };
  const topRight = { x: halfTop, y: 0 };
  const waistLeft = { x: -halfWaist, y: -length };
  const waistRight = { x: halfWaist, y: -length };

  const outline: Segment[] = [
    curve(
      topLeft,
      { x: -halfTop + sideInset, y: -length * 0.4 },
      { x: -halfWaist - sideInset, y: -length * 0.72 },
      waistLeft,
      "side-left"
    ),
    line(waistLeft, waistRight, "waist"),
    curve(
      waistRight,
      { x: halfWaist + sideInset, y: -length * 0.72 },
      { x: halfTop - sideInset, y: -length * 0.4 },
      topRight,
      "side-right"
    ),
    line(topRight, topLeft, "top"),
  ];

  return [
    {
      id: part.id,
      name: part.role,
      outline,
      seamAllowance: { mm: part.seamAllowanceMm },
      grain: verticalGrain(-length * 0.12, -length * 0.88),
      // Талия у этой панели названа прямо «waist» — эталон и так понятен.
      notches: [],
      darts: [],
      cutCount: part.cutCount,
      onFold: part.onFold,
      pieceNumber: 0,
      recipeRef: null,
    },
  ];
}

/**
 * Сектор круглой юбки.
 *
 * Деталь — четверть круга: талия внутренней дугой, низ внешней, два
 * радиальных ребра — это швы. Число секторов задаёт, сколько таких деталей
 * сшивается в юбку: одна — четверть солнца, две — полусолнце, четыре —
 * солнце.
 *
 * Радиус дуги талии считается точно: дуга детали равна `талия / секторов`,
 * а сектор — четверть окружности, поэтому радиус равен
 * `2 · талия / (секторы · π)`. Никаких «приблизительных долей» из книги:
 * дуга детали ровно равна своей доле талии.
 */
function buildCircleSector(part: ResolvedPart): PatternPiece[] {
  const waist = num(part, "waistMm");
  const length = num(part, "lengthMm");
  const sectors = num(part, "sectors");

  const radius = (2 * waist) / (sectors * Math.PI);
  const hemRadius = radius + length;
  const quarter = Math.PI / 2;

  const waistStart = { x: radius, y: 0 };
  const waistEnd = { x: 0, y: radius };
  const hemStart = { x: hemRadius, y: 0 };
  const hemEnd = { x: 0, y: hemRadius };

  const outline: Segment[] = [
    line(waistStart, hemStart, "side-1"),
    { kind: "arc", center: { x: 0, y: 0 }, r: hemRadius, from: 0, to: quarter, name: "hem" },
    line(hemEnd, waistEnd, "side-2"),
    // Талия — вогнутая дуга: припуск по ней уходит внутрь круга.
    { kind: "arc", center: { x: 0, y: 0 }, r: radius, from: quarter, to: 0, name: "waist" },
  ];

  const mid = quarter / 2;

  return [
    {
      id: part.id,
      name: part.role,
      outline,
      seamAllowance: { mm: part.seamAllowanceMm },
      grain: {
        from: {
          x: radius * Math.cos(mid),
          y: radius * Math.sin(mid),
        },
        to: {
          x: hemRadius * Math.cos(mid),
          y: hemRadius * Math.sin(mid),
        },
      },
      notches: [],
      darts: [],
      cutCount: part.cutCount,
      onFold: part.onFold,
      pieceNumber: 0,
      recipeRef: null,
    },
  ];
}

/**
 * Пояс или манжета: прямоугольная полоса.
 *
 * Сгиб — по длинному краю: полосу складывают вдоль, и по сгибу она
 * сшивается с изделием. Второй длинный край — открытый, там, где пояс
 * застёгивается.
 */
function buildBand(part: ResolvedPart): PatternPiece[] {
  const length = num(part, "lengthMm");
  const width = num(part, "widthMm");

  const outline: Segment[] = [
    line({ x: 0, y: 0 }, { x: length, y: 0 }, "band-fold"),
    line({ x: length, y: 0 }, { x: length, y: width }, "band-side"),
    line({ x: length, y: width }, { x: 0, y: width }, "band-top"),
    line({ x: 0, y: width }, { x: 0, y: 0 }, "band-side"),
  ];

  return [
    {
      id: part.id,
      name: part.role,
      outline,
      seamAllowance: { mm: part.seamAllowanceMm },
      grain: { from: { x: 0, y: width / 2 }, to: { x: length, y: width / 2 } },
      // Пояс кроится вдоль нити: сгиб параллелен долевой.
      grainReference: { edge: "band-fold", perpendicular: false },
      notches: [],
      darts: [],
      cutCount: part.cutCount,
      onFold: false,
      pieceNumber: 0,
      recipeRef: null,
      foldLine: { from: { x: 0, y: 0 }, to: { x: length, y: 0 } },
    },
  ];
}

/**
 * Рукав: от оката до манжеты.
 *
 * Окат — плавная дуга, рукав сужается к запястью. Боковой шов слегка
 * выгнут, как у настоящего рукава.
 */
function buildSleeve(part: ResolvedPart): PatternPiece[] {
  const bicep = num(part, "bicepWidthMm");
  const cuff = num(part, "cuffWidthMm");
  const length = num(part, "lengthMm");

  const halfBicep = bicep / 2;
  const halfCuff = cuff / 2;

  const capLeft = { x: -halfBicep, y: 0 };
  const capRight = { x: halfBicep, y: 0 };
  const cuffLeft = { x: -halfCuff, y: -length };
  const cuffRight = { x: halfCuff, y: -length };

  const outline: Segment[] = [
    curve(
      capLeft,
      { x: -halfBicep * 0.55, y: -bicep * 0.22 },
      { x: -halfCuff, y: -length * 0.7 },
      cuffLeft,
      "side-left"
    ),
    line(cuffLeft, cuffRight, "cuff"),
    curve(
      cuffRight,
      { x: halfCuff, y: -length * 0.7 },
      { x: halfBicep * 0.55, y: -bicep * 0.22 },
      capRight,
      "side-right"
    ),
    // Окат: дуга вверх от плеча.
    curve(
      capRight,
      { x: halfBicep * 0.5, y: bicep * 0.22 },
      { x: -halfBicep * 0.5, y: bicep * 0.22 },
      capLeft,
      "cap"
    ),
  ];

  return [
    {
      id: part.id,
      name: part.role,
      outline,
      seamAllowance: { mm: part.seamAllowanceMm },
      grain: verticalGrain(-length * 0.12, -length * 0.88),
      // Рукав кроится вдоль нити: окат поперёк долевой.
      grainReference: { edge: "cap", perpendicular: true },
      notches: [],
      darts: [],
      cutCount: part.cutCount,
      onFold: false,
      pieceNumber: 0,
      recipeRef: null,
    },
  ];
}

/**
 * Воротник или стойка: полоса вокруг горловины.
 *
 * Сгиб — по нижнему краю (там, что пришивается к горловине), верхний край
 * слегка выгнут — это внешний край воротника.
 */
function buildCollar(part: ResolvedPart): PatternPiece[] {
  const width = num(part, "neckWidthMm");
  const height = num(part, "heightMm");

  const outline: Segment[] = [
    line({ x: 0, y: 0 }, { x: width, y: 0 }, "collar-fold"),
    line({ x: width, y: 0 }, { x: width, y: height }, "collar-side"),
    curve(
      { x: width, y: height },
      { x: width * 0.72, y: height * 1.14 },
      { x: width * 0.28, y: height * 1.14 },
      { x: 0, y: height },
      "collar-top"
    ),
    line({ x: 0, y: height }, { x: 0, y: 0 }, "collar-side"),
  ];

  return [
    {
      id: part.id,
      name: part.role,
      outline,
      seamAllowance: { mm: part.seamAllowanceMm },
      grain: { from: { x: 0, y: height / 2 }, to: { x: width, y: height / 2 } },
      // Воротник кроится вдоль нити: сгиб параллелен долевой.
      grainReference: { edge: "collar-fold", perpendicular: false },
      notches: [],
      darts: [],
      cutCount: part.cutCount,
      onFold: false,
      pieceNumber: 0,
      recipeRef: null,
      foldLine: { from: { x: 0, y: 0 }, to: { x: width, y: 0 } },
    },
  ];
}

/** Планка застёжки: узкая полоса с припуском на подгибку. */
function buildPlacket(part: ResolvedPart): PatternPiece[] {
  const length = num(part, "lengthMm");
  const width = num(part, "widthMm");

  const outline: Segment[] = [
    line({ x: 0, y: 0 }, { x: length, y: 0 }, "placket-fold"),
    line({ x: length, y: 0 }, { x: length, y: width }, "placket-side"),
    line({ x: length, y: width }, { x: 0, y: width }, "placket-top"),
    line({ x: 0, y: width }, { x: 0, y: 0 }, "placket-side"),
  ];

  return [
    {
      id: part.id,
      name: part.role,
      outline,
      seamAllowance: { mm: part.seamAllowanceMm },
      grain: { from: { x: 0, y: width / 2 }, to: { x: length, y: width / 2 } },
      // Планка кроится вдоль нити: сгиб параллелен долевой.
      grainReference: { edge: "placket-fold", perpendicular: false },
      notches: [],
      darts: [],
      cutCount: part.cutCount,
      onFold: false,
      pieceNumber: 0,
      recipeRef: null,
      foldLine: { from: { x: 0, y: 0 }, to: { x: length, y: 0 } },
    },
  ];
}

/**
 * Карман: прямоугольная деталь.
 *
 * Верхний край — открытый (там прорез), нижний — подгибается. Сгиб по
 * верхнему краю: подгибка не даёт краю осыпаться.
 */
function buildPocket(part: ResolvedPart): PatternPiece[] {
  const width = num(part, "widthMm");
  const height = num(part, "heightMm");

  const outline: Segment[] = [
    line({ x: 0, y: 0 }, { x: width, y: 0 }, "pocket-bottom"),
    line({ x: width, y: 0 }, { x: width, y: height }, "pocket-side"),
    line({ x: width, y: height }, { x: 0, y: height }, "pocket-top"),
    line({ x: 0, y: height }, { x: 0, y: 0 }, "pocket-side"),
  ];

  return [
    {
      id: part.id,
      name: part.role,
      outline,
      seamAllowance: { mm: part.seamAllowanceMm },
      grain: { from: { x: 0, y: height / 2 }, to: { x: width, y: height / 2 } },
      // Карман кроится вдоль нити: верхний край параллелен долевой.
      grainReference: { edge: "pocket-top", perpendicular: false },
      notches: [],
      darts: [],
      cutCount: part.cutCount,
      onFold: false,
      pieceNumber: 0,
      recipeRef: null,
      foldLine: { from: { x: 0, y: height }, to: { x: width, y: height } },
    },
  ];
}

/** Клин: трапеция от пояса книзу — основа клиньевой юбки. */
function buildGorePanel(part: ResolvedPart): PatternPiece[] {
  const topWidth = num(part, "topWidthMm");
  const bottomWidth = num(part, "bottomWidthMm");
  const length = num(part, "lengthMm");

  const halfTop = topWidth / 2;
  const halfBottom = bottomWidth / 2;

  const topLeft = { x: -halfTop, y: 0 };
  const topRight = { x: halfTop, y: 0 };
  const bottomLeft = { x: -halfBottom, y: -length };
  const bottomRight = { x: halfBottom, y: -length };

  const outline: Segment[] = [
    line(topLeft, bottomLeft, "side-left"),
    line(bottomLeft, bottomRight, "hem"),
    line(bottomRight, topRight, "side-right"),
    line(topRight, topLeft, "waist"),
  ];

  return [
    {
      id: part.id,
      name: part.role,
      outline,
      seamAllowance: { mm: part.seamAllowanceMm },
      grain: verticalGrain(-length * 0.12, -length * 0.88),
      // Талия у клина названа прямо «waist» — эталон и так понятен.
      notches: [],
      darts: [],
      cutCount: part.cutCount,
      onFold: part.onFold,
      pieceNumber: 0,
      recipeRef: null,
    },
  ];
}

/**
 * Брюки: архетип ведёт к геометрии рецепта.
 *
 * По книге половинки брюк строятся друг на друге (спинка — поверх чертежа
 * переда, шаг 27), поэтому архетип не умеет построить половину сам: он берёт
 * её из комплекта рецепта. Так архетип и рецепт дают один и тот же чертёж, а
 * источник метода остаётся книжным.
 */
function buildTrouserPart(
  part: ResolvedPart,
  context: BuildContext,
  pieceId: string
): PatternPiece[] {
  // Мерок не хватает — это ошибка данных, а не падение в середине расчёта.
  const missing = missingTrouserMeasurements(context.measurements);
  if (missing.length > 0) throw new MissingMeasurementsError(missing);
  const pieces = buildTrousers(context.measurements, context.spec, {
    modernEase: TROUSERS_EASE[context.spec.easeProfile] ?? TROUSERS_EASE.classic,
    seamAllowanceMm: context.spec.seamAllowanceMm ?? TROUSERS_ALLOWANCE.default,
  });
  const piece = pieces.find((item) => item.id === pieceId);
  return piece ? [piece] : [];
}

/** Передняя половинка брюк — по рецепту «Pivnick 1949, гл. XX». */
function buildTrousersFront(part: ResolvedPart, context: BuildContext): PatternPiece[] {
  return buildTrouserPart(part, context, "trousers-front");
}

/** Задняя половинка брюк — по рецепту «Pivnick 1949, гл. XX». */
function buildTrousersBack(part: ResolvedPart, context: BuildContext): PatternPiece[] {
  return buildTrouserPart(part, context, "trousers-back");
}

/** Пояс брюк — методика Швейки (в книге пояса нет). */
function buildTrousersWaistband(part: ResolvedPart, context: BuildContext): PatternPiece[] {
  return buildTrouserPart(part, context, "trousers-waistband");
}

/** Карман брюк — методика Швейки (в книге карманов нет). */
function buildTrousersPocket(part: ResolvedPart, context: BuildContext): PatternPiece[] {
  return buildTrouserPart(part, context, "trousers-pocket-welt");
}

/** Подкладка передней половинки брюк — методика Швейки. */
function buildTrousersLining(part: ResolvedPart, context: BuildContext): PatternPiece[] {
  return buildTrouserPart(part, context, "trousers-front-lining");
}

/** Построители по архетипам. */
export const ARCHETYPE_BUILDERS: Record<string, ArchetypeBuilder> = {
  "flare-panel": buildFlarePanel,
  "tapered-panel": buildTaperedPanel,
  "circle-sector": buildCircleSector,
  band: buildBand,
  sleeve: buildSleeve,
  collar: buildCollar,
  placket: buildPlacket,
  pocket: buildPocket,
  "gore-panel": buildGorePanel,
  "trousers-front": buildTrousersFront,
  "trousers-back": buildTrousersBack,
  "trousers-waistband": buildTrousersWaistband,
  "trousers-pocket": buildTrousersPocket,
  "trousers-lining": buildTrousersLining,
};
