import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import type { PatternFormat } from "@shveyka/core/pattern/format";
import { PDFDocument, rgb, type PDFPage } from "pdf-lib";
import { arcSweep, type BBox, type Point, type Segment } from "../geometry/path";
import { mirrorPiece } from "../geometry/mirror";
import { registerPdfFonts, type PdfFonts } from "./font";
import { layoutPieces, type PlacedPiece } from "./layout";
import { pieceAllowance } from "./svg";

/**
 * Печать выкройки в PDF 1:1.
 *
 * Ключевое: печатается не картинка, а вектор. Страница A4 (210×297 мм),
 * печатное поле 190×277 мм, нахлёст 10 мм на склейку, шаг сетки 180×267 мм.
 * Число страниц считается по сетке: `ceil(W / 180) × ceil(H / 267)`.
 *
 * Печать всегда в миллиметрах: PDF считает в пунктах, `pt = mm × 72 / 25.4`.
 */

/** Пункт в миллиметрах. */
export const PT_PER_MM = 72 / 25.4;

/** Размер страницы A4, миллиметры. */
export const A4 = { w: 210, h: 297 };

/** Размер листа A0, миллиметры. */
export const A0 = { w: 841, h: 1189 };

/** Поля печатного поля, миллиметры. */
export const PAGE_MARGIN_MM = 10;

/** Нахлёст для склейки, миллиметры. */
export const OVERLAP_MM = 10;

/** Шаг сетки страниц: печатное поле минус нахлёст. */
export const TILE_STEP_MM = {
  x: A4.w - PAGE_MARGIN_MM * 2 - OVERLAP_MM,
  y: A4.h - PAGE_MARGIN_MM * 2 - OVERLAP_MM,
};

/** Печатное поле страницы, миллиметры. */
export const PRINTABLE_MM = {
  w: A4.w - PAGE_MARGIN_MM * 2,
  h: A4.h - PAGE_MARGIN_MM * 2,
};

/** Сторона калибровочного квадрата, миллиметры. */
export const CALIBRATION_MM = 100;

/** Цвета линий. */
const COLOR_CUT = rgb(0.05, 0.05, 0.05);
const COLOR_ALLOWANCE = rgb(0.45, 0.45, 0.45);
const COLOR_MARK = rgb(0.05, 0.05, 0.05);
const COLOR_TEXT = rgb(0.1, 0.1, 0.1);

/** Толщины линий, миллиметры. */
const THICKNESS = {
  cut: 0.35,
  allowance: 0.2,
  mark: 0.3,
  grid: 0.15,
};

/** Формат печати. Словарь общий с ядром — его читают и веб, и бот. */
export type { PatternFormat };

export type BuildPdfInput = {
  pieces: PatternPiece[];
  format?: PatternFormat;
  /** Ширина полотна для раскладки, миллиметры. */
  fabricWidthMm?: number;
  /** Заголовок документа. */
  title?: string;
  /**
   * Отразить детали по вертикальной оси.
   *
   * Нужно проектору: он переворачивает изображение, и без отражения деталь
   * придётся вырезать зеркально. Раскладка при этом не меняется — меняется
   * только форма деталей.
   */
  mirror?: boolean;
};

/** Что получилось напечатать. */
export type PatternPdf = {
  bytes: Uint8Array;
  /** Сколько страниц с тайлами (без схемы и калибровки). */
  tilePages: number;
  /** Всего страниц в файле. */
  pages: number;
  /** Размер раскладки, миллиметры. */
  sheet: { width: number; height: number };
};

/**
 * Собирает PDF с выкройкой.
 *
 * Порядок страниц: схема сборки → тайлы → калибровочный квадрат. Квадрат
 * последний не случайно: его проверяют первым, перед раскроем ткани.
 */
export async function buildPatternPdf(input: BuildPdfInput): Promise<PatternPdf> {
  const format = input.format ?? "a4-tiles";
  const pdf = await PDFDocument.create();
  const fonts = await registerPdfFonts(pdf);
  pdf.setTitle(input.title ?? "Выкройка");
  pdf.setProducer("Швейка");
  pdf.setCreator("Швейка");

  const { placed, bbox } = layoutPieces(
    input.mirror ? input.pieces.map(mirrorPiece) : input.pieces,
    {
      fabricWidthMm: input.fabricWidthMm ?? 1400,
      gapMm: 20,
    }
  );

  const sheet = normalizeSheet(placed, bbox);

  // Схема сборки: как детали лежат на полотне.
  drawMapPage(pdf, fonts, placed, sheet, input.title);

  let tilePages = 0;
  if (format === "a4-tiles") {
    tilePages = drawTiles(pdf, fonts, placed, sheet);
  } else if (format === "a0") {
    tilePages = drawA0(pdf, fonts, placed, sheet);
  } else {
    tilePages = drawProjector(pdf, fonts, placed, sheet);
  }

  drawCalibrationPage(pdf, fonts);

  const bytes = await pdf.save();
  return {
    bytes,
    tilePages,
    pages: pdf.getPageCount(),
    sheet: { width: sheet.width, height: sheet.height },
  };
}

/** Раскладка, приведённая к началу координат. */
type Sheet = {
  placed: PlacedPiece[];
  width: number;
  height: number;
};

function normalizeSheet(placed: PlacedPiece[], bbox: BBox): Sheet {
  const shiftX = -bbox.minX;
  const shiftY = -bbox.minY;
  return {
    placed: placed.map((item) => ({
      ...item,
      offset: { x: item.offset.x + shiftX, y: item.offset.y + shiftY },
    })),
    width: bbox.maxX - bbox.minX,
    height: bbox.maxY - bbox.minY,
  };
}

/** Перевод точки детали в координаты страницы, пункты PDF. */
type Mapper = (point: Point) => { x: number; y: number };

/** Рисует отрезок. */
function drawSegment(
  page: PDFPage,
  segment: Segment,
  map: Mapper,
  thickness: number,
  color = COLOR_CUT,
  dash?: number[]
): void {
  if (segment.kind === "line") {
    page.drawLine({
      start: map(segment.a),
      end: map(segment.b),
      thickness: thickness * PT_PER_MM,
      color,
      ...(dash ? { dashArray: dash.map((value) => value * PT_PER_MM) } : {}),
    });
    return;
  }
  if (segment.kind === "arc") {
    // Дугу рисуем ломаной: так PDF остаётся обычным вектором, а принтер не
    // спорит с кривыми Безье.
    const sweep = arcSweep(segment);
    const steps = Math.max(8, Math.ceil(Math.abs(sweep) / 0.06));
    let previous: Point | null = null;
    for (let i = 0; i <= steps; i += 1) {
      const angle = segment.from + (sweep * i) / steps;
      const point = {
        x: segment.center.x + segment.r * Math.cos(angle),
        y: segment.center.y + segment.r * Math.sin(angle),
      };
      if (previous) {
        page.drawLine({
          start: map(previous),
          end: map(point),
          thickness: thickness * PT_PER_MM,
          color,
          ...(dash ? { dashArray: dash.map((value) => value * PT_PER_MM) } : {}),
        });
      }
      previous = point;
    }
    return;
  }
  // Кубическая Безье: аппроксимируем ломаной по той же схеме, что и дуга.
  const steps = 24;
  let previous: Point | null = null;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const u = 1 - t;
    const w0 = u * u * u;
    const w1 = 3 * u * u * t;
    const w2 = 3 * u * t * t;
    const w3 = t * t * t;
    const point = {
      x: w0 * segment.a.x + w1 * segment.c1.x + w2 * segment.c2.x + w3 * segment.b.x,
      y: w0 * segment.a.y + w1 * segment.c1.y + w2 * segment.c2.y + w3 * segment.b.y,
    };
    if (previous) {
      page.drawLine({
        start: map(previous),
        end: map(point),
        thickness: thickness * PT_PER_MM,
        color,
      });
    }
    previous = point;
  }
}

/** Рисует контур детали: линию сшивания, припуск, надсечки, долевую, сгиб. */
function drawPiece(
  page: PDFPage,
  piece: PatternPiece,
  map: Mapper,
  options: { allowance?: boolean; thick?: boolean } = {}
): void {
  for (const segment of piece.outline) {
    drawSegment(page, segment, map, options.thick ? THICKNESS.cut * 2 : THICKNESS.cut, COLOR_CUT);
  }

  if (options.allowance !== false) {
    const allowance = pieceAllowance(piece);
    if (allowance) {
      for (const segment of allowance) {
        drawSegment(page, segment, map, THICKNESS.allowance, COLOR_ALLOWANCE, [3, 2]);
      }
    }
  }

  for (const notch of piece.notches) {
    const segment = piece.outline.find((item) => item.name === notch.edge);
    if (!segment) continue;
    const point = pointOn(segment, notch.t);
    const tangent = tangentOn(segment, notch.t);
    const normal = { x: -tangent.y, y: tangent.x };
    const half = 4;
    drawSegment(
      page,
      {
        kind: "line",
        a: { x: point.x - normal.x * half, y: point.y - normal.y * half },
        b: { x: point.x + normal.x * half, y: point.y + normal.y * half },
      },
      map,
      THICKNESS.mark,
      COLOR_MARK
    );
  }

  if (piece.foldLine) {
    drawSegment(
      page,
      { kind: "line", a: piece.foldLine.from, b: piece.foldLine.to },
      map,
      THICKNESS.mark,
      COLOR_MARK,
      [6, 2, 2, 2]
    );
  }

  drawGrain(page, piece, map);
}

/** Долевая: стрелка с двумя перьями. */
function drawGrain(page: PDFPage, piece: PatternPiece, map: Mapper): void {
  const { from, to } = piece.grain;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length < 1) return;
  const ux = dx / length;
  const uy = dy / length;
  const head = Math.min(14, length / 2);
  const base = { x: to.x - ux * head, y: to.y - uy * head };
  const perp = { x: -uy, y: ux };
  const half = head * 0.45;

  drawSegment(page, { kind: "line", a: from, b: to }, map, THICKNESS.mark, COLOR_MARK);
  drawSegment(
    page,
    {
      kind: "line",
      a: { x: base.x + perp.x * half, y: base.y + perp.y * half },
      b: to,
    },
    map,
    THICKNESS.mark,
    COLOR_MARK
  );
  drawSegment(
    page,
    {
      kind: "line",
      a: { x: base.x - perp.x * half, y: base.y - perp.y * half },
      b: to,
    },
    map,
    THICKNESS.mark,
    COLOR_MARK
  );
}

/** Точка на сегменте. */
function pointOn(segment: Segment, t: number): Point {
  if (segment.kind === "line") {
    return {
      x: segment.a.x + (segment.b.x - segment.a.x) * t,
      y: segment.a.y + (segment.b.y - segment.a.y) * t,
    };
  }
  if (segment.kind === "arc") {
    const sweep = arcSweep(segment);
    const angle = segment.from + sweep * t;
    return {
      x: segment.center.x + segment.r * Math.cos(angle),
      y: segment.center.y + segment.r * Math.sin(angle),
    };
  }
  const u = 1 - t;
  const w0 = u * u * u;
  const w1 = 3 * u * u * t;
  const w2 = 3 * u * t * t;
  const w3 = t * t * t;
  return {
    x: w0 * segment.a.x + w1 * segment.c1.x + w2 * segment.c2.x + w3 * segment.b.x,
    y: w0 * segment.a.y + w1 * segment.c1.y + w2 * segment.c2.y + w3 * segment.b.y,
  };
}

/** Касательная к сегменту. */
function tangentOn(segment: Segment, t: number): Point {
  if (segment.kind === "line") {
    const dx = segment.b.x - segment.a.x;
    const dy = segment.b.y - segment.a.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: dx / len, y: dy / len };
  }
  if (segment.kind === "arc") {
    const sweep = arcSweep(segment);
    const angle = segment.from + sweep * t;
    const sign = sweep >= 0 ? 1 : -1;
    return { x: -sign * Math.sin(angle), y: sign * Math.cos(angle) };
  }
  const u = 1 - t;
  const dx =
    3 * u * u * (segment.c1.x - segment.a.x) +
    6 * u * t * (segment.c2.x - segment.c1.x) +
    3 * t * t * (segment.b.x - segment.c2.x);
  const dy =
    3 * u * u * (segment.c1.y - segment.a.y) +
    6 * u * t * (segment.c2.y - segment.c1.y) +
    3 * t * t * (segment.b.y - segment.c2.y);
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

/**
 * Схема сборки: все детали на полотне, уменьшенные до одной страницы.
 *
 * Это карта раскроя: видно, сколько ткани уйдёт и как детали лягут.
 */
function drawMapPage(
  pdf: PDFDocument,
  fonts: PdfFonts,
  placed: PlacedPiece[],
  sheet: Sheet,
  title?: string
): void {
  const page = pdf.addPage([A4.w * PT_PER_MM, A4.h * PT_PER_MM]);
  const scale = Math.min(
    PRINTABLE_MM.w / Math.max(1, sheet.width),
    (PRINTABLE_MM.h - 20) / Math.max(1, sheet.height)
  );

  const originX = PAGE_MARGIN_MM;
  const originY = PAGE_MARGIN_MM + 14;

  const map: Mapper = (point) => ({
    x: (originX + point.x * scale) * PT_PER_MM,
    y: (originY + point.y * scale) * PT_PER_MM,
  });

  for (const item of placed) {
    const shifted: PatternPiece = {
      ...item.piece,
      outline: item.piece.outline.map((segment) => shiftSegment(segment, item.offset)),
      grain: {
        from: {
          x: item.piece.grain.from.x + item.offset.x,
          y: item.piece.grain.from.y + item.offset.y,
        },
        to: {
          x: item.piece.grain.to.x + item.offset.x,
          y: item.piece.grain.to.y + item.offset.y,
        },
      },
    };
    drawPiece(page, shifted, map, { allowance: false });
    const label = `Деталь ${shifted.pieceNumber}`;
    page.drawText(label, {
      x: (originX + item.offset.x + 6) * PT_PER_MM,
      y: (originY + item.offset.y + 6) * PT_PER_MM,
      size: 9,
      font: fonts.bold,
      color: COLOR_TEXT,
    });
  }

  page.drawText(title ?? "Схема раскроя", {
    x: PAGE_MARGIN_MM * PT_PER_MM,
    y: (A4.h - PAGE_MARGIN_MM - 6) * PT_PER_MM,
    size: 14,
    font: fonts.bold,
    color: COLOR_TEXT,
  });
  page.drawText(
    `Раскладка: ${Math.round(sheet.width)} × ${Math.round(sheet.height)} мм. ` +
      `Страницы с тайлами печатаются в масштабе 1:1.`,
    {
      x: PAGE_MARGIN_MM * PT_PER_MM,
      y: (A4.h - PAGE_MARGIN_MM - 18) * PT_PER_MM,
      size: 9,
      font: fonts.regular,
      color: COLOR_TEXT,
    }
  );
}

/** Сдвиг сегмента. */
function shiftSegment(segment: Segment, offset: Point): Segment {
  if (segment.kind === "line") {
    return {
      ...segment,
      a: { x: segment.a.x + offset.x, y: segment.a.y + offset.y },
      b: { x: segment.b.x + offset.x, y: segment.b.y + offset.y },
    };
  }
  if (segment.kind === "arc") {
    return {
      ...segment,
      center: { x: segment.center.x + offset.x, y: segment.center.y + offset.y },
    };
  }
  return {
    ...segment,
    a: { x: segment.a.x + offset.x, y: segment.a.y + offset.y },
    c1: { x: segment.c1.x + offset.x, y: segment.c1.y + offset.y },
    c2: { x: segment.c2.x + offset.x, y: segment.c2.y + offset.y },
    b: { x: segment.b.x + offset.x, y: segment.b.y + offset.y },
  };
}

/**
 * Тайлинг по страницам A4.
 *
 * Страница показывает прямоугольник печатного поля (190×277 мм) со сдвигом
 * на шаг сетки (180×267 мм). Нахлёст 10 мм — это склейка.
 */
function drawTiles(pdf: PDFDocument, fonts: PdfFonts, placed: PlacedPiece[], sheet: Sheet): number {
  const cols = Math.max(1, Math.ceil(sheet.width / TILE_STEP_MM.x));
  const rows = Math.max(1, Math.ceil(sheet.height / TILE_STEP_MM.y));
  let pageIndex = 0;

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const page = pdf.addPage([A4.w * PT_PER_MM, A4.h * PT_PER_MM]);
      const x0 = col * TILE_STEP_MM.x;
      const rowBottom = sheet.height - (row + 1) * TILE_STEP_MM.y;

      const map: Mapper = (point) => ({
        x: (PAGE_MARGIN_MM + (point.x - x0)) * PT_PER_MM,
        y: (PAGE_MARGIN_MM + (point.y - rowBottom)) * PT_PER_MM,
      });

      for (const item of placed) {
        const shifted: PatternPiece = {
          ...item.piece,
          outline: item.piece.outline.map((segment) => shiftSegment(segment, item.offset)),
          grain: {
            from: {
              x: item.piece.grain.from.x + item.offset.x,
              y: item.piece.grain.from.y + item.offset.y,
            },
            to: {
              x: item.piece.grain.to.x + item.offset.x,
              y: item.piece.grain.to.y + item.offset.y,
            },
          },
          foldLine: item.piece.foldLine
            ? {
                from: {
                  x: item.piece.foldLine.from.x + item.offset.x,
                  y: item.piece.foldLine.from.y + item.offset.y,
                },
                to: {
                  x: item.piece.foldLine.to.x + item.offset.x,
                  y: item.piece.foldLine.to.y + item.offset.y,
                },
              }
            : undefined,
        };
        drawPiece(page, shifted, map);
      }

      drawRegistrationCrosses(page);
      const label = `${String.fromCharCode(65 + row)}${col + 1}`;
      page.drawText(label, {
        x: (A4.w - PAGE_MARGIN_MM - 18) * PT_PER_MM,
        y: (A4.h - PAGE_MARGIN_MM - 6) * PT_PER_MM,
        size: 12,
        font: fonts.bold,
        color: COLOR_TEXT,
      });
      page.drawText(`Лист ${label} из ${String.fromCharCode(65 + rows - 1)}${cols}`, {
        x: PAGE_MARGIN_MM * PT_PER_MM,
        y: (A4.h - PAGE_MARGIN_MM - 6) * PT_PER_MM,
        size: 9,
        font: fonts.regular,
        color: COLOR_TEXT,
      });
      pageIndex += 1;
    }
  }

  return pageIndex;
}

/**
 * Кресты совмещения.
 *
 * Их четыре — по углам печатного поля. Склеивают страницы по крестам, а не по
 * краю: бумага гуляет, кресты совпадают.
 */
function drawRegistrationCrosses(page: PDFPage): void {
  const arm = 5;
  const thickness = THICKNESS.grid * PT_PER_MM;
  const points: Point[] = [
    { x: PAGE_MARGIN_MM, y: PAGE_MARGIN_MM },
    { x: A4.w - PAGE_MARGIN_MM, y: PAGE_MARGIN_MM },
    { x: PAGE_MARGIN_MM, y: A4.h - PAGE_MARGIN_MM },
    { x: A4.w - PAGE_MARGIN_MM, y: A4.h - PAGE_MARGIN_MM },
  ];
  for (const point of points) {
    page.drawLine({
      start: { x: (point.x - arm) * PT_PER_MM, y: point.y * PT_PER_MM },
      end: { x: (point.x + arm) * PT_PER_MM, y: point.y * PT_PER_MM },
      thickness,
      color: COLOR_MARK,
    });
    page.drawLine({
      start: { x: point.x * PT_PER_MM, y: (point.y - arm) * PT_PER_MM },
      end: { x: point.x * PT_PER_MM, y: (point.y + arm) * PT_PER_MM },
      thickness,
      color: COLOR_MARK,
    });
  }
}

/**
 * Лист A0: вся выкройка на одном листе.
 *
 * Для копицентра: точность выше, но лист надо покупать.
 */
function drawA0(pdf: PDFDocument, fonts: PdfFonts, placed: PlacedPiece[], sheet: Sheet): number {
  const page = pdf.addPage([A0.w * PT_PER_MM, A0.h * PT_PER_MM]);
  const margin = 20;
  const scale = Math.min(
    (A0.w - margin * 2) / Math.max(1, sheet.width),
    (A0.h - margin * 2) / Math.max(1, sheet.height)
  );

  const map: Mapper = (point) => ({
    x: (margin + point.x * scale) * PT_PER_MM,
    y: (margin + point.y * scale) * PT_PER_MM,
  });

  for (const item of placed) {
    const shifted: PatternPiece = {
      ...item.piece,
      outline: item.piece.outline.map((segment) => shiftSegment(segment, item.offset)),
      grain: {
        from: {
          x: item.piece.grain.from.x + item.offset.x,
          y: item.piece.grain.from.y + item.offset.y,
        },
        to: {
          x: item.piece.grain.to.x + item.offset.x,
          y: item.piece.grain.to.y + item.offset.y,
        },
      },
    };
    drawPiece(page, shifted, map);
  }

  page.drawText("Выкройка, лист A0", {
    x: margin * PT_PER_MM,
    y: (A0.h - margin + 6) * PT_PER_MM,
    size: 16,
    font: fonts.bold,
    color: COLOR_TEXT,
  });

  return 1;
}

/**
 * Проекторный режим.
 *
 * Без припусков, толстые линии, тёмный фон: так контур видно на проекторе.
 * Калибровку проектора пользователь делает сам — это решение Pattern
 * Projector, и мы не пишем своё.
 */
function drawProjector(
  pdf: PDFDocument,
  fonts: PdfFonts,
  placed: PlacedPiece[],
  sheet: Sheet
): number {
  const page = pdf.addPage([A4.w * PT_PER_MM, A4.h * PT_PER_MM]);
  page.drawRectangle({
    x: 0,
    y: 0,
    width: A4.w * PT_PER_MM,
    height: A4.h * PT_PER_MM,
    color: rgb(0.06, 0.06, 0.08),
  });

  const scale = Math.min(
    PRINTABLE_MM.w / Math.max(1, sheet.width),
    PRINTABLE_MM.h / Math.max(1, sheet.height)
  );
  const originX = PAGE_MARGIN_MM;
  const originY = PAGE_MARGIN_MM;

  const map: Mapper = (point) => ({
    x: (originX + point.x * scale) * PT_PER_MM,
    y: (originY + point.y * scale) * PT_PER_MM,
  });

  for (const item of placed) {
    const shifted: PatternPiece = {
      ...item.piece,
      outline: item.piece.outline.map((segment) => shiftSegment(segment, item.offset)),
      grain: {
        from: {
          x: item.piece.grain.from.x + item.offset.x,
          y: item.piece.grain.from.y + item.offset.y,
        },
        to: {
          x: item.piece.grain.to.x + item.offset.x,
          y: item.piece.grain.to.y + item.offset.y,
        },
      },
    };
    // Проектор: только линия сшивания, толстая и светлая.
    for (const segment of shifted.outline) {
      drawSegment(page, segment, map, 0.8, rgb(0.95, 0.95, 0.9));
    }
  }

  page.drawText("Режим проектора: линия сшивания, без припусков", {
    x: PAGE_MARGIN_MM * PT_PER_MM,
    y: (A4.h - PAGE_MARGIN_MM - 6) * PT_PER_MM,
    size: 9,
    font: fonts.regular,
    color: rgb(0.85, 0.85, 0.8),
  });

  return 1;
}

/**
 * Калибровочная страница.
 *
 * Квадрат 100×100 мм с сеткой: если сторона после печати не 100 мм, принтер
 * масштабирует — и тогда весь остальной файл тоже масштабирован. Проверяется
 * до раскроя ткани.
 */
function drawCalibrationPage(pdf: PDFDocument, fonts: PdfFonts): void {
  const page = pdf.addPage([A4.w * PT_PER_MM, A4.h * PT_PER_MM]);
  const size = CALIBRATION_MM;
  const x0 = (A4.w - size) / 2;
  const y0 = A4.h / 2 - size / 2;

  page.drawRectangle({
    x: x0 * PT_PER_MM,
    y: y0 * PT_PER_MM,
    width: size * PT_PER_MM,
    height: size * PT_PER_MM,
    borderColor: COLOR_CUT,
    borderWidth: THICKNESS.cut * PT_PER_MM,
  });

  for (let i = 1; i < 10; i += 1) {
    const step = size / 10;
    page.drawLine({
      start: { x: (x0 + step * i) * PT_PER_MM, y: y0 * PT_PER_MM },
      end: { x: (x0 + step * i) * PT_PER_MM, y: (y0 + size) * PT_PER_MM },
      thickness: THICKNESS.grid * PT_PER_MM,
      color: COLOR_ALLOWANCE,
    });
    page.drawLine({
      start: { x: x0 * PT_PER_MM, y: (y0 + step * i) * PT_PER_MM },
      end: { x: (x0 + size) * PT_PER_MM, y: (y0 + step * i) * PT_PER_MM },
      thickness: THICKNESS.grid * PT_PER_MM,
      color: COLOR_ALLOWANCE,
    });
  }

  page.drawText("Проверьте линейкой", {
    x: x0 * PT_PER_MM,
    y: (y0 - 14) * PT_PER_MM,
    size: 14,
    font: fonts.bold,
    color: COLOR_TEXT,
  });
  page.drawText("Сторона квадрата должна быть ровно 100 мм.", {
    x: x0 * PT_PER_MM,
    y: (y0 - 24) * PT_PER_MM,
    size: 11,
    font: fonts.regular,
    color: COLOR_TEXT,
  });
  page.drawText(
    "Печатайте без масштабирования: 100%, режим «реальный размер», без «подгонки под страницу».",
    {
      x: x0 * PT_PER_MM,
      y: (y0 - 34) * PT_PER_MM,
      size: 11,
      font: fonts.regular,
      color: COLOR_TEXT,
    }
  );
  page.drawText("Если сторона не 100 мм — принтер масштабирует, и выкройка будет не 1:1.", {
    x: x0 * PT_PER_MM,
    y: (y0 + size + 8) * PT_PER_MM,
    size: 10,
    font: fonts.regular,
    color: COLOR_TEXT,
  });
}
