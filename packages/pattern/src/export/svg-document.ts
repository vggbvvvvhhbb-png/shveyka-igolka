import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import { pathBBox } from "../geometry/path";
import { layoutPieces } from "./layout";
import { pieceSvgPaths, pieceLabel } from "./svg";

/**
 * SVG-документ с выкройкой.
 *
 * Файл открывается в любом редакторе вектора и в плоттере: это тот же контур,
 * что и в PDF, только без разбивки на страницы.
 */

export type SvgDocumentOptions = {
  title?: string;
  /** Рисовать припуски. */
  showAllowance?: boolean;
  /** Шаг сетки в миллиметрах; 0 — без сетки. */
  gridStepMm?: number;
  /** Поля вокруг выкройки, миллиметры. */
  paddingMm?: number;
  /** Зазор между деталями, миллиметры. */
  gapMm?: number;
};

const DEFAULT_PADDING_MM = 15;

function fmt(value: number): string {
  return (Math.round(value * 100) / 100).toString();
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** bbox в координатах ядра (мм, Y вверх). */
export type BBox = { minX: number; maxX: number; minY: number; maxY: number };

/** Примерная ширина текста в мм для заданного размера шрифта. */
function estimateTextWidth(text: string, fontSize: number): number {
  // Грубая оценка: средний глиф ~0.6 em
  return text.length * fontSize * 0.6;
}

/** bbox подписи в координатах ядра. */
function computeLabelBBox(
  piece: PatternPiece,
  pieceBox: BBox,
  offsetX: number,
  offsetY: number,
  labelGapMm = 5
): BBox {
  const label = pieceLabel(piece);
  const fontSize = 5;
  const textWidth = estimateTextWidth(label, fontSize);
  const lineHeight = fontSize * 1.2;
  const totalHeight = lineHeight * 2 + 2; // две строки + межстрочный

  // Подпись размещается ПОД деталью (меньше minY)
  const labelX = offsetX + pieceBox.minX;
  const labelMaxY = offsetY + pieceBox.minY - labelGapMm;
  const labelMinY = labelMaxY - totalHeight;

  return {
    minX: labelX,
    maxX: labelX + textWidth,
    minY: labelMinY,
    maxY: labelMaxY,
  };
}

/** Проверка пересечения двух bbox. */
function bboxesIntersect(a: BBox, b: BBox): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
}

/**
 * Вычисляет позиции подписей вне bbox деталей, без коллизий.
 * Возвращает карту piece.id -> { x, y } в координатах ядра (мм, Y вверх).
 * Экспортируется для тестов: проверяют те же позиции, что и реальный рендер.
 */
export function computeLabelPositions(
  placed: Array<{ piece: PatternPiece; offset: { x: number; y: number } }>,
  labelGapMm = 5
): Map<string, { x: number; y: number }> {
  const pieceBBoxes = new Map<string, BBox>();
  for (const item of placed) {
    const box = pathBBox(item.piece.outline);
    pieceBBoxes.set(item.piece.id, {
      minX: box.minX + item.offset.x,
      maxX: box.maxX + item.offset.x,
      minY: box.minY + item.offset.y,
      maxY: box.maxY + item.offset.y,
    });
  }

  const labelPositions = new Map<string, { x: number; y: number }>();

  for (const item of placed) {
    const piece = item.piece;
    const pieceBox = pieceBBoxes.get(piece.id)!;

    // Начальная позиция: под деталью
    let labelBox = computeLabelBBox(piece, pieceBox, item.offset.x, item.offset.y, labelGapMm);

    // Проверяем коллизии со всеми ЧУЖИМИ деталями
    let hasCollision = true;
    let attempts = 0;
    const maxAttempts = 20;
    while (hasCollision && attempts < maxAttempts) {
      hasCollision = false;
      for (const [otherId, otherBox] of pieceBBoxes) {
        if (otherId === piece.id) continue;
        if (bboxesIntersect(labelBox, otherBox)) {
          hasCollision = true;
          // Сдвигаем подпись дальше вниз
          const shift = 5; // мм за итерацию
          labelBox = {
            minX: labelBox.minX,
            maxX: labelBox.maxX,
            minY: labelBox.minY - shift,
            maxY: labelBox.maxY - shift,
          };
          break;
        }
      }
      attempts++;
    }

    // Сохраняем позицию базовой линии первой строки (maxY - lineHeight/2 ≈ maxY - 3)
    // Но в SVG координата y — это baseline первой строки.
    // В координатах ядра baseline = labelBox.maxY - fontSize (так как labelBox.maxY — это верхняя граница текста)
    const baselineY = labelBox.maxY - 5;
    labelPositions.set(piece.id, { x: labelBox.minX, y: baselineY });
  }

  return labelPositions;
}

/**
 * Собирает SVG с деталями.
 *
 * Детали раскладываются в ряд: для файла важнее, чтобы всё было видно
 * целиком, чем чтобы лежало как на полотне.
 * Подписи размещаются ВНЕ bbox контуров, с проверкой коллизий.
 */
export function piecesToSvg(pieces: PatternPiece[], options: SvgDocumentOptions = {}): string {
  const padding = options.paddingMm ?? DEFAULT_PADDING_MM;
  const gap = options.gapMm ?? 20;
  const { placed } = layoutPieces(pieces, { fabricWidthMm: 100000, gapMm: gap });

  // Габариты содержимого (только детали) в системе ядра (Y вверх).
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const item of placed) {
    const box = pathBBox(item.piece.outline);
    minX = Math.min(minX, box.minX + item.offset.x);
    minY = Math.min(minY, box.minY + item.offset.y);
    maxX = Math.max(maxX, box.maxX + item.offset.x);
    maxY = Math.max(maxY, box.maxY + item.offset.y);
  }
  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 100;
    maxY = 100;
  }

  // Вычисляем позиции подписей (они могут расширить границы вниз)
  const labelPositions = computeLabelPositions(placed);

  // Обновляем границы с учётом подписей
  for (const [pieceId, pos] of labelPositions) {
    const item = placed.find((p) => p.piece.id === pieceId);
    if (!item) continue;
    const pieceLabelText = pieceLabel(item.piece);
    const fontSize = 5;
    const textWidth = estimateTextWidth(pieceLabelText, fontSize);
    const totalHeight = fontSize * 1.2 * 2 + 2;

    const labelMinX = pos.x;
    const labelMaxX = pos.x + textWidth;
    const labelMaxY = pos.y + fontSize; // baseline + ascent
    const labelMinY = labelMaxY - totalHeight;

    minX = Math.min(minX, labelMinX);
    maxX = Math.max(maxX, labelMaxX);
    minY = Math.min(minY, labelMinY);
    maxY = Math.max(maxY, labelMaxY);
  }

  const width = maxX - minX + padding * 2;
  const height = maxY - minY + padding * 2;
  const shift = { x: padding - minX, y: padding - minY };

  const paths: string[] = [];
  const labels: string[] = [];

  for (const item of placed) {
    const piece = item.piece;
    const drawn = pieceSvgPaths(piece);
    const dx = item.offset.x + shift.x;
    const dy = item.offset.y + shift.y;

    paths.push(
      `<g transform="translate(${fmt(dx)} ${fmt(dy)})">` +
        (options.showAllowance === false || !drawn.allowance
          ? ""
          : `<path d="${drawn.allowance}" fill="none" stroke="#9ca3af" stroke-width="0.4" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>`) +
        `<path d="${drawn.outline}" fill="none" stroke="#111827" stroke-width="0.5" vector-effect="non-scaling-stroke"/>` +
        `<path d="${drawn.notches}" fill="none" stroke="#111827" stroke-width="0.5" vector-effect="non-scaling-stroke"/>` +
        (drawn.darts
          ? `<path d="${drawn.darts}" fill="none" stroke="#111827" stroke-width="0.4" vector-effect="non-scaling-stroke"/>`
          : "") +
        (drawn.fold
          ? `<path d="${drawn.fold}" fill="none" stroke="#111827" stroke-width="0.4" stroke-dasharray="6 2 2 2" vector-effect="non-scaling-stroke"/>`
          : "") +
        `<path d="${drawn.grain}" fill="none" stroke="#111827" stroke-width="0.5" vector-effect="non-scaling-stroke"/>` +
        `</g>`
    );

    // Подпись через pieceLabel (включает materialLabel)
    const labelPos = labelPositions.get(piece.id);
    if (labelPos) {
      const svgX = labelPos.x + shift.x;
      const svgY = height - (labelPos.y + shift.y); // Y вниз для SVG
      // pieceLabel возвращает "Деталь N — Name (резать X, материал)"
      // Разобьём на две строки как раньше
      const cutPart = piece.onFold ? `${piece.cutCount} по сгибу` : String(piece.cutCount);
      const materialPart = piece.materialLabel ? `, ${piece.materialLabel}` : "";
      const line1 = `Деталь ${piece.pieceNumber} — ${piece.name} (резать ${cutPart}${materialPart})`;

      labels.push(
        `<text x="${fmt(svgX)}" y="${fmt(svgY)}" font-family="sans-serif" font-size="5" fill="#111827">` +
          `${escapeXml(line1)}` +
          `</text>`
      );
    }
  }

  let grid = "";
  const step = options.gridStepMm ?? 0;
  if (step > 0) {
    const lines: string[] = [];
    for (let x = 0; x <= width; x += step) {
      lines.push(`M ${fmt(x)} 0 L ${fmt(x)} ${fmt(height)}`);
    }
    for (let y = 0; y <= height; y += step) {
      lines.push(`M 0 ${fmt(y)} L ${fmt(width)} ${fmt(y)}`);
    }
    grid = `<path d="${lines.join(" ")}" fill="none" stroke="#e5e7eb" stroke-width="0.2"/>`;
  }

  const title = options.title ?? "Выкройка";

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(width)}mm" height="${fmt(height)}mm" viewBox="0 0 ${fmt(width)} ${fmt(height)}">`,
    `<title>${escapeXml(title)}</title>`,
    grid,
    `<g id="content" transform="translate(0 ${fmt(height)}) scale(1 -1)">`,
    paths.join("\n"),
    `</g>`,
    `<g id="labels">`,
    labels.join("\n"),
    `</g>`,
    `</svg>`,
  ].join("\n");
}
