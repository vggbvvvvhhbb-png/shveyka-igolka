import { rgb, type PDFDocument, type PDFPage, type PDFFont } from "pdf-lib";
import type { ProjectStep } from "@shveyka/core/pattern/contracts";
import type { PdfFonts } from "./font";

/**
 * Инструкция по пошиву: второй артефакт к выкройке.
 *
 * Промт (§12.2) требует отдельные страницы с порядком сборки и книжными
 * приёмами. Шаги берутся из рецепта (`Recipe.steps`) в формате `ProjectStep` —
 * том же, что и у проектов каталога, — поэтому инструкция читается тем же
 * кодом и дополняет страницу проекта, а не живёт отдельно.
 *
 * Модуль ничего не знает про геометрию страницы: её задаёт вызывающий код
 * (в пунктах PDF). Так инструкция не зависит от формата печати и не тянет за
 * собой модуль выкройки.
 */

/** Геометрия страницы инструкции, пункты PDF. */
export type InstructionGeometry = {
  /** Ширина страницы. */
  pageWidthPt: number;
  /** Высота страницы. */
  pageHeightPt: number;
  /** Поле сверху, снизу, слева и справа. */
  marginPt: number;
};

/** Кегль заголовка страницы. */
const TITLE_SIZE = 15;

/** Кегль заголовка шага. */
const STEP_SIZE = 11;

/** Кегль основного текста. */
const TEXT_SIZE = 9.5;

/** Кегль подсказки. */
const TIP_SIZE = 9;

/** Межстрочный интервал, доля от кегля. */
const LINE_GAP = 1.35;

/** Цвет основного текста. */
const COLOR_TEXT = rgb(0.13, 0.12, 0.11);

/** Цвет подсказки: она вторична, но читать её надо. */
const COLOR_TIP = rgb(0.32, 0.3, 0.27);

/** Цвет заголовков. */
const COLOR_HEAD = rgb(0.05, 0.05, 0.05);

/** Цвет линейки-разделителя. */
const COLOR_RULE = rgb(0.78, 0.76, 0.72);

/**
 * Разбивает текст на строки, которые влезают в заданную ширину.
 *
 * pdf-lib не переносит текст сам: длинная строка уедет за поле. Перенос делаем
 * сами, по словам, — так текст остаётся читаемым и предсказуемым.
 */
export function wrapText(font: PDFFont, text: string, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let line = words[0];
    for (const word of words.slice(1)) {
      const candidate = `${line} ${word}`;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        line = candidate;
        continue;
      }
      lines.push(line);
      line = word;
    }
    lines.push(line);
  }
  return lines;
}

/** Курсор по странице: где писать следующую строку. */
type Cursor = {
  page: PDFPage;
  /** Высота, на которой пишется строка (в пунктах от низа листа). */
  y: number;
};

/**
 * Шаги в порядке сборки.
 *
 * Порядок задаёт поле `order`: шаги из разных источников могут прийти
 * вперемешку, а человеку нужен один порядок.
 */
export function orderedSteps(steps: ProjectStep[]): ProjectStep[] {
  return [...steps].sort((a, b) => a.order - b.order);
}

/**
 * Рисует страницы инструкции.
 *
 * Возвращает число добавленных страниц: инструкция дописывается в конец
 * документа, поэтому её объём должен быть виден в счётчике страниц.
 */
export function drawInstructionPages(
  pdf: PDFDocument,
  fonts: PdfFonts,
  steps: ProjectStep[],
  geometry: InstructionGeometry,
  title = "Инструкция по пошиву"
): number {
  if (steps.length === 0) return 0;

  const contentWidth = geometry.pageWidthPt - geometry.marginPt * 2;
  let pages = 0;

  const newPage = (): Cursor => {
    pages += 1;
    const page = pdf.addPage([geometry.pageWidthPt, geometry.pageHeightPt]);
    return { page, y: geometry.pageHeightPt - geometry.marginPt };
  };

  const cursor = newPage();

  const writeLine = (text: string, font: PDFFont, size: number, color = COLOR_TEXT): void => {
    const lineHeight = size * LINE_GAP;
    if (cursor.y - lineHeight < geometry.marginPt) {
      const next = newPage();
      cursor.page = next.page;
      cursor.y = next.y;
    }
    cursor.page.drawText(text, {
      x: geometry.marginPt,
      y: cursor.y - size,
      size,
      font,
      color,
    });
    cursor.y -= lineHeight;
  };

  const writeParagraph = (text: string, font: PDFFont, size: number, color = COLOR_TEXT): void => {
    for (const line of wrapText(font, text, size, contentWidth)) {
      writeLine(line, font, size, color);
    }
  };

  writeLine(title, fonts.bold, TITLE_SIZE, COLOR_HEAD);
  cursor.y -= 4;

  const ordered = orderedSteps(steps);

  for (const step of ordered) {
    writeLine(`${step.order}. ${step.title}`, fonts.bold, STEP_SIZE, COLOR_HEAD);
    writeParagraph(step.description, fonts.regular, TEXT_SIZE);
    if (step.tip) {
      writeParagraph(`Совет: ${step.tip}`, fonts.regular, TIP_SIZE, COLOR_TIP);
    }
    if (typeof step.estimated_minutes === "number") {
      writeParagraph(`Примерно ${step.estimated_minutes} мин`, fonts.regular, TIP_SIZE, COLOR_TIP);
    }
    cursor.y -= 4;
    // Линейка отделяет шаги друг от друга: без неё текст сливается в стену.
    cursor.page.drawLine({
      start: { x: geometry.marginPt, y: cursor.y },
      end: { x: geometry.pageWidthPt - geometry.marginPt, y: cursor.y },
      thickness: 0.5,
      color: COLOR_RULE,
    });
    cursor.y -= 6;
  }

  return pages;
}
