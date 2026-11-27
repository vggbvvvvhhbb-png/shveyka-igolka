import { describe, expect, it } from "vitest";
import type { DesignSpec } from "@shveyka/core/pattern/contracts";
import { buildPatternSet } from "../build";
import { buildPatternPdf, TILE_STEP_MM } from "./pdf";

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
    const pdf = await buildPatternPdf({ pieces: pattern.pieces, fabricWidthMm: 1400 });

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

  it("лист A0 собирается в один файл", async () => {
    const pattern = buildPatternSet({ spec, measurements: { waist: 700 } });
    const pdf = await buildPatternPdf({
      pieces: pattern.pieces,
      format: "a0",
    });
    expect(pdf.tilePages).toBe(1);
  });
});
