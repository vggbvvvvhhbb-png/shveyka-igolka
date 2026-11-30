import { describe, expect, it } from "vitest";
import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import {
  PICK_TOLERANCE_MM,
  findEdge,
  nearestPointOnSegment,
  pickEdge,
  pickPlacedEdge,
  seamPartner,
} from "./pick";

/**
 * Проверки захвата ребра и поиска пары швов.
 *
 * Это «рулетка» и подсветка стачиваемых швов: обе вещи должны работать
 * одинаково при любом масштабе, поэтому проверяются в миллиметрах.
 */

/** Прямоугольная деталь с двумя названными рёбрами. */
function piece(): PatternPiece {
  return {
    id: "front",
    name: "Перед",
    outline: [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: 200, y: 0 }, name: "hem" },
      { kind: "line", a: { x: 200, y: 0 }, b: { x: 200, y: 400 }, name: "side" },
      { kind: "line", a: { x: 200, y: 400 }, b: { x: 0, y: 400 }, name: "waist" },
      { kind: "line", a: { x: 0, y: 400 }, b: { x: 0, y: 0 }, name: "center-front" },
    ],
    seamAllowance: { mm: 10 },
    grain: { from: { x: 100, y: 20 }, to: { x: 100, y: 380 } },
    notches: [{ edge: "side", t: 0.5, pair: "side-seam" }],
    darts: [],
    cutCount: 2,
    onFold: false,
    pieceNumber: 1,
    recipeRef: null,
  };
}

describe("захват ребра", () => {
  it("на прямой берётся честная проекция, а не конец отрезка", () => {
    const near = nearestPointOnSegment(
      { kind: "line", a: { x: 0, y: 0 }, b: { x: 200, y: 0 }, name: "hem" },
      { x: 120, y: 7 }
    );
    expect(near.t).toBeCloseTo(0.6, 6);
    expect(near.point.x).toBeCloseTo(120, 6);
    expect(near.point.y).toBeCloseTo(0, 6);
    expect(near.distance).toBeCloseTo(7, 6);
  });

  it("за концом прямой берётся конец, а не бесконечность", () => {
    const near = nearestPointOnSegment(
      { kind: "line", a: { x: 0, y: 0 }, b: { x: 200, y: 0 }, name: "hem" },
      { x: 260, y: 0 }
    );
    expect(near.t).toBe(1);
    expect(near.point.x).toBeCloseTo(200, 6);
    expect(near.distance).toBeCloseTo(60, 6);
  });

  it("на дуге точка не убегает за пределы дуги", () => {
    const segment = {
      kind: "arc" as const,
      center: { x: 0, y: 0 },
      r: 100,
      from: 0,
      to: Math.PI / 2,
      name: "waist",
    };
    // Курсор напротив угла 180° — но дуга идёт только от 0° до 90°.
    const near = nearestPointOnSegment(segment, { x: -100, y: 0 });
    expect(near.t).toBe(1);
    expect(near.point.x).toBeCloseTo(0, 6);
    expect(near.point.y).toBeCloseTo(100, 6);
  });

  it("ребро под курсором находится, а дальнее — нет", () => {
    const target = piece();
    const hit = pickEdge(target.outline, { x: 100, y: 3 });
    expect(hit).not.toBeNull();
    expect(hit?.edgeName).toBe("hem");
    expect(hit?.distanceMm).toBeCloseTo(3, 6);

    // Дальше допуска в 5 мм — ничего не ловим.
    expect(pickEdge(target.outline, { x: 100, y: 9 })).toBeNull();
    expect(PICK_TOLERANCE_MM).toBe(5);
  });

  it("смещение детали учитывается: курсор ищется в координатах полотна", () => {
    const target = piece();
    const items = [{ piece: target, offset: { x: 1000, y: 500 } }];
    const hit = pickPlacedEdge(items, { x: 1100, y: 503 });
    expect(hit?.pieceId).toBe("front");
    expect(hit?.edgeName).toBe("hem");
    expect(hit?.distanceMm).toBeCloseTo(3, 6);

    // В координатах детали это место пустое.
    expect(pickPlacedEdge(items, { x: 100, y: 503 })).toBeNull();
  });
});

describe("пара сшиваемых швов", () => {
  it("парная деталь находится по имени пары надсечек", () => {
    const front = piece();
    const back: PatternPiece = {
      ...piece(),
      id: "back",
      name: "Спинка",
      notches: [{ edge: "side", t: 0.5, pair: "side-seam" }],
    };
    const partner = seamPartner([front, back], { pieceId: "front", edgeName: "side" });
    expect(partner).toEqual({ pieceId: "back", edgeName: "side" });
  });

  it("у ребра без надсечек пары нет", () => {
    const front = piece();
    expect(seamPartner([front], { pieceId: "front", edgeName: "hem" })).toBeNull();
  });

  it("ребро находится по основанию имени: «waist#2» — это «waist»", () => {
    const target = piece();
    const edge = findEdge(target, "waist#2");
    expect(edge).not.toBeNull();
    expect(edge && "name" in edge ? edge.name : null).toBe("waist");
    expect(findEdge(target, "unknown")).toBeNull();
  });
});
