import type { Recipe } from "@shveyka/core/pattern/contracts";
import { baseJacketRecipe, baseNightgownRecipe, baseTrousersRecipe } from "../base/garments";
import { bodiceSloperRecipe } from "./bodice-sloper";
import { circleSkirtRecipe } from "./circle-skirt";
import { adultDrawersRecipe, childDrawersRecipe } from "./drawers-blair";
import { blairJacketRecipe } from "./blair-jacket";
import { blairNightgownRecipe } from "./blair-nightgown";
import { blairWaistRecipe } from "./blair-waist";
import { goredSkirtRecipe } from "./gored-skirt";
import { slipRecipe } from "./slip-ics";
import { trousersPivnickRecipe } from "./trousers-pivnick";

/**
 * Каталог рецептов.
 *
 * Рецепт — это исполняемая функция построения, а не текстовое описание.
 * Каждое изделие появляется здесь вместе с построением: обещать выкройку
 * без построения продукт не может.
 */

export { circleSkirtRecipe, buildCircleSkirt } from "./circle-skirt";
export type { CircleSkirtKind } from "./circle-skirt";
export {
  bodiceSloperRecipe,
  buildBodiceSloper,
  sloperMeasures,
  checkSloper,
  sloperIssues,
  SloperMeasuresError,
  SLOPER_SEAM_TOLERANCE_MM,
} from "./bodice-sloper";
export type { SloperMeasures, SloperCheck, FrontMeasures, BackMeasures } from "./bodice-sloper";
export {
  adultDrawersRecipe,
  childDrawersRecipe,
  buildAdultDrawers,
  buildChildDrawers,
} from "./drawers-blair";
export { DRAWERS_ALLOWANCE } from "./drawers-blair";
export {
  blairWaistRecipe,
  buildTorsoPieces,
  splitWaist,
  torsoMeasuresFrom,
  BLAIR_WAIST_ALLOWANCE,
} from "./blair-waist";
export type { TorsoMeasures, TorsoDraftOptions } from "./blair-waist";
export { blairJacketRecipe, buildBlairJacket } from "./blair-jacket";
export {
  blairNightgownRecipe,
  buildBlairNightgown,
  BLAIR_NIGHTGOWN_ALLOWANCE,
} from "./blair-nightgown";
export {
  goredSkirtRecipe,
  buildGoredSkirt,
  goredCircumferences,
  goreCount,
  GORED_SKIRT_ALLOWANCE,
  GORED_SKIRT_EASE,
  BOOK_HIP_DEPTH_MM,
  MINIMUM_SWEEP_MM,
} from "./gored-skirt";
export type { GoredCircumferences, GoredSilhouette } from "./gored-skirt";
export {
  slipRecipe,
  buildIcsSlip,
  slipDimensions,
  slipFabricRequirement,
  SLIP_EASE,
  SLIP_SEAM_ALLOWANCE_MM,
  SLIP_TOP_CASING_MM,
  SLIP_HEM_DEPTH_MM,
  SLIP_HEM_MIN_MM,
  SLIP_HEM_MAX_MM,
  SLIP_DART_FULLNESS_MM,
  SLIP_DART_DEPTH_MM,
  SLIP_DART_SLANT_MM,
  SLIP_UNDERARM_PLUS_MM,
  SLIP_MAX_HIP_MM,
} from "./slip-ics";
export type { SlipDimensions } from "./slip-ics";
export {
  trousersPivnickRecipe,
  buildTrousers,
  trousersMeasures,
  draftTrouserFront,
  draftTrouserBack,
  trouserFrontOutline,
  trouserBackOutline,
  trouserFrontCrotchLength,
  trouserBackCrotchLength,
  trouserFrontInseamLength,
  trouserBackInseamLength,
  trouserBackWaistLength,
  TROUSERS_ALLOWANCE,
  TROUSERS_EASE,
  TROUSERS_BAND_WIDTH_MM,
  TROUSERS_PLEAT_MM,
  TROUSERS_FLY_GUARD_MM,
  TROUSERS_POCKET_WELT_MM,
  TROUSERS_POCKET_WELT_HEIGHT_MM,
  TROUSERS_BAND_INTERFACING_MM,
  TROUSERS_MATERIAL_LABELS,
} from "./trousers-pivnick";
export type { TrousersMeasures, TrouserFrontDraft, TrouserBackDraft } from "./trousers-pivnick";

/**
 * Все рецепты по ключу изделия.
 *
 * Жакет, ночная рубашка и брюки строит **новая база**: closed-form чертежи
 * от мерок, без дюймов и книжных долей. Книжные рецепты (Blair, Pivnick)
 * остаются в проекте как «методика и история» и как эталон для сравнения —
 * их видно под именами `jacket-blair`, `nightgown-blair`, `trousers-pivnick`.
 */
export const RECIPES: Record<string, Recipe> = {
  "bodice-sloper": bodiceSloperRecipe(),
  "circle-skirt": circleSkirtRecipe("circle", "circle-skirt"),
  "half-circle-skirt": circleSkirtRecipe("half-circle", "half-circle-skirt"),
  "quarter-circle-skirt": circleSkirtRecipe("quarter-circle", "quarter-circle-skirt"),
  "gored-skirt": goredSkirtRecipe(),
  "drawers-child": childDrawersRecipe(),
  "drawers-adult": adultDrawersRecipe(),
  waist: blairWaistRecipe,
  jacket: baseJacketRecipe,
  nightgown: baseNightgownRecipe,
  slip: slipRecipe,
  trousers: baseTrousersRecipe,
  // Книжные крои — для сравнения и для «методики», не для выдачи.
  "jacket-blair": blairJacketRecipe,
  "nightgown-blair": blairNightgownRecipe,
  "trousers-pivnick": trousersPivnickRecipe,
};

/**
 * Рецепт по изделию.
 *
 * Если рецепта нет — значит изделие ещё не доведено до качества. Это честный
 * отказ: лучше сказать «нет рецепта», чем построить кое-что.
 */
export function recipeFor(garment: string): Recipe {
  const recipe = RECIPES[garment];
  if (!recipe) {
    throw new Error(`Для изделия «${garment}» в каталоге нет рецепта построения.`);
  }
  return recipe;
}

/** Есть ли рецепт для изделия. */
export function hasRecipe(garment: string): boolean {
  return Boolean(RECIPES[garment]);
}
