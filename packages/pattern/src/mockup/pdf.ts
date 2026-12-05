import { rgb, type PDFDocument, type PDFFont, type PDFPage } from "pdf-lib";
import type { MockupPlan } from "@shveyka/core/mockup/contracts";
import { MOCKUP_STAGES, MOCKUP_STAGE_LABELS } from "@shveyka/core/mockup/contracts";
import type { PdfFonts } from "../export/font";
import { wrapText, type InstructionGeometry } from "../export/instruction";

/**
 * Страницы комплекта макета: титул, протокол и журнал.
 *
 * Три раздела, которые превращают выкройку в макет: что печатать, что
 * проверять и куда записывать, что не село.
 *
 * Шрифт здесь тот же, что и у чертежа, — подмножество DejaVu Sans с
 * кириллицей. Поэтому текст ограничен набором глифов: ни «□», ни «×», ни
 * «→» в подписях нет, отметки рисуются линиями, а не символами.
 */

/** Кегль заголовка раздела. */
const TITLE_SIZE = 15;

/** Кегль заголовка подраздела. */
const HEAD_SIZE = 11;

/** Кегль основного текста. */
const TEXT_SIZE = 9.5;

/** Кегль мелкой подписи. */
const SMALL_SIZE = 8.5;

/** Межстрочный интервал, доля кегля. */
const LINE_GAP = 1.35;

/** Цвет основного текста. */
const COLOR_TEXT = rgb(0.13, 0.12, 0.11);

/** Цвет заголовков. */
const COLOR_HEAD = rgb(0.05, 0.05, 0.05);

/** Цвет служебной подписи. */
const COLOR_MUTED = rgb(0.38, 0.36, 0.33);

/** Цвет линейки-разделителя. */
const COLOR_RULE = rgb(0.78, 0.76, 0.72);

/** Размер квадратика отметки, пункты. */
const BOX_SIZE = 7;

/** Отступ текста после квадратика, пункты. */
const BOX_GAP = 4;

/** Сколько строк под запись в журнале. */
const JOURNAL_ROWS = 12;

/** Писатель страниц: держит курсор и сам переносит текст на следующий лист. */
class Writer {
  private cursor: { page: PDFPage; y: number };
  private pages = 0;

  constructor(
    private readonly pdf: PDFDocument,
    readonly fonts: PdfFonts,
    readonly geometry: InstructionGeometry
  ) {
    this.cursor = this.newPage();
  }

  /** Заводит новую страницу. */
  private newPage(): { page: PDFPage; y: number } {
    this.pages += 1;
    const page = this.pdf.addPage([this.geometry.pageWidthPt, this.geometry.pageHeightPt]);
    return { page, y: this.geometry.pageHeightPt - this.geometry.marginPt };
  }

  /** Сколько страниц занято. */
  get count(): number {
    return this.pages;
  }

  /** Пишет строку; при нехватке места переходит на следующую страницу. */
  line(text: string, font: PDFFont, size: number, color = COLOR_TEXT, indent = 0): void {
    const lineHeight = size * LINE_GAP;
    if (this.cursor.y - lineHeight < this.geometry.marginPt) {
      this.cursor = this.newPage();
    }
    this.cursor.page.drawText(text, {
      x: this.geometry.marginPt + indent,
      y: this.cursor.y - size,
      size,
      font,
      color,
    });
    this.cursor.y -= lineHeight;
  }

  /** Пишет абзац с переносом по словам. */
  paragraph(text: string, font: PDFFont, size: number, color = COLOR_TEXT, indent = 0): void {
    const width = this.geometry.pageWidthPt - this.geometry.marginPt * 2 - indent;
    for (const line of wrapText(font, text, size, width)) {
      this.line(line, font, size, color, indent);
    }
  }

  /** Заголовок раздела с линейкой под ним. */
  section(title: string): void {
    this.line(title, this.fonts.bold, HEAD_SIZE, COLOR_HEAD);
    this.space(2);
    this.rule();
    this.space(6);
  }

  /** Линейка-разделитель. */
  rule(): void {
    this.cursor.page.drawLine({
      start: { x: this.geometry.marginPt, y: this.cursor.y },
      end: { x: this.geometry.pageWidthPt - this.geometry.marginPt, y: this.cursor.y },
      thickness: 0.5,
      color: COLOR_RULE,
    });
  }

  /** Отступ. */
  space(height: number): void {
    this.cursor.y -= height;
  }

  /**
   * Квадратик отметки на текущей высоте.
   *
   * Рисуется линиями, а не символом: в подмножестве шрифта нет знака «□», и
   * подставлять его в текст значит уронить сборку PDF.
   */
  markBox(): void {
    this.cursor.page.drawRectangle({
      x: this.geometry.marginPt,
      y: this.cursor.y - BOX_SIZE,
      width: BOX_SIZE,
      height: BOX_SIZE,
      borderWidth: 0.6,
      borderColor: COLOR_MUTED,
    });
  }
}

/** Метры с двумя знаками: «1,42 м». */
function meters(mm: number): string {
  return `${(mm / 1000).toFixed(2).replace(".", ",")} м`;
}

/** Сантиметры: «140 см». */
function centimeters(mm: number): string {
  return `${Math.round(mm / 10)} см`;
}

/** Титул комплекта: что печатать, что кроить, в каком порядке шить. */
function drawCover(writer: Writer, plan: MockupPlan): void {
  writer.line(`Комплект макета: ${plan.designLabel}`, writer.fonts.bold, TITLE_SIZE, COLOR_HEAD);
  writer.paragraph(plan.attribution, writer.fonts.regular, SMALL_SIZE, COLOR_MUTED);
  writer.space(4);

  writer.section("Печать");
  writer.paragraph(
    `Формат: ${plan.print.format}. Ширина ткани: ${centimeters(plan.print.fabricWidthMm)}. ` +
      `Калибровочный квадрат: ${plan.print.calibrationSquareMm} мм, допуск ` +
      `${String(plan.print.calibrationToleranceMm).replace(".", ",")} мм. ` +
      "Печатать в масштабе 100 %, без подгонки под страницу.",
    writer.fonts.regular,
    TEXT_SIZE
  );
  if (plan.print.pages !== undefined) {
    const sheet =
      plan.print.sheetWidthMm !== undefined && plan.print.sheetHeightMm !== undefined
        ? `Полотно раскладки: ${Math.round(plan.print.sheetWidthMm)} на ${Math.round(
            plan.print.sheetHeightMm
          )} мм. `
        : "Полотно раскладки не измерено. ";
    writer.paragraph(
      `Чертёж занимает ${plan.print.pages} страниц, из них ${plan.print.tilePages ?? 0} — ` +
        `с деталями. ${sheet}Протокол и журнал идут следом, калибровочный квадрат — последним листом.`,
      writer.fonts.regular,
      TEXT_SIZE
    );
  }

  writer.section("Раскрой");
  for (const item of plan.cutPlan) {
    writer.paragraph(
      `${item.label}: детали ${item.pieceNumbers.join(", ")} — расход ${meters(item.lengthMm)} ` +
        `при ширине рулона ${centimeters(item.fabricWidthMm)}.`,
      writer.fonts.regular,
      TEXT_SIZE
    );
  }
  for (const piece of plan.pieces) {
    const cut = piece.onFold ? "1 по сгибу" : String(piece.cutCount);
    writer.paragraph(
      `Деталь ${piece.pieceNumber} — ${piece.name}: резать ${cut}, ` +
        `${piece.widthMm} на ${piece.heightMm} мм, припуск ${piece.seamAllowanceMm} мм, ` +
        `надсечек ${piece.notches}${piece.hasGrainline ? ", долевая есть" : ", долевой нет"}.`,
      writer.fonts.regular,
      SMALL_SIZE,
      COLOR_MUTED
    );
  }

  writer.section("Порядок сборки");
  if (plan.assembly.length === 0) {
    writer.paragraph(
      "Граф швов у этой формы пуст: порядок сборки определяет сама конструкция поставщика, " +
        "а не мы. Сшивайте по инструкции к дизайну.",
      writer.fonts.regular,
      TEXT_SIZE,
      COLOR_MUTED
    );
  }
  for (const step of plan.assembly) {
    writer.paragraph(
      `${step.order}. ${step.title}. Детали: ${step.pieceNumbers.join(", ")}.` +
        (step.note ? ` ${step.note}` : ""),
      writer.fonts.regular,
      TEXT_SIZE
    );
  }

  writer.section("Статус комплекта");
  if (plan.status.blockers.length === 0) {
    writer.paragraph(
      "Ошибок контролёра нет: комплект можно печатать.",
      writer.fonts.regular,
      TEXT_SIZE
    );
  }
  for (const item of plan.status.blockers) {
    writer.paragraph(`Мешает: ${item}`, writer.fonts.regular, TEXT_SIZE);
  }
  for (const item of plan.status.warnings) {
    writer.paragraph(`Предупреждение: ${item}`, writer.fonts.regular, TEXT_SIZE);
  }
  for (const item of plan.status.unverifiable) {
    writer.paragraph(`Непроверяемо: ${item}`, writer.fonts.regular, TEXT_SIZE, COLOR_MUTED);
  }
}

/** Протокол: что проверить на каждой стадии. */
function drawProtocol(writer: Writer, plan: MockupPlan): void {
  for (const stage of MOCKUP_STAGES) {
    const checks = plan.checklist.filter((check) => check.stage === stage);
    if (checks.length === 0) continue;
    writer.section(MOCKUP_STAGE_LABELS[stage]);
    for (const check of checks) {
      writer.markBox();
      writer.line(
        `${check.blocking ? "Важно" : "Проверить"}: ${check.title}`,
        writer.fonts.bold,
        TEXT_SIZE,
        COLOR_HEAD,
        BOX_SIZE + BOX_GAP
      );
      writer.paragraph(
        `Как: ${check.how}`,
        writer.fonts.regular,
        SMALL_SIZE,
        COLOR_MUTED,
        BOX_SIZE + BOX_GAP
      );
      writer.paragraph(
        `Ожидание: ${check.expected}`,
        writer.fonts.regular,
        SMALL_SIZE,
        COLOR_MUTED,
        BOX_SIZE + BOX_GAP
      );
      writer.space(3);
    }
  }
}

/** Журнал: таблица для рукописных записей. */
function drawJournal(writer: Writer, plan: MockupPlan): void {
  writer.section("Журнал макета");
  writer.paragraph(
    `Изделие: ${plan.designLabel}. Записывайте сюда, что не село и что меняете. ` +
      "Каждая запись — это правка, которую потом можно перенести в профиль.",
    writer.fonts.regular,
    TEXT_SIZE
  );
  writer.space(4);

  writer.line("Дата", writer.fonts.bold, SMALL_SIZE, COLOR_HEAD);
  writer.line("Стадия", writer.fonts.bold, SMALL_SIZE, COLOR_HEAD, 30);
  writer.line("Что не село", writer.fonts.bold, SMALL_SIZE, COLOR_HEAD, 96);
  writer.line("Что меняем", writer.fonts.bold, SMALL_SIZE, COLOR_HEAD, 250);
  writer.rule();
  for (let row = 0; row < JOURNAL_ROWS; row += 1) {
    writer.space(16);
    writer.rule();
  }
  writer.space(4);
  writer.paragraph(
    `Стадии: ${MOCKUP_STAGES.map((stage) => MOCKUP_STAGE_LABELS[stage].toLowerCase()).join(", ")}.`,
    writer.fonts.regular,
    SMALL_SIZE,
    COLOR_MUTED
  );
}

/**
 * Рисует страницы комплекта макета.
 *
 * Возвращает число добавленных страниц: объём комплекта должен быть виден в
 * счётчике страниц PDF.
 */
export function drawMockupPages(
  pdf: PDFDocument,
  fonts: PdfFonts,
  plan: MockupPlan,
  geometry: InstructionGeometry
): number {
  const writer = new Writer(pdf, fonts, geometry);
  drawCover(writer, plan);
  writer.space(6);
  drawProtocol(writer, plan);
  writer.space(6);
  drawJournal(writer, plan);
  return writer.count;
}
