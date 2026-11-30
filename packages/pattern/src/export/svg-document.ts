import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import { pathBBox } from "../geometry/path";
import { layoutPieces } from "./layout";
import { pieceSvgPaths } from "./svg";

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

/**
 * Собирает SVG с деталями.
 *
 * Детали раскладываются в ряд: для файла важнее, чтобы всё было видно
 * целиком, чем чтобы лежало как на полотне.
 */
export function piecesToSvg(pieces: PatternPiece[], options: SvgDocumentOptions = {}): string {
  const padding = options.paddingMm ?? DEFAULT_PADDING_MM;
  const gap = options.gapMm ?? 20;
  const { placed } = layoutPieces(pieces, { fabricWidthMm: 100000, gapMm: gap });

  // Габариты содержимого в системе ядра (Y вверх).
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
    const box = pathBBox(piece.outline);
    const labelX = dx + box.minX + 10;
    const labelY = dy + box.minY + 14;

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

    labels.push(
      `<text x="${fmt(labelX)}" y="${fmt(height - labelY)}" font-family="sans-serif" font-size="5" fill="#111827">` +
        `${escapeXml(`Деталь ${piece.pieceNumber} — ${piece.name}`)}` +
        `</text>` +
        `<text x="${fmt(labelX)}" y="${fmt(height - labelY + 6)}" font-family="sans-serif" font-size="4" fill="#4b5563">` +
        `${escapeXml(`Резать ${piece.onFold ? `${piece.cutCount} по сгибу` : piece.cutCount}`)}` +
        `</text>`
    );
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
