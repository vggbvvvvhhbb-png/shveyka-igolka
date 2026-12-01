import { describe, expect, it } from "vitest";
import { RECIPES } from "@shveyka/pattern";
import { recipeVersionFor } from "./recipeVersion";

/**
 * Версия рецепта пишется рядом с выкройкой — по сохранённой записи видно,
 * каким кодом она собрана. Здесь проверяется, что версия достаётся из
 * реестра рецептов и что её отсутствие не превращается в выдумку.
 */
describe("версия рецепта для записи в базу", () => {
  it("возвращает версию рецепта изделия", () => {
    expect(recipeVersionFor("circle-skirt")).toBe(RECIPES["circle-skirt"].version);
    expect(recipeVersionFor("bodice-sloper")).toBe(RECIPES["bodice-sloper"].version);
  });

  it("не выдумывает версию для неизвестного изделия", () => {
    expect(recipeVersionFor("такого-изделия-нет")).toBeNull();
  });

  it("не выдумывает версию для рецепта без версии", () => {
    const безВерсии = Object.entries(RECIPES).find(([, recipe]) => !recipe.version);
    expect(безВерсии).toBeDefined();
    expect(recipeVersionFor(безВерсии?.[0] ?? "")).toBeNull();
  });
});
