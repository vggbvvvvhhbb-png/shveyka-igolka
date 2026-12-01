import { describe, expect, it } from "vitest";
import type { DesignSpec } from "@shveyka/core/pattern/contracts";
import { buildHandles, findHandle } from "./handles";

/** Спецификация круглой юбки: длина и посадка. */
function skirtSpec(overrides: Partial<DesignSpec> = {}): DesignSpec {
  return {
    garment: "circle-skirt",
    silhouette: "circle",
    waistFinish: "band",
    dartPlacement: "none",
    sleeve: "none",
    collar: "none",
    closure: "none",
    lengthMm: 600,
    easeProfile: "classic",
    ...overrides,
  } as DesignSpec;
}

const MEASUREMENTS = { waist: 700 };

describe("Ручки выкройки", () => {
  it("круглая юбка объявляет ручку длины", async () => {
    const { buildPatternSet } = await import("@shveyka/pattern");
    const spec = skirtSpec();
    const pattern = buildPatternSet({ spec, measurements: MEASUREMENTS, id: "studio" });
    const handles = buildHandles({ spec, measurements: MEASUREMENTS, pieces: pattern.pieces });

    expect(handles.length).toBeGreaterThan(0);
    const length = handles.find((handle) => handle.specPath === "lengthMm");
    expect(length).toBeDefined();
    expect(length?.label).toBe("Длина юбки");
    expect(length?.pieceId).toBe("circle-body");
  });

  it("ручка лежит на середине низа — на радиусе от центра сектора", async () => {
    const { buildPatternSet } = await import("@shveyka/pattern");
    const spec = skirtSpec();
    const pattern = buildPatternSet({ spec, measurements: MEASUREMENTS, id: "studio" });
    const handles = buildHandles({ spec, measurements: MEASUREMENTS, pieces: pattern.pieces });
    const length = findHandle(handles, "circle-length");
    expect(length).toBeDefined();

    const radius = Math.hypot(length?.point.x ?? 0, length?.point.y ?? 0);
    const waistArc = (700 + 40) / 4; // дуга талии детали, четверть талии
    const waistRadius = waistArc / (Math.PI / 2);
    // Точка на низу: радиус талии плюс длина юбки.
    expect(radius).toBeCloseTo(waistRadius + spec.lengthMm, 6);
  });

  it("изделие без ручек даёт пустой список", async () => {
    const { buildPatternSet } = await import("@shveyka/pattern");
    const spec = skirtSpec({ garment: "drawers-adult" });
    const pattern = buildPatternSet({
      spec,
      measurements: { waist: 700, waistToKnee: 500 },
      id: "studio",
    });
    const handles = buildHandles({
      spec,
      measurements: { waist: 700, waistToKnee: 500 },
      pieces: pattern.pieces,
    });
    expect(handles).toEqual([]);
  });
});
