"use client";

import { useState } from "react";
import { PatternCanvas, type CanvasMode } from "@/app/studio/PatternCanvas";
import { type PatternPiece } from "@shveyka/core";
import { btnCls, btnGhostCls, Card } from "@/components/ui";

/**
 * Сравнение двух версий выкройки: до и после перестройки.
 *
 * Показывает два канваса рядом (на десктопе) или переключатель
 * (на мобильном) для визуального сравнения изменений.
 */
export interface PatternComparisonProps {
  /** Детали до изменений. */
  beforePieces: readonly PatternPiece[];
  /** Детали после изменений. */
  afterPieces: readonly PatternPiece[];
  /** Подсвеченные детали (изменённые). */
  highlightPieces?: string[];
  /** Режим показа. */
  mode?: CanvasMode;
  /** Показывать размерные подписи. */
  showDimensions?: boolean;
  /** Уровень размерных подписей. */
  dimensionLevel?: "bounds" | "edges" | "all";
  /** Обработчик смены уровня размерных подписей. */
  onDimensionLevelChange?: (level: "bounds" | "edges" | "all") => void;
  /** Показывать припуски. */
  showAllowance?: boolean;
  /** Показывать границы листов печати. */
  showTileOverlay?: boolean;
  /** Заголовок левого канваса. */
  beforeLabel?: string;
  /** Заголовок правого канваса. */
  afterLabel?: string;
}

export function PatternComparison({
  beforePieces,
  afterPieces,
  highlightPieces = [],
  mode = "pieces",
  showDimensions = true,
  dimensionLevel = "bounds",
  onDimensionLevelChange,
  showAllowance = true,
  showTileOverlay = false,
  beforeLabel = "До изменений",
  afterLabel = "После изменений",
}: PatternComparisonProps) {
  const [viewMode, setViewMode] = useState<"side-by-side" | "split">("side-by-side");
  const [syncZoom, setSyncZoom] = useState(true);

  // На мобильном показываем переключатель вместо side-by-side.
  const isMobile = typeof window !== "undefined" && window.innerWidth < 768;

  if (beforePieces.length === 0 || afterPieces.length === 0) {
    return (
      <Card title="Сравнение выкройки">
        <p className="text-sm text-ink-3">Недостаточно данных для сравнения: нужны обе версии выкройки.</p>
      </Card>
    );
  }

  return (
    <Card title="Сравнение версий выкройки">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="text-sm text-ink-2">
          {highlightPieces.length > 0
            ? `Изменились детали: ${highlightPieces.join(", ")}`
            : "Детали не менялись"}
        </span>
        {!isMobile && (
          <>
            <button
              className={viewMode === "side-by-side" ? btnCls : btnGhostCls}
              onClick={() => setViewMode("side-by-side")}
              title="Рядом"
            >
              Рядом
            </button>
            <button
              className={viewMode === "split" ? btnCls : btnGhostCls}
              onClick={() => setViewMode("split")}
              title="Слайдер"
            >
              Слайдер
            </button>
            <label className="flex items-center gap-1 text-sm text-ink-2">
              <input
                type="checkbox"
                checked={syncZoom}
                onChange={(e) => setSyncZoom(e.target.checked)}
              />
              Синхронный зум
            </label>
          </>
        )}
      </div>

      {viewMode === "split" ? (
        <PatternSplitView
          beforePieces={beforePieces}
          afterPieces={afterPieces}
          highlightPieces={highlightPieces}
          mode={mode}
          showDimensions={showDimensions}
          dimensionLevel={dimensionLevel}
          onDimensionLevelChange={onDimensionLevelChange}
          showAllowance={showAllowance}
          showTileOverlay={showTileOverlay}
          beforeLabel={beforeLabel}
          afterLabel={afterLabel}
        />
      ) : (
        <PatternSideBySide
          beforePieces={beforePieces}
          afterPieces={afterPieces}
          highlightPieces={highlightPieces}
          mode={mode}
          showDimensions={showDimensions}
          dimensionLevel={dimensionLevel}
          onDimensionLevelChange={onDimensionLevelChange}
          showAllowance={showAllowance}
          showTileOverlay={showTileOverlay}
          beforeLabel={beforeLabel}
          afterLabel={afterLabel}
          syncZoom={syncZoom}
        />
      )}
    </Card>
  );
}

/** Два канваса рядом. */
function PatternSideBySide({
  beforePieces,
  afterPieces,
  highlightPieces,
  mode,
  showDimensions,
  dimensionLevel,
  onDimensionLevelChange,
  showAllowance,
  showTileOverlay,
  beforeLabel,
  afterLabel,
  syncZoom,
}: PatternComparisonProps & { viewMode?: never } & { syncZoom: boolean }) {
  // beforeLabel, afterLabel, syncZoom используются только в split view
  void beforeLabel;
  void afterLabel;
  void syncZoom;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <PatternCanvas
        pieces={beforePieces}
        highlightPieces={highlightPieces}
        mode={mode}
        showDimensions={showDimensions}
        dimensionLevel={dimensionLevel}
        onDimensionLevelChange={onDimensionLevelChange}
        showAllowance={showAllowance}
        showTileOverlay={showTileOverlay}
      />
      <PatternCanvas
        pieces={afterPieces}
        highlightPieces={highlightPieces}
        mode={mode}
        showDimensions={showDimensions}
        dimensionLevel={dimensionLevel}
        onDimensionLevelChange={onDimensionLevelChange}
        showAllowance={showAllowance}
        showTileOverlay={showTileOverlay}
      />
    </div>
  );
}

/** Слайдер для наложения двух версий. */
function PatternSplitView({
  beforePieces,
  afterPieces,
  highlightPieces,
  mode,
  showDimensions,
  dimensionLevel,
  onDimensionLevelChange,
  showAllowance,
  showTileOverlay,
  beforeLabel,
  afterLabel,
}: Omit<PatternComparisonProps, "viewMode" | "syncZoom">) {
  const [split, setSplit] = useState(0.5);

  return (
    <div className="relative" style={{ aspectRatio: "16/9" }}>
      <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - split * 100}% 0 0)` }}>
        <PatternCanvas
          pieces={beforePieces}
          highlightPieces={highlightPieces}
          mode={mode}
          showDimensions={showDimensions}
          dimensionLevel={dimensionLevel}
          onDimensionLevelChange={onDimensionLevelChange}
          showAllowance={showAllowance}
          showTileOverlay={showTileOverlay}
        />
      </div>
      <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${split * 100}%)` }}>
        <PatternCanvas
          pieces={afterPieces}
          highlightPieces={highlightPieces}
          mode={mode}
          showDimensions={showDimensions}
          dimensionLevel={dimensionLevel}
          onDimensionLevelChange={onDimensionLevelChange}
          showAllowance={showAllowance}
          showTileOverlay={showTileOverlay}
        />
      </div>
      <div
        className="absolute top-0 bottom-0 w-2 -translate-x-1/2 bg-thread/50"
        style={{ left: `${split * 100}%` }}
        role="slider"
        tabIndex={0}
        aria-label="Сравнение версий"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(split * 100)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") setSplit((s) => Math.max(0, s - 0.05));
          if (e.key === "ArrowRight") setSplit((s) => Math.min(1, s + 0.05));
        }}
        onMouseDown={(e) => {
          e.preventDefault();
          const onMove = (me: MouseEvent) => {
            const rect = e.currentTarget.parentElement?.getBoundingClientRect();
            if (rect) {
              setSplit(Math.max(0, Math.min(1, (me.clientX - rect.left) / rect.width)));
            }
          };
          const onUp = () => {
            window.removeEventListener("mousemove", onMove);
            window.removeEventListener("mouseup", onUp);
          };
          window.addEventListener("mousemove", onMove);
          window.addEventListener("mouseup", onUp);
        }}
      >
        <div className="absolute left-1/2 -translate-x-1/2 top-2 w-1 h-1 bg-thread rounded-full" />
        <div className="absolute left-1/2 -translate-x-1/2 bottom-2 w-1 h-1 bg-thread rounded-full" />
      </div>
      <div className="absolute bottom-2 left-2 right-2 flex justify-between text-xs text-ink-3">
        <span>{beforeLabel}</span>
        <span>{afterLabel}</span>
      </div>
    </div>
  );
}