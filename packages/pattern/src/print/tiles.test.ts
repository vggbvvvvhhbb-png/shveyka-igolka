import { describe, expect, it } from "vitest";
import {
  TILE_GRID_STEP_MM,
  TILE_MARGIN_MM,
  TILE_MM,
  tileCode,
  tileFrame,
  tileFrames,
  tileGrid,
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

describe("раскладка листов встык", () => {
  it("считает сетку листов под полотно", () => {
    const grid = tileGrid(400, 300);
    expect(grid.cols).toBe(Math.ceil(400 / TILE_MM.w));
    expect(grid.rows).toBe(Math.ceil(300 / TILE_MM.h));
    expect(grid.width).toBe(grid.cols * TILE_MM.w);
    expect(grid.height).toBe(grid.rows * TILE_MM.h);
  });

  it("лист — ровный прямоугольник, без зазубрин", () => {
    const grid = tileGrid(400, 300);
    const frame = tileFrame(grid, 0, 0);
    expect(frame.corners).toHaveLength(4);
    // Углы лежат ровно на границах листа: край ровный, резать нечего.
    const xs = frame.corners.map((point) => point.x);
    const ys = frame.corners.map((point) => point.y);
    expect(Math.min(...xs)).toBeCloseTo(frame.box.x0, 6);
    expect(Math.max(...xs)).toBeCloseTo(frame.box.x1, 6);
    expect(Math.min(...ys)).toBeCloseTo(frame.box.y0, 6);
    expect(Math.max(...ys)).toBeCloseTo(frame.box.y1, 6);
  });

  it("шаг сетки равен размеру листа: наложения и щели нет", () => {
    const grid = tileGrid(400, 300);
    const left = tileFrame(grid, 0, 0);
    const right = tileFrame(grid, 0, 1);
    // Правый край левого листа совпадает с левым краем правого.
    expect(left.box.x1).toBeCloseTo(right.box.x0, 6);
    // Площади листов в сумме равны площади полотна: ни щелей, ни наложений.
    const total = tileFrames(grid).reduce((sum, frame) => sum + polygonArea(frame.corners), 0);
    expect(total).toBeCloseTo(grid.width * grid.height, 6);
  });

  it("даёт листу трёхзначный код", () => {
    const grid = tileGrid(400, 300);
    expect(tileCode(grid, 0, 0)).toBe("A01");
    expect(tileCode(grid, 1, 2)).toBe("B03");
    expect(tileCode(grid, 0, 0)).toHaveLength(3);
  });

  it("коды листов не повторяются", () => {
    const grid = tileGrid(2000, 2000);
    const codes = tileFrames(grid).map((frame) => frame.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("обе стороны листа кратны шагу миллиметровки", () => {
    // Иначе миллиметровка на стыке листов не совпала бы с краем.
    expect(TILE_MM.w % TILE_GRID_STEP_MM).toBe(0);
    expect(TILE_MM.h % TILE_GRID_STEP_MM).toBe(0);
  });

  it("лист помещается на A4 вместе с полями", () => {
    // Печатное поле ровно вписано в страницу: поля одинаковые со всех сторон,
    // поэтому все листы обрезаются одинаково и стопку можно резать одним махом.
    expect(TILE_MARGIN_MM.x * 2 + TILE_MM.w).toBe(210);
    expect(TILE_MARGIN_MM.y * 2 + TILE_MM.h).toBe(297);
  });
});
