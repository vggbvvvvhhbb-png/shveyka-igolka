import { describe, expect, it } from "vitest";
import {
  PUZZLE_SEAM_AMPLITUDE_MM,
  PUZZLE_TILE_MM,
  puzzleGrid,
  seamBump,
  tileCode,
  tileEdges,
  tileFrame,
  tileFrames,
} from "./tiles";

/** Площадь замкнутого контура по правилу шнуровки, квадратные миллиметры. */
function polygonArea(points: { x: number; y: number }[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

describe("пазловая раскладка листов", () => {
  it("считает сетку листов под полотно", () => {
    const grid = puzzleGrid(400, 300);
    expect(grid.cols).toBe(Math.ceil(400 / PUZZLE_TILE_MM.w));
    expect(grid.rows).toBe(Math.ceil(300 / PUZZLE_TILE_MM.h));
    expect(grid.width).toBe(grid.cols * PUZZLE_TILE_MM.w);
    expect(grid.height).toBe(grid.rows * PUZZLE_TILE_MM.h);
  });

  it("выступ шва ноль на концах и максимум посередине", () => {
    expect(seamBump(0, 275)).toBeCloseTo(0, 9);
    expect(seamBump(275, 275)).toBeCloseTo(0, 9);
    expect(seamBump(137.5, 275)).toBeCloseTo(PUZZLE_SEAM_AMPLITUDE_MM, 9);
  });

  it("даёт листу трёхзначный код", () => {
    const grid = puzzleGrid(400, 300);
    expect(tileCode(grid, 0, 0)).toBe("A01");
    expect(tileCode(grid, 1, 2)).toBe("B03");
    expect(tileCode(grid, 0, 0)).toHaveLength(3);
  });

  it("коды листов не повторяются", () => {
    const grid = puzzleGrid(2000, 2000);
    const codes = tileFrames(grid).map((frame) => frame.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("рамка листа замкнута", () => {
    const grid = puzzleGrid(400, 300);
    const frame = tileFrame(grid, 0, 0);
    expect(frame.points.length).toBeGreaterThan(10);
    const first = frame.points[0];
    const last = frame.points[frame.points.length - 1];
    expect(first.x).toBeCloseTo(last.x, 6);
    expect(first.y).toBeCloseTo(last.y, 6);
  });

  it("листы делят полотно без щелей и наложений", () => {
    const grid = puzzleGrid(400, 300);
    const total = tileFrames(grid).reduce((sum, frame) => sum + polygonArea(frame.points), 0);
    expect(total).toBeCloseTo(grid.width * grid.height, 6);
  });

  it("стык между соседними листами — одна и та же кривая", () => {
    const grid = puzzleGrid(400, 300);
    const left = tileEdges(grid, 0, 0);
    const right = tileEdges(grid, 0, 1);
    // Правая граница левого листа и левая граница правого — один шов.
    expect(left.right.length).toBe(right.left.length);
    for (let i = 0; i < right.left.length; i += 1) {
      const fromLeft = left.right[left.right.length - 1 - i];
      expect(fromLeft.x).toBeCloseTo(right.left[i].x, 6);
      expect(fromLeft.y).toBeCloseTo(right.left[i].y, 6);
    }
  });

  it("выступ уходит в сторону соседа, а не наружу полотна", () => {
    const grid = puzzleGrid(400, 300);
    const left = tileFrame(grid, 0, 0);
    // Самый правый выступ левого листа выходит за его номинальную границу.
    const maxX = Math.max(...left.points.map((point) => point.x));
    expect(maxX).toBeGreaterThan(left.box.x1);
    expect(maxX).toBeCloseTo(left.box.x1 + PUZZLE_SEAM_AMPLITUDE_MM, 6);
  });
});
