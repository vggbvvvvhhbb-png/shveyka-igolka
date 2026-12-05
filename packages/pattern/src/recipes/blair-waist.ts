import type {
  Dart,
  PatternPiece,
  Point,
  Recipe,
  RecipeOptions,
  Segment,
} from "@shveyka/core/pattern/contracts";
import {
  bookCurve,
  bookCurveThrough,
  flip,
  flipSegment,
  INCH,
  step,
  unitVector,
  type P,
} from "./blair-shared";

/**
 * Лиф (plain waist) по Margaret Blair, «System of Cutting», 1897, стр. 57–60.
 *
 * ## Что задаёт книга
 *
 * Мерки (стр. 57): горловина 12″, грудь 34″, талия 24″, длина спины 16″,
 * пройма 8½″, ширина спины 11½″, плечо 5½″.
 *
 * Построение спинки (стр. 57–58):
 *
 * - «1 is one-fourth of an inch from top of line. Measure four inches from 1
 *   to 2; from 1 to 3 is the length of back to waist. From 4 to 3 is the under
 *   arm measure» — точка 1 — горловина, 2 — на 4″ ниже, 3 — линия талии,
 *   4 — уровень проймы;
 * - «Begin at the top and mark out one and one-half inches … to 5. From 2 to 6
 *   always measure out eight inches to get the shoulder slant» — 5 и 6 задают
 *   наклон плечевой линии; длина плеча откладывается по этой линии;
 * - «from 4 to 7 is the width of back, from 7 mark up one inch to get the curve
 *   for arm's eye» — 7 — половина ширины спины на уровне проймы, выше на 1″ —
 *   начало проймы;
 * - «From 3 at waist line, first mark off three-fourths of an inch for the
 *   slant in the back, then one and one-fourth inches for width of back at
 *   waist line, then space three-fourths of an inch; for the side body mark
 *   off two inches to 8 … then for each additional inch in the waist
 *   measurement allow one-fourth of an inch, one-eighth on back and one-eighth
 *   on side body» — раскладка линии талии и правило пересчёта на другую
 *   талию;
 * - «measure the back which in this figure is six and one-half inches, subtract
 *   this from the waist measure which is twenty-four, this leaves seventeen
 *   and one-half which, divided by two makes one half the pattern or eight and
 *   three-fourth inches» — доля полочки в талии.
 *
 * Построение полочки (стр. 59–60):
 *
 * - «Mark down two inches from top to 1. Always measure down six inches from 1
 *   to 2. 2 to 3 is the length of underarm measure» — уровень груди;
 * - «At top measure out two inches to 4 … Always measure out nine inches from 1
 *   to 5, to get the shoulder slant» — наклон плеча полочки;
 * - «2 to 6 is the bust line; to get this line subtract the width of back from
 *   the bust measurement … divide this by two» — ширина полочки по груди;
 * - «then measure out eight and three-fourth inches on waist line and the
 *   quantity we have left on this line is the quantity we have to put in the
 *   darts. In this figure we have three and one-half inches for the darts, so
 *   mark off one and one-half inches for the first one and two inches for the
 *   other» — вытачки: 1½″ и 2″, между ними ¾″.
 *
 * ## Как связаны мерки
 *
 * Книга меряет в дюймах, а у нас мерки в миллиметрах. Правила пересчёта
 * взяты из книги же: горловина — «for every inch larger add one-eighth inch»,
 * талия — «for each additional inch in the waist measurement allow
 * one-fourth of an inch, one-eighth on back and one-eighth on side body».
 *
 * ## Честные оговорки
 *
 * - **Глубина линии талии полочки** в книге задаётся меркой «front» (19½″ от
 *   центра спины до талии спереди). Такой мерки в наборе нет, поэтому глубина
 *   считается от спинки плюс 0,35 от разницы груди и талии: у книжной фигуры
 *   это 3,5″ — как в книге.
 * - **Линия талии полочки** в книге длиннее доли тела на величину вытачек:
 *   8¾″ — доля тела, 3½″ — вытачки. Здесь то же правило: линия талии
 *   полочки равна ширине по груди плюс 1″ (у книжной фигуры 11¼″ + 1″ = 12¼″,
 *   вытачки 3½″).
 * - **Современных прибавок нет**: книга сама закладывает свободу, и добавка
 *   сверху испортила бы пропорцию.
 */

/** Мерки лифа, миллиметры. */
export type TorsoMeasures = {
  /** Обхват горловины. */
  neckMm: number;
  /** Обхват груди. */
  bustMm: number;
  /** Обхват талии. */
  waistMm: number;
  /** Длина спины: от горловины до талии. */
  backLengthMm: number;
  /** Ширина спины. */
  widthOfBackMm: number;
  /** Длина плеча. */
  shoulderMm: number;
  /** Пройма: от проймы до талии. */
  underarmMm: number;
  /** Обхват груди на дюйм выше линии груди. */
  chestMm?: number;
};

/** Книжные константы лифа, дюймы. */
const BOOK = {
  /** Точка 1 спинки: горловина на 1/4″ ниже верхней линии. */
  backNeckDrop: 0.25,
  /** От точки 1 до точки 2 — 4″. */
  backDepthToTwo: 4,
  /** От точки 2 до точки 6 — 8″: наклон плеча спинки. */
  backSlantRun: 8,
  /** Горловина спинки для 12″ обхвата. */
  backNeckBase: 1.5,
  /** Полочка: точка 1 на 2″ ниже верхней линии. */
  frontNeckDrop: 2,
  /** От точки 1 полочки до точки 2 — 6″. */
  frontDepthToTwo: 6,
  /** От точки 1 полочки до точки 5 — 9″: наклон плеча полочки. */
  frontSlantRun: 9,
  /** Горловина полочки для 12″ обхвата. */
  frontNeckBase: 2,
  /** Глубина горловины полочки ниже точки 1 для 12″ обхвата. */
  frontNeckDepth: 1.5,
  /** Шаг пересчёта горловины: 1/8″ на дюйм обхвата. */
  neckStep: 1 / 8,
  /** Пройма: ширина спины на уровне проймы плюс 1″ вверх — начало проймы. */
  armEyeUp: 1,
  /** Полочка: подмышечная часть отступает от груди на 2½″. */
  underarmPiece: 2.5,
  /** Линия талии спинки: отступ на скос спины, ширина спины, зазор, боковина. */
  waistSlant: 0.75,
  waistBackBase: 1.25,
  waistSpace: 0.75,
  waistSideBase: 2,
  /** Шаг пересчёта талии: 1/4″ на дюйм обхвата. */
  waistStep: 1 / 4,
  /** Вытачки полочки при 24″ талии. */
  dartFirst: 1.5,
  dartSecond: 2,
  /** Зазор между вытачками. */
  dartGap: 0.75,
  /** Полочка: линия талии длиннее доли тела на 1″. */
  waistBonus: 1,
} as const;

/** Припуски на швы лифа, миллиметры. */
export const BLAIR_WAIST_ALLOWANCE = {
  default: 12,
  /** Боковой шов. */
  side: 12,
  /** Линия талии. */
  waist: 12,
  /** Горловина и пройма: под вытачку и подкладку. */
  neck: 6,
  armhole: 6,
} as const;

/** Раскладка талии по книге. */
type WaistSplit = {
  /** Ширина спинки по линии талии (без боковины). */
  backMm: number;
  /** Боковина. */
  sideBodyMm: number;
  /** Доля полочки в талии. */
  frontShareMm: number;
  /** Линия талии полочки с вытачками. */
  frontCutMm: number;
};

/** Настройки построения лифа: что отличается у разных изделий. */
export type TorsoDraftOptions = {
  /** Боковина по талии, дюймы. У лифа — 2″, у жакета — 2¼″ (стр. 78). */
  sideBodyIn?: number;
  /** На сколько деталь продлена ниже талии, дюймы. */
  belowWaistIn?: number;
  /** Подпись деталей: «Лиф», «Жакет», «Ночная рубашка». */
  label?: string;
  /** Номер первой детали. */
  firstPieceNumber?: number;
  /** Страница книги, на которую ссылается рецепт. */
  page?: number;
};

/**
 * Раскладка талии по книге (стр. 58–59).
 *
 * Доли считаются так, как описано в книге: ширина спинки и боковина растут
 * на 1/8″ на каждый дюйм талии, а доля полочки — остаток талии после двух
 * спинок, делённый пополам.
 */
export function splitWaist(
  waistIn: number,
  bustIn: number,
  widthOfBackIn: number,
  sideBodyBaseIn?: number
): WaistSplit {
  const delta = waistIn - 24;
  const backIn = BOOK.waistBackBase + delta * (BOOK.waistStep / 2);
  const sideBodyIn = (sideBodyBaseIn ?? BOOK.waistSideBase) + delta * (BOOK.waistStep / 2);
  const twoBacksIn = 2 * (backIn + sideBodyIn);
  const frontShareIn = (waistIn - twoBacksIn) / 2;
  const frontBustIn = (bustIn - widthOfBackIn) / 2;

  return {
    backMm: backIn * INCH,
    sideBodyMm: sideBodyIn * INCH,
    frontShareMm: frontShareIn * INCH,
    frontCutMm: (frontBustIn + BOOK.waistBonus) * INCH,
  };
}

/** Линия с небольшим прогибом внутрь детали. */
function curveIn(a: P, b: P, bulge: number): Segment {
  return bookCurve(a, b, -Math.abs(bulge));
}

/** Линия с небольшим прогибом наружу детали. */
function curveOut(a: P, b: P, bulge: number): Segment {
  return bookCurve(a, b, Math.abs(bulge));
}

/**
 * Строит спинку и полочку лифа.
 *
 * Обе детали строятся в половинном виде: по центру спинки и по центру
 * переда. Поэтому мерка «ширина спины» делится пополам, а доля полочки в
 * талии — тоже: она приходится на половину переда.
 */
export function buildTorsoPieces(
  measures: TorsoMeasures,
  options: RecipeOptions,
  draft: TorsoDraftOptions = {}
): PatternPiece[] {
  const neckIn = measures.neckMm / INCH;
  const bustIn = measures.bustMm / INCH;
  const waistIn = measures.waistMm / INCH;
  const backLengthIn = measures.backLengthMm / INCH;
  const widthOfBackIn = measures.widthOfBackMm / INCH;
  const shoulderIn = measures.shoulderMm / INCH;
  const underarmIn = measures.underarmMm / INCH;

  const split = splitWaist(waistIn, bustIn, widthOfBackIn, draft.sideBodyIn);
  const backWaistIn = split.backMm / INCH;
  const sideBodyIn = split.sideBodyMm / INCH;
  const frontShareIn = split.frontShareMm / INCH;
  const frontCutIn = split.frontCutMm / INCH;

  const neckDelta = neckIn - 12;
  const backNeckIn = BOOK.backNeckBase + neckDelta * BOOK.neckStep;
  const frontNeckIn = BOOK.frontNeckBase + neckDelta * BOOK.neckStep;
  const frontNeckDepthIn = BOOK.frontNeckDepth + neckDelta * BOOK.neckStep;

  // ── Спинка ────────────────────────────────────────────────────────────────
  const backNeck: P = { x: 0, y: BOOK.backNeckDrop };
  const backTwo: P = { x: 0, y: BOOK.backNeckDrop + BOOK.backDepthToTwo };
  const backWaistY = BOOK.backNeckDrop + backLengthIn;
  const backArmholeY = backWaistY - underarmIn;
  const backNeckTop: P = { x: backNeckIn, y: 0 };
  const backSlant: P = { x: BOOK.backSlantRun, y: backTwo.y };
  const backShoulder = step(backNeckTop, unitVector(backNeckTop, backSlant), shoulderIn);
  const backHalfWidthIn = widthOfBackIn / 2;
  const backArm: P = { x: backHalfWidthIn, y: backArmholeY };
  const backEye: P = { x: backHalfWidthIn, y: backArmholeY - BOOK.armEyeUp };
  // Центр спинки у талии заходит внутрь на «скос спины», а боковина примыкает
  // к спинке через зазор ¾″.
  const backSideWaistX = BOOK.waistSlant + backWaistIn + BOOK.waistSpace + sideBodyIn;
  const backSideWaist: P = { x: backSideWaistX, y: backWaistY };
  const backCenterWaist: P = { x: BOOK.waistSlant, y: backWaistY };
  const backWaistStart: P = { x: BOOK.waistSlant + backWaistIn, y: backWaistY };
  // Продление ниже талии: бок уходит наружу на ¾″ (стр. 78, жакет).
  const belowWaistIn = draft.belowWaistIn ?? 0;
  const backBottomY = backWaistY + belowWaistIn;
  const backBottomSide: P = { x: backSideWaistX + (belowWaistIn > 0 ? 0.75 : 0), y: backBottomY };
  const backBottomCenter: P = { x: BOOK.waistSlant, y: backBottomY };

  const backOutline: Segment[] = [
    // Горловина: от центра спинки вверх, по верхней линии в сторону плеча.
    { kind: "line", a: flip(backNeck), b: flip(backNeckTop), name: "neck" },
    // Плечо.
    { kind: "line", a: flip(backNeckTop), b: flip(backShoulder), name: "shoulder" },
    // Пройма: с плеча вниз через точку проймы к подмышке.
    flipSegment(bookCurveThrough(backShoulder, backArm, backEye)),
    // Бок: от подмышки вниз к талии.
    { kind: "line", a: flip(backArm), b: flip(backSideWaist), name: "side" },
  ];

  /**
   * Внутренние линии детали.
   *
   * Деталь, которая идёт ниже талии, по талии не кроют: линия талии у неё
   * внутри, а не на контуре. Так же устроена и наша новая база (см.
   * `base/torso.ts`), и форма поставщика: внутренняя линия — это линия расклада
   * или отметка, а не ребро.
   */
  const backInternalLines: Array<{ from: Point; to: Point; kind?: string }> = [];

  if (belowWaistIn > 0) {
    backOutline.push(
      // Бок ниже талии уходит наружу.
      { kind: "line", a: flip(backSideWaist), b: flip(backBottomSide), name: "side" },
      // Низ детали.
      { kind: "line", a: flip(backBottomSide), b: flip(backBottomCenter), name: "hem" },
      // Центр спинки ниже талии.
      { kind: "line", a: flip(backBottomCenter), b: flip(backCenterWaist), name: "back" }
    );
    // Талия — внутри детали: от бока к спинке, двумя кусками.
    backInternalLines.push(
      { from: flip(backSideWaist), to: flip(backWaistStart), kind: "талия" },
      { from: flip(backWaistStart), to: flip(backCenterWaist), kind: "талия" }
    );
  } else {
    backOutline.push(
      // Линия талии: от бока к спинке.
      { kind: "line", a: flip(backSideWaist), b: flip(backWaistStart), name: "waist" },
      { kind: "line", a: flip(backWaistStart), b: flip(backCenterWaist), name: "waist" }
    );
  }

  backOutline.push(
    // Центр спинки: от талии вверх, с лёгким заходом внутрь.
    flipSegment(curveIn(backCenterWaist, backNeck, 0.02))
  );

  // ── Полочка ──────────────────────────────────────────────────────────────
  const frontOne: P = { x: 0, y: BOOK.frontNeckDrop };
  const frontTwo: P = { x: 0, y: BOOK.frontNeckDrop + BOOK.frontDepthToTwo };
  const frontBustY = frontTwo.y + underarmIn;
  const frontNeckTop: P = { x: frontNeckIn, y: 0 };
  const frontSlant: P = { x: BOOK.frontSlantRun, y: frontOne.y };
  const frontShoulder = step(frontNeckTop, unitVector(frontNeckTop, frontSlant), shoulderIn);
  const frontBustWidthIn = (bustIn - widthOfBackIn) / 2;
  const frontUnderarm: P = { x: frontBustWidthIn - BOOK.underarmPiece, y: frontBustY };
  // Глубина талии полочки: от спинки плюс треть разницы груди и талии.
  const frontExtraIn = (bustIn - waistIn) * 0.35;
  const frontWaistY = backWaistY + frontExtraIn;
  const frontNeckBottom: P = { x: 0, y: frontOne.y + frontNeckDepthIn };
  const frontWaistSide: P = { x: frontCutIn, y: frontWaistY };
  const frontWaistCenter: P = { x: 0, y: frontWaistY };
  const frontChest: P | null =
    measures.chestMm === undefined ? null : { x: measures.chestMm / INCH / 2, y: frontBustY - 1 };
  const frontBottomY = frontWaistY + belowWaistIn;
  const frontBottomSide: P = { x: frontCutIn + (belowWaistIn > 0 ? 0.75 : 0), y: frontBottomY };
  const frontBottomCenter: P = { x: 0, y: frontBottomY };

  const frontOutline: Segment[] = [];
  const frontInternalLines: Array<{ from: Point; to: Point; kind?: string }> = [];

  if (belowWaistIn > 0) {
    frontOutline.push(
      // Центр переда от горловины вниз, мимо талии, до низа детали.
      { kind: "line", a: flip(frontNeckBottom), b: flip(frontBottomCenter), name: "front" },
      // Низ детали.
      { kind: "line", a: flip(frontBottomCenter), b: flip(frontBottomSide), name: "hem" },
      // Бок ниже талии.
      { kind: "line", a: flip(frontBottomSide), b: flip(frontWaistSide), name: "side" }
    );
    // Талия — внутри детали: по ней отмечают линию расклада, но не кроют.
    frontInternalLines.push({
      from: flip(frontWaistCenter),
      to: flip(frontWaistSide),
      kind: "талия",
    });
  } else {
    frontOutline.push(
      // Центр переда от горловины вниз.
      { kind: "line", a: flip(frontNeckBottom), b: flip(frontWaistCenter), name: "front" },
      // Линия талии полочки — с вытачками.
      { kind: "line", a: flip(frontWaistCenter), b: flip(frontWaistSide), name: "waist" }
    );
  }

  frontOutline.push(
    // Бок: от талии вверх к подмышке.
    { kind: "line", a: flip(frontWaistSide), b: flip(frontUnderarm), name: "side" },
    // Пройма: от подмышки вверх к плечу.
    frontChest
      ? flipSegment(bookCurveThrough(frontUnderarm, frontShoulder, frontChest))
      : flipSegment(curveOut(frontUnderarm, frontShoulder, 0.05)),
    // Плечо.
    { kind: "line", a: flip(frontShoulder), b: flip(frontNeckTop), name: "shoulder" },
    // Горловина.
    flipSegment(curveIn(frontNeckTop, frontNeckBottom, 0.06))
  );

  // ── Вытачки полочки ──────────────────────────────────────────────────────
  const dartIn = (frontCutIn - frontShareIn) / 1;
  const dartFirstFrom = 1.5;
  const dartFirstWidth = Math.min(BOOK.dartFirst, dartIn * 0.5);
  const dartSecondWidth = Math.min(BOOK.dartSecond, Math.max(0, dartIn - dartFirstWidth));
  const dartGap = BOOK.dartGap;
  const dartApexY = frontBustY;

  const darts: Dart[] = [];
  if (dartFirstWidth > 0.05) {
    const x1 = dartFirstFrom;
    const x2 = x1 + dartFirstWidth;
    darts.push({
      apex: flip({ x: (x1 + x2) / 2, y: dartApexY }),
      legs: [flip({ x: x1, y: frontWaistY }), flip({ x: x2, y: frontWaistY })],
      widthMm: dartFirstWidth * INCH,
    });
  }
  if (dartSecondWidth > 0.05) {
    const x1 = dartFirstFrom + dartFirstWidth + dartGap;
    const x2 = x1 + dartSecondWidth;
    darts.push({
      apex: flip({ x: (x1 + x2) / 2, y: dartApexY }),
      legs: [flip({ x: x1, y: frontWaistY }), flip({ x: x2, y: frontWaistY })],
      widthMm: dartSecondWidth * INCH,
    });
  }

  const allowance = options.seamAllowanceMm;
  const label = draft.label ?? options.label ?? "Лиф";
  const firstNumber = draft.firstPieceNumber ?? 1;
  const page = draft.page ?? 57;
  const idPrefix = label.toLowerCase().replace(/\s+/g, "-");

  const back: PatternPiece = {
    id: `${idPrefix}-back`,
    name: `Спинка: ${label}`,
    outline: backOutline,
    seamAllowance: {
      mm: allowance,
      perEdge: {
        neck: BLAIR_WAIST_ALLOWANCE.neck,
        armhole: BLAIR_WAIST_ALLOWANCE.armhole,
        side: BLAIR_WAIST_ALLOWANCE.side,
        waist: BLAIR_WAIST_ALLOWANCE.waist,
      },
    },
    grain: { from: flip({ x: 0, y: backWaistY }), to: flip({ x: 0, y: 0 }) },
    notches: [
      ...(belowWaistIn > 0 ? [] : [{ edge: "waist", t: 0.5, pair: "waist-back" }]),
      { edge: "side", t: 0.5, pair: "side" },
    ],
    darts: [],
    cutCount: 1,
    onFold: true,
    pieceNumber: firstNumber,
    recipeRef: { book: "Blair 1897", chapter: "Plain Waist", page },
    // Долевая сверяется с низом детали: талии на контуре нет, она внутри.
    ...(belowWaistIn > 0 ? { grainReference: { edge: "hem", perpendicular: true } } : {}),
    ...(backInternalLines.length > 0 ? { internalLines: backInternalLines } : {}),
  };

  const front: PatternPiece = {
    id: `${idPrefix}-front`,
    name: `Полочка: ${label}`,
    outline: frontOutline,
    seamAllowance: {
      mm: allowance,
      perEdge: {
        neck: BLAIR_WAIST_ALLOWANCE.neck,
        armhole: BLAIR_WAIST_ALLOWANCE.armhole,
        side: BLAIR_WAIST_ALLOWANCE.side,
        waist: BLAIR_WAIST_ALLOWANCE.waist,
      },
    },
    grain: { from: flip({ x: 0, y: frontWaistY }), to: flip({ x: 0, y: 0 }) },
    notches: [
      ...(belowWaistIn > 0 ? [] : [{ edge: "waist", t: 0.5, pair: "waist-front" }]),
      { edge: "side", t: 0.5, pair: "side" },
    ],
    darts,
    cutCount: 1,
    onFold: true,
    pieceNumber: firstNumber + 1,
    recipeRef: { book: "Blair 1897", chapter: "Plain Waist", page: page + 2 },
    // Долевая сверяется с низом детали: талии на контуре нет, она внутри.
    ...(belowWaistIn > 0 ? { grainReference: { edge: "hem", perpendicular: true } } : {}),
    ...(frontInternalLines.length > 0 ? { internalLines: frontInternalLines } : {}),
  };

  return [back, front];
}

/** Мерки лифа из набора мерок студии. */
export function torsoMeasuresFrom(measurements: Record<string, number>): TorsoMeasures | null {
  const neck = measurements.neckGirth;
  const bust = measurements.bust;
  const waist = measurements.waist;
  const backLength = measurements.backLength;
  const widthOfBack = measurements.backWidth;
  const shoulder = measurements.shoulderLength;
  const underarm = measurements.armholeDepth;
  if (
    typeof neck !== "number" ||
    typeof bust !== "number" ||
    typeof waist !== "number" ||
    typeof backLength !== "number" ||
    typeof widthOfBack !== "number" ||
    typeof shoulder !== "number" ||
    typeof underarm !== "number"
  ) {
    return null;
  }
  return {
    neckMm: neck,
    bustMm: bust,
    waistMm: waist,
    backLengthMm: backLength,
    widthOfBackMm: widthOfBack,
    shoulderMm: shoulder,
    underarmMm: underarm,
    chestMm: typeof measurements.chest === "number" ? measurements.chest : undefined,
  };
}

/** Рецепт лифа. */
export const blairWaistRecipe: Recipe = {
  id: "waist-blair",
  garment: "waist",
  requiredMeasurements: [
    "neckGirth",
    "bust",
    "waist",
    "backLength",
    "backWidth",
    "shoulderLength",
    "armholeDepth",
  ],
  requiredSpec: ["easeProfile", "seamAllowanceMm"],
  source: { book: "Blair 1897", chapter: "Plain Waist", page: 57 },
  build(measurements, spec, options) {
    const measures = torsoMeasuresFrom(measurements);
    if (!measures) {
      throw new Error(
        "Для лифа нужны мерки: горловина, грудь, талия, длина спины, ширина спины, плечо и пройма."
      );
    }
    void spec;
    return buildTorsoPieces(measures, options);
  },
};
