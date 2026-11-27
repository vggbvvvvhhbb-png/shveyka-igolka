import { describe, expect, it } from "vitest";
import type { DesignSpec } from "@shveyka/core/pattern/contracts";
import { arcSegment, lineSegment, pathArea, pathLength, type Segment } from "./path";
import { offsetPath } from "./offset";
import { buildCircleSkirt } from "../recipes/circle-skirt";

/** Квадрат со стороной size. */
function square(size: number): Segment[] {
  return [
    lineSegment({ x: 0, y: 0 }, { x: size, y: 0 }),
    lineSegment({ x: size, y: 0 }, { x: size, y: size }),
    lineSegment({ x: size, y: size }, { x: 0, y: size }),
    lineSegment({ x: 0, y: size }, { x: 0, y: 0 }),
  ];
}

/** Круг из дуг. */
function circle(radius: number): Segment[] {
  const steps = 8;
  const segments: Segment[] = [];
  for (let i = 0; i < steps; i += 1) {
    const from = (i / steps) * Math.PI * 2;
    const to = ((i + 1) / steps) * Math.PI * 2;
    segments.push(arcSegment({ x: 0, y: 0 }, radius, from, to));
  }
  return segments;
}

describe("offset: припуск наружу", () => {
  it("у квадрата периметр растёт ровно на восемь припусков", () => {
    const before = pathLength(square(100));
    const after = pathLength(offsetPath(square(100), 10));
    expect(after - before).toBeCloseTo(80, 6);
  });

  it("у круга периметр растёт примерно на 2π·d", () => {
    const d = 10;
    const before = pathLength(circle(100));
    const after = pathLength(offsetPath(circle(100), d));
    expect(after - before).toBeCloseTo(2 * Math.PI * d, 0);
  });

  it("смещённый круг остаётся простым, без самопересечений", () => {
    const offset = offsetPath(circle(100), 10);
    const area = pathArea(offset);
    expect(area).toBeGreaterThan(0);
    // Площадь круга радиуса 110: π·110².
    expect(area).toBeCloseTo(Math.PI * 110 * 110, -2);
  });

  it("у квадрата после смещения остаётся площадь большего квадрата", () => {
    const offset = offsetPath(square(100), 10);
    expect(pathArea(offset)).toBeCloseTo(120 * 120, 6);
  });
});

describe("offset на детали юбки", () => {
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

  it("припуск на талии уходит внутрь круга, а на низу — наружу", () => {
    const pieces = buildCircleSkirt("circle", { waist: 700 }, spec, {
      modernEase: { waistMm: 40 },
      seamAllowanceMm: 10,
    });
    const outline = pieces[0].outline;
    const waist = outline.find((segment) => segment.name === "waist");
    const hem = outline.find((segment) => segment.name === "hem");
    const allowance = offsetPath(outline, 10);

    const allowanceWaist = allowance.find((segment) => segment.name === "waist");
    const allowanceHem = allowance.find((segment) => segment.name === "hem");

    expect(waist?.kind).toBe("arc");
    expect(hem?.kind).toBe("arc");
    if (waist?.kind === "arc" && allowanceWaist?.kind === "arc") {
      expect(allowanceWaist.r).toBeCloseTo(waist.r - 10, 6);
    }
    if (hem?.kind === "arc" && allowanceHem?.kind === "arc") {
      expect(allowanceHem.r).toBeCloseTo(hem.r + 10, 6);
    }
  });

  it("припуск не ломает замкнутость контура", () => {
    const pieces = buildCircleSkirt("circle", { waist: 700 }, spec, {
      modernEase: { waistMm: 40 },
      seamAllowanceMm: 10,
    });
    const allowance = offsetPath(pieces[0].outline, 10);
    const first = allowance[0];
    const last = allowance[allowance.length - 1];
    if (first.kind === "line" && last.kind === "line") {
      const gap = Math.hypot(last.b.x - first.a.x, last.b.y - first.a.y);
      expect(gap).toBeLessThan(0.02);
    }
  });
});
