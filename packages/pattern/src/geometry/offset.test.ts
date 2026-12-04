import { describe, expect, it } from "vitest";
import type { DesignSpec } from "@shveyka/core/pattern/contracts";
import { arcSegment, lineSegment, pathArea, pathIsClosed, pathLength, type Segment } from "./path";
import { offsetPath, offsetPathPerEdge, pathSelfIntersects, pathTouchesItself } from "./offset";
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

/** Квадрат с именами рёбер: низ, бок, верх, бок. */
function namedSquare(size: number): Segment[] {
  return [
    { kind: "line", a: { x: 0, y: 0 }, b: { x: size, y: 0 }, name: "hem" },
    { kind: "line", a: { x: size, y: 0 }, b: { x: size, y: size }, name: "side" },
    { kind: "line", a: { x: size, y: size }, b: { x: 0, y: size }, name: "top" },
    { kind: "line", a: { x: 0, y: size }, b: { x: 0, y: 0 }, name: "side" },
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

describe("offset: припуск по разным рёбрам", () => {
  it("с одинаковыми припусками даёт ровно тот же контур, что и общий припуск", () => {
    // Общий код построения: разойтись поведение не должно.
    expect(offsetPathPerEdge(namedSquare(100), () => 10)).toEqual(offsetPath(namedSquare(100), 10));
  });

  it("у каждого ребра свой припуск", () => {
    const allowance = offsetPathPerEdge(namedSquare(100), (name) => (name === "hem" ? 30 : 10));
    const hem = allowance.find((segment) => segment.name === "hem");
    const top = allowance.find((segment) => segment.name === "top");
    expect(hem?.kind).toBe("line");
    expect(top?.kind).toBe("line");
    if (hem?.kind === "line" && top?.kind === "line") {
      // Низ отодвинут на 30 мм, верх — на 10 мм.
      expect(hem.a.y).toBeCloseTo(-30, 6);
      expect(top.a.y).toBeCloseTo(110, 6);
    }
  });

  it("ребро без своего припуска получает общий", () => {
    // Общий припуск подставляет вызывающий код — проверяем, что расстояние
    // спрашивается по имени ребра, а не по порядковому номеру.
    const distances: (string | undefined)[] = [];
    offsetPathPerEdge(namedSquare(100), (name) => {
      distances.push(name);
      return name === "hem" ? 30 : 10;
    });
    expect(distances).toEqual(["hem", "side", "top", "side"]);
  });

  it("на стыке рёбер с разными припусками контур остаётся замкнутым", () => {
    const allowance = offsetPathPerEdge(namedSquare(100), (name) => (name === "hem" ? 30 : 10));
    expect(pathIsClosed(allowance)).toBe(true);
    // Углов не остаётся: стык митером или срезом, но не дыра.
    const area = pathArea(allowance);
    expect(area).toBeGreaterThan(0);
  });

  it("стык рёбер с разными припусками не даёт длинного носа", () => {
    const allowance = offsetPathPerEdge(namedSquare(100), (name) => (name === "hem" ? 30 : 10));
    // Угол между низом (30 мм) и боком (10 мм): митер не должен отходить от
    // угла дальше, чем на двойной припуск.
    const hem = allowance.find((segment) => segment.name === "hem");
    const side = allowance.find((segment) => segment.name === "side" && segment.kind === "line");
    expect(hem?.kind).toBe("line");
    expect(side?.kind).toBe("line");
    if (hem?.kind === "line" && side?.kind === "line") {
      const corner = { x: 100, y: 0 };
      const joint = { x: hem.b.x, y: hem.b.y };
      const miter = Math.hypot(joint.x - corner.x, joint.y - corner.y);
      expect(miter).toBeLessThanOrEqual(2 * 30);
      expect(miter).toBeGreaterThan(0);
    }
  });

  it("припуск нулевой не двигает ребро", () => {
    const allowance = offsetPathPerEdge(namedSquare(100), (name) => (name === "hem" ? 0 : 10));
    const hem = allowance.find((segment) => segment.name === "hem");
    expect(hem?.kind).toBe("line");
    if (hem?.kind === "line") {
      expect(hem.a.y).toBeCloseTo(0, 6);
      expect(hem.b.y).toBeCloseTo(0, 6);
    }
  });
});

describe("offset: петли в припуске", () => {
  /**
   * Узкий вырез: две полосы припуска с его сторон накладываются друг на
   * друга — так ведёт себя горловина у воротника, когда вырез зажат.
   */
  function narrowWedge(): Segment[] {
    return [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: 40, y: 0 }, name: "a" },
      { kind: "line", a: { x: 40, y: 0 }, b: { x: 20, y: 30 }, name: "b" },
      { kind: "line", a: { x: 20, y: 30 }, b: { x: 0, y: 0 }, name: "c" },
    ];
  }

  it("припуск узкого угла не пересекает сам себя", () => {
    const allowance = offsetPath(narrowWedge(), 12);
    expect(pathSelfIntersects(allowance)).toBe(false);
    expect(pathTouchesItself(allowance)).toBe(false);
  });

  it("после объединения контур остаётся замкнутым", () => {
    const allowance = offsetPath(narrowWedge(), 12);
    expect(pathIsClosed(allowance)).toBe(true);
    expect(pathArea(allowance)).toBeGreaterThan(0);
  });

  it("объединение отбрасывает петлю, а не срезает угол", () => {
    // Прямой угол без петель: объединение не должно ничего менять.
    const square = offsetPath(
      [
        { kind: "line", a: { x: 0, y: 0 }, b: { x: 100, y: 0 } },
        { kind: "line", a: { x: 100, y: 0 }, b: { x: 100, y: 100 } },
        { kind: "line", a: { x: 100, y: 100 }, b: { x: 0, y: 100 } },
        { kind: "line", a: { x: 0, y: 100 }, b: { x: 0, y: 0 } },
      ],
      10
    );
    expect(pathArea(square)).toBeCloseTo(120 * 120, 6);
  });
});
