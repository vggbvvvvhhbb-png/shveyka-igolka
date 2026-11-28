import { describe, expect, it } from "vitest";
import type { PatternPiece, Point } from "@shveyka/core/pattern/contracts";
import { pathArea, pathIsClosed, pathLength } from "./path";
import { rotateDart } from "./dart";

/**
 * Тесты перевода вытачки — приёма из Pivnick 1949, гл. VII (с. 73–76).
 *
 * Проверяем то, что книга обещает прямо:
 * - старая вытачка закрывается (её ноги совпадают);
 * - новая вытачка открывается на боковом шве;
 * - угол раскрытия сохраняется — ширина в миллиметрах меняется, потому что
 *   меняется расстояние от вершины вытачки («The width the dart will open in
 *   its various positions depends on the distance it falls from the center of
 *   the bust»).
 */

/** Перед лифа: талия снизу, вытачка по центру груди. */
function bodice(): PatternPiece {
  return {
    id: "front",
    name: "Перед",
    outline: [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: 200, y: 0 }, name: "waist" },
      { kind: "line", a: { x: 200, y: 0 }, b: { x: 200, y: 300 }, name: "side" },
      { kind: "line", a: { x: 200, y: 300 }, b: { x: 0, y: 300 }, name: "top" },
      { kind: "line", a: { x: 0, y: 300 }, b: { x: 0, y: 0 }, name: "center" },
    ],
    seamAllowance: { mm: 10 },
    grain: { from: { x: 100, y: 0 }, to: { x: 100, y: 300 } },
    notches: [],
    darts: [
      {
        apex: { x: 100, y: 200 },
        legs: [
          { x: 80, y: 0 },
          { x: 120, y: 0 },
        ],
        widthMm: 40,
      },
    ],
    cutCount: 2,
    onFold: false,
    pieceNumber: 1,
    recipeRef: null,
  };
}

const APEX: Point = { x: 100, y: 200 };
const LEGS: [Point, Point] = [
  { x: 80, y: 0 },
  { x: 120, y: 0 },
];
const TARGET: Point = { x: 200, y: 150 };

/** Угол между двумя лучами из вершины, радианы. */
function angleBetween(a: Point, b: Point, center: Point): number {
  const first = Math.atan2(a.y - center.y, a.x - center.x);
  const second = Math.atan2(b.y - center.y, b.x - center.x);
  let diff = Math.abs(first - second);
  if (diff > Math.PI) diff = 2 * Math.PI - diff;
  return diff;
}

describe("перевод вытачки", () => {
  it("закрывает вытачку на талии и открывает её на боковом шве", () => {
    const piece = bodice();
    const result = rotateDart(piece, { apex: APEX, legs: LEGS }, TARGET);

    expect(result.darts).toHaveLength(1);
    const dart = result.darts[0];
    expect(dart.apex.x).toBeCloseTo(APEX.x, 3);
    expect(dart.apex.y).toBeCloseTo(APEX.y, 3);
    // Одна нога — на боковом шве, вторая — рядом с ней.
    expect(dart.legs.some((leg) => Math.hypot(leg.x - TARGET.x, leg.y - TARGET.y) < 0.01)).toBe(
      true
    );
    expect(dart.widthMm).toBeGreaterThan(0);
  });

  it("сохраняет угол раскрытия вытачки", () => {
    const piece = bodice();
    const before = angleBetween(LEGS[0], LEGS[1], APEX);
    const result = rotateDart(piece, { apex: APEX, legs: LEGS }, TARGET);
    const after = angleBetween(result.darts[0].legs[0], result.darts[0].legs[1], APEX);

    expect(after).toBeCloseTo(before, 4);
  });

  it("даёт замкнутый контур", () => {
    const result = rotateDart(bodice(), { apex: APEX, legs: LEGS }, TARGET);
    expect(pathIsClosed(result.outline)).toBe(true);
  });

  it("собирает талию без вытачки: минус ширина вытачки", () => {
    const piece = bodice();
    const before = piece.outline
      .filter((segment) => segment.name === "waist")
      .reduce((sum, segment) => sum + pathLength([segment]), 0);
    const result = rotateDart(piece, { apex: APEX, legs: LEGS }, TARGET);
    const after = result.outline
      .filter((segment) => segment.name?.startsWith("waist"))
      .reduce((sum, segment) => sum + pathLength([segment]), 0);

    expect(before).toBe(200);
    expect(after).toBeCloseTo(160, 3);
  });

  it("выбирает меньшую секцию — так советует книга", () => {
    const piece = bodice();
    const result = rotateDart(piece, { apex: APEX, legs: LEGS }, TARGET);
    // Меньшая секция — та, что между вытачкой и боковым швом: после поворота
    // её копия вершины лежит точно на месте неподвижной ноги.
    const fixed = LEGS[0];
    const onFixed = result.outline.some((segment) => {
      if (segment.kind === "arc") return false;
      const points = [segment.a, segment.b];
      return points.some((point) => Math.hypot(point.x - fixed.x, point.y - fixed.y) < 0.01);
    });
    expect(onFixed).toBe(true);
  });

  it("умеет укорачивать вытачку по книжному «стилевому» варианту", () => {
    const piece = bodice();
    const plain = rotateDart(piece, { apex: APEX, legs: LEGS }, TARGET);
    const short = rotateDart(piece, { apex: APEX, legs: LEGS }, TARGET, { shortenMm: 50 });

    const plainLength = Math.hypot(
      plain.darts[0].apex.x - plain.darts[0].legs[0].x,
      plain.darts[0].apex.y - plain.darts[0].legs[0].y
    );
    const shortLength = Math.hypot(
      short.darts[0].apex.x - short.darts[0].legs[0].x,
      short.darts[0].apex.y - short.darts[0].legs[0].y
    );

    expect(shortLength).toBeLessThan(plainLength);
    expect(plainLength - shortLength).toBeGreaterThan(40);
  });

  it("отказывается переводить вытачку с неровными ногами", () => {
    const piece = bodice();
    const uneven = {
      apex: APEX,
      legs: [
        { x: 80, y: 0 },
        { x: 130, y: 0 },
      ] as [Point, Point],
    };
    expect(() => rotateDart(piece, uneven, TARGET)).toThrow(/разной длины/i);
  });

  it("убирает вытачку из площади детали: полнота уходит в шов", () => {
    const piece = bodice();
    const result = rotateDart(piece, { apex: APEX, legs: LEGS }, TARGET);
    expect(pathArea(result.outline)).toBeLessThan(pathArea(piece.outline));
  });
});
