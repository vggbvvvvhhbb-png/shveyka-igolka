import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import { pathBBox, type BBox, type Point } from "../geometry/path";
import { TILE_MM } from "../print/tiles";

/**
 * Раскладка деталей на полотне.
 *
 * Раскладка решает, сколько ткани нужно и как детали лягут. Считается она
 * здесь же, а не «на глаз»: в PDF попадает ровно та схема, которую видит
 * человек.
 */

/** Деталь, поставленная на полотно. */
export type PlacedPiece = {
  piece: PatternPiece;
  /** Смещение детали относительно полотна, миллиметры. */
  offset: Point;
  /** Габариты детали на полотне. */
  bbox: BBox;
};

export type LayoutOptions = {
  /** Ширина полотна, миллиметры. */
  fabricWidthMm: number;
  /** Зазор между деталями, миллиметры. */
  gapMm?: number;
};

/** Ширина полотна по умолчанию: обычный рулон 140 см. */
export const DEFAULT_FABRIC_WIDTH_MM = 1400;

/**
 * Раскладывает детали по полотну.
 *
 * Детали ставятся в ряд слева направо; когда ряд перестаёт помещаться,
 * начинается следующий. Высокие детали идут первыми — так расход ткани
 * меньше.
 *
 * Деталь в ряду висит на верхней кромке ряда: её верх встаёт на линию ряда,
 * а тело уходит вниз. Ряд занимает ровно свою высоту, и следующий ряд
 * начинается сразу под ним, с зазором. Если бы деталь свисала вверх от линии
 * ряда, между рядами оставался бы пустой просвет высотой во всю деталь: у
 * юбки-солнца сектор занимает 733 мм, и пояс уезжал бы на целый ряд ниже.
 */
export function layoutPieces(
  pieces: PatternPiece[],
  options: LayoutOptions
): { placed: PlacedPiece[]; bbox: BBox } {
  const gap = options.gapMm ?? 20;
  const width = Math.max(100, options.fabricWidthMm);

  const withBBox = pieces.map((piece) => ({ piece, bbox: pathBBox(piece.outline) }));
  // Сначала высокие: так меньше пустого места между рядами.
  withBBox.sort((a, b) => b.bbox.height - a.bbox.height);

  const placed: PlacedPiece[] = [];
  let cursorX = 0;
  let cursorY = 0;
  let rowHeight = 0;

  for (const item of withBBox) {
    const w = item.bbox.width;
    const h = item.bbox.height;
    if (cursorX > 0 && cursorX + w > width) {
      // Ряд закончился: переходим на следующий, ниже.
      cursorX = 0;
      cursorY -= rowHeight + gap;
      rowHeight = 0;
    }
    // Верх детали встаёт на линию ряда, тело уходит вниз.
    const offset = { x: cursorX - item.bbox.minX, y: cursorY - item.bbox.maxY };
    placed.push({ piece: item.piece, offset, bbox: item.bbox });
    cursorX += w + gap;
    rowHeight = Math.max(rowHeight, h);
  }

  return { placed, bbox: placedBBox(placed) };
}

/** Габариты раскладки. */
export function placedBBox(placed: PlacedPiece[]): BBox {
  if (placed.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  }
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const item of placed) {
    minX = Math.min(minX, item.bbox.minX + item.offset.x);
    minY = Math.min(minY, item.bbox.minY + item.offset.y);
    maxX = Math.max(maxX, item.bbox.maxX + item.offset.x);
    maxY = Math.max(maxY, item.bbox.maxY + item.offset.y);
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

/** Настройки раскладки под печать. */
export type PrintLayoutOptions = {
  /** Ширина листа, миллиметры. Полотно подгоняется под целое число листов. */
  tileWidthMm?: number;
  /** Высота листа, миллиметры. */
  tileHeightMm?: number;
  /** Предельная ширина полотна: ширина рулона ткани. */
  maxWidthMm?: number;
  /** Зазор между деталями, миллиметры. */
  gapMm?: number;
};

/** Результат раскладки под печать. */
export type PrintLayout = {
  placed: PlacedPiece[];
  bbox: BBox;
  /** Сколько листов по ширине заняла раскладка. */
  columns: number;
  /** Сколько листов по высоте заняла раскладка. */
  rows: number;
  /** Всего листов A4 уйдёт на печать. */
  sheets: number;
};

/**
 * Раскладка под печать на листах A4.
 *
 * Обычная раскладка думает о ткани: детали кладутся в ряд по ширине рулона,
 * и полотно получается шириной 1400 мм, даже когда детали занимают 600. Для
 * печати это плохо: лишние полки листов — это пустая бумага и лишнее время.
 *
 * Здесь полотно подгоняется под целое число листов: перебирается число
 * столбцов, для каждого считается раскладка, и выбирается та, при которой
 * листов выходит меньше всего. Ширина полотна при этом не превышает ширину
 * рулона — ткань по-прежнему можно раскроить.
 */
export function layoutForPrint(
  pieces: PatternPiece[],
  options: PrintLayoutOptions = {}
): PrintLayout {
  const gap = options.gapMm ?? 20;
  const tileW = Math.max(50, options.tileWidthMm ?? TILE_MM.w);
  const tileH = Math.max(50, options.tileHeightMm ?? TILE_MM.h);
  const maxWidth = Math.max(tileW, options.maxWidthMm ?? DEFAULT_FABRIC_WIDTH_MM);
  const maxColumns = Math.max(1, Math.floor(maxWidth / tileW));

  let best: PrintLayout | null = null;

  for (let columns = 1; columns <= maxColumns; columns += 1) {
    const { placed, bbox } = layoutPieces(pieces, {
      fabricWidthMm: columns * tileW,
      gapMm: gap,
    });
    const actualColumns = Math.max(1, Math.ceil(bbox.width / tileW));
    const rows = Math.max(1, Math.ceil(bbox.height / tileH));
    const sheets = actualColumns * rows;
    const candidate: PrintLayout = { placed, bbox, columns: actualColumns, rows, sheets };
    if (!best || isBetterPrintLayout(candidate, best)) best = candidate;
  }

  if (!best) {
    const { placed, bbox } = layoutPieces(pieces, { fabricWidthMm: maxWidth, gapMm: gap });
    return { placed, bbox, columns: 1, rows: 1, sheets: 1 };
  }

  return best;
}

/**
 * Сравнение двух раскладок.
 *
 * Главный критерий — число листов: лишний лист бумаги дороже лишнего
 * миллиметра. При равном числе листов выигрывает та раскладка, у которой
 * полотно ниже: её легче разложить на столе.
 */
function isBetterPrintLayout(candidate: PrintLayout, current: PrintLayout): boolean {
  if (candidate.sheets !== current.sheets) return candidate.sheets < current.sheets;
  if (Math.abs(candidate.bbox.height - current.bbox.height) > 0.01) {
    return candidate.bbox.height < current.bbox.height;
  }
  return candidate.bbox.width < current.bbox.width;
}
