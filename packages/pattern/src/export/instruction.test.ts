import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import type { DesignSpec } from "@shveyka/core/pattern/contracts";
import { buildPatternSet } from "../build";
import { SLIP_SEWING_STEPS } from "../recipes/slip-ics";
import { registerPdfFonts } from "./font";
import { drawInstructionPages, orderedSteps, wrapText } from "./instruction";
import { buildPatternPdf } from "./pdf";

const spec: DesignSpec = {
  garment: "circle-skirt",
  silhouette: "circle",
  waistFinish: "band",
  dartPlacement: "none",
  sleeve: "none",
  collar: "none",
  closure: "none",
  lengthMm: 900,
  easeProfile: "classic",
  seamAllowanceMm: 10,
};

/** Геометрия страницы инструкции для тестов, пункты PDF. */
const geometry = {
  pageWidthPt: 595,
  pageHeightPt: 842,
  marginPt: 28,
};

describe("инструкция по пошиву", () => {
  it("шаги идут в порядке сборки", () => {
    const shuffled = [
      { order: 3, title: "Третий", description: "" },
      { order: 1, title: "Первый", description: "" },
      { order: 2, title: "Второй", description: "" },
    ];
    expect(orderedSteps(shuffled).map((step) => step.order)).toEqual([1, 2, 3]);
  });

  it("длинный текст переносится по словам и не выходит за поле", async () => {
    const pdf = await PDFDocument.create();
    const fonts = await registerPdfFonts(pdf);
    const lines = wrapText(
      fonts.regular,
      "Сшейте боковые линии выше и ниже вытачки французским швом, в готовом виде он должен быть шириной в четверть дюйма.",
      9.5,
      200
    );
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) {
      expect(fonts.regular.widthOfTextAtSize(line, 9.5)).toBeLessThanOrEqual(200);
    }
  });

  it("пустые шаги не добавляют страниц", async () => {
    const pdf = await PDFDocument.create();
    const fonts = await registerPdfFonts(pdf);
    const before = pdf.getPageCount();
    const added = drawInstructionPages(pdf, fonts, [], geometry);
    expect(added).toBe(0);
    expect(pdf.getPageCount()).toBe(before);
  });

  it("шаги комбинации печатаются в PDF с выкройкой", async () => {
    const pattern = buildPatternSet({ spec, measurements: { waist: 700 } });
    const plain = await buildPatternPdf({ pieces: pattern.pieces, format: "a4-butt" });
    const withSteps = await buildPatternPdf({
      pieces: pattern.pieces,
      format: "a4-butt",
      steps: SLIP_SEWING_STEPS,
    });
    // Страницы инструкции добавлены, а тайлы выкройки не изменились.
    expect(withSteps.pages).toBeGreaterThan(plain.pages);
    expect(withSteps.tilePages).toBe(plain.tilePages);
  });

  it("инструкция длиннее страницы занимает несколько страниц", async () => {
    const pdf = await PDFDocument.create();
    const fonts = await registerPdfFonts(pdf);
    const many = Array.from({ length: 30 }, (_, index) => ({
      order: index + 1,
      title: `Шаг ${index + 1}`,
      description:
        "Описание шага: сшить, приметать, проверить, закрепить. Текст достаточной длины, чтобы занять несколько строк на странице.",
      tip: "Подсказка к шагу: проверьте всё на макете.",
    }));
    const added = drawInstructionPages(pdf, fonts, many, geometry);
    expect(added).toBeGreaterThan(1);
    expect(pdf.getPageCount()).toBe(added);
  });
});
