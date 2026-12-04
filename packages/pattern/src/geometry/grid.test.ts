/**
 * Целочисленная сетка геометрии: точные правила.
 *
 * Сетка — не украшение: на ней припуск считается одинаково в серверной сборке
 * и в браузере студии. Проверяется здесь то, что на сетке и обязано быть
 * точным: пересечение прямых, знак поворота, площадь, размах дуги.
 */

import { describe, expect, it } from "vitest";
import {
  GRID_EPSILON,
  GRID_SCALE,
  OVERLAP_TOLERANCE_MM,
  OVERLAP_TOLERANCE_UNITS,
  fromGrid,
  fromGridSegment,
  fromGridUnits,
  gridAlong,
  gridArcSweep,
  gridBeyondEnd,
  gridCross,
  gridIntersectLines,
  gridPointOnSegment,
  gridSegmentsProperlyCross,
  gridSignedArea,
  gridSnap,
  toGrid,
  toGridSegment,
  toGridUnits,
  type GridSegment,
} from "./grid";

describe("сетка: единицы", () => {
  it("миллиметры и единицы переводятся туда-обратно без потерь", () => {
    expect(toGridUnits(1)).toBe(10_000);
    expect(toGridUnits(10)).toBe(100_000);
    expect(fromGridUnits(100_000)).toBe(10);
    // Точки переводятся покоординатно.
    const point = toGrid({ x: 12.3456, y: -7.89 });
    expect(point.x).toBe(123_456);
    expect(point.y).toBe(-78_900);
    expect(fromGrid(point).x).toBeCloseTo(12.3456, 4);
  });

  it("допуски названы числами, а не словами", () => {
    // Единица сетки — 0,0001 мм.
    expect(GRID_SCALE / 10_000).toBe(1);
    expect(GRID_EPSILON).toBe(1);
    // Допуск наложения — 0,05 мм, то есть 500 единиц.
    expect(OVERLAP_TOLERANCE_MM).toBe(0.05);
    expect(OVERLAP_TOLERANCE_UNITS).toBe(500);
  });

  it("точка притягивается к ближайшему целому", () => {
    expect(gridSnap({ x: 10.4, y: -10.6 })).toEqual({ x: 10, y: -11 });
  });
});

describe("сетка: размах дуги", () => {
  it("полный круг задаётся нулевым размахом", () => {
    // Правило одно на весь код: `to === from` — это замкнутая дуга.
    expect(gridArcSweep({ from: 0, to: 0 })).toBeCloseTo(Math.PI * 2, 10);
    expect(gridArcSweep({ from: 0, to: Math.PI / 2 })).toBeCloseTo(Math.PI / 2, 10);
    expect(gridArcSweep({ from: 0, to: -Math.PI / 2 })).toBeCloseTo(-Math.PI / 2, 10);
  });
});

describe("сетка: пересечения", () => {
  it("две прямые пересекаются точно, в целых", () => {
    // Второе ребро идёт из (0, −100) в (100, 100) и пересекает первое в (50, 0).
    const point = gridIntersectLines(
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 0, y: -100 },
      { x: 100, y: 100 }
    );
    expect(point).toEqual({ x: 50, y: 0 });
  });

  it("параллельные прямые не пересекаются", () => {
    expect(
      gridIntersectLines({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 50 }, { x: 100, y: 50 })
    ).toBeNull();
  });

  it("пересечение считается по-настоящему, а не в общей вершине", () => {
    // Общая вершина — не пересечение.
    expect(
      gridSegmentsProperlyCross(
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 }
      )
    ).toBe(false);
    // Настоящее пересечение — пересечение.
    expect(
      gridSegmentsProperlyCross(
        { x: 0, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
        { x: 100, y: 0 }
      )
    ).toBe(true);
  });

  it("знак поворота считается точно, в целых", () => {
    expect(gridCross(1, 0, 0, 1)).toBe(1);
    expect(gridCross(1, 0, 0, -1)).toBe(-1);
    expect(gridCross(100_000, 0, 100_000, 0)).toBe(0);
  });
});

describe("сетка: точка на отрезке", () => {
  it("точка на прямой и точка рядом с прямой различаются", () => {
    const a = { x: 0, y: 0 };
    const b = { x: 1000, y: 0 };
    expect(gridPointOnSegment(a, b, { x: 500, y: 0 })).toBe(true);
    // Точка в десяти единицах от прямой — это уже не на прямой.
    expect(gridPointOnSegment(a, b, { x: 500, y: 10 })).toBe(false);
    // С физическим допуском — проходит.
    expect(gridPointOnSegment(a, b, { x: 500, y: 10 }, 20)).toBe(true);
  });

  it("точка за концом отрезка не считается лежащей на нём", () => {
    const a = { x: 0, y: 0 };
    const b = { x: 1000, y: 0 };
    expect(gridPointOnSegment(a, b, { x: 2000, y: 0 })).toBe(false);
    expect(gridPointOnSegment(a, b, { x: -500, y: 0 })).toBe(false);
  });
});

describe("сетка: проекция и положение", () => {
  it("точка за концом ребра определяется знаком проекции", () => {
    const a = { x: 0, y: 0 };
    const b = { x: 100, y: 0 };
    expect(gridBeyondEnd(a, b, { x: 150, y: 0 })).toBe(true);
    expect(gridBeyondEnd(a, b, { x: 50, y: 0 })).toBe(false);
  });

  it("положение точки вдоль ребра — в долях длины", () => {
    const a = { x: 0, y: 0 };
    const b = { x: 100, y: 0 };
    expect(gridAlong(a, b, { x: 25, y: 0 })).toBeCloseTo(0.25, 10);
    expect(gridAlong(a, b, { x: 150, y: 0 })).toBeCloseTo(1.5, 10);
  });
});

describe("сетка: площадь", () => {
  it("площадь квадрата считается целиком", () => {
    const square: GridSegment[] = [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: 1000, y: 0 } },
      { kind: "line", a: { x: 1000, y: 0 }, b: { x: 1000, y: 1000 } },
      { kind: "line", a: { x: 1000, y: 1000 }, b: { x: 0, y: 1000 } },
      { kind: "line", a: { x: 0, y: 1000 }, b: { x: 0, y: 0 } },
    ];
    expect(gridSignedArea(square)).toBe(1_000_000);
  });

  it("площадь полного круга считается по размаху в 2π", () => {
    // Круг задаётся нулевым размахом: если размах не развернуть в 2π, круг
    // схлопнется в точку и площадь станет нулевой.
    const circle: GridSegment[] = [
      { kind: "arc", center: { x: 0, y: 0 }, r: 1000, from: 0, to: 0 },
    ];
    const area = gridSignedArea(circle);
    expect(area).toBeGreaterThan(0);
    expect(Math.abs(area) / (Math.PI * 1000 * 1000)).toBeCloseTo(1, 3);
  });
});

describe("сетка: рёбра", () => {
  it("ребро переводится на сетку и обратно без потерь", () => {
    const segment = {
      kind: "line" as const,
      a: { x: 10, y: 20 },
      b: { x: 30, y: 40 },
      name: "бок",
    };
    const grid = toGridSegment(segment);
    expect(grid.kind).toBe("line");
    if (grid.kind !== "line") throw new Error("Ребро не осталось прямой.");
    expect(grid.a).toEqual({ x: 100_000, y: 200_000 });
    expect(grid.name).toBe("бок");
    // Обратный перевод возвращает те же миллиметры.
    expect(fromGridSegment(grid)).toEqual(segment);
  });

  it("дуга переводится на сетку и обратно без потерь", () => {
    const segment = {
      kind: "arc" as const,
      center: { x: 10, y: 20 },
      r: 25,
      from: 0,
      to: -Math.PI / 2,
      name: "угол",
    };
    const grid = toGridSegment(segment);
    expect(grid.kind).toBe("arc");
    if (grid.kind !== "arc") throw new Error("Ребро не осталось дугой.");
    expect(grid.r).toBe(250_000);
    expect(fromGridSegment(grid)).toEqual(segment);
  });
});
