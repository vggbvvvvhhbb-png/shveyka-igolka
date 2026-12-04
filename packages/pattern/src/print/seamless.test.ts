import { describe, expect, it } from "vitest";
import type { PatternPiece, Point } from "@shveyka/core/pattern/contracts";
import { layoutForPrint, layoutPieces } from "../export/layout";
import { TILE_MM, tileFrames, tileGrid } from "./tiles";
import {
  clipPolylineToBox,
  findSeamCrossings,
  neighboursOf,
  seamsOf,
  verticalSeamJoin,
} from "./seamless";

/** Прямоугольная деталь с заданными границами. */
function rectangle(x0: number, y0: number, x1: number, y1: number): PatternPiece {
  return {
    id: "piece-1",
    name: "Деталь",
    outline: [
      { kind: "line", a: { x: x0, y: y0 }, b: { x: x1, y: y0 }, name: "низ" },
      { kind: "line", a: { x: x1, y: y0 }, b: { x: x1, y: y1 }, name: "бок" },
      { kind: "line", a: { x: x1, y: y1 }, b: { x: x0, y: y1 }, name: "верх" },
      { kind: "line", a: { x: x0, y: y1 }, b: { x: x0, y: y0 }, name: "бок" },
    ],
    seamAllowance: { mm: 10 },
    grain: { from: { x: x0, y: y0 }, to: { x: x0, y: y1 } },
    notches: [],
    darts: [],
    cutCount: 1,
    onFold: false,
    pieceNumber: 1,
    recipeRef: null,
  };
}

/** Точки на линии стыка — по всем пробегам. */
function seamPoints(runs: Point[][], x: number): Point[] {
  return runs.flatMap((run) => run.filter((point) => Math.abs(point.x - x) < 1e-6));
}

describe("бесшовный перенос на листы A4", () => {
  it("соседние листы примыкают без щели и без нахлёста", () => {
    const grid = tileGrid(400, 600);
    const frames = tileFrames(grid);

    // Правый край листа совпадает с левым краем следующего до миллионной
    // доли миллиметра: ни зазора, ни второго слоя бумаги.
    for (let row = 0; row < grid.rows; row += 1) {
      for (let col = 0; col < grid.cols - 1; col += 1) {
        const left = frames[row * grid.cols + col];
        const right = frames[row * grid.cols + col + 1];
        expect(left.box.x1).toBe(right.box.x0);
      }
    }

    for (let row = 0; row < grid.rows - 1; row += 1) {
      for (let col = 0; col < grid.cols; col += 1) {
        const lower = frames[row * grid.cols + col];
        const upper = frames[(row + 1) * grid.cols + col];
        expect(lower.box.y1).toBe(upper.box.y0);
      }
    }
  });

  it("линия детали через стык приходит в ту же точку, с которой ушла", () => {
    // Деталь перекрывает стык между первым и вторым листом.
    const polyline = [
      { x: 150, y: 50 },
      { x: 250, y: 50 },
      { x: 250, y: 150 },
      { x: 150, y: 150 },
      { x: 150, y: 50 },
    ];
    const seamX = TILE_MM.w;

    const left = clipPolylineToBox(polyline, {
      x0: 0,
      y0: 0,
      x1: seamX,
      y1: TILE_MM.h,
    });
    const right = clipPolylineToBox(polyline, {
      x0: seamX,
      y0: 0,
      x1: seamX * 2,
      y1: TILE_MM.h,
    });

    const leftSeam = seamPoints(left, seamX);
    const rightSeam = seamPoints(right, seamX);
    expect(leftSeam).toHaveLength(2);
    expect(rightSeam).toHaveLength(2);

    // Точки перехода совпадают с обеих сторон: стык не рвёт чертёж.
    for (const point of leftSeam) {
      const twin = rightSeam.find((other) => Math.abs(other.y - point.y) < 1e-6);
      expect(twin).toBeDefined();
      expect(twin!.x).toBeCloseTo(point.x, 6);
    }
  });

  it("точка перехода через стык находится на общем отрезке стыка", () => {
    const polyline = [
      { x: 150, y: 50 },
      { x: 250, y: 50 },
      { x: 250, y: 150 },
      { x: 150, y: 150 },
      { x: 150, y: 50 },
    ];
    const join = verticalSeamJoin(polyline, TILE_MM.w, 0, TILE_MM.h);
    expect(join).not.toBeNull();
    expect(join!.x).toBeCloseTo(TILE_MM.w, 6);
    expect(join!.y).toBeCloseTo(50, 6);
  });

  it("отрезок, лежащий на линии стыка, считается переходом через стык", () => {
    // Контур идёт по самой линии стыка: обычного пересечения нет, но человек
    // всё равно должен знать, что линия проходит через стык (A13).
    const polyline = [
      { x: 150, y: 50 },
      { x: TILE_MM.w, y: 50 },
      { x: TILE_MM.w, y: 150 },
      { x: 150, y: 150 },
    ];
    const join = verticalSeamJoin(polyline, TILE_MM.w, 0, TILE_MM.h);
    expect(join).not.toBeNull();
    expect(join!.x).toBeCloseTo(TILE_MM.w, 6);
  });

  it("П-образный контур даёт два независимых участка, а не хорду между ними", () => {
    // П-образный контур: две ножки уходят за нижний край листа, а перемычка
    // между ними целиком вне листа. Склеивать её с ножками нельзя — на
    // чертеже появилась бы ложная горизонтальная перемычка (A13).
    const polyline = [
      { x: 50, y: 50 },
      { x: 50, y: TILE_MM.h + 125 },
      { x: 160, y: TILE_MM.h + 125 },
      { x: 160, y: 50 },
    ];
    const sheet = { x0: 0, y0: 0, x1: TILE_MM.w, y1: TILE_MM.h };

    const runs = clipPolylineToBox(polyline, sheet);

    // Два участка: перемычка вне листа, и склеивать нечего.
    expect(runs).toHaveLength(2);
    expect(runs.map((run) => run.length)).toEqual([2, 2]);

    // В каждом участке — одна ножка: общей перемычки через лист нет.
    for (const run of runs) {
      const xs = [...new Set(run.map((point) => Math.round(point.x)))];
      expect(xs).toHaveLength(1);
    }

    // Ножки обрезаны ровно по краю листа.
    for (const run of runs) {
      for (const point of run) {
        expect(point.y).toBeLessThanOrEqual(TILE_MM.h + 1e-6);
      }
    }
  });

  it("модуль находит, через какие стыки проходит контур детали", () => {
    const grid = tileGrid(400, 275);
    const crossings = findSeamCrossings(
      [{ piece: rectangle(150, 50, 250, 150), offset: { x: 0, y: 0 } }],
      grid
    );

    expect(crossings).toHaveLength(1);
    expect(crossings[0].seam.axis).toBe("vertical");
    expect(crossings[0].seam.at).toBe(TILE_MM.w);
    expect(crossings[0].seam.before).toBe("A01");
    expect(crossings[0].seam.after).toBe("A02");
    expect(crossings[0].points).toHaveLength(2);
  });

  it("деталь целиком на одном листе стыки не пересекает", () => {
    const grid = tileGrid(400, 275);
    const crossings = findSeamCrossings(
      [{ piece: rectangle(10, 10, 100, 100), offset: { x: 0, y: 0 } }],
      grid
    );
    expect(crossings).toHaveLength(0);
  });

  it("соседи листа известны, а у края полотна соседа нет", () => {
    const grid = tileGrid(400, 550);
    const corner = neighboursOf(grid, 0, 0);
    expect(corner.code).toBe("A01");
    expect(corner.left).toBeNull();
    expect(corner.bottom).toBeNull();
    expect(corner.right).toBe("A02");
    expect(corner.top).toBe("B01");

    const middle = neighboursOf(grid, 0, 1);
    expect(middle.left).toBe("A01");
    expect(middle.right).toBe("A03");
  });

  it("внутренние стыки считаются по сетке, край полотна стыком не считается", () => {
    const grid = tileGrid(400, 550);
    const seams = seamsOf(grid);
    // Сетка 3×2: два вертикальных стыка в каждом ряду и три горизонтальных.
    expect(seams.filter((seam) => seam.axis === "vertical")).toHaveLength(4);
    expect(seams.filter((seam) => seam.axis === "horizontal")).toHaveLength(3);
  });
});

describe("раскладка под печать", () => {
  it("полотно подгоняется под целое число листов", () => {
    const piece = rectangle(0, 0, 400, 300);
    const layout = layoutForPrint([piece], { maxWidthMm: 1400, gapMm: 20 });

    expect(layout.columns).toBeGreaterThanOrEqual(1);
    expect(layout.rows).toBeGreaterThanOrEqual(1);
    // Полотно не шире рулона и не длиннее, чем нужно.
    expect(layout.bbox.width).toBeLessThanOrEqual(1400);
  });

  it("листов выходит не больше, чем при раскладке по всей ширине рулона", () => {
    const pieces = [
      rectangle(0, 0, 300, 400),
      rectangle(0, 0, 200, 250),
      rectangle(0, 0, 180, 300),
    ];

    const wide = layoutPieces(pieces, { fabricWidthMm: 1400, gapMm: 20 });
    const wideSheets =
      Math.ceil(wide.bbox.width / TILE_MM.w) * Math.ceil(wide.bbox.height / TILE_MM.h);

    const compact = layoutForPrint(pieces, { maxWidthMm: 1400, gapMm: 20 });
    expect(compact.sheets).toBeLessThanOrEqual(wideSheets);
  });

  it("раскладка помещается в заданную ширину рулона", () => {
    const pieces = [rectangle(0, 0, 300, 400), rectangle(0, 0, 300, 400)];
    const layout = layoutForPrint(pieces, { maxWidthMm: 700, gapMm: 20 });
    expect(layout.bbox.width).toBeLessThanOrEqual(700);
  });
});
