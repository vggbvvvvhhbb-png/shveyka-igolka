"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import { layoutForPrint, pieceSvgPaths, pathBBox } from "@shveyka/pattern";
import { btnGhostCls } from "@/components/ui";
import { SheetCanvas } from "./SheetCanvas";
import { useZoomPan } from "./useZoomPan";

/**
 * Канвас выкройки: свой SVG-слой, без сторонних канвасов.
 *
 * Внутри координаты ядра — миллиметры, ось Y вверх. Экран переворачивает
 * слой целиком, а подписи и линейки рисуются отдельными группами, чтобы цифры
 * не оказались зеркальными.
 *
 * Два режима показа:
 *
 * - «детали» — привычный чертёж: детали на полотне, сетка, линейки;
 * - «листы» — та же выкройка, собранная из листов A4 впритык: видно ровные
 *   границы листов, миллиметровку и коды листов.
 *
 * Оба режима управляются мышью: колесо — масштаб, тянутая кнопка — сдвиг.
 * Кнопка «показать целиком» возвращает всю картину в экран.
 *
 * Слои: сетка, линейки, припуски (выключаются), линия сшивания, надсечки,
 * долевая, линия сгиба, подписи деталей.
 */

/** Ширина полотна для раскладки на канвасе, миллиметры. */
const FABRIC_WIDTH_MM = 1400;

/** Поле вокруг выкройки, миллиметры. */
const PADDING_MM = 20;

/** Ширина линейки, миллиметры. */
const RULER_MM = 10;

/** Шаг сетки, миллиметры. */
const GRID_STEP_MM = 10;

/** Режим показа чертежа. */
export type CanvasMode = "pieces" | "sheets";

export type PatternCanvasProps = {
  pieces: PatternPiece[];
  /** Показывать припуски на швы. */
  showAllowance?: boolean;
  /**
   * Детали, которые нужно подсветить.
   *
   * Список приходит из трассы: человек кликает по замечанию контролёра и
   * видит, о какой детали оно говорит.
   */
  highlightPieces?: string[];
  /** Режим показа: детали по отдельности или собранные из листов. */
  mode?: CanvasMode;
  /** Показывать размерные подписи: длины, ширины, радиусы дуг. */
  showDimensions?: boolean;
};

export function PatternCanvas({
  pieces,
  showAllowance = true,
  highlightPieces = [],
  mode = "pieces",
  showDimensions = true,
}: PatternCanvasProps) {
  const view = useMemo(() => {
    // Та же раскладка, что и в PDF: полотно подогнано под целое число листов.
    const { placed } = layoutForPrint(pieces, { maxWidthMm: FABRIC_WIDTH_MM, gapMm: 20 });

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

    const shiftX = PADDING_MM - minX;
    const shiftY = PADDING_MM - minY;
    const width = maxX - minX + PADDING_MM * 2;
    const height = maxY - minY + PADDING_MM * 2;

    const items = placed.map((item) => {
      const paths = pieceSvgPaths(item.piece);
      const box = pathBBox(item.piece.outline);
      const dx = item.offset.x + shiftX;
      const dy = item.offset.y + shiftY;
      return {
        piece: item.piece,
        paths,
        transform: `translate(${dx.toFixed(2)} ${dy.toFixed(2)})`,
        // Подпись ставим у левого нижнего угла детали — в координатах ядра.
        label: {
          x: dx + box.minX + 8,
          y: dy + box.minY + 8,
        },
      };
    });

    return { items, width, height };
  }, [pieces]);

  // Размер собранного полотна приходит от самого холста: он считает сетку листов.
  const [sheetSize, setSheetSize] = useState<{ width: number; height: number } | null>(null);
  const handleSheetSize = useCallback((size: { width: number; height: number }) => {
    setSheetSize((current) =>
      current && current.width === size.width && current.height === size.height ? current : size
    );
  }, []);

  const contentWidth = mode === "sheets" ? (sheetSize?.width ?? view.width) : view.width;
  const contentHeight = mode === "sheets" ? (sheetSize?.height ?? view.height) : view.height;

  const {
    containerRef,
    transform,
    zoomIn,
    zoomOut,
    fit,
    onPointerDown,
    onPointerMove,
    onPointerUp,
  } = useZoomPan(contentWidth, contentHeight);

  // Смена режима или размера — снова показываем чертёж целиком.
  useEffect(() => {
    fit();
  }, [fit, mode]);

  // Сетка: линии через весь холст с шагом 10 мм.
  const gridLines = useMemo(() => {
    const lines: string[] = [];
    for (let x = 0; x <= view.width; x += GRID_STEP_MM) {
      const px = (x + RULER_MM).toFixed(1);
      lines.push(`M ${px} ${RULER_MM} L ${px} ${(RULER_MM + view.height).toFixed(1)}`);
    }
    for (let y = 0; y <= view.height; y += GRID_STEP_MM) {
      const py = (y + RULER_MM).toFixed(1);
      lines.push(`M ${RULER_MM} ${py} L ${(RULER_MM + view.width).toFixed(1)} ${py}`);
    }
    return lines.join(" ");
  }, [view.width, view.height]);

  // Линейки: деления каждые 10 мм, подпись каждые 50 мм.
  const rulerTicks = useMemo(() => {
    const ticks: { x: number; y: number; label?: string; vertical: boolean }[] = [];
    for (let x = 0; x <= view.width; x += GRID_STEP_MM) {
      ticks.push({
        x: x + RULER_MM,
        y: RULER_MM,
        label: x % 50 === 0 ? String(x) : undefined,
        vertical: false,
      });
    }
    for (let y = 0; y <= view.height; y += GRID_STEP_MM) {
      ticks.push({
        x: RULER_MM,
        y: y + RULER_MM,
        label: y % 50 === 0 ? String(y) : undefined,
        vertical: true,
      });
    }
    return ticks;
  }, [view.width, view.height]);

  const viewWidth = view.width + RULER_MM;
  const viewHeight = view.height + RULER_MM;

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <button className={btnGhostCls} onClick={zoomOut} aria-label="Отдалить">
          −
        </button>
        <button className={btnGhostCls} onClick={zoomIn} aria-label="Приблизить">
          +
        </button>
        <button className={btnGhostCls} onClick={fit}>
          Показать целиком
        </button>
        <span className="text-xs text-ink-3">Колесо мыши — масштаб, тянутая кнопка — сдвиг</span>
      </div>

      <div
        ref={containerRef}
        className="relative h-[70vh] overflow-hidden rounded-plate border border-hair bg-paper-hi"
        style={{ cursor: "grab", touchAction: "none" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            transform,
            transformOrigin: "0 0",
          }}
        >
          {mode === "sheets" ? (
            <SheetCanvas
              pieces={pieces}
              showDimensions={showDimensions}
              highlightPieces={highlightPieces}
              onSize={handleSheetSize}
            />
          ) : (
            <svg
              width={viewWidth}
              height={viewHeight}
              viewBox={`0 0 ${viewWidth.toFixed(1)} ${viewHeight.toFixed(1)}`}
              role="img"
              aria-label="Чертёж выкройки"
            >
              <rect x="0" y="0" width={viewWidth} height={viewHeight} fill="var(--paper)" />

              <g id="grid" stroke="var(--hair-2)" strokeWidth={0.15} fill="none">
                <path d={gridLines} />
              </g>

              <g
                id="content"
                transform={`translate(${RULER_MM} ${(RULER_MM + view.height).toFixed(1)}) scale(1 -1)`}
              >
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
                      <path
                        d={item.paths.outline}
                        fill="none"
                        stroke="var(--ink)"
                        strokeWidth={0.4}
                      />
                      <path
                        d={item.paths.notches}
                        fill="none"
                        stroke="var(--ink)"
                        strokeWidth={0.4}
                      />
                      {item.paths.fold && (
                        <path
                          d={item.paths.fold}
                          fill="none"
                          stroke="var(--ink-2)"
                          strokeWidth={0.3}
                          strokeDasharray="6 2 2 2"
                        />
                      )}
                      <path
                        d={item.paths.grain}
                        fill="none"
                        stroke="var(--thread)"
                        strokeWidth={0.4}
                      />
                    </g>
                  );
                })}
              </g>

              <g
                id="labels"
                fill="var(--ink-2)"
                fontSize={4}
                fontFamily="var(--font-golos), sans-serif"
              >
                {view.items.map((item) => (
                  <text
                    key={`${item.piece.id}-label`}
                    x={item.label.x + RULER_MM}
                    y={viewHeight - item.label.y}
                  >
                    {`Деталь ${item.piece.pieceNumber} — ${item.piece.name}`}
                  </text>
                ))}
              </g>

              <g id="rulers" stroke="var(--ink-3)" strokeWidth={0.2} fill="var(--ink-3)">
                {rulerTicks.map((tick, index) =>
                  tick.vertical ? (
                    <g key={`v-${index}`}>
                      <line
                        x1={tick.x}
                        y1={tick.y}
                        x2={tick.x + (tick.label ? 4 : 2)}
                        y2={tick.y}
                      />
                      {tick.label && (
                        <text
                          x={tick.x + 5}
                          y={tick.y + 1.5}
                          fontSize={3}
                          stroke="none"
                          fill="var(--ink-3)"
                        >
                          {tick.label}
                        </text>
                      )}
                    </g>
                  ) : (
                    <g key={`h-${index}`}>
                      <line
                        x1={tick.x}
                        y1={tick.y}
                        x2={tick.x}
                        y2={tick.y + (tick.label ? 4 : 2)}
                      />
                      {tick.label && (
                        <text
                          x={tick.x}
                          y={tick.y + 7.5}
                          fontSize={3}
                          stroke="none"
                          fill="var(--ink-3)"
                          textAnchor="middle"
                        >
                          {tick.label}
                        </text>
                      )}
                    </g>
                  )
                )}
              </g>
            </svg>
          )}
        </div>
      </div>
    </div>
  );
}
