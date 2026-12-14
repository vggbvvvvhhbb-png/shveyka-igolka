"use client";

import { useEffect, useMemo } from "react";
import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import {
  TILE_GRID_STEP_MM,
  dimensionArcsPath,
  dimensionLabelTransform,
  dimensionLinesPath,
  layoutForPrint,
  pieceDimensions,
  pieceLabel,
  pieceSvgPaths,
  tileFrames,
  tileGrid,
  type Dimension,
} from "@shveyka/pattern/client";

/**
 * Полотно, собранное из листов A4 впритык.
 *
 * Это тот же чертёж, что печатается на листах, — только собранный целиком.
 * Видно, что листы стыкуются без наложений и без щели, что край листа ровный
 * и что линия детали через стык не рвётся. Мышь: колесо — масштаб, тянутая
 * кнопка — сдвиг.
 *
 * Слои: миллиметровка, детали, размерные подписи с углами, границы листов и
 * коды листов. Коды нарисованы поверх и не переворачиваются вместе со слоем.
 */

/** Поле вокруг собранного полотна, миллиметры. */
const PADDING_MM = 20;

/** Ширина полотна для раскладки на канвасе, миллиметры. */
const FABRIC_WIDTH_MM = 1400;

export type SheetCanvasProps = {
  pieces: PatternPiece[];
  /** Показывать размерные подписи: длины, ширины, радиусы дуг, углы. */
  showDimensions?: boolean;
  /** Показывать припуски на швы. */
  showAllowance?: boolean;
  /** Детали, которые нужно подсветить. */
  highlightPieces?: string[];
  /** Деталь, которую нужно показать во весь экран. */
  focusPieceId?: string;
  /**
   * Функция для фокусировки на детали.
   */
  focusOn?: (center: { x: number; y: number }, size: { width: number; height: number }) => void;
  /**
   * Сообщает размер собранного полотна.
   *
   * Родитель по нему считает масштаб «показать целиком»: пока размер не
   * известен, вид не центрируется.
   */
  onSize?: (size: { width: number; height: number }) => void;
};

export function SheetCanvas({
  pieces,
  showDimensions = true,
  showAllowance = true,
  highlightPieces = [],
  focusPieceId,
  focusOn,
  onSize,
}: SheetCanvasProps) {
  const view = useMemo(() => {
    // Раскладка та же, что в PDF: полотно подогнано под целое число листов
    // A4, поэтому предпросмотр совпадает с напечатанным.
    const { placed } = layoutForPrint(pieces, { maxWidthMm: FABRIC_WIDTH_MM, gapMm: 20 });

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
    if (!Number.isFinite(minX)) {
      minX = 0;
      minY = 0;
      maxX = 100;
      maxY = 100;
    }

    const grid = tileGrid(maxX - minX, maxY - minY);
    const frames = tileFrames(grid);

    const items = placed.map((item) => ({
      piece: item.piece,
      paths: pieceSvgPaths(item.piece),
      transform: `translate(${(item.offset.x - minX).toFixed(2)} ${(item.offset.y - minY).toFixed(2)})`,
      // Смещение в координатах полотна: для фокуса на детали.
      offset: { x: item.offset.x - minX, y: item.offset.y - minY },
      // Подпись детали — у левого нижнего угла, в координатах ядра.
      label: {
        x: item.offset.x - minX + item.bbox.minX + 8,
        y: item.offset.y - minY + item.bbox.minY + 8,
      },
    }));

    // Миллиметровка: по всей плоскости выкройки, а не по листу — на стыке
    // линий не сбиваются.
    const gridLines: string[] = [];
    for (let x = 0; x <= grid.width; x += TILE_GRID_STEP_MM) {
      gridLines.push(`M ${x} 0 L ${x} ${grid.height}`);
    }
    for (let y = 0; y <= grid.height; y += TILE_GRID_STEP_MM) {
      gridLines.push(`M 0 ${y} L ${grid.width} ${y}`);
    }

    // Границы листов: ровные прямоугольники, без волны и зазубрин.
    const seams = frames
      .map((frame) => {
        const points = frame.corners
          .map((point) => `${point.x.toFixed(2)} ${point.y.toFixed(2)}`)
          .join(" L ");
        return `M ${points} Z`;
      })
      .join(" ");

    // Коды листов: в углах, где лист всегда целый.
    const codes = frames.flatMap((frame) => {
      const bottomLeft = {
        x: frame.box.x0 + 8,
        y: frame.box.y0 + 12,
        text: frame.code,
        size: 14,
      };
      const topRight = {
        x: frame.box.x1 - 8,
        y: frame.box.y1 - 10,
        text: frame.code,
        size: 9,
      };
      return [bottomLeft, topRight];
    });

    const dimensions: Dimension[] = showDimensions
      ? placed.flatMap((item) =>
          pieceDimensions({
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
          })
        )
      : [];

    return {
      items,
      grid,
      gridLines: gridLines.join(" "),
      seams,
      codes,
      dimensions,
      dimensionPath: dimensionLinesPath(dimensions),
      dimensionArcs: dimensionArcsPath(dimensions),
      width: grid.width + PADDING_MM * 2,
      height: grid.height + PADDING_MM * 2,
    };
  }, [pieces, showDimensions]);

  // Родитель узнаёт размер полотна, чтобы показать листы целиком.
  useEffect(() => {
    onSize?.({ width: view.width, height: view.height });
  }, [onSize, view.width, view.height]);

  // Показать выбранную деталь: человек выбрал лекало в списке — оно открылось крупно.
  useEffect(() => {
    if (!focusPieceId || !focusOn) return;
    const item = view.items.find((entry) => entry.piece.id === focusPieceId);
    if (!item) return;
    const box = item.piece.outline.reduce(
      (acc, segment) => {
        let points: { x: number; y: number }[] = [];
        if (segment.kind === "line") {
          points = [segment.a, segment.b];
        } else if (segment.kind === "arc") {
          // Для дуги берём центр и крайние точки
          points = [
            { x: segment.center.x + segment.r, y: segment.center.y },
            { x: segment.center.x - segment.r, y: segment.center.y },
            { x: segment.center.x, y: segment.center.y + segment.r },
            { x: segment.center.x, y: segment.center.y - segment.r },
          ];
        } else if (segment.kind === "bezier") {
          points = [segment.a, segment.b, segment.c1, segment.c2];
        }
        for (const p of points) {
          if (p) {
            acc.minX = Math.min(acc.minX, p.x);
            acc.minY = Math.min(acc.minY, p.y);
            acc.maxX = Math.max(acc.maxX, p.x);
            acc.maxY = Math.max(acc.maxY, p.y);
          }
        }
        return acc;
      },
      { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
    );
    // Координаты центра детали в координатах SVG (уже с учётом transform и flip Y).
    const center = {
      x: PADDING_MM + item.offset.x + (box.minX + box.maxX) / 2,
      y: PADDING_MM + view.grid.height - (item.offset.y + (box.minY + box.maxY) / 2),
    };
    focusOn(center, { width: box.maxX - box.minX + 40, height: box.maxY - box.minY + 40 });
  }, [focusPieceId, focusOn, view.items, view.grid.height]);

  return (
    <svg
      width={view.width}
      height={view.height}
      viewBox={`0 0 ${view.width.toFixed(1)} ${view.height.toFixed(1)}`}
      role="img"
      aria-label="Выкройка, собранная из листов A4"
    >
      <rect x="0" y="0" width={view.width} height={view.height} fill="var(--paper)" />

      <g
        id="sheet-content"
        transform={`translate(${PADDING_MM} ${(PADDING_MM + view.grid.height).toFixed(1)}) scale(1 -1)`}
      >
        <g id="millimeter-grid" stroke="var(--hair-2)" strokeWidth={0.15} fill="none">
          <path d={view.gridLines} />
        </g>

        {view.items.map((item) => {
          const highlighted = highlightPieces.includes(item.piece.id);
          return (
            <g key={item.piece.id} transform={item.transform}>
              {showAllowance && item.paths.allowance && (
                <path
                  d={item.paths.allowance}
                  fill="none"
                  stroke="var(--ink-3)"
                  strokeWidth={0.25}
                  strokeDasharray="4 3"
                />
              )}
              {highlighted && (
                <path
                  d={item.paths.outline}
                  fill="none"
                  stroke="var(--thread)"
                  strokeWidth={1.2}
                  strokeLinejoin="round"
                />
              )}
              <path d={item.paths.outline} fill="none" stroke="var(--ink)" strokeWidth={0.4} />
              <path d={item.paths.notches} fill="none" stroke="var(--ink)" strokeWidth={0.4} />
              <path d={item.paths.grain} fill="none" stroke="var(--thread)" strokeWidth={0.4} />
            </g>
          );
        })}

        {view.dimensions.length > 0 && (
          <g id="dimensions" color="var(--ink-2)">
            <path d={view.dimensionPath} fill="none" stroke="currentColor" strokeWidth={0.2} />
            {view.dimensionArcs && (
              <path d={view.dimensionArcs} fill="none" stroke="currentColor" strokeWidth={0.2} />
            )}
            {view.dimensions.map((dimension, index) => (
              <g key={`dim-${index}`} transform={dimensionLabelTransform(dimension)}>
                <text
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="currentColor"
                  fontSize={3.5}
                >
                  {dimension.text}
                </text>
              </g>
            ))}
          </g>
        )}

        <g id="tile-borders" stroke="var(--thread)" strokeWidth={0.3} fill="none">
          <path d={view.seams} />
        </g>
      </g>

      <g id="labels" fill="var(--ink-2)" fontSize={12} fontFamily="var(--font-golos), sans-serif">
        {view.items.map((item) => (
          <text
            key={`${item.piece.id}-label`}
            x={PADDING_MM + item.label.x}
            y={PADDING_MM + view.grid.height - item.label.y}
          >
            {pieceLabel(item.piece)}
          </text>
        ))}
      </g>

      <g id="tile-codes" fill="var(--ink-2)" fontFamily="var(--font-golos), sans-serif">
        {view.codes.map((code, index) => (
          <text
            key={`${code.text}-${index}`}
            x={PADDING_MM + code.x}
            y={PADDING_MM + view.grid.height - code.y}
            fontSize={code.size}
            textAnchor={code.size > 10 ? "start" : "end"}
          >
            {code.text}
          </text>
        ))}
      </g>
    </svg>
  );
}

/** Сдвиг сегмента на смещение детали. */
function shiftSegment(
  segment: PatternPiece["outline"][number],
  offset: { x: number; y: number }
): PatternPiece["outline"][number] {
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
