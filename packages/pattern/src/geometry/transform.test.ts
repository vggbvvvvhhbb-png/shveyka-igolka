import { describe, expect, it } from "vitest";
import type { PatternPiece, Point } from "@shveyka/core/pattern/contracts";
import { pathArea, pathIsClosed, pathLength } from "./path";
import { slashAndSpread } from "./transform";

/**
 * Тесты кругового клёша — приёма из Pivnick 1949, гл. VI (с. 53–57).
 *
 * Ключевые проверки: контур остаётся замкнутым, талия не меняется, низ
 * раздвигается на заданную ширину, а линии разреза сохраняются в детали.
 */

/** Прямая юбка: талия сверху, низ снизу. */
function skirt(): PatternPiece {
  return {
    id: "skirt",
    name: "Юбка",
    outline: [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: 0, y: -400 }, name: "side" },
      { kind: "line", a: { x: 0, y: -400 }, b: { x: 200, y: -400 }, name: "hem" },
      { kind: "line", a: { x: 200, y: -400 }, b: { x: 200, y: 0 }, name: "side" },
      { kind: "line", a: { x: 200, y: 0 }, b: { x: 0, y: 0 }, name: "waist" },
    ],
    seamAllowance: { mm: 10 },
    grain: { from: { x: 100, y: 0 }, to: { x: 100, y: -400 } },
    notches: [],
    darts: [],
    cutCount: 1,
    onFold: false,
    pieceNumber: 1,
    recipeRef: null,
  };
}

const SLASH: { from: Point; to: Point } = {
  from: { x: 100, y: 0 },
  to: { x: 100, y: -400 },
};

function hemSweep(piece: PatternPiece): number {
  return piece.outline
    .filter((segment) => segment.name?.startsWith("hem"))
    .reduce((sum, segment) => sum + pathLength([segment]), 0);
}

describe("круговой клёш", () => {
  it("раздвигает низ на заданную ширину", () => {
    const piece = skirt();
    const spreadMm = 120;
    const result = slashAndSpread(piece, [SLASH], { spreadMm });

    // Раскрытие у линии реза — хорда при повороте секции: длина реза 400 мм.
    const before = hemSweep(piece);
    const after = hemSweep(result);
    expect(after).toBeGreaterThan(before);
  });

  it("сохраняет талию", () => {
    const piece = skirt();
    const result = slashAndSpread(piece, [SLASH], { spreadMm: 120 });
    const waist = result.outline
      .filter((segment) => segment.name?.startsWith("waist"))
      .reduce((sum, segment) => sum + pathLength([segment]), 0);
    expect(waist).toBeCloseTo(200, 3);
  });

  it("даёт замкнутый контур", () => {
    const result = slashAndSpread(skirt(), [SLASH], { spreadMm: 120 });
    expect(pathIsClosed(result.outline)).toBe(true);
  });

  it("увеличивает площадь детали: клёш добавляет полноту", () => {
    const piece = skirt();
    const result = slashAndSpread(piece, [SLASH], { spreadMm: 120 });
    expect(pathArea(result.outline)).toBeGreaterThan(pathArea(piece.outline));
  });

  it("хранит линии разреза в детали", () => {
    const result = slashAndSpread(skirt(), [SLASH], { spreadMm: 120 });
    expect(result.slashLines).toHaveLength(1);
    expect(result.slashLines?.[0].from.x).toBeCloseTo(100, 3);
    expect(result.slashLines?.[0].to.y).toBeCloseTo(-400, 3);
  });

  it("работает с несколькими линиями разреза", () => {
    const piece = skirt();
    const slashes = [
      { from: { x: 60, y: 0 }, to: { x: 60, y: -400 } },
      { from: { x: 140, y: 0 }, to: { x: 140, y: -400 } },
    ];
    const result = slashAndSpread(piece, slashes, { spreadMm: 100 });
    expect(pathIsClosed(result.outline)).toBe(true);
    expect(result.slashLines).toHaveLength(2);
  });

  it("отказывается делать клёш без линий разреза", () => {
    expect(() => slashAndSpread(skirt(), [], { spreadMm: 100 })).toThrow(/линия разреза/i);
  });

  it("отказывается делать клёш детали без названных талии и низа", () => {
    const piece = skirt();
    const nameless: PatternPiece = {
      ...piece,
      outline: piece.outline.map((segment) => ({ ...segment, name: undefined })),
    };
    expect(() => slashAndSpread(nameless, [SLASH], { spreadMm: 100 })).toThrow(/waist/i);
  });

  it("отказывается раздвигать секции слишком сильно", () => {
    expect(() => slashAndSpread(skirt(), [SLASH], { spreadMm: 5000 })).toThrow(/слишком больш/i);
  });
});
