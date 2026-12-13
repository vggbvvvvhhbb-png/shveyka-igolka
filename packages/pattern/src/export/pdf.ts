import type { PatternPiece, ProjectStep } from "@shveyka/core/pattern/contracts";
import type { PatternFormat } from "@shveyka/core/pattern/format";
import { DEFAULT_PATTERN_FORMAT } from "@shveyka/core/pattern/format";
import {
  PDFDocument,
  PDFString,
  clip,
  closePath,
  degrees,
  endPath,
  lineTo,
  moveTo,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  type PDFPage,
} from "pdf-lib";
import { arcSweep, type BBox, type Point, type Segment } from "../geometry/path";
import { mirrorPiece } from "../geometry/mirror";
import printFidelityJson from "../../../../registry/print-fidelity.json";
import {
  TILE_BLEED,
  TILE_BUTT,
  TILE_GRID_STEP_MM,
  rectsIntersect,
  tileFrames,
  tileGrid,
  tileHasContent,
  type SheetRect,
  type TileFrame,
  type TileSpec,
} from "../print/tiles";
import { findSeamCrossings, neighboursOf, type SheetNeighbours } from "../print/seamless";
import { pieceDimensions, type Dimension } from "./dimensions";
import { registerPdfFonts, type PdfFonts } from "./font";
import { drawInstructionPages } from "./instruction";
import { layoutForPrint, type PlacedPiece } from "./layout";
import { pieceAllowance, pieceLabel } from "./svg";
import { drawMaterialsPage } from "./materials";
import { drawPassportPage } from "./passport";
import type { VerificationPassport } from "../qc/passport";

/**
 * Печать выкройки в PDF 1:1.
 *
 * Ключевое: печатается не картинка, а вектор.
 *
 * Формат печати по A4 — два:
 *
 * - **встык** (`a4-butt`) — лист печатного поля 190×275 мм, шаг сетки равен
 *   размеру листа: соседние листы примыкают друг к другу без нахлёста и без
 *   щели, а чертёж детали обрезается по прямому краю листа и на стыке
 *   продолжается без разрыва. По краю печатного поля идёт пунктирная линия
 *   среза: обрезав по ней листы, получаем ровные прямоугольники, которые
 *   стыкуются без зазора;
 * - **в обрез** (`a4-bleed`) — печатное поле равно всему листу, 210×297 мм.
 *   Чертёж доходит до самого края бумаги, пунктирная линия идёт ровно по
 *   краю листа, и лист обрезать не нужно: стопка стыкуется физическими
 *   краями. Такой режим требует печати без полей (borderless), и принтер
 *   расширяет лист на 1–3% — поэтому на **каждом** листе печатается
 *   калибровочный квадрат 100 мм и крупное предупреждение (C2).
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

/** Печатное поле страницы, миллиметры. */
export const PRINTABLE_MM = {
  w: A4.w - PAGE_MARGIN_MM * 2,
  h: A4.h - PAGE_MARGIN_MM * 2,
};

/**
 * Физика печати из реестра (приложение Г).
 *
 * Размеры страниц, сторона калибровочного квадрата и параметры bleed-режима
 * лежат в `registry/print-fidelity.json`: это физика принтера, а не решение
 * экспортёра, и меняться она должна не здесь.
 */
const PRINT_FIDELITY = printFidelityJson;

/** Сторона калибровочного квадрата, миллиметры. */
export const CALIBRATION_MM = PRINT_FIDELITY.calibration.squareMm;

/** Допуск печати 1:1, миллиметры. */
export const CALIBRATION_TOLERANCE_MM = PRINT_FIDELITY.calibration.toleranceMm;

/** Цвета линий. */
const COLOR_CUT = rgb(0.05, 0.05, 0.05);
const COLOR_ALLOWANCE = rgb(0.45, 0.45, 0.45);
const COLOR_MARK = rgb(0.05, 0.05, 0.05);
const COLOR_TEXT = rgb(0.1, 0.1, 0.1);
/** Код листа: заметный, чтобы читался в стопке. */
const COLOR_FRAME = rgb(0.02, 0.02, 0.02);
/** Линия среза: светлее чертежа, но заметнее миллиметровки. */
const COLOR_TRIM = rgb(0.45, 0.45, 0.45);
/** Миллиметровка: светлая, чтобы не спорить с чертежом. */
const COLOR_GRID_FINE = rgb(0.82, 0.82, 0.8);
const COLOR_GRID_BOLD = rgb(0.68, 0.68, 0.66);
/** Размерные подписи. */
const COLOR_DIMENSION = rgb(0.3, 0.3, 0.32);
/**
 * Стык, через который проходит контур детали.
 *
 * Красный — единственное цветное пятно в файле: он означает «здесь линия
 * детали продолжается на соседнем листе, сведите их без зазора».
 */
const COLOR_SEAM = rgb(0.72, 0.16, 0.16);

/** Толщины линий, миллиметры. */
const THICKNESS = {
  cut: 0.35,
  allowance: 0.2,
  mark: 0.3,
  grid: 0.15,
  /** Пунктирная линия среза: заметнее миллиметровки, но тонкая. */
  trim: 0.25,
  /** Миллиметровка: тонкая и чуть толще на круглых десятках. */
  gridFine: 0.1,
  gridBold: 0.18,
  /** Размерные подписи. */
  dimension: 0.15,
};

/** Формат печати. Словарь общий с ядром — его читают и веб, и бот. */
export type { PatternFormat };

/**
 * Лист печати: размер печатного поля и отступ для надписей.
 *
 * Отступ нужен в режиме «в обрез»: там печатное поле равно всему листу, и
 * код листа с подсказкой о соседях напечатался бы прямо на краю бумаги —
 * принтер бы его срезал.
 */
export type TilePrint = {
  /** Лист: печатное поле и поля бумаги. */
  spec: TileSpec;
  /** Отступ от края листа для кода и подсказок, миллиметры. */
  labelInset: number;
  /** Печатное поле равно всему листу: резать лист не нужно. */
  bleed: boolean;
};

/**
 * Лист печати по формату.
 *
 * Для «встык» лист печатного поля 190×275 мм, поля бумаги 10/11 мм — надписи
 * и так внутри печатного поля. Для «в обрез» поле равно всему листу, и
 * надписи отодвинуты от края на 12 мм.
 */
export function tilePrintFor(format: PatternFormat): TilePrint {
  if (format === "a4-bleed") {
    return { spec: TILE_BLEED, labelInset: 12, bleed: true };
  }
  return { spec: TILE_BUTT, labelInset: 0, bleed: false };
}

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
  /**
   * Шаги пошиву: печатаются отдельными страницами перед калибровочным
   * квадратом.
   *
   * Квадрат остаётся последней страницей: его проверяют первым, перед кроем
   * ткани, а инструкцию читают уже потом.
   */
  steps?: ProjectStep[];
  /**
   * Provenance-бейдж: на чём построена выкройка (§3.3, гейт 26).
   *
   * Строка печатается на страницах, которые остаются вместе с выкройкой, и
   * пишется в свойства файла. Без неё файл не выгружается: выкройка
   * неизвестного происхождения выглядит как брак.
   */
  attribution?: string;
  /**
   * Ссылка на инструкцию дизайна.
   *
   * Печатается строкой под бейджем и делается кликабельной: порядок сборки
   * мы выводим из графа швов, а форму написал автор дизайна, и человек должен
   * иметь возможность дочитать его инструкцию.
   */
  instructionsUrl?: string;
  /**
   * Паспорт проверок: что измерено, а что нет (§8.6).
   *
   * Печатается отдельной страницей перед калибровочным квадратом. Без него
   * файл выглядит проверенным: ошибок нет. С ним видно, какие проверки держат
   * норматив, а какие — нет, и чем именно выдачу можно опровергнуть.
   */
  passport?: VerificationPassport;
  /**
   * Рисовать ли калибровочный квадрат.
   *
   * По умолчанию — да, квадрат обязателен (гейт 12). Отключается только там,
   * где страницы дописываются после сборки документа: комплект макета ставит
   * протокол и журнал перед квадратом, и квадрат должен остаться последним
   * листом.
   */
  calibration?: boolean;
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

/** Собранный документ выкройки — до сохранения в файл. */
export type PatternDocument = {
  /** Документ: в него можно дописать свои страницы. */
  pdf: PDFDocument;
  /** Шрифты документа: ими же пишутся дополнительные страницы. */
  fonts: PdfFonts;
  /** Сколько страниц с тайлами (без схемы и калибровки). */
  tilePages: number;
  /** Размер раскладки, миллиметры. */
  sheet: { width: number; height: number };
};

/**
 * Собирает документ выкройки, не сохраняя его в файл.
 *
 * Нужен там, где страницы дописываются после сборки: комплект макета
 * добавляет протокол и журнал и ставит калибровочный квадрат последним
 * листом — пересобирать ради этого весь документ не нужно.
 */
export async function buildPatternDocument(input: BuildPdfInput): Promise<PatternDocument> {
  const format = input.format ?? DEFAULT_PATTERN_FORMAT;
  const pdf = await PDFDocument.create();
  const fonts = await registerPdfFonts(pdf);
  pdf.setTitle(input.title ?? "Выкройка");
  pdf.setProducer("Швейка");
  pdf.setCreator("Швейка");
  // Provenance — и в свойствах файла: по ним файл узнаётся, даже если
  // страницы с бейджем отрезали (гейт 26).
  if (input.attribution) {
    pdf.setSubject(input.attribution);
    pdf.setKeywords([
      input.attribution,
      ...(input.instructionsUrl ? [input.instructionsUrl] : []),
      "выкройка",
      "provenance",
    ]);
  }

  const pieces = input.mirror ? input.pieces.map(mirrorPiece) : input.pieces;
  // Раскладка под печать: полотно подгоняется под целое число листов A4,
  // чтобы не печатать пустые листы.
  const { placed, bbox } = layoutForPrint(pieces, {
    maxWidthMm: input.fabricWidthMm ?? 1400,
    gapMm: 20,
  });

  const sheet = normalizeSheet(placed, bbox);

  // Дальше — только сдвинутые детали (`sheet.placed`): сетка листов и миллиметровка
  // считаются в координатах полотна, и чертёж должен быть в тех же координатах.
  // Иначе детали уедут от своей сетки на величину сдвига.
  const sheetPieces = sheet.placed;

  // Ведомость лекал по материалам — первая страница: сначала человек решает,
  // что у него есть, и только потом смотрит, как детали лежат на полотне.
  drawMaterialsPage(
    pdf,
    fonts,
    pieces,
    {
      pageWidthPt: A4.w * PT_PER_MM,
      pageHeightPt: A4.h * PT_PER_MM,
      marginPt: PAGE_MARGIN_MM * PT_PER_MM,
    },
    input.fabricWidthMm ?? 1400
  );

  // Схема сборки: как детали лежат на полотне.
  drawMapPage(
    pdf,
    fonts,
    sheetPieces,
    sheet,
    input.title,
    format,
    input.attribution,
    input.instructionsUrl
  );

  let tilePages = 0;
  if (format === "a4-butt" || format === "a4-bleed") {
    const print = tilePrintFor(format);
    // Схема листов: человек печатает стопку и должен знать, какой лист к
    // какому примыкает. Без неё стопку не собрать.
    drawSheetSchemePage(
      pdf,
      fonts,
      sheetPieces,
      sheet,
      input.title,
      print,
      input.attribution,
      input.instructionsUrl
    );
    tilePages = drawTiles(pdf, fonts, sheetPieces, sheet, print);
  } else if (format === "a0") {
    tilePages = drawA0(pdf, fonts, sheetPieces, sheet);
  } else {
    tilePages = drawProjector(pdf, fonts, sheetPieces, sheet);
  }

  // Инструкция по пошиву — перед калибровочным квадратом: квадрат остаётся
  // последней страницей, его проверяют первым.
  if (input.steps?.length) {
    drawInstructionPages(pdf, fonts, input.steps, {
      pageWidthPt: A4.w * PT_PER_MM,
      pageHeightPt: A4.h * PT_PER_MM,
      marginPt: PAGE_MARGIN_MM * PT_PER_MM,
    });
  }

  // Паспорт проверок — перед калибровочным квадратом: человек читает его,
  // когда уже решил, что кроить, и видит, чему в этой выкройке можно верить.
  if (input.passport) {
    drawPassportPage(pdf, fonts, input.passport);
  }

  // Калибровочный квадрат — последняя страница: его проверяют первым, перед
  // кроем ткани. Комплект макета отключает его здесь и дописывает в конце
  // сам, чтобы протокол и журнал оказались перед квадратом.
  if (input.calibration !== false) {
    drawCalibrationPage(pdf, fonts);
  }

  return { pdf, fonts, tilePages, sheet };
}

/**
 * Собирает PDF с выкройкой.
 *
 * Порядок страниц: схема сборки → тайлы → калибровочный квадрат. Квадрат
 * последний не случайно: его проверяют первым, перед раскроем ткани.
 */
export async function buildPatternPdf(input: BuildPdfInput): Promise<PatternPdf> {
  const built = await buildPatternDocument(input);
  const bytes = await built.pdf.save();
  return {
    bytes,
    tilePages: built.tilePages,
    pages: built.pdf.getPageCount(),
    sheet: built.sheet,
  };
}

/** Раскладка, приведённая к началу координат. */
export type Sheet = {
  placed: PlacedPiece[];
  width: number;
  height: number;
};

/**
 * Раскладка, приведённая к началу координат.
 *
 * Сдвиг нужен, когда раскладка занимает несколько рядов: нижний ряд в системе
 * ядра уходит в минус по Y, а полотно должно начинаться с нуля. Экспортируется
 * ради проверки: детали на листах и сетка листов должны быть в одних
 * координатах.
 */
export function normalizeSheet(placed: PlacedPiece[], bbox: BBox): Sheet {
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

  drawDarts(page, piece, map);

  drawGrain(page, piece, map);
}

/**
 * Вытачки: ноги и кружок на вершине.
 *
 * Без них вытачка остаётся только в данных: на напечатанной выкройке швея не
 * увидит, где резать. Рисуем тонкой линией, вершину — кружком.
 */
function drawDarts(page: PDFPage, piece: PatternPiece, map: Mapper): void {
  const apexRadiusMm = 2.5;
  for (const dart of piece.darts) {
    for (const leg of dart.legs) {
      drawSegment(page, { kind: "line", a: dart.apex, b: leg }, map, THICKNESS.mark, COLOR_MARK);
    }
    // Кружок на вершине — двумя полуокружностями: верхней и нижней.
    const { x, y } = dart.apex;
    const r = apexRadiusMm;
    drawSegment(
      page,
      {
        kind: "arc",
        center: { x, y },
        r,
        from: Math.PI,
        to: Math.PI * 2,
      },
      map,
      THICKNESS.mark,
      COLOR_MARK
    );
    drawSegment(
      page,
      {
        kind: "arc",
        center: { x, y },
        r,
        from: 0,
        to: Math.PI,
      },
      map,
      THICKNESS.mark,
      COLOR_MARK
    );
  }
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
 * Бейдж происхождения: строка «Основа: …» и, если он назван, ссылка на
 * инструкцию дизайна.
 *
 * Ссылка печатается строкой выше бейджа (ниже поля нельзя: край листа
 * обрезается при печати) и делается кликабельной: человек открывает файл на
 * телефоне или на столе, и ссылка должна работать.
 */
function drawAttributionBadge(
  pdf: PDFDocument,
  page: PDFPage,
  fonts: PdfFonts,
  attribution?: string,
  instructionsUrl?: string
): void {
  const x = PAGE_MARGIN_MM * PT_PER_MM;
  const y = PAGE_MARGIN_MM * PT_PER_MM;
  if (attribution) {
    page.drawText(attribution, {
      x,
      y,
      size: 8,
      font: fonts.regular,
      color: COLOR_DIMENSION,
    });
  }
  if (!instructionsUrl) return;
  const label = `Инструкция дизайна: ${instructionsUrl}`;
  const linkY = y + 3.6 * PT_PER_MM;
  page.drawText(label, {
    x,
    y: linkY,
    size: 8,
    font: fonts.regular,
    color: COLOR_DIMENSION,
  });
  addLinkAnnotation(
    pdf,
    page,
    x,
    linkY,
    fonts.regular.widthOfTextAtSize(label, 8),
    8 * PT_PER_MM,
    instructionsUrl
  );
}

/**
 * Кликабельная ссылка: прямоугольник с действием «перейти по адресу».
 *
 * Строка в PDF — это просто текст: щёлкнуть по нему можно, но не всякий
 * просмотрщик это сделает. Настоящая ссылка работает везде.
 */
function addLinkAnnotation(
  pdf: PDFDocument,
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  height: number,
  url: string
): void {
  const annotation = pdf.context.obj({
    Type: "Annot",
    Subtype: "Link",
    Rect: [x, y, x + width, y + height],
    Border: [0, 0, 0],
    A: { Type: "Action", S: "URI", URI: PDFString.of(url) },
  });
  page.node.addAnnot(pdf.context.register(annotation));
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
  title?: string,
  format?: PatternFormat,
  attribution?: string,
  instructionsUrl?: string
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
  page.drawText(MODE_NOTES[format ?? "a4-butt"], {
    x: PAGE_MARGIN_MM * PT_PER_MM,
    y: (A4.h - PAGE_MARGIN_MM - 28) * PT_PER_MM,
    size: 9,
    font: fonts.regular,
    color: COLOR_TEXT,
  });

  // Порядок сборки: человек печатает лист и сразу берётся за ножницы.
  const steps = ASSEMBLY_STEPS[format ?? "a4-butt"];
  steps.forEach((step, index) => {
    page.drawText(step, {
      x: PAGE_MARGIN_MM * PT_PER_MM,
      y: (A4.h - PAGE_MARGIN_MM - 42 - index * 12) * PT_PER_MM,
      size: 9,
      font: fonts.regular,
      color: COLOR_TEXT,
    });
  });

  // Бейдж происхождения: на чём построена выкройка (гейт 26). Строка внизу
  // страницы — она не мешает чертежу и остаётся вместе с выкройкой.
  drawAttributionBadge(pdf, page, fonts, attribution, instructionsUrl);
}

/**
 * Схема листов: как стыкуется выкройка.
 *
 * Страница отвечает на вопрос, на который не отвечает сам чертёж: какой лист
 * к какому примыкает. На ней — сетка листов, код каждого листа, номера деталей,
 * которые на нём лежат, и отметки на стыках, через которые проходит контур
 * детали. Отметки — самое важное: именно на этих стыках не должно быть ни
 * щели, ни нахлёста, иначе линия детали разорвётся.
 */
function drawSheetSchemePage(
  pdf: PDFDocument,
  fonts: PdfFonts,
  placed: PlacedPiece[],
  sheet: Sheet,
  title?: string,
  print: TilePrint = tilePrintFor("a4-butt"),
  attribution?: string,
  instructionsUrl?: string
): void {
  const page = pdf.addPage([A4.w * PT_PER_MM, A4.h * PT_PER_MM]);
  const grid = tileGrid(sheet.width, sheet.height, print.spec);
  const frames = tileFrames(grid);
  const crossings = findSeamCrossings(placed, grid);

  // Сетка вписывается в страницу. Ряд A — внизу, как на полотне: так схема
  // совпадает с собранной стопкой.
  const bottom = PAGE_MARGIN_MM + 52;
  const top = A4.h - PAGE_MARGIN_MM - 26;
  const scale = Math.min(
    PRINTABLE_MM.w / (grid.cols * grid.tileW),
    (top - bottom) / (grid.rows * grid.tileH)
  );
  const originX = PAGE_MARGIN_MM + (PRINTABLE_MM.w - grid.cols * grid.tileW * scale) / 2;
  const originY = bottom;

  const map = (point: Point) => ({
    x: (originX + point.x * scale) * PT_PER_MM,
    y: (originY + point.y * scale) * PT_PER_MM,
  });

  for (const frame of frames) {
    const a = map({ x: frame.box.x0, y: frame.box.y0 });
    const b = map({ x: frame.box.x1, y: frame.box.y1 });
    page.drawRectangle({
      x: a.x,
      y: a.y,
      width: b.x - a.x,
      height: b.y - a.y,
      borderColor: COLOR_FRAME,
      borderWidth: 0.2 * PT_PER_MM,
    });
  }

  // Стыки, через которые проходит контур детали: их отмечаем отдельно.
  const marked = new Set<string>();
  for (const crossing of crossings) {
    const key = `${crossing.seam.axis}:${crossing.seam.at}`;
    if (marked.has(key)) continue;
    marked.add(key);
    const a = map(crossing.seam.from);
    const b = map(crossing.seam.to);
    page.drawLine({ start: a, end: b, thickness: 0.7 * PT_PER_MM, color: COLOR_SEAM });
  }

  for (const frame of frames) {
    const code = map({ x: frame.box.x0 + 5, y: frame.box.y0 + 3 });
    page.drawText(frame.code, {
      x: code.x,
      y: code.y,
      size: 10,
      font: fonts.bold,
      color: COLOR_FRAME,
    });

    const numbers = placed
      .filter((item) => rectsIntersect(frame.box, placedBox(item)))
      .map((item) => String(item.piece.pieceNumber))
      .filter((value, index, list) => list.indexOf(value) === index);
    if (numbers.length === 0) continue;

    const label = map({ x: frame.box.x0 + 5, y: frame.box.y1 - 5 });
    page.drawText(`детали ${numbers.join(", ")}`, {
      x: label.x,
      y: label.y,
      size: 7,
      font: fonts.regular,
      color: COLOR_DIMENSION,
    });
  }

  page.drawText(title ? `${title}: листы A4` : "Листы A4: схема сборки", {
    x: PAGE_MARGIN_MM * PT_PER_MM,
    y: (A4.h - PAGE_MARGIN_MM - 8) * PT_PER_MM,
    size: 14,
    font: fonts.bold,
    color: COLOR_TEXT,
  });
  page.drawText(
    `Листов: ${frames.length}. Ряд A — низ полотна, ряд B — выше. Код листа есть в его углах.`,
    {
      x: PAGE_MARGIN_MM * PT_PER_MM,
      y: (A4.h - PAGE_MARGIN_MM - 19) * PT_PER_MM,
      size: 9,
      font: fonts.regular,
      color: COLOR_TEXT,
    }
  );

  const notes = [
    print.bleed
      ? "Листы стыкуются впритык: наложения нет, щели нет. Резать лист не нужно — пунктир идёт по самому краю бумаги, соединяйте листы краями."
      : "Листы стыкуются впритык: наложения нет, щели нет. Обрежьте листы по пунктирной линии среза и соедините краями.",
    "Красная отметка на стыке — через стык проходит контур детали: сведите листы так, чтобы линия совпала.",
    "На листе с чертежом миллиметровка 5 мм: по ней видно, что листы сошлись.",
  ];
  notes.forEach((note, index) => {
    page.drawText(note, {
      x: PAGE_MARGIN_MM * PT_PER_MM,
      y: (PAGE_MARGIN_MM + 38 - index * 11) * PT_PER_MM,
      size: 9,
      font: fonts.regular,
      color: COLOR_TEXT,
    });
  });

  // Бейдж происхождения — на странице, которая остаётся вместе со стопкой
  // листов (гейт 26).
  drawAttributionBadge(pdf, page, fonts, attribution, instructionsUrl);
}

/** Что печатать дальше — короткое пояснение под схемой раскроя. */
const MODE_NOTES: Record<PatternFormat, string> = {
  "a4-butt":
    "Листы A4 встык: наложения нет, щели нет, чертёж на стыке сплошной. Обрежьте листы по пунктирной линии среза и соедините краями.",
  "a4-bleed":
    "Листы A4 в обрез: чертёж доходит до края бумаги, резать лист не нужно — стопка стыкуется краями. Печатайте без полей (borderless).",
  a0: "Вся выкройка на одном листе A0, масштаб 1:1.",
  projector: "Режим проектора: тёмный фон, светлые линии, без припусков.",
};

/**
 * Порядок сборки листов — под схемой раскроя.
 *
 * Человек открывает файл, печатает и сразу режет: порядок должен быть на
 * листе, а не в памяти.
 */
const ASSEMBLY_STEPS: Record<PatternFormat, string[]> = {
  "a4-butt": [
    "1. Печатайте в масштабе 1:1 («реальный размер», без подгонки под страницу).",
    "2. Обрежьте листы по пунктирной линии среза: белые поля уйдут, чертёж упрется в край бумаги.",
    "3. Сложите листы по трёхзначному коду в углах и соедините краями — наложения и щели не будет.",
    "4. Проверьте, что миллиметровка совпала на стыке, и режьте деталь по сплошному контуру.",
  ],
  "a4-bleed": [
    "1. Печатайте в масштабе 1:1 и БЕЗ ПОЛЕЙ (в принтере — «без полей», borderless).",
    "2. Лист обрезать не нужно: пунктирная линия идёт по самому краю бумаги, листы стыкуются краями.",
    "3. Сложите листы по трёхзначному коду в углах — наложения и щели не будет.",
    "4. Проверьте, что миллиметровка совпала на стыке, и режьте деталь по сплошному контуру.",
  ],
  a0: ["1. Печатайте в масштабе 1:1 на листе A0.", "2. Детали вырезайте по сплошному контуру."],
  projector: [
    "1. Спроецируйте лист на ткань и откалибруйте проектор по своей сетке.",
    "2. Контур детали проекторный: без припусков и размеров.",
  ],
};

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
 * Раскладка по листам A4.
 *
 * Лист — ровный прямоугольник. Чертёж детали обрезается по его прямому краю
 * (векторным клиппингом PDF), поэтому на стыке линия детали продолжается с
 * той же точки: она не начинается заново и не дублируется, как при печати с
 * нахлёстом.
 *
 * На листах с чертежом печатается миллиметровка: сетка 5 мм по всей плоскости
 * выкройки, а не по листу, поэтому на стыке линий не сбивается. По углам
 * листа печатается трёхзначный код — по нему листы разбираются в стопке.
 *
 * По краю листа идёт пунктирная линия среза. В режиме «встык» она стоит по
 * границе печатного поля (10/11 мм от края бумаги), и по ней лист обрезают.
 * В режиме «в обрез» печатное поле равно всему листу, поэтому линия среза
 * совпадает с краем бумаги: конец пунктира — это угол листа, и резать лист
 * не нужно вовсе.
 */
function drawTiles(
  pdf: PDFDocument,
  fonts: PdfFonts,
  placed: PlacedPiece[],
  sheet: Sheet,
  print: TilePrint
): number {
  const grid = tileGrid(sheet.width, sheet.height, print.spec);
  const frames = tileFrames(grid);
  const rects = placed.map(placedBox);

  let pageIndex = 0;
  for (const frame of frames) {
    const page = pdf.addPage([A4.w * PT_PER_MM, A4.h * PT_PER_MM]);
    const map: Mapper = (point) => ({
      x: (print.spec.margin.x + (point.x - frame.box.x0)) * PT_PER_MM,
      y: (print.spec.margin.y + (point.y - frame.box.y0)) * PT_PER_MM,
    });

    // Клиппинг по прямому краю листа: чертёж обрезается там, где кончается
    // лист, и продолжается на соседнем без разрыва и без дублирования.
    page.pushOperators(pushGraphicsState());
    const first = map(frame.corners[0]);
    page.pushOperators(moveTo(first.x, first.y));
    for (const corner of frame.corners.slice(1)) {
      const mapped = map(corner);
      page.pushOperators(lineTo(mapped.x, mapped.y));
    }
    page.pushOperators(closePath(), clip(), endPath());

    if (tileHasContent(frame, rects)) {
      drawMillimeterGrid(page, map, frame);
      for (const item of placed) {
        drawPiece(page, shiftPiece(item), map);
      }
      drawDimensionAnnotations(page, fonts, placed, map);
      drawPieceLabels(page, fonts, placed, map, frame);
    }

    page.pushOperators(popGraphicsState());

    // Линия среза рисуется поверх: иначе клиппинг срезал бы половину линии.
    drawTrimLine(page, map, frame);
    drawSheetCode(
      page,
      fonts,
      map,
      frame,
      neighboursOf(grid, frame.row, frame.col),
      frames.length,
      rects,
      print
    );

    // Физика bleed-режима (C2): калибровочный квадрат на каждом листе и
    // крупное предупреждение о печати без полей. В режиме «встык» квадрат
    // остаётся отдельной страницей — там печать не расширяется.
    if (print.bleed) {
      const extras = bleedSheetExtras(frame, rects);
      drawSheetCalibration(page, fonts, map, extras.calibration);
      drawBleedWarning(page, fonts, map, extras.warning);
    }

    pageIndex += 1;
  }

  return pageIndex;
}

/** Габариты детали на полотне. */
function placedBox(item: PlacedPiece): SheetRect {
  return {
    x0: item.bbox.minX + item.offset.x,
    y0: item.bbox.minY + item.offset.y,
    x1: item.bbox.maxX + item.offset.x,
    y1: item.bbox.maxY + item.offset.y,
  };
}

/** Занята ли деталью прямоугольная область на полотне. */
function cornerBusy(boxes: SheetRect[], rect: SheetRect): boolean {
  return boxes.some((box) => rectsIntersect(rect, box));
}

/**
 * Миллиметровка на листе с чертежом.
 *
 * Сетка считается по координатам полотна, а не листа: на стыке линий
 * совпадают, и по миллиметровой сетке видно, где деталь уехала.
 */
function drawMillimeterGrid(page: PDFPage, map: Mapper, frame: TileFrame): void {
  const bold = TILE_GRID_STEP_MM * 2;

  let x = Math.ceil(frame.box.x0 / TILE_GRID_STEP_MM) * TILE_GRID_STEP_MM;
  for (; x <= frame.box.x1; x += TILE_GRID_STEP_MM) {
    const heavy = Math.abs(x % bold) < 1e-9;
    page.drawLine({
      start: map({ x, y: frame.box.y0 }),
      end: map({ x, y: frame.box.y1 }),
      thickness: (heavy ? THICKNESS.gridBold : THICKNESS.gridFine) * PT_PER_MM,
      color: heavy ? COLOR_GRID_BOLD : COLOR_GRID_FINE,
    });
  }

  let y = Math.ceil(frame.box.y0 / TILE_GRID_STEP_MM) * TILE_GRID_STEP_MM;
  for (; y <= frame.box.y1; y += TILE_GRID_STEP_MM) {
    const heavy = Math.abs(y % bold) < 1e-9;
    page.drawLine({
      start: map({ x: frame.box.x0, y }),
      end: map({ x: frame.box.x1, y }),
      thickness: (heavy ? THICKNESS.gridBold : THICKNESS.gridFine) * PT_PER_MM,
      color: heavy ? COLOR_GRID_BOLD : COLOR_GRID_FINE,
    });
  }
}

/**
 * Пунктирная линия среза по краю печатного поля.
 *
 * Это единственная линия рамки на листе — и она ровная, без зазубрин. По ней
 * обрезают белое поле: чертёж упирается в самый край бумаги, поэтому листы
 * стыкуются вплотную и на стыке нет ни зазора, ни наложения.
 *
 * Линия штрих-пунктирная и заметнее миллиметровки: по краю листа миллиметровка
 * совпадает с линией сетки, и без отдельного штриха человек не поймёт, где
 * резать.
 */
function drawTrimLine(page: PDFPage, map: Mapper, frame: TileFrame): void {
  const corners = frame.corners.map((corner) => map(corner));
  for (let i = 0; i < corners.length; i += 1) {
    page.drawLine({
      start: corners[i],
      end: corners[(i + 1) % corners.length],
      thickness: THICKNESS.trim * PT_PER_MM,
      color: COLOR_TRIM,
      dashArray: [8 * PT_PER_MM, 2.5 * PT_PER_MM, 1.5 * PT_PER_MM, 2.5 * PT_PER_MM],
    });
  }
}

/* ── Физика bleed-режима (C2) ──────────────────────────────────────────────── */

/** Угол листа. */
type SheetCorner = "bottom-left" | "bottom-right" | "top-left" | "top-right";

/** Углы листа в порядке обхода: по умолчанию берётся первый свободный. */
const SHEET_CORNERS: SheetCorner[] = ["bottom-left", "bottom-right", "top-left", "top-right"];

/** Отступ калибровочного квадрата от края листа, миллиметры. */
const CALIBRATION_INSET_MM = 5;

/** Отступ предупреждения от края листа, миллиметры: в обрез край режут. */
const BLEED_WARNING_INSET_MM = 12;

/** Размер блока предупреждения на листе, миллиметры. */
const BLEED_WARNING_SIZE_MM = { width: 60, height: 14 };

/** Прямоугольник в углу листа. */
function cornerRect(
  frame: TileFrame,
  corner: SheetCorner,
  width: number,
  height: number,
  inset: number
): SheetRect {
  const { x0, y0, x1, y1 } = frame.box;
  const left = corner.endsWith("left") ? x0 + inset : x1 - inset - width;
  const bottom = corner.startsWith("bottom") ? y0 + inset : y1 - inset - height;
  return { x0: left, y0: bottom, x1: left + width, y1: bottom + height };
}

/** Площадь перекрытия прямоугольника с деталями листа. */
function overlapArea(rect: SheetRect, boxes: SheetRect[]): number {
  return boxes.reduce((sum, box) => {
    const width = Math.min(rect.x1, box.x1) - Math.max(rect.x0, box.x0);
    const height = Math.min(rect.y1, box.y1) - Math.max(rect.y0, box.y0);
    return sum + (width > 0 && height > 0 ? width * height : 0);
  }, 0);
}

/**
 * Угол, где меньше всего чертежа.
 *
 * Подсказку, предупреждение и калибровочный квадрат туда и кладут: закрывать
 * линию детали нельзя — человек увидит мусор вместо выкройки.
 */
function freestCorner(
  frame: TileFrame,
  boxes: SheetRect[],
  size: { width: number; height: number },
  inset: number,
  taken: SheetCorner[] = []
): SheetCorner {
  let best: SheetCorner = "bottom-left";
  let bestArea = Number.POSITIVE_INFINITY;
  for (const corner of SHEET_CORNERS) {
    if (taken.includes(corner)) continue;
    const area = overlapArea(cornerRect(frame, corner, size.width, size.height, inset), boxes);
    if (area < bestArea) {
      bestArea = area;
      best = corner;
    }
  }
  return best;
}

/**
 * Что печатается на листе сверх чертежа в режиме «в обрез» (C2).
 *
 * Прямоугольники даны в координатах полотна, как и всё остальное на листе.
 */
export type BleedSheetExtras = {
  /** Прямоугольник калибровочного квадрата. */
  calibration: SheetRect;
  /** Прямоугольник предупреждения о печати без полей. */
  warning: SheetRect;
};

/**
 * Раскладка калибровки и предупреждения на листе.
 *
 * Обе вещи кладутся в те углы, где меньше всего чертежа: закрывать линию
 * детали нельзя — человек увидит мусор вместо выкройки.
 */
export function bleedSheetExtras(frame: TileFrame, boxes: SheetRect[]): BleedSheetExtras {
  const size = CALIBRATION_MM;
  const squareCorner = freestCorner(
    frame,
    boxes,
    { width: size, height: size },
    CALIBRATION_INSET_MM
  );
  const calibration = cornerRect(frame, squareCorner, size, size, CALIBRATION_INSET_MM);
  const warningCorner = freestCorner(frame, boxes, BLEED_WARNING_SIZE_MM, BLEED_WARNING_INSET_MM, [
    squareCorner,
  ]);
  const warning = cornerRect(
    frame,
    warningCorner,
    BLEED_WARNING_SIZE_MM.width,
    BLEED_WARNING_SIZE_MM.height,
    BLEED_WARNING_INSET_MM
  );
  return { calibration, warning };
}

/**
 * Калибровочный квадрат на листе в режиме «в обрез» (C2).
 *
 * В bleed-режиме принтер расширяет изображение на 1–3%: квадрат 100 мм после
 * печати оказывается 102–103 мм, а вместе с ним масштабируется весь чертёж.
 * Поэтому квадрат печатается **на каждом листе**: он показывает, что именно
 * этот лист вышел в допуск, а не соседний.
 */
function drawSheetCalibration(page: PDFPage, fonts: PdfFonts, map: Mapper, rect: SheetRect): void {
  const size = CALIBRATION_MM;
  const a = map({ x: rect.x0, y: rect.y0 });
  const b = map({ x: rect.x1, y: rect.y1 });

  page.drawRectangle({
    x: a.x,
    y: a.y,
    width: b.x - a.x,
    height: b.y - a.y,
    borderColor: COLOR_CUT,
    borderWidth: THICKNESS.cut * PT_PER_MM,
  });

  // Сетка 10 мм: видно, куда именно поехала печать.
  for (let i = 1; i < 10; i += 1) {
    const step = (size / 10) * i;
    page.drawLine({
      start: { x: a.x + step * PT_PER_MM, y: a.y },
      end: { x: a.x + step * PT_PER_MM, y: b.y },
      thickness: THICKNESS.grid * PT_PER_MM,
      color: COLOR_ALLOWANCE,
    });
    page.drawLine({
      start: { x: a.x, y: a.y + step * PT_PER_MM },
      end: { x: b.x, y: a.y + step * PT_PER_MM },
      thickness: THICKNESS.grid * PT_PER_MM,
      color: COLOR_ALLOWANCE,
    });
  }

  page.drawText(`${size} мм`, {
    x: a.x + 2 * PT_PER_MM,
    y: b.y - 7 * PT_PER_MM,
    size: 10,
    font: fonts.bold,
    color: COLOR_TEXT,
  });
  page.drawText(`проверьте линейкой (допуск ${CALIBRATION_TOLERANCE_MM} мм)`, {
    x: a.x + 2 * PT_PER_MM,
    y: b.y - 11 * PT_PER_MM,
    size: 7,
    font: fonts.regular,
    color: COLOR_TEXT,
  });
}

/**
 * Крупное предупреждение в режиме «в обрез» (C2).
 *
 * Без полей печатать обязаны: иначе принтер срежет последние миллиметры
 * чертежа. Expansion при этом расширяет лист на 1–3% — это уже за допуском
 * печати 1:1, поэтому расширение надо выключить в минимум.
 *
 * Предупреждение печатается на каждом листе: человек может начать печать с
 * любого листа стопки.
 */
function drawBleedWarning(page: PDFPage, fonts: PdfFonts, map: Mapper, rect: SheetRect): void {
  const lines = ["БЕЗ ПОЛЕЙ (BORDERLESS)", "EXPANSION — В МИНИМУМ"];
  const size = 11;
  const lineHeight = 4.5;
  const padding = 2;
  const a = map({ x: rect.x0, y: rect.y0 });
  const b = map({ x: rect.x1, y: rect.y1 });

  page.drawRectangle({
    x: a.x,
    y: a.y,
    width: b.x - a.x,
    height: b.y - a.y,
    color: rgb(1, 1, 1),
  });

  lines.forEach((line, index) => {
    page.drawText(line, {
      x: a.x + padding * PT_PER_MM,
      y: b.y - (padding + lineHeight * (index + 1) + 1) * PT_PER_MM,
      size,
      font: fonts.bold,
      color: COLOR_TEXT,
    });
  });
}

/**
 * Подписи деталей на листе.
 *
 * На листе видно, что именно на нём нарисовано и сколько раз резать. Подпись
 * ставится один раз — на том листе, где лежит угол детали, и всегда целиком
 * внутри печатного поля.
 */
function drawPieceLabels(
  page: PDFPage,
  fonts: PdfFonts,
  placed: PlacedPiece[],
  map: Mapper,
  frame: TileFrame
): void {
  for (const item of placed) {
    const box = {
      x0: item.bbox.minX + item.offset.x,
      y0: item.bbox.minY + item.offset.y,
      x1: item.bbox.maxX + item.offset.x,
      y1: item.bbox.maxY + item.offset.y,
    };
    if (!rectsIntersect(frame.box, box)) continue;

    // Подпись ставится один раз — на том листе, где лежит нижний левый угол
    // детали. Если угол на другом листе, здесь подписи не будет.
    const cornerX = box.x0;
    const cornerY = box.y0;
    const cornerInside =
      cornerX >= frame.box.x0 &&
      cornerX < frame.box.x1 &&
      cornerY >= frame.box.y0 &&
      cornerY < frame.box.y1;
    if (!cornerInside) continue;

    const text = pieceLabel(item.piece);
    const size = 9;
    // Ширина текста — в пунктах PDF, а границы листа — в миллиметрах.
    const width = fonts.bold.widthOfTextAtSize(text, size) / PT_PER_MM;
    // Подпись не должна вылезать за край листа: если не помещается, сдвигаем
    // её влево, а если и так не помещается — пропускаем.
    const x = Math.min(cornerX + 6, frame.box.x1 - 3 - width);
    if (x < frame.box.x0 + 3) continue;

    const at = map({ x, y: cornerY + 5 });
    page.drawText(text, {
      x: at.x,
      y: at.y,
      size,
      font: fonts.bold,
      color: COLOR_TEXT,
    });
  }
}

/**
 * Код листа и подсказка о соседях.
 *
 * Код стоит в двух углах: уложенные листы видно только по верхнему, а нижний
 * левый угол у верхнего листа закрыт, а правый верхний — нет. Углы листа
 * всегда целые: край листа ровный.
 *
 * Подсказка отвечает на вопрос «какой лист сюда примыкает». В верхнем левом
 * углу — соседи сверху и слева, в нижнем правом — справа и снизу. Без неё
 * стопку из десяти листов приходилось бы собирать перебором.
 */
function drawSheetCode(
  page: PDFPage,
  fonts: PdfFonts,
  map: Mapper,
  frame: TileFrame,
  neighbours: SheetNeighbours,
  total: number,
  boxes: SheetRect[],
  print: TilePrint
): void {
  const inset = print.labelInset;
  const size = 16;
  const width = fonts.bold.widthOfTextAtSize(frame.code, size);

  const bottomLeft = map({ x: frame.box.x0 + inset + 8, y: frame.box.y0 + inset + 12 });
  page.drawRectangle({
    x: bottomLeft.x - 2 * PT_PER_MM,
    y: bottomLeft.y - 2 * PT_PER_MM,
    width: (width + 4) * PT_PER_MM,
    height: (size + 4) * PT_PER_MM,
    color: rgb(1, 1, 1),
  });
  page.drawText(frame.code, {
    x: bottomLeft.x,
    y: bottomLeft.y,
    size,
    font: fonts.bold,
    color: COLOR_FRAME,
  });

  const smallSize = 11;
  const smallWidth = fonts.bold.widthOfTextAtSize(frame.code, smallSize);
  const topRight = map({ x: frame.box.x1 - inset - 8, y: frame.box.y1 - inset - 10 });
  page.drawRectangle({
    x: topRight.x - smallWidth - 2 * PT_PER_MM,
    y: topRight.y - 2 * PT_PER_MM,
    width: (smallWidth + 4) * PT_PER_MM,
    height: (smallSize + 4) * PT_PER_MM,
    color: rgb(1, 1, 1),
  });
  page.drawText(frame.code, {
    x: topRight.x - smallWidth,
    y: topRight.y,
    size: smallSize,
    font: fonts.bold,
    color: COLOR_FRAME,
  });

  // Подсказки о соседях: в верхнем левом углу — сверху и слева, в нижнем
  // правом — справа и снизу.
  const topLeft: string[] = [];
  if (neighbours.top) topLeft.push(`сверху: ${neighbours.top}`);
  if (neighbours.left) topLeft.push(`слева: ${neighbours.left}`);
  drawNeighbourHint(page, fonts, map, frame, "top-left", topLeft, boxes, inset);

  const bottomRight: string[] = [];
  if (neighbours.right) bottomRight.push(`справа: ${neighbours.right}`);
  if (neighbours.bottom) bottomRight.push(`снизу: ${neighbours.bottom}`);
  drawNeighbourHint(page, fonts, map, frame, "bottom-right", bottomRight, boxes);

  page.drawText(
    print.bleed
      ? `Лист ${frame.code} из ${total} · печать 1:1 · печать без полей · лист не режем, стыкуйте краями`
      : `Лист ${frame.code} из ${total} · печать 1:1 · пунктир — линия среза: обрежьте по ней и состыкуйте листы впритык`,
    {
      // 10 мм от края: ниже некоторые принтеры не печатают вовсе.
      x: 10 * PT_PER_MM,
      // 6,5 мм от края: ниже некоторые принтеры не печатают вовсе.
      y: 6.5 * PT_PER_MM,
      size: 8,
      font: fonts.regular,
      color: COLOR_TEXT,
    }
  );
}

/**
 * Подсказка о соседе по стыку в углу листа.
 *
 * Подсказка нужна только в двух углах: верхнем левом и нижнем правом. Эти
 * углы на листе всегда целые — край листа ровный, — поэтому она не залезает
 * на чертёж детали.
 */
function drawNeighbourHint(
  page: PDFPage,
  fonts: PdfFonts,
  map: Mapper,
  frame: TileFrame,
  corner: "top-left" | "bottom-right",
  lines: string[],
  boxes: SheetRect[],
  inset = 0
): void {
  if (lines.length === 0) return;

  const size = 7;
  const lineHeight = 3;
  const padding = 1.5;

  const widths = lines.map((line) => fonts.regular.widthOfTextAtSize(line, size) / PT_PER_MM);
  const boxWidth = Math.max(...widths) + padding * 2;
  const boxHeight = lines.length * lineHeight + padding * 2;

  const isTopLeft = corner === "top-left";
  const x = isTopLeft ? frame.box.x0 + inset + 3 : frame.box.x1 - inset - 3 - boxWidth;
  const y = isTopLeft ? frame.box.y1 - inset - 3 - boxHeight : frame.box.y0 + inset + 3;

  // Угловая область должна быть свободна: подсказка не должна закрывать
  // линию детали. Если деталь всё-таки попала в угол, подсказку пропускаем —
  // код листа и схема листов остаются.
  if (cornerBusy(boxes, { x0: x, y0: y, x1: x + boxWidth, y1: y + boxHeight })) return;

  const origin = map({ x, y });
  page.drawRectangle({
    x: origin.x,
    y: origin.y,
    width: boxWidth * PT_PER_MM,
    height: boxHeight * PT_PER_MM,
    color: rgb(1, 1, 1),
  });

  lines.forEach((line, index) => {
    const baseline = origin.y + (boxHeight - padding - (index + 1) * lineHeight) * PT_PER_MM;
    page.drawText(line, {
      x: origin.x + padding * PT_PER_MM,
      y: baseline,
      size,
      font: fonts.regular,
      color: COLOR_DIMENSION,
    });
  });
}

/** Размерные подписи на листе: длины рёбер, ширины, радиусы дуг и углы. */
function drawDimensionAnnotations(
  page: PDFPage,
  fonts: PdfFonts,
  placed: PlacedPiece[],
  map: Mapper
): void {
  for (const item of placed) {
    for (const dimension of pieceDimensions(shiftPiece(item))) {
      if (dimension.line) {
        drawSegment(
          page,
          { kind: "line", a: dimension.line.from, b: dimension.line.to },
          map,
          THICKNESS.dimension,
          COLOR_DIMENSION
        );
      }
      for (const extension of dimension.extensions ?? []) {
        drawSegment(
          page,
          { kind: "line", a: extension.from, b: extension.to },
          map,
          THICKNESS.dimension,
          COLOR_DIMENSION
        );
      }
      // Дуга угловой подписи: показывает, о каком именно угле речь.
      if (dimension.arc) {
        drawSegment(
          page,
          {
            kind: "arc",
            center: dimension.arc.center,
            r: dimension.arc.r,
            from: dimension.arc.from,
            to: dimension.arc.to,
          },
          map,
          THICKNESS.dimension,
          COLOR_DIMENSION
        );
      }
      drawDimensionText(page, fonts, dimension, map);
    }
  }
}

/**
 * Текст размерной подписи.
 *
 * Подпись ставится по центру на своё место: сдвиг считается вдоль базовой
 * линии текста и перпендикулярно ей, поэтому подпись стоит ровно там, где
 * указано, — и в горизонтальном, и в вертикальном виде.
 */
function drawDimensionText(
  page: PDFPage,
  fonts: PdfFonts,
  dimension: Dimension,
  map: Mapper
): void {
  const size = 8;
  const width = fonts.regular.widthOfTextAtSize(dimension.text, size);
  const radians = (dimension.rotate * Math.PI) / 180;
  const dirX = Math.cos(radians);
  const dirY = Math.sin(radians);
  const perpX = -Math.sin(radians);
  const perpY = Math.cos(radians);
  const at = map(dimension.at);

  page.drawText(dimension.text, {
    x: at.x - ((dirX * width) / 2) * PT_PER_MM - perpX * size * 0.35 * PT_PER_MM,
    y: at.y - ((dirY * width) / 2) * PT_PER_MM - perpY * size * 0.35 * PT_PER_MM,
    size,
    font: fonts.regular,
    color: COLOR_DIMENSION,
    rotate: degrees(dimension.rotate),
  });
}

/** Деталь, сдвинутая на своё место на полотне. */
function shiftPiece(item: PlacedPiece): PatternPiece {
  const offset = item.offset;
  return {
    ...item.piece,
    outline: item.piece.outline.map((segment) => shiftSegment(segment, offset)),
    grain: {
      from: {
        x: item.piece.grain.from.x + offset.x,
        y: item.piece.grain.from.y + offset.y,
      },
      to: {
        x: item.piece.grain.to.x + offset.x,
        y: item.piece.grain.to.y + offset.y,
      },
    },
    foldLine: item.piece.foldLine
      ? {
          from: {
            x: item.piece.foldLine.from.x + offset.x,
            y: item.piece.foldLine.from.y + offset.y,
          },
          to: {
            x: item.piece.foldLine.to.x + offset.x,
            y: item.piece.foldLine.to.y + offset.y,
          },
        }
      : undefined,
  };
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
export function drawCalibrationPage(pdf: PDFDocument, fonts: PdfFonts): void {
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
