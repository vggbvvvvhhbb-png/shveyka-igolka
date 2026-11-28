import { describe, expect, it } from "vitest";
import type { DesignSpec, PatternPiece } from "@shveyka/core/pattern/contracts";
import { pathBBox } from "../geometry/path";
import { buildCircleSkirt, CIRCLE_SKIRT_EASE } from "../recipes/circle-skirt";
import { nestPieces } from "./nesting";

/**
 * Прямоугольная деталь: долевая идёт вдоль X, значит длина по долевой —
 * ширина прямоугольника, а поперёк долевой — высота.
 */
function rectangle(
  grainLenMm: number,
  crossLenMm: number,
  options: { id?: string; cutCount?: number; onFold?: boolean; seamAllowanceMm?: number } = {}
): PatternPiece {
  const seamAllowanceMm = options.seamAllowanceMm ?? 0;
  const onFold = options.onFold ?? false;
  return {
    id: options.id ?? "piece",
    name: options.id ?? "Деталь",
    outline: [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: grainLenMm, y: 0 }, name: "a" },
      { kind: "line", a: { x: grainLenMm, y: 0 }, b: { x: grainLenMm, y: crossLenMm }, name: "b" },
      {
        kind: "line",
        a: { x: grainLenMm, y: crossLenMm },
        b: { x: 0, y: crossLenMm },
        name: "c",
      },
      { kind: "line", a: { x: 0, y: crossLenMm }, b: { x: 0, y: 0 }, name: "d" },
    ],
    seamAllowance: { mm: seamAllowanceMm },
    grain: { from: { x: 0, y: 0 }, to: { x: grainLenMm, y: 0 } },
    notches: [],
    darts: [],
    // Деталь по сгибу лежит от линии сгиба в одну сторону.
    foldLine: onFold ? { from: { x: 0, y: 0 }, to: { x: grainLenMm, y: 0 } } : undefined,
    cutCount: options.cutCount ?? 1,
    onFold,
    pieceNumber: 1,
    recipeRef: null,
  };
}

describe("раскладка на полотне", () => {
  it("деталь ложится по долевой: длина вдоль рулона, ширина поперёк", () => {
    const result = nestPieces([rectangle(300, 200)], { fabricWidthMm: 1000 });
    expect(result.placements).toHaveLength(1);
    const placement = result.placements[0];
    expect(placement.heightMm).toBeCloseTo(300, 6);
    expect(placement.widthMm).toBeCloseTo(200, 6);
    expect(placement.crosswise).toBe(false);
  });

  it("деталь, шире полотна по долевой, не раскладывается молча", () => {
    const result = nestPieces([rectangle(300, 1200)], { fabricWidthMm: 1000 });
    expect(result.placements).toHaveLength(0);
    expect(result.unfit).toHaveLength(1);
    expect(result.unfit[0].requiredWidthMm).toBeCloseTo(1200, 6);
    expect(result.notes.join(" ")).toContain("не помещается");
  });

  it("поперечный крой разрешён только по явному согласию", () => {
    const pieces = [rectangle(300, 1200)];
    const allowed = nestPieces(pieces, { fabricWidthMm: 1000, allowCrosswise: true });
    expect(allowed.placements).toHaveLength(1);
    expect(allowed.placements[0].crosswise).toBe(true);
    // Поперёк долевой: длина детали уходит поперёк рулона.
    expect(allowed.placements[0].widthMm).toBeCloseTo(300, 6);
    expect(allowed.placements[0].heightMm).toBeCloseTo(1200, 6);
    expect(allowed.notes.join(" ")).toContain("поперёк нити основы");
  });

  it("копии детали «резать 2» занимают отдельные места", () => {
    const result = nestPieces([rectangle(300, 200, { cutCount: 2 })], {
      fabricWidthMm: 1000,
      gapMm: 10,
    });
    expect(result.placements).toHaveLength(2);
    expect(result.placements[0].instance).toBe(1);
    expect(result.placements[1].instance).toBe(2);
    expect(result.placements[1].x).toBeGreaterThan(result.placements[0].x);
  });

  it("детали не выходят за ширину полотна и не налезают друг на друга", () => {
    const result = nestPieces(
      [rectangle(400, 300, { id: "a" }), rectangle(500, 250, { id: "b" })],
      { fabricWidthMm: 700, gapMm: 15 }
    );
    for (const placement of result.placements) {
      expect(placement.x).toBeGreaterThanOrEqual(0);
      expect(placement.x + placement.widthMm).toBeLessThanOrEqual(700 + 1e-6);
    }
    const [first, second] = result.placements;
    const separated =
      first.x + first.widthMm + 15 <= second.x ||
      second.x + second.widthMm + 15 <= first.x ||
      first.y + first.heightMm + 15 <= second.y ||
      second.y + second.heightMm + 15 <= first.y;
    expect(separated).toBe(true);
  });

  it("припуск на швы входит в занимаемое место", () => {
    const без = nestPieces([rectangle(300, 200, { seamAllowanceMm: 0 })], {
      fabricWidthMm: 1000,
    });
    const с = nestPieces([rectangle(300, 200, { seamAllowanceMm: 10 })], {
      fabricWidthMm: 1000,
    });
    expect(с.placements[0].widthMm).toBeGreaterThan(без.placements[0].widthMm);
    expect(с.placements[0].heightMm).toBeGreaterThan(без.placements[0].heightMm);
  });

  it("метраж округляется вверх до 10 см", () => {
    const result = nestPieces([rectangle(1234, 200)], { fabricWidthMm: 1000 });
    expect(result.usedLengthMm).toBeCloseTo(1234, 6);
    expect(result.meters).toBeCloseTo(1.3, 6);
  });

  it("деталь по сгибу центрируется на сгибе полотна", () => {
    const result = nestPieces([rectangle(300, 200, { onFold: true })], {
      fabricWidthMm: 1000,
      gapMm: 10,
    });
    const placement = result.placements[0];
    expect(placement.onFold).toBe(true);
    // Глубина от сгиба 200 мм: полотно занимается вдвое — от 300 до 700 мм.
    expect(placement.widthMm).toBeCloseTo(400, 6);
    expect(placement.x).toBeCloseTo(300, 6);
    expect(result.notes.join(" ")).toContain("кроится по сгибу");
  });

  it("деталь по сгибу не помещается, если полотно уже вдвое", () => {
    const result = nestPieces([rectangle(300, 200, { onFold: true })], {
      fabricWidthMm: 300,
    });
    expect(result.placements).toHaveLength(0);
    expect(result.unfit[0].requiredWidthMm).toBeCloseTo(400, 6);
  });

  it("контур детали попадает на полотно в заявленные границы", () => {
    const result = nestPieces([rectangle(300, 200)], { fabricWidthMm: 1000 });
    const bbox = pathBBox(result.placements[0].outline);
    expect(bbox.minX).toBeCloseTo(0, 6);
    expect(bbox.minY).toBeCloseTo(0, 6);
    expect(bbox.width).toBeCloseTo(200, 6);
    expect(bbox.height).toBeCloseTo(300, 6);
  });

  it("отходы считаются от площади деталей и занятого полотна", () => {
    const result = nestPieces([rectangle(300, 200)], { fabricWidthMm: 1000 });
    expect(result.netAreaM2).toBeCloseTo(0.06, 6);
    expect(result.usedAreaM2).toBeCloseTo(0.3, 6);
    expect(result.utilization).toBeCloseTo(0.2, 6);
    expect(result.wastePercent).toBe(80);
  });

  it("юбка-солнце на 140 см не помещается: полотно нужно вдвое шире радиуса", () => {
    const pieces = circleSkirtPieces();
    const result = nestPieces(pieces, { fabricWidthMm: 1400, gapMm: 20 });
    const body = result.unfit.find((item) => item.pieceId.includes("body"));
    expect(body).toBeDefined();
    expect(body!.requiredWidthMm).toBeGreaterThan(1400);
    expect(result.notes.join(" ")).toContain("не помещается");
  });

  it("на широком полотне юбка-солнце раскладывается и даёт разумный метраж", () => {
    const pieces = circleSkirtPieces();
    const result = nestPieces(pieces, { fabricWidthMm: 1800, gapMm: 20 });
    expect(result.unfit).toHaveLength(0);
    expect(result.placements.length).toBeGreaterThanOrEqual(2);
    expect(result.meters).toBeGreaterThan(1);
    expect(result.meters).toBeLessThan(3);
  });
});

/** Юбка-солнце по книге: четверть круга с прибавкой на талии. */
function circleSkirtPieces(): PatternPiece[] {
  const spec: DesignSpec = {
    garment: "circle-skirt",
    silhouette: "circle",
    waistFinish: "none",
    dartPlacement: "none",
    sleeve: "none",
    collar: "none",
    closure: "none",
    lengthMm: 600,
    easeProfile: "classic",
    seamAllowanceMm: 10,
  };
  return buildCircleSkirt("circle", { waist: 700 }, spec, {
    modernEase: { waistMm: CIRCLE_SKIRT_EASE.classic.waistMm },
    seamAllowanceMm: 10,
  });
}
