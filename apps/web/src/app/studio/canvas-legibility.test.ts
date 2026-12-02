import { describe, expect, it } from "vitest";
import {
  DIMENSION_LEVEL_LABELS,
  LABEL_PX,
  MIN_GRID_SPACING_PX,
  STROKE_PX,
  dimensionCountAtLevel,
  dimensionVisibleAtLevel,
  fontSizeMm,
  gridStepMm,
  rulerLabelStepMm,
} from "./canvas-legibility";

/**
 * Читаемость чертежа на телефоне.
 *
 * Проверяем то, из-за чего чертёж не читался: сетка не должна сливаться в
 * фон, толщины не должны зависеть от масштаба, а размерных подписей на деталь
 * не должно быть десятки сразу.
 */

describe("шаг сетки", () => {
  it("на мелком масштабе делает сетку реже", () => {
    // При масштабе 0.2 шаг 10 мм даёт 2 экранных пикселя — это шум.
    expect(gridStepMm(0.2)).toBe(50);
    expect(gridStepMm(1)).toBe(10);
    expect(gridStepMm(3)).toBe(10);
  });

  it("не оставляет линии ближе, чем можно разглядеть", () => {
    for (const scale of [0.15, 0.2, 0.24, 0.5, 1, 2, 3, 8]) {
      expect(gridStepMm(scale) * scale).toBeGreaterThanOrEqual(MIN_GRID_SPACING_PX);
    }
  });

  it("при очень мелком масштабе не переходит на самый мелкий шаг", () => {
    expect(gridStepMm(0.05)).toBe(100);
  });
});

describe("подписи линейки", () => {
  it("подписывает линейку реже, чем идёт сетка", () => {
    // При масштабе 0.2 подпись через 50 мм дала бы 10 пикселей — числа слиплись бы.
    expect(rulerLabelStepMm(0.2)).toBe(200);
    expect(rulerLabelStepMm(1)).toBe(50);
  });

  it("не налезает подписями друг на друга", () => {
    for (const scale of [0.15, 0.2, 0.24, 1, 3]) {
      expect(rulerLabelStepMm(scale) * scale).toBeGreaterThanOrEqual(24);
    }
  });
});

describe("экранные толщины", () => {
  it("заданы в пикселях и не зависят от масштаба", () => {
    // Толщина линии не должна меняться при приближении: иначе на телефоне
    // контур детали исчезает, а на большом экране становится жирной полосой.
    expect(STROKE_PX.outline).toBeGreaterThan(STROKE_PX.allowance);
    expect(STROKE_PX.outline).toBeGreaterThan(STROKE_PX.grid);
    expect(STROKE_PX.grid).toBeGreaterThan(0);
  });

  it("подпись детали крупнее размерного числа", () => {
    expect(LABEL_PX.piece).toBeGreaterThan(LABEL_PX.dimension);
  });

  it("переводит экранный размер шрифта в единицы чертежа", () => {
    // На экране шрифт должен оставаться 12 пикселей при любом масштабе.
    expect(fontSizeMm(12, 1)).toBe(12);
    expect(fontSizeMm(12, 0.24)).toBeCloseTo(50);
    expect(fontSizeMm(12, 0.24) * 0.24).toBeCloseTo(12);
  });
});

describe("уровни размерных подписей", () => {
  it("по умолчанию показывает только габариты", () => {
    expect(dimensionVisibleAtLevel("bounds", "width")).toBe(true);
    expect(dimensionVisibleAtLevel("bounds", "height")).toBe(true);
    expect(dimensionVisibleAtLevel("bounds", "edge")).toBe(false);
    expect(dimensionVisibleAtLevel("bounds", "radius")).toBe(false);
    expect(dimensionVisibleAtLevel("bounds", "angle")).toBe(false);
  });

  it("на уровне рёбер добавляет рёбра и радиусы, но не углы", () => {
    expect(dimensionVisibleAtLevel("edges", "edge")).toBe(true);
    expect(dimensionVisibleAtLevel("edges", "radius")).toBe(true);
    expect(dimensionVisibleAtLevel("edges", "angle")).toBe(false);
  });

  it("на полном уровне показывает всё", () => {
    expect(dimensionVisibleAtLevel("all", "angle")).toBe(true);
    expect(dimensionVisibleAtLevel("all", "edge")).toBe(true);
  });

  it("считает, сколько подписей будет на детали", () => {
    const counts = { edge: 6, radius: 2, angle: 4 };
    expect(dimensionCountAtLevel("bounds", counts)).toBe(2);
    expect(dimensionCountAtLevel("edges", counts)).toBe(10);
    expect(dimensionCountAtLevel("all", counts)).toBe(14);
  });

  it("подписи уровней понятны человеку", () => {
    expect(Object.keys(DIMENSION_LEVEL_LABELS)).toEqual(["bounds", "edges", "all"]);
  });
});
