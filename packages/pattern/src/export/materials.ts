import { rgb, type PDFDocument, type PDFFont } from "pdf-lib";
import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import type { PdfFonts } from "./font";
import { layoutByMaterial, MATERIAL_LABELS } from "./layout";
import { wrapText, type InstructionGeometry } from "./instruction";

/**
 * Ведомость лекал по материалам.
 *
 * Лекала одного изделия идут из разных тканей: основная, подкладка, прокладка.
 * Без отдельной страницы человек раскроет подкладку из основной ткани, а
 * потом обнаружит, что подкладки не хватило.
 *
 * Страница печатается первой: сначала человек решает, что у него есть, и уже
 * потом смотрит, как детали лежат на полотне.
 */

/** Кегль заголовка страницы. */
const TITLE_SIZE = 15;

/** Кегль названия материала. */
const MATERIAL_SIZE = 11;

/** Кегль основного текста. */
const TEXT_SIZE = 9.5;

/** Межстрочный интервал, доля от кегля. */
const LINE_GAP = 1.35;

/** Цвет основного текста. */
const COLOR_TEXT = rgb(0.13, 0.12, 0.11);

/** Цвет заголовков. */
const COLOR_HEAD = rgb(0.05, 0.05, 0.05);

/** Цвет линейки-разделителя. */
const COLOR_RULE = rgb(0.78, 0.76, 0.72);

/**
 * Рисует страницу «Лекала по материалам».
 *
 * Возвращает число добавленных страниц.
 */
export function drawMaterialsPage(
  pdf: PDFDocument,
  fonts: PdfFonts,
  pieces: PatternPiece[],
  geometry: InstructionGeometry,
  fabricWidthMm?: number,
  title = "Лекала по материалам"
): number {
  if (pieces.length === 0) return 0;

  const contentWidth = geometry.pageWidthPt - geometry.marginPt * 2;
  const page = pdf.addPage([geometry.pageWidthPt, geometry.pageHeightPt]);
  let y = geometry.pageHeightPt - geometry.marginPt;

  const writeLine = (text: string, font: PDFFont, size: number, color = COLOR_TEXT): void => {
    page.drawText(text, {
      x: geometry.marginPt,
      y: y - size,
      size,
      font,
      color,
    });
    y -= size * LINE_GAP;
  };

  const writeParagraph = (text: string, font: PDFFont, size: number, color = COLOR_TEXT): void => {
    for (const line of wrapText(font, text, size, contentWidth)) {
      writeLine(line, font, size, color);
    }
  };

  writeLine(title, fonts.bold, TITLE_SIZE, COLOR_HEAD);
  y -= 4;

  const layouts = layoutByMaterial(pieces, {
    fabricWidthMm: fabricWidthMm ?? 1400,
  });

  for (const layout of layouts) {
    const list = layout.placed
      .map((item) => {
        const cut = item.piece.onFold
          ? `${item.piece.cutCount} по сгибу`
          : `${item.piece.cutCount}`;
        return `Деталь ${item.piece.pieceNumber} — ${item.piece.name} (резать ${cut})`;
      })
      .join("; ");
    writeLine(layout.label, fonts.bold, MATERIAL_SIZE, COLOR_HEAD);
    writeParagraph(list, fonts.regular, TEXT_SIZE);
    writeParagraph(
      `Расход полотна: ${(layout.lengthMm / 1000).toFixed(2)} м при ширине рулона ` +
        `${(layout.fabricWidthMm / 10).toFixed(0)} см.`,
      fonts.regular,
      TEXT_SIZE
    );
    y -= 4;
    page.drawLine({
      start: { x: geometry.marginPt, y },
      end: { x: geometry.pageWidthPt - geometry.marginPt, y },
      thickness: 0.5,
      color: COLOR_RULE,
    });
    y -= 6;
  }

  writeParagraph(
    "Каждое лекало кроится из своей ткани. Подкладка и прокладка идут отдельно: " +
      "они тоньше и обычно уже основной ткани.",
    fonts.regular,
    TEXT_SIZE,
    COLOR_TEXT
  );

  return 1;
}

/** Подписи материалов — переиспользуются в интерфейсе. */
export { MATERIAL_LABELS };
