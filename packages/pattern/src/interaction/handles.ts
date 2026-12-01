import type { EditHandle } from "@shveyka/core/pattern/handles";
import type { DesignSpec, PatternPiece, Recipe } from "@shveyka/core/pattern/contracts";
import { recipeFor } from "../recipes";

/**
 * «Ручки» выкройки: точки, за которые человек тянет мышью.
 *
 * Механика: ручка меняет параметр спецификации, а не геометрию. Движение
 * мыши переводится в новое значение параметра, параметр проверяется схемой,
 * выкройка пересобирается целиком и сохраняется новой версией.
 *
 * Ручки объявляет рецепт: он знает, где на его геометрии лежит длина юбки и
 * где расклешение. Движок одинаков для всех изделий — добавить ручку новому
 * рецепту можно без правок здесь.
 */
export function buildHandles(input: {
  spec: DesignSpec;
  measurements: Record<string, number>;
  pieces: PatternPiece[];
}): EditHandle[] {
  const recipe: Recipe | undefined = recipeFor(input.spec.garment);
  if (!recipe?.handles) return [];
  return recipe.handles(input.measurements, input.spec, input.pieces);
}

/** Ручка по идентификатору. */
export function findHandle(handles: EditHandle[], id: string): EditHandle | undefined {
  return handles.find((handle) => handle.id === id);
}
