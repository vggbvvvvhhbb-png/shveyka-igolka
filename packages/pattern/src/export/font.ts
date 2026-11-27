import fontkit from "@pdf-lib/fontkit";
import type { PDFFont, PDFDocument } from "pdf-lib";
import { SHVEYKA_SANS_TTF, SHVEYKA_SANS_BOLD_TTF } from "./font-data";

/**
 * Шрифт для PDF.
 *
 * Стандартные шрифты PDF (Helvetica и прочие) умеют только латиницу, а подписи
 * выкройки нужны русские. Поэтому используется подмножество DejaVu Sans с
 * кириллицей (собирается скриптом `scripts/build-font.mjs`).
 *
 * Шрифт лежит в модуле как base64, а не читается с диска: бандлер сервера
 * переписывает пути к файлам, а в Docker сборка раскладывается иначе. Данные
 * внутри модуля работают одинаково в любом окружении.
 */

/** Шрифты для подписей. */
export type PdfFonts = {
  regular: PDFFont;
  bold: PDFFont;
};

/**
 * Подключает шрифты к документу.
 *
 * Подмножество встраивается: pdf-lib оставляет только использованные глифы,
 * поэтому PDF не раздувается.
 */
export async function registerPdfFonts(pdf: PDFDocument): Promise<PdfFonts> {
  pdf.registerFontkit(fontkit);
  const regular = await pdf.embedFont(Buffer.from(SHVEYKA_SANS_TTF, "base64"), {
    subset: true,
  });
  const bold = await pdf.embedFont(Buffer.from(SHVEYKA_SANS_BOLD_TTF, "base64"), {
    subset: true,
  });
  return { regular, bold };
}
