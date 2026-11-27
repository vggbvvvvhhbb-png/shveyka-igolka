import { describe, expect, it } from "vitest";
import type { DesignSpec } from "@shveyka/core/pattern/contracts";
import { buildPatternSet, MissingMeasurementsError } from "./build";
import { TILE_STEP_MM } from "./export/pdf";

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
  it("страница A4 с нахлёстом 10 мм даёт шаг 180×267 мм", () => {
    expect(TILE_STEP_MM.x).toBe(180);
    expect(TILE_STEP_MM.y).toBe(267);
  });
});
