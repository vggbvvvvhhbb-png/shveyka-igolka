import { describe, expect, it } from "vitest";
import { offsetPath } from "./offset";
import { arcSegment, lineSegment } from "./path";
import { GRID_SCALE } from "./grid";
import toleranceBudgetJson from "../../../../registry/tolerance-budget.json";
import type { Segment } from "@shveyka/core/pattern/contracts";

/**
 * Сагитта припуска: проверка по измерению, а не по формуле.
 *
 * ## Что здесь проверяется
 *
 * Линия припуска — это ломаная, а деталь — настоящая кривая. Расстояние
 * между ними (сагитта) должно оставаться в допуске стадии polygonization из
 * `registry/tolerance-budget.json`. Раньше это число спорили на словах: одна
 * сессия писала «≤ 0,01 мм», другая — «0,0978 мм», и обе цифры брались не из
 * production-кода (тест дублировал формулы и путал масштаб сетки: 1000
 * единиц на миллиметр вместо 10000).
 *
 * Тест меряет то, что действительно уходит в чертёж: `offsetPath` на живой
 * кривой, а расстояние от настоящей смещённой кривой до построенной ломаной.
 *
 * ## Почему у контура сверху есть прямые
 *
 * Смещение замкнутого контура считается по площади: по направлению обхода
 * определяется, с какой стороны ткань. Поэтому контур в тесте — это кривая
 * плюс три прямые, замыкающие деталь; иначе смещение не определено.
 */

/** Допуск стадии полигонизации, мм. */
const POLYGONIZATION_TOLERANCE_MM = toleranceBudgetJson.stages.polygonization;

/** Расстояние от точки до отрезка. */
function pointSegmentDistance(
  point: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number }
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return Math.hypot(point.x - a.x, point.y - a.y);
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared));
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
}

/** Точка кубической Безье. */
function bezierPoint(segment: Extract<Segment, { kind: "bezier" }>, t: number) {
  const u = 1 - t;
  const w0 = u * u * u;
  const w1 = 3 * u * u * t;
  const w2 = 3 * u * t * t;
  const w3 = t * t * t;
  return {
    x: w0 * segment.a.x + w1 * segment.c1.x + w2 * segment.c2.x + w3 * segment.b.x,
    y: w0 * segment.a.y + w1 * segment.c1.y + w2 * segment.c2.y + w3 * segment.b.y,
  };
}

/** Касательная Безье по параметру (численно). */
function bezierTangent(segment: Extract<Segment, { kind: "bezier" }>, t: number) {
  const step = 1e-4;
  const p1 = bezierPoint(segment, Math.min(1, t + step));
  const p0 = bezierPoint(segment, Math.max(0, t - step));
  const length = Math.hypot(p1.x - p0.x, p1.y - p0.y) || 1;
  return { x: (p1.x - p0.x) / length, y: (p1.y - p0.y) / length };
}

/**
 * Максимальное расстояние от настоящей смещённой кривой до ломаной.
 *
 * Сравнивать надо с той же кривой, что и в чертеже: смещённой на припуск.
 * Сравнение с исходной кривой измеряло бы сам припуск, а не погрешность
 * полигонизации.
 */
function sagittaAgainstPolyline(
  segment: Extract<Segment, { kind: "bezier" }>,
  polyline: Segment[],
  distance: number
): number {
  let worst = 0;
  const samples = 400;
  for (let i = 0; i <= samples; i += 1) {
    const t = i / samples;
    const point = bezierPoint(segment, t);
    const tangent = bezierTangent(segment, t);
    // Наружу — вправо от направления обхода (контур обведён против часовой).
    const offsetPoint = {
      x: point.x + tangent.y * distance,
      y: point.y - tangent.x * distance,
    };
    let best = Number.POSITIVE_INFINITY;
    for (const piece of polyline) {
      if (piece.kind !== "line") continue;
      const measured = pointSegmentDistance(offsetPoint, piece.a, piece.b);
      if (measured < best) best = measured;
    }
    if (best > worst) worst = best;
  }
  return worst;
}

/** Контур детали: кривая и три прямые, замыкающие её. */
function contourWith(curve: Extract<Segment, { kind: "bezier" }>): Segment[] {
  return [
    curve,
    lineSegment({ x: 200, y: 0 }, { x: 200, y: 300 }),
    lineSegment({ x: 200, y: 300 }, { x: 0, y: 300 }),
    lineSegment({ x: 0, y: 300 }, { x: 0, y: 0 }),
  ];
}

const ALLOWANCE_MM = 10;

describe("сагитта линии припуска", () => {
  it("держит допуск стадии на пройме жакета", () => {
    const curve: Extract<Segment, { kind: "bezier" }> = {
      kind: "bezier",
      a: { x: 100, y: 0 },
      c1: { x: 125, y: 50 },
      c2: { x: 175, y: 50 },
      b: { x: 200, y: 0 },
      name: "armhole",
    };
    const offset = offsetPath(contourWith(curve), ALLOWANCE_MM);
    const polyline = offset.filter((segment) => segment.kind === "line");
    const sagitta = sagittaAgainstPolyline(curve, polyline, ALLOWANCE_MM);
    expect(sagitta).toBeLessThanOrEqual(POLYGONIZATION_TOLERANCE_MM);
  });

  it("держит допуск стадии на горловине", () => {
    const curve: Extract<Segment, { kind: "bezier" }> = {
      kind: "bezier",
      a: { x: 0, y: 0 },
      c1: { x: 30, y: 40 },
      c2: { x: 70, y: 40 },
      b: { x: 100, y: 0 },
      name: "neck",
    };
    const offset = offsetPath(contourWith(curve), ALLOWANCE_MM);
    const polyline = offset.filter((segment) => segment.kind === "line");
    const sagitta = sagittaAgainstPolyline(curve, polyline, ALLOWANCE_MM);
    expect(sagitta).toBeLessThanOrEqual(POLYGONIZATION_TOLERANCE_MM);
  });

  it("держит допуск стадии на пологом подоле", () => {
    const curve: Extract<Segment, { kind: "bezier" }> = {
      kind: "bezier",
      a: { x: 0, y: 0 },
      c1: { x: 60, y: 10 },
      c2: { x: 140, y: 10 },
      b: { x: 200, y: 0 },
      name: "hem",
    };
    const offset = offsetPath(contourWith(curve), ALLOWANCE_MM);
    const polyline = offset.filter((segment) => segment.kind === "line");
    const sagitta = sagittaAgainstPolyline(curve, polyline, ALLOWANCE_MM);
    expect(sagitta).toBeLessThanOrEqual(POLYGONIZATION_TOLERANCE_MM);
  });

  it("увеличивает радиус дуги ровно на величину припуска", () => {
    const radiusMm = 100;
    // Радиус в контракте — в миллиметрах; сетка появляется внутри расчёта.
    const circle: Segment[] = [];
    const steps = 8;
    for (let i = 0; i < steps; i += 1) {
      const from = (i / steps) * Math.PI * 2;
      const to = ((i + 1) / steps) * Math.PI * 2;
      circle.push(arcSegment({ x: 0, y: 0 }, radiusMm, from, to));
    }

    const offset = offsetPath(circle, ALLOWANCE_MM);
    const arcs = offset.filter((segment) => segment.kind === "arc");
    expect(arcs.length).toBe(steps);
    const expectedRadiusMm = radiusMm + ALLOWANCE_MM;
    for (const arc of arcs) {
      // Радиус в миллиметрах: точность сетки — 0,0001 мм.
      expect(Math.abs(arc.r - expectedRadiusMm)).toBeLessThan(1 / GRID_SCALE);
    }
  });
});
