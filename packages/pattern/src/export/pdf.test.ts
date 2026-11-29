import { describe, expect, it } from "vitest";
import type { DesignSpec } from "@shveyka/core/pattern/contracts";
import { buildPatternSet } from "../build";
import { puzzleGrid, PUZZLE_TILE_MM } from "../print/tiles";
import { buildPatternPdf, OVERLAP_MM, TILE_STEP_MM } from "./pdf";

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

  it("пазловый режим: листы стыкуются впритык, без наложений", async () => {
    const pattern = buildPatternSet({ spec, measurements: { waist: 700 } });
    const pdf = await buildPatternPdf({
      pieces: pattern.pieces,
      fabricWidthMm: 1400,
      format: "a4-puzzle",
    });

    const grid = puzzleGrid(pdf.sheet.width, pdf.sheet.height);
    expect(pdf.tilePages).toBe(grid.cols * grid.rows);
    expect(pdf.pages).toBe(pdf.tilePages + 2);
    // Листы стыкуются впритык: шаг пазла ровно на величину снятого нахлёста
    // больше, чем шаг листов с наложением.
    expect(PUZZLE_TILE_MM.w - TILE_STEP_MM.x).toBeCloseTo(OVERLAP_MM, 6);
  });

  it("пазловый режим: файл начинается с сигнатуры PDF", async () => {
    const pattern = buildPatternSet({ spec, measurements: { waist: 700 } });
    const pdf = await buildPatternPdf({
      pieces: pattern.pieces,
      format: "a4-puzzle",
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
});
