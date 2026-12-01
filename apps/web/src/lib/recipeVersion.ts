import type { Recipe } from "@shveyka/core/pattern/contracts";
import { RECIPES } from "@shveyka/pattern";

/**
 * Версия рецепта, по которой собрана выкройка.
 *
 * Нужна, чтобы по сохранённой выкройке было видно, каким кодом она построена.
 * После правки рецепта старая выкройка не «поехала», а осталась такой, какой
 * была сделана: версия стоит рядом с ней в `patterns.recipe_version`.
 *
 * Не у всех рецептов версия объявлена — у тех, где она ещё не заведена,
 * возвращается `null`. Это честнее, чем выдуманная «1.0.0»: она была бы
 * правдой только для одного изделия.
 */
export function recipeVersionFor(garment: string): string | null {
  const recipe: Recipe | undefined = RECIPES[garment];
  return recipe?.version ?? null;
}
