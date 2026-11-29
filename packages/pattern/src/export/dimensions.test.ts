import { describe, expect, it } from "vitest";
import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import { cornerAngleDimensions, pieceDimensions } from "./dimensions";

/** Простая деталь из отрезков — для проверки подписей. */
function pieceOf(outline: PatternPiece["outline"]): PatternPiece {
  return {
    id: "test",
    name: "Тест",
    outline,
    seamAllowance: { mm: 0 },
    grain: { from: { x: 0, y: 0 }, to: { x: 0, y: 1 } },
    notches: [],
    darts: [],
    cutCount: 1,
    onFold: false,
    pieceNumber: 1,
    recipeRef: null,
  };
}

/** Прямоугольник 100×60, обход против часовой стрелки. */
const rectangle = pieceOf([
  { kind: "line", a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, name: "низ" },
  { kind: "line", a: { x: 100, y: 0 }, b: { x: 100, y: 60 }, name: "бок" },
  { kind: "line", a: { x: 100, y: 60 }, b: { x: 0, y: 60 }, name: "верх" },
  { kind: "line", a: { x: 0, y: 60 }, b: { x: 0, y: 0 }, name: "сгиб" },
]);

/** Прямоугольный треугольник с катетами 100 и 60. */
const triangle = pieceOf([
  { kind: "line", a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, name: "низ" },
  { kind: "line", a: { x: 100, y: 0 }, b: { x: 0, y: 60 }, name: "гипотенуза" },
  { kind: "line", a: { x: 0, y: 60 }, b: { x: 0, y: 0 }, name: "сгиб" },
]);

describe("размерные подписи", () => {
  it("подписывает углы вершин в градусах", () => {
    const angles = cornerAngleDimensions(rectangle);
    expect(angles).toHaveLength(4);
    for (const angle of angles) {
      expect(angle.kind).toBe("angle");
      expect(angle.text).toBe("90°");
      expect(angle.degrees).toBe(90);
    }
  });

  it("угол считается между рёбрами, а не дополнением", () => {
    const angles = cornerAngleDimensions(triangle);
    const values = angles.map((angle) => angle.degrees).sort((a, b) => (a ?? 0) - (b ?? 0));
    expect(values).toHaveLength(3);
    expect(values[0]).toBeCloseTo(30.96, 1);
    expect(values[1]).toBeCloseTo(59.04, 1);
    expect(values[2]).toBeCloseTo(90, 1);
  });

  it("у угловой подписи есть дуга у вершины", () => {
    const angles = cornerAngleDimensions(triangle);
    for (const angle of angles) {
      expect(angle.arc).toBeTruthy();
      expect(angle.arc?.r).toBeGreaterThan(0);
      // Дуга идёт по внутренней стороне угла: развёртка не нулевая.
      expect(Math.abs((angle.arc?.to ?? 0) - (angle.arc?.from ?? 0))).toBeGreaterThan(0);
    }
  });

  it("угол подписан внутри детали, а длина ребра — снаружи", () => {
    const dimensions = pieceDimensions(triangle);
    const angle = dimensions.find((dimension) => dimension.kind === "angle");
    const edge = dimensions.find((dimension) => dimension.kind === "edge");
    expect(angle).toBeTruthy();
    expect(edge).toBeTruthy();
    // Подпись угла стоит ближе к центру детали, чем подпись длины ребра:
    // длины вынесены наружу, углы остались внутри.
    expect(angle?.at.x).toBeGreaterThan(edge?.at.x ?? Infinity);
  });

  it("развёртка дуги подписывается в градусах", () => {
    const withArc = pieceOf([
      { kind: "arc", center: { x: 0, y: 0 }, r: 100, from: 0, to: Math.PI / 2, name: "дуга" },
      { kind: "line", a: { x: 0, y: 100 }, b: { x: 0, y: 0 }, name: "сгиб" },
    ]);
    const dimensions = pieceDimensions(withArc);
    const radius = dimensions.find((dimension) => dimension.kind === "radius");
    expect(radius?.text).toBe("R100 · 90°");
    expect(radius?.degrees).toBe(90);
  });
});
