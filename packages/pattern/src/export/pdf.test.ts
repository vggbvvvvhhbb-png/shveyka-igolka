import { describe, expect, it } from "vitest";
import type { DesignSpec } from "@shveyka/core/pattern/contracts";
import { buildPatternSet } from "../build";
import { tileGrid, TILE_MM } from "../print/tiles";
import { layoutPieces } from "./layout";
import { buildPatternPdf, normalizeSheet, OVERLAP_MM, TILE_STEP_MM } from "./pdf";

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

describe("PDF выкройки", () => {
  it("собирает файл и считает страницы по сетке", async () => {
    const pattern = buildPatternSet({ spec, measurements: { waist: 700 } });
    const pdf = await buildPatternPdf({
      pieces: pattern.pieces,
      fabricWidthMm: 1400,
      format: "a4-tiles",
    });

    const expectedCols = Math.max(1, Math.ceil(pdf.sheet.width / TILE_STEP_MM.x));
    const expectedRows = Math.max(1, Math.ceil(pdf.sheet.height / TILE_STEP_MM.y));
    expect(pdf.tilePages).toBe(expectedCols * expectedRows);
    // Плюс схема раскроя и калибровочный квадрат.
    expect(pdf.pages).toBe(pdf.tilePages + 2);
  });

  it("файл начинается с сигнатуры PDF", async () => {
    const pattern = buildPatternSet({ spec, measurements: { waist: 700 } });
    const pdf = await buildPatternPdf({ pieces: pattern.pieces });
    const header = new TextDecoder().decode(pdf.bytes.slice(0, 5));
    expect(header).toBe("%PDF-");
  });

  it("режим «встык»: листы стыкуются без наложений и без щели", async () => {
    const pattern = buildPatternSet({ spec, measurements: { waist: 700 } });
    const pdf = await buildPatternPdf({
      pieces: pattern.pieces,
      fabricWidthMm: 1400,
      format: "a4-butt",
    });

    const grid = tileGrid(pdf.sheet.width, pdf.sheet.height);
    expect(pdf.tilePages).toBe(grid.cols * grid.rows);
    expect(pdf.pages).toBe(pdf.tilePages + 2);
    // Шаг листа в режиме «встык» равен размеру листа: нахлёста нет вовсе.
    // В режиме с нахлёстом шаг на 10 мм меньше печатного поля.
    expect(TILE_MM.w).toBeGreaterThan(TILE_STEP_MM.x);
    expect(TILE_MM.h).toBeGreaterThan(TILE_STEP_MM.y);
    expect(TILE_MM.w - TILE_STEP_MM.x).toBe(OVERLAP_MM);
  });

  it("режим «встык»: файл начинается с сигнатуры PDF", async () => {
    const pattern = buildPatternSet({ spec, measurements: { waist: 700 } });
    const pdf = await buildPatternPdf({
      pieces: pattern.pieces,
      format: "a4-butt",
    });
    expect(new TextDecoder().decode(pdf.bytes.slice(0, 5))).toBe("%PDF-");
  });

  it("лист A0 собирается в один файл", async () => {
    const pattern = buildPatternSet({ spec, measurements: { waist: 700 } });
    const pdf = await buildPatternPdf({
      pieces: pattern.pieces,
      format: "a0",
    });
    expect(pdf.tilePages).toBe(1);
  });

  it("режим проектора: одна страница с выкройкой плюс схема и калибровка", async () => {
    const pattern = buildPatternSet({ spec, measurements: { waist: 700 } });
    const pdf = await buildPatternPdf({
      pieces: pattern.pieces,
      format: "projector",
    });
    expect(pdf.tilePages).toBe(1);
    expect(pdf.pages).toBe(pdf.tilePages + 2);
    expect(new TextDecoder().decode(pdf.bytes.slice(0, 5))).toBe("%PDF-");
  });

  it("отражение не ломает сборку и не меняет размер раскладки", async () => {
    const pattern = buildPatternSet({ spec, measurements: { waist: 700 } });
    const straight = await buildPatternPdf({ pieces: pattern.pieces, format: "projector" });
    const mirrored = await buildPatternPdf({
      pieces: pattern.pieces,
      format: "projector",
      mirror: true,
    });
    expect(mirrored.pages).toBe(straight.pages);
    // Габариты раскладки не меняются: отражается форма детали, а не раскладка.
    expect(mirrored.sheet.width).toBeCloseTo(straight.sheet.width, 6);
    expect(mirrored.sheet.height).toBeCloseTo(straight.sheet.height, 6);
  });

  it("детали стоят на полотне в тех же координатах, что и сетка листов", () => {
    // Узкое полотно заставляет раскладку переносить детали во второй ряд:
    // там координаты уходят в минус, и детали приходится сдвигать.
    const pattern = buildPatternSet({ spec, measurements: { waist: 700 } });
    const { placed, bbox } = layoutPieces(pattern.pieces, { fabricWidthMm: 400, gapMm: 20 });
    const sheet = normalizeSheet(placed, bbox);

    expect(sheet.placed.length).toBe(placed.length);
    for (const item of sheet.placed) {
      const x0 = item.bbox.minX + item.offset.x;
      const y0 = item.bbox.minY + item.offset.y;
      const x1 = item.bbox.maxX + item.offset.x;
      const y1 = item.bbox.maxY + item.offset.y;
      // Деталь не выходит за полотно: иначе она не попала бы на свой лист.
      expect(x0).toBeGreaterThan(-0.01);
      expect(y0).toBeGreaterThan(-0.01);
      expect(x1).toBeLessThan(sheet.width + 0.01);
      expect(y1).toBeLessThan(sheet.height + 0.01);
    }
  });
});
