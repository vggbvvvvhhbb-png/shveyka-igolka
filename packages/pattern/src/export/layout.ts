import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import { pathBBox, type BBox, type Point } from "../geometry/path";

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
    const offset = { x: cursorX - item.bbox.minX, y: cursorY - item.bbox.minY };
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
