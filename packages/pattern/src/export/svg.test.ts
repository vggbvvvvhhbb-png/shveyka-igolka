import { describe, expect, it } from "vitest";
import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import { pathIsClosed } from "../geometry/path";
import { buildPieceAllowance, pieceAllowance } from "./svg";

/** Прямоугольная деталь с именованными рёбрами. */
function piece(perEdge?: Record<string, number>, general = 10): PatternPiece {
  return {
    id: "detail",
    name: "Деталь",
    outline: [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, name: "hem" },
      { kind: "line", a: { x: 100, y: 0 }, b: { x: 100, y: 60 }, name: "side" },
      { kind: "line", a: { x: 100, y: 60 }, b: { x: 0, y: 60 }, name: "waist" },
      { kind: "line", a: { x: 0, y: 60 }, b: { x: 0, y: 0 }, name: "side" },
    ],
    seamAllowance: perEdge ? { mm: general, perEdge } : { mm: general },
    grain: { from: { x: 50, y: 0 }, to: { x: 50, y: 60 } },
    notches: [],
    darts: [],
    cutCount: 1,
    onFold: false,
    pieceNumber: 1,
    recipeRef: null,
  };
}

describe("припуск детали", () => {
  it("у рёбер с собственным припуском — свой припуск", () => {
    const allowance = buildPieceAllowance(piece({ hem: 30, waist: 10 }));
    expect(allowance).not.toBeNull();
    const hem = allowance.find((segment) => segment.name === "hem");
    expect(hem?.kind).toBe("line");
    if (hem?.kind === "line") {
      // Низ отодвинут на 30 мм, а не на общие 10.
      expect(hem.a.y).toBeCloseTo(-30, 6);
    }
  });

  it("рёбра без своего припуска получают общий", () => {
    const allowance = buildPieceAllowance(piece({ hem: 30 }));
    const side = allowance.find((segment) => segment.name === "side");
    expect(side?.kind).toBe("line");
    if (side?.kind === "line") {
      expect(side.a.x).toBeCloseTo(110, 6);
    }
  });

  it("без perEdge работает общий припуск", () => {
    const allowance = buildPieceAllowance(piece());
    const hem = allowance.find((segment) => segment.name === "hem");
    expect(hem?.kind).toBe("line");
    if (hem?.kind === "line") {
      expect(hem.a.y).toBeCloseTo(-10, 6);
    }
  });

  it("контур припуска замкнут", () => {
    const allowance = buildPieceAllowance(piece({ hem: 30, side: 12 }));
    expect(pathIsClosed(allowance)).toBe(true);
  });

  it("если припуск построить нельзя, деталь остаётся без припуска", () => {
    // Вогнутая дуга в углу детали: припуск уходит внутрь круга и больше его
    // радиуса — контур схлопывается.
    const broken: PatternPiece = {
      ...piece(),
      outline: [
        { kind: "line", a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, name: "hem" },
        { kind: "line", a: { x: 100, y: 0 }, b: { x: 100, y: 92 }, name: "side" },
        {
          kind: "arc",
          center: { x: 100, y: 100 },
          r: 8,
          from: (3 * Math.PI) / 2,
          to: Math.PI,
          name: "waist",
        },
        { kind: "line", a: { x: 92, y: 100 }, b: { x: 0, y: 100 }, name: "top" },
        { kind: "line", a: { x: 0, y: 100 }, b: { x: 0, y: 0 }, name: "side" },
      ],
      seamAllowance: { mm: 10 },
    };
    expect(pieceAllowance(broken)).toBeNull();
    expect(() => buildPieceAllowance(broken)).toThrow();
  });

  it("у детали без припуска припуска нет", () => {
    expect(pieceAllowance(piece(undefined, 0))).toBeNull();
  });
});
