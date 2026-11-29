import { describe, expect, it } from "vitest";
import type { DesignSpec } from "@shveyka/core/pattern/contracts";
import { buildPatternSet, MissingMeasurementsError } from "./build";
import { TILE_MM, tileFrames, tileGrid } from "./print/tiles";

const spec: DesignSpec = {
  garment: "circle-skirt",
  silhouette: "circle",
  waistFinish: "band",
  dartPlacement: "none",
  sleeve: "none",
  collar: "none",
  closure: "none",
  lengthMm: 600,
  easeProfile: "classic",
  seamAllowanceMm: 10,
};

describe("buildPatternSet", () => {
  it("строит выкройку и проверяет её", () => {
    const pattern = buildPatternSet({
      spec,
      measurements: { waist: 700, hip: 980 },
    });
    expect(pattern.pieces.length).toBeGreaterThan(0);
    expect(pattern.qc.passed).toBe(true);
    expect(pattern.version).toBe(1);
  });

  it("без нужной мерки выдаёт понятную ошибку, а не падает", () => {
    expect(() => buildPatternSet({ spec, measurements: { hip: 980 } })).toThrow(
      MissingMeasurementsError
    );
  });

  it("одни и те же данные дают одну и ту же выкройку", () => {
    const first = buildPatternSet({ spec, measurements: { waist: 700 } });
    const second = buildPatternSet({ spec, measurements: { waist: 700 } });
    expect(JSON.stringify(first.pieces)).toBe(JSON.stringify(second.pieces));
  });

  it("прибавка меняет построение", () => {
    const tight = buildPatternSet({
      spec: { ...spec, easeProfile: "fitted" },
      measurements: { waist: 700 },
    });
    const loose = buildPatternSet({
      spec: { ...spec, easeProfile: "loose" },
      measurements: { waist: 700 },
    });
    expect(JSON.stringify(tight.pieces)).not.toBe(JSON.stringify(loose.pieces));
  });
});

describe("шаг сетки печати", () => {
  it("шаг сетки равен размеру листа: нахлёста нет", () => {
    const grid = tileGrid(500, 600);
    const frames = tileFrames(grid);
    // Соседние листы примыкают ровно: правый край одного — левый край
    // следующего. Щели и второго слоя бумаги на стыке не бывает.
    expect(frames[0].box.x1).toBe(frames[1].box.x0);
    expect(TILE_MM.w).toBe(190);
    expect(TILE_MM.h).toBe(275);
  });
});
