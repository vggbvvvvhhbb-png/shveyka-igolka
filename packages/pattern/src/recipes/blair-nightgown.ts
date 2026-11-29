import type {
  DesignSpec,
  PatternPiece,
  Recipe,
  RecipeOptions,
  Segment,
} from "@shveyka/core/pattern/contracts";
import { IN } from "@shveyka/core/pattern/units";
import type { P } from "./blair-shared";
import { buildTorsoPieces, torsoMeasuresFrom } from "./blair-waist";

/**
 * Ночная рубашка по Margaret Blair, «System of Cutting», 1897, стр. 37–39.
 *
 * ## Что задаёт книга
 *
 * Мерки (стр. 37): горловина 12″, грудь 34″, талия 24″, перед 19½″, спина
 * 16″, баланс спины 14½″, пройма 8½″, грудь в дюйм выше линии груди 13″,
 * ширина спины 11½″, плечо 5½″.
 *
 * Книга даёт два способа:
 *
 * - кокетка с оборками и подкладка (стр. 37–39);
 * - «Another excellent pattern for a nightgown is cut exactly like the Shirt
 *   Waist on page 51 with the exception of the two lines 12 which should be
 *   changed from curved lines to slanting lines from the bust line to bottom of
 *   nightgown» (стр. 39).
 *
 * Второй способ взят за основу: он описан словами целиком и не оставляет
 * сомнительных чисел. Отличие от лифа — боковые линии идут от линии груди
 * наклонно до самого низа, а не заканчиваются у талии.
 *
 * Юбка ночной рубашки (стр. 39): «To make the nightgown hang evenly, measure
 * from bust line all around the correct length. Overhand the gores and sew up
 * in French seam» — ткань собирается по линии груди, поэтому ширина полотна
 * юбки считается от обхвата груди.
 *
 * ## Честные оговорки
 *
 * - **Сборок книга не считает**: она говорит «overhand the gores», но числа не
 *   даёт. Здесь юбка берётся в полтора обхвата груди — это обычный крой
 *   ночной рубашки, и он помечен в интерфейсе.
 * - **Длина изделия** — от горловины до низа.
 * - **Рукавов нет**: в книге рукав ночной рубашки — отдельный чертёж (стр. 38),
 *   а в готовом изделии он кроится вместе с подкладкой.
 */

/** Во сколько раз полотно юбки больше обхвата груди. */
const SKIRT_FULLNESS = 1.5;

/** Припуски на швы ночной рубашки, миллиметры. */
export const BLAIR_NIGHTGOWN_ALLOWANCE = {
  default: 12,
  /** Боковой шов. */
  side: 12,
  /** Низ: подгибка. */
  hem: 30,
  /** Линия талии и горловина. */
  waist: 12,
  neck: 6,
} as const;

/** Прямоугольная юбка, собранная по линии груди. */
function buildSkirt(bustMm: number, lengthMm: number, allowance: number): PatternPiece {
  const width = bustMm * SKIRT_FULLNESS;
  const height = Math.max(100, lengthMm);

  // Геометрия юбки сразу в миллиметрах: переворачивается только ось Y.
  const flipMm = (point: P) => ({ x: point.x, y: -point.y });
  const topLeft: P = { x: 0, y: 0 };
  const topRight: P = { x: width, y: 0 };
  const bottomRight: P = { x: width, y: height };
  const bottomLeft: P = { x: 0, y: height };

  const outline: Segment[] = [
    { kind: "line", a: flipMm(topLeft), b: flipMm(topRight), name: "waist" },
    { kind: "line", a: flipMm(topRight), b: flipMm(bottomRight), name: "side" },
    { kind: "line", a: flipMm(bottomRight), b: flipMm(bottomLeft), name: "hem" },
    { kind: "line", a: flipMm(bottomLeft), b: flipMm(topLeft), name: "side" },
  ];

  return {
    id: "nightgown-skirt",
    name: "Юбка ночной рубашки",
    outline,
    seamAllowance: {
      mm: allowance,
      perEdge: {
        waist: BLAIR_NIGHTGOWN_ALLOWANCE.waist,
        side: BLAIR_NIGHTGOWN_ALLOWANCE.side,
        hem: BLAIR_NIGHTGOWN_ALLOWANCE.hem,
      },
    },
    grain: { from: flipMm({ x: 0, y: height }), to: flipMm({ x: 0, y: 0 }) },
    notches: [
      { edge: "waist", t: 0.25, pair: "gather" },
      { edge: "waist", t: 0.75, pair: "gather" },
    ],
    darts: [],
    cutCount: 1,
    onFold: false,
    pieceNumber: 3,
    recipeRef: { book: "Blair 1897", chapter: "Night Gown", page: 39 },
  };
}

/**
 * Строит ночную рубашку.
 *
 * Длина изделия — от горловины до низа; корпус идёт до талии по книжному
 * чертежу лифа, а ниже талии боковые линии идут наклонно до самого низа.
 */
export function buildBlairNightgown(
  measurements: Record<string, number>,
  spec: DesignSpec,
  options: RecipeOptions
): PatternPiece[] {
  const measures = torsoMeasuresFrom(measurements);
  if (!measures) {
    throw new Error(
      "Для ночной рубашки нужны мерки: горловина, грудь, талия, длина спины, ширина спины, плечо и пройма."
    );
  }

  const lengthMm = spec.lengthMm;
  const backLengthMm = measures.backLengthMm;
  const belowWaistIn = (lengthMm - backLengthMm) / IN;
  if (belowWaistIn <= 0) {
    throw new Error("Длины ночной рубашки должно хватать на корпус: она длиннее длины спины.");
  }

  const torso = buildTorsoPieces(measures, options, {
    label: "Ночная рубашка",
    page: 37,
    belowWaistIn,
  });

  // Юбка собирается по линии груди: длина от груди до низа.
  const bustDepthMm = backLengthMm - measures.underarmMm;
  const skirtLengthMm = lengthMm - bustDepthMm;

  return [...torso, buildSkirt(measures.bustMm, skirtLengthMm, options.seamAllowanceMm)];
}

/** Рецепт ночной рубашки. */
export const blairNightgownRecipe: Recipe = {
  id: "nightgown-blair",
  garment: "nightgown",
  requiredMeasurements: [
    "neckGirth",
    "bust",
    "waist",
    "backLength",
    "backWidth",
    "shoulderLength",
    "armholeDepth",
  ],
  requiredSpec: ["easeProfile", "seamAllowanceMm", "lengthMm"],
  source: { book: "Blair 1897", chapter: "Night Gown", page: 37 },
  build(measurements, spec, options) {
    return buildBlairNightgown(measurements, spec, options);
  },
};
