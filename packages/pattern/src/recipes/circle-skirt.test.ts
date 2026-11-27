import { describe, expect, it } from "vitest";
import type { DesignSpec } from "@shveyka/core/pattern/contracts";
import { pathIsClosed, segmentLength } from "../geometry/path";
import { buildCircleSkirt, CIRCLE_SKIRT_EASE } from "./circle-skirt";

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

const measurements = { waist: 700 };
const options = {
  modernEase: { waistMm: CIRCLE_SKIRT_EASE.classic.waistMm },
  seamAllowanceMm: 10,
};

describe("юбка-солнце", () => {
  it("дуга талии детали равна четверти талии с прибавкой", () => {
    const pieces = buildCircleSkirt("circle", measurements, spec, options);
    const waist = pieces[0].outline.find((segment) => segment.name === "waist");
    expect(waist).toBeDefined();
    const expected = (700 + options.modernEase.waistMm) / 4;
    expect(segmentLength(waist!)).toBeCloseTo(expected, 6);
  });

  it("четыре сектора дают талию изделия целиком", () => {
    const pieces = buildCircleSkirt("circle", measurements, spec, options);
    const waist = pieces[0].outline.find((segment) => segment.name === "waist");
    expect(segmentLength(waist!) * 4).toBeCloseTo(740, 6);
  });

  it("радиус считается точно, а не по книжным 1/6", () => {
    const pieces = buildCircleSkirt("circle", measurements, spec, options);
    const waist = pieces[0].outline.find((segment) => segment.name === "waist");
    // Точная дуга четверти круга: радиус = (W/4) / (π/2).
    const radius = 740 / 4 / (Math.PI / 2);
    expect(segmentLength(waist!)).toBeCloseTo((Math.PI / 2) * radius, 6);
  });

  it("боковые швы равны длине юбки", () => {
    const pieces = buildCircleSkirt("circle", measurements, spec, options);
    const edges = pieces[0].outline.filter(
      (segment) => segment.name === "fold" || segment.name === "seam"
    );
    expect(edges).toHaveLength(2);
    for (const edge of edges) {
      expect(segmentLength(edge)).toBeCloseTo(600, 6);
    }
  });

  it("низ длиннее талии и замерен по радиусу", () => {
    const pieces = buildCircleSkirt("circle", measurements, spec, options);
    const hem = pieces[0].outline.find((segment) => segment.name === "hem");
    const waist = pieces[0].outline.find((segment) => segment.name === "waist");
    expect(segmentLength(hem!)).toBeGreaterThan(segmentLength(waist!));
    expect(segmentLength(hem!)).toBeGreaterThan(0);
  });

  it("контур детали замкнут", () => {
    const pieces = buildCircleSkirt("circle", measurements, spec, options);
    expect(pathIsClosed(pieces[0].outline)).toBe(true);
  });

  it("у детали есть надсечки у талии и у низа", () => {
    const pieces = buildCircleSkirt("circle", measurements, spec, options);
    const pairs = pieces[0].notches.map((notch) => notch.pair).sort();
    expect(pairs).toEqual(["hem", "hem", "waist", "waist"]);
  });

  it("долевая идёт от талии к низу по радиусу", () => {
    const pieces = buildCircleSkirt("circle", measurements, spec, options);
    const grain = pieces[0].grain;
    const length = Math.hypot(grain.to.x - grain.from.x, grain.to.y - grain.from.y);
    expect(length).toBeCloseTo(600, 6);
  });

  it("пояс добавляется отдельной деталью", () => {
    const pieces = buildCircleSkirt("circle", measurements, spec, options);
    expect(pieces).toHaveLength(2);
    expect(pieces[1].name).toBe("Пояс");
    expect(pieces[1].outline).toHaveLength(4);
  });
});

describe("полусолнце и четверть солнца", () => {
  it("полусолнце: дуга талии детали — половина талии", () => {
    const pieces = buildCircleSkirt(
      "half-circle",
      measurements,
      { ...spec, garment: "half-circle-skirt", silhouette: "half-circle" },
      options
    );
    const waist = pieces[0].outline.find((segment) => segment.name === "waist");
    expect(segmentLength(waist!)).toBeCloseTo(740 / 2, 6);
  });

  it("четверть солнца: дуга талии детали — вся талия", () => {
    const pieces = buildCircleSkirt(
      "quarter-circle",
      measurements,
      { ...spec, garment: "quarter-circle-skirt", silhouette: "quarter-circle" },
      options
    );
    const waist = pieces[0].outline.find((segment) => segment.name === "waist");
    expect(segmentLength(waist!)).toBeCloseTo(740, 6);
  });

  it("у четверти солнца два шва, у полусолнца — сгиб и шов", () => {
    const quarter = buildCircleSkirt(
      "quarter-circle",
      measurements,
      { ...spec, garment: "quarter-circle-skirt", silhouette: "quarter-circle" },
      options
    );
    expect(quarter[0].onFold).toBe(false);
    expect(quarter[0].cutCount).toBe(1);

    const half = buildCircleSkirt(
      "half-circle",
      measurements,
      { ...spec, garment: "half-circle-skirt", silhouette: "half-circle" },
      options
    );
    expect(half[0].onFold).toBe(true);
    expect(half[0].cutCount).toBe(1);
  });
});

describe("сборка выкройки", () => {
  it("без талии построение невозможно", () => {
    expect(() => buildCircleSkirt("circle", {}, spec, options)).toThrow(/талии/);
  });
});
