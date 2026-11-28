import type { GarmentId, Recipe } from "@shveyka/core/pattern/contracts";
import { circleSkirtRecipe } from "./circle-skirt";
import { adultDrawersRecipe, childDrawersRecipe } from "./drawers-blair";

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
  adultDrawersRecipe,
  childDrawersRecipe,
  buildAdultDrawers,
  buildChildDrawers,
} from "./drawers-blair";
export { DRAWERS_ALLOWANCE } from "./drawers-blair";

/** Все рецепты по ключу изделия. */
export const RECIPES: Record<string, Recipe> = {
  "circle-skirt": circleSkirtRecipe("circle", "circle-skirt"),
  "half-circle-skirt": circleSkirtRecipe("half-circle", "half-circle-skirt"),
  "quarter-circle-skirt": circleSkirtRecipe("quarter-circle", "quarter-circle-skirt"),
  "drawers-child": childDrawersRecipe(),
  "drawers-adult": adultDrawersRecipe(),
};

/**
 * Рецепт по изделию.
 *
 * Если рецепта нет — значит изделие ещё не доведено до качества. Это честный
 * отказ: лучше сказать «нет рецепта», чем построить кое-что.
 */
export function recipeFor(garment: GarmentId): Recipe {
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
