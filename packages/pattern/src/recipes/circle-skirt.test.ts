import { describe, expect, it } from "vitest";
import type { DesignSpec } from "@shveyka/core/pattern/contracts";
import { pathIsClosed, segmentLength } from "../geometry/path";
import { pathSelfIntersects, pathTouchesItself } from "../geometry/offset";
import { buildPieceAllowance } from "../export/svg";
import {
  buildCircleSkirt,
  CIRCLE_SKIRT_ALLOWANCE,
  CIRCLE_SKIRT_EASE,
  WAIST_ALLOWANCE_RADIUS_RATIO,
} from "./circle-skirt";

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
    expect(pairs).toEqual(["hem", "waist"]);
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

/** Реальные мерки: талия 800 мм, длина 600 мм. */
const realMeasurements = { waist: 800 };

/** Радиус дуги талии по точной формуле: (W/4) / (π/2). */
const realRadius = (800 + options.modernEase.waistMm) / 4 / (Math.PI / 2);

describe("геометрия сектора", () => {
  it("дуга талии равна четверти талии с прибавкой", () => {
    const pieces = buildCircleSkirt("circle", realMeasurements, spec, options);
    const waist = pieces[0].outline.find((segment) => segment.name === "waist");
    expect(segmentLength(waist!)).toBeCloseTo(210, 1);
    expect(segmentLength(waist!)).toBeCloseTo(realRadius * (Math.PI / 2), 6);
  });

  it("радиус дуги талии и радиус низа считаются точно", () => {
    const pieces = buildCircleSkirt("circle", realMeasurements, spec, options);
    const waist = pieces[0].outline.find((segment) => segment.name === "waist");
    const hem = pieces[0].outline.find((segment) => segment.name === "hem");
    expect(waist?.kind).toBe("arc");
    expect(hem?.kind).toBe("arc");
    if (waist?.kind === "arc" && hem?.kind === "arc") {
      expect(waist.r).toBeCloseTo(realRadius, 6);
      // Низ отодвинут от центра на длину юбки.
      expect(hem.r).toBeCloseTo(realRadius + spec.lengthMm, 6);
    }
  });

  it("дуга низа равна четверти окружности радиуса Rw + длина", () => {
    const pieces = buildCircleSkirt("circle", realMeasurements, spec, options);
    const hem = pieces[0].outline.find((segment) => segment.name === "hem");
    expect(segmentLength(hem!)).toBeCloseTo((Math.PI / 2) * (realRadius + 600), 6);
  });

  it("число деталей и сгиг верны для всех трёх фасонов", () => {
    const circle = buildCircleSkirt("circle", realMeasurements, spec, options);
    expect(circle[0].onFold).toBe(true);
    expect(circle[0].cutCount).toBe(2);

    const half = buildCircleSkirt(
      "half-circle",
      realMeasurements,
      { ...spec, garment: "half-circle-skirt", silhouette: "half-circle" },
      options
    );
    expect(half[0].onFold).toBe(true);
    expect(half[0].cutCount).toBe(1);

    const quarter = buildCircleSkirt(
      "quarter-circle",
      realMeasurements,
      { ...spec, garment: "quarter-circle-skirt", silhouette: "quarter-circle" },
      options
    );
    expect(quarter[0].onFold).toBe(false);
    expect(quarter[0].cutCount).toBe(1);
  });
});

describe("швы и надсечки круглой юбки", () => {
  it("ребро сгиба швом не считается", () => {
    const pieces = buildCircleSkirt("circle", realMeasurements, spec, options);
    expect(pieces[0].seamEdges).toEqual(["seam"]);
    expect(pieces[0].seamEdges).not.toContain("fold");
  });

  it("надсечки стоят только на настоящих швах", () => {
    const pieces = buildCircleSkirt("circle", realMeasurements, spec, options);
    for (const notch of pieces[0].notches) {
      expect(pieces[0].seamEdges).toContain(notch.edge);
    }
  });

  it("у четверти солнца два шва и надсечки на обоих", () => {
    const quarter = buildCircleSkirt(
      "quarter-circle",
      realMeasurements,
      { ...spec, garment: "quarter-circle-skirt", silhouette: "quarter-circle" },
      options
    );
    expect(quarter[0].seamEdges).toEqual(["seam-1", "seam-2"]);
    expect(quarter[0].notches).toHaveLength(4);
  });

  it("линия сгиба идёт по ребру сгиба", () => {
    const pieces = buildCircleSkirt("circle", realMeasurements, spec, options);
    const fold = pieces[0].outline.find((segment) => segment.name === "fold");
    expect(fold?.kind).toBe("line");
    expect(pieces[0].foldLine).toBeDefined();
    if (fold?.kind === "line") {
      expect(pieces[0].foldLine!.from.x).toBeCloseTo(fold.a.x, 6);
      expect(pieces[0].foldLine!.to.x).toBeCloseTo(fold.b.x, 6);
    }
  });
});

describe("припуск круглой юбки", () => {
  it("по талии свой припуск, по низу — 30 мм, по сгибу — ни одного", () => {
    const pieces = buildCircleSkirt("circle", realMeasurements, spec, options);
    const allowance = buildPieceAllowance(pieces[0]);
    const waist = allowance.find((segment) => segment.name === "waist");
    const hem = allowance.find((segment) => segment.name === "hem");
    const fold = allowance.find((segment) => segment.name === "fold");

    expect(waist?.kind).toBe("arc");
    expect(hem?.kind).toBe("arc");
    if (waist?.kind === "arc" && hem?.kind === "arc") {
      // Припуск по талии уходит внутрь круга, по низу — наружу. Радиус
      // считается на сетке: точность — единица сетки (0,0001 мм).
      expect(Math.abs(waist.r - (realRadius - CIRCLE_SKIRT_ALLOWANCE.waist))).toBeLessThan(0.001);
      expect(Math.abs(hem.r - (realRadius + 600 + CIRCLE_SKIRT_ALLOWANCE.hem))).toBeLessThan(0.001);
    }
    expect(fold?.kind).toBe("line");
    if (fold?.kind === "line") {
      // По сгибу припуска нет: линия припуска совпадает с ребром сгиба.
      expect(fold.a.y).toBeCloseTo(0, 6);
    }
  });

  it("контур припуска замкнут и не схлопнут", () => {
    const pieces = buildCircleSkirt("circle", realMeasurements, spec, options);
    const allowance = buildPieceAllowance(pieces[0]);
    expect(pathIsClosed(allowance)).toBe(true);
    expect(pathSelfIntersects(allowance)).toBe(false);
    expect(pathTouchesItself(allowance)).toBe(false);
  });

  it("на неправдоподобной талии припуск не съедает радиус дуги", () => {
    // Талия 70 мм: радиус дуги 17,5 мм, обычный припуск 10 мм почти бы
    // схлопнул дугу. Припуск ограничен половиной радиуса.
    const pieces = buildCircleSkirt("circle", { waist: 70 }, spec, options);
    const allowance = buildPieceAllowance(pieces[0]);
    const waist = allowance.find((segment) => segment.name === "waist");
    expect(waist?.kind).toBe("arc");
    if (waist?.kind === "arc") {
      const smallRadius = (70 + options.modernEase.waistMm) / 4 / (Math.PI / 2);
      expect(Math.abs(waist.r - smallRadius * (1 - WAIST_ALLOWANCE_RADIUS_RATIO))).toBeLessThan(
        0.001
      );
      expect(waist.r).toBeGreaterThan(0);
    }
  });
});

describe("пояс круглой юбки", () => {
  it("сгиб пояса идёт по длинной кромке band-fold", () => {
    const pieces = buildCircleSkirt("circle", realMeasurements, spec, options);
    const band = pieces[1];
    const fold = band.outline.find((segment) => segment.name === "band-fold");
    expect(fold?.kind).toBe("line");
    expect(band.foldLine).toBeDefined();
    if (fold?.kind === "line") {
      expect(band.foldLine!.from.x).toBeCloseTo(fold.a.x, 6);
      expect(band.foldLine!.from.y).toBeCloseTo(fold.a.y, 6);
      expect(band.foldLine!.to.x).toBeCloseTo(fold.b.x, 6);
      expect(band.foldLine!.to.y).toBeCloseTo(fold.b.y, 6);
    }
  });

  it("линия сгиба не совпадает с долевой", () => {
    // Иначе стрелка долевой ложится поверх линии сгиба: «линии лезут друг
    // на друга» в готовом чертеже.
    const pieces = buildCircleSkirt("circle", realMeasurements, spec, options);
    const band = pieces[1];
    expect(band.foldLine).toBeDefined();
    expect(band.grain.from.y).not.toBeCloseTo(band.foldLine!.from.y, 3);
  });

  it("у пояса нет припуска по несуществующему ребру", () => {
    const pieces = buildCircleSkirt("circle", realMeasurements, spec, options);
    const band = pieces[1];
    const perEdge = band.seamAllowance.perEdge ?? {};
    const names = new Set(band.outline.map((segment) => segment.name));
    for (const key of Object.keys(perEdge)) {
      expect(names.has(key)).toBe(true);
    }
    expect(Object.keys(perEdge)).not.toContain("band-bottom");
  });

  it("пояс кроится по сгибу ткани", () => {
    const pieces = buildCircleSkirt("circle", realMeasurements, spec, options);
    const band = pieces[1];
    expect(band.onFold).toBe(true);
    expect(band.cutCount).toBe(1);
  });
});
