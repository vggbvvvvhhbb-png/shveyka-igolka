import { describe, expect, it } from "vitest";
import type { PatternPiece, Segment } from "@shveyka/core/pattern/contracts";
import { arcSweep, pathBBox, pathIsClosed, segmentLength } from "./path";
import { mirrorPiece, mirrorSegment } from "./mirror";

/**
 * Деталь-трапеция с долевой, вытачкой и линией сгиба.
 *
 * Сгиб проходит по левому краю — после отражения он окажется справа: это и
 * отличает зеркальную деталь от просто перевёрнутой картинки.
 */
const piece: PatternPiece = {
  id: "front",
  name: "Перед",
  outline: [
    { kind: "line", a: { x: 0, y: 0 }, b: { x: 200, y: 0 }, name: "waist" },
    { kind: "line", a: { x: 200, y: 0 }, b: { x: 150, y: 400 }, name: "side" },
    { kind: "line", a: { x: 150, y: 400 }, b: { x: 50, y: 400 }, name: "hem" },
    { kind: "line", a: { x: 50, y: 400 }, b: { x: 0, y: 0 }, name: "side" },
  ],
  seamAllowance: { mm: 10 },
  grain: { from: { x: 60, y: 10 }, to: { x: 60, y: 390 } },
  notches: [{ edge: "side", t: 0.5, pair: "side" }],
  darts: [
    {
      apex: { x: 100, y: 200 },
      legs: [
        { x: 100, y: 180 },
        { x: 120, y: 200 },
      ],
      widthMm: 20,
    },
  ],
  foldLine: { from: { x: 0, y: 0 }, to: { x: 0, y: 400 } },
  cutCount: 1,
  onFold: false,
  pieceNumber: 1,
  recipeRef: null,
};

describe("отражение детали", () => {
  it("не меняет габариты: раскладка остаётся прежней", () => {
    const mirrored = mirrorPiece(piece);
    const before = pathBBox(piece.outline);
    const after = pathBBox(mirrored.outline);
    expect(after.minX).toBeCloseTo(before.minX, 6);
    expect(after.maxX).toBeCloseTo(before.maxX, 6);
    expect(after.minY).toBeCloseTo(before.minY, 6);
    expect(after.maxY).toBeCloseTo(before.maxY, 6);
  });

  it("сохраняет длины рёбер", () => {
    const mirrored = mirrorPiece(piece);
    for (let i = 0; i < piece.outline.length; i += 1) {
      expect(segmentLength(mirrored.outline[i])).toBeCloseTo(segmentLength(piece.outline[i]), 6);
    }
  });

  it("контур остаётся замкнутым", () => {
    expect(pathIsClosed(mirrorPiece(piece).outline)).toBe(true);
  });

  it("долевая отражается, а её длина не меняется", () => {
    const mirrored = mirrorPiece(piece);
    expect(mirrored.grain.from.x).toBeCloseTo(140, 6);
    expect(mirrored.grain.from.y).toBeCloseTo(10, 6);
    const before = Math.hypot(
      piece.grain.to.x - piece.grain.from.x,
      piece.grain.to.y - piece.grain.from.y
    );
    const after = Math.hypot(
      mirrored.grain.to.x - mirrored.grain.from.x,
      mirrored.grain.to.y - mirrored.grain.from.y
    );
    expect(after).toBeCloseTo(before, 6);
  });

  it("линия сгиба переезжает на другую сторону", () => {
    const mirrored = mirrorPiece(piece);
    expect(mirrored.foldLine?.from.x).toBeCloseTo(200, 6);
    expect(mirrored.foldLine?.to.x).toBeCloseTo(200, 6);
  });

  it("вытачка отражается вместе с деталью", () => {
    const mirrored = mirrorPiece(piece);
    expect(mirrored.darts[0].apex.x).toBeCloseTo(100, 6);
    expect(mirrored.darts[0].legs[1].x).toBeCloseTo(80, 6);
  });

  it("надсечки остаются на своих рёбрах", () => {
    const mirrored = mirrorPiece(piece);
    expect(mirrored.notches).toEqual(piece.notches);
  });

  it("двойное отражение возвращает исходную деталь", () => {
    const once = mirrorPiece(piece);
    const twice = mirrorPiece(once);
    expect(twice.outline).toEqual(piece.outline);
    expect(twice.grain).toEqual(piece.grain);
    expect(twice.foldLine).toEqual(piece.foldLine);
  });
});

describe("отражение дуги", () => {
  const arc: Extract<Segment, { kind: "arc" }> = {
    kind: "arc",
    center: { x: 0, y: 0 },
    r: 100,
    from: 0,
    to: Math.PI / 2,
    name: "hem",
  };

  it("длина дуги сохраняется", () => {
    const mirrored = mirrorSegment(arc, 0);
    expect(segmentLength(mirrored)).toBeCloseTo(segmentLength(arc), 6);
  });

  it("обход дуги переворачивается", () => {
    const mirrored = mirrorSegment(arc, 0);
    if (mirrored.kind !== "arc") throw new Error("Ожидалась дуга");
    expect(arcSweep(mirrored)).toBeCloseTo(-arcSweep(arc), 6);
  });

  it("центр отражается по оси", () => {
    const mirrored = mirrorSegment(arc, 200);
    if (mirrored.kind !== "arc") throw new Error("Ожидалась дуга");
    expect(mirrored.center.x).toBeCloseTo(400, 6);
    expect(mirrored.center.y).toBeCloseTo(0, 6);
  });
});
