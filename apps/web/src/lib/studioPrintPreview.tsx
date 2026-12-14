"use client";

import { useEffect, useState } from "react";
import { btnCls, btnGhostCls, Card } from "@/components/ui";
import { type PatternPiece } from "@shveyka/core";
import { layoutForPrint, pieceSvgPaths, pathBBox } from "@shveyka/pattern/client";
import { TILE_GRID_STEP_MM } from "@shveyka/pattern/client";

/**
 * Предпросмотр печати: показывает страницы PDF с разметкой листов перед скачиванием.
 *
 * Позволяет пользователю увидеть, как выкройка разобьётся по листам,
 * проверить нумерацию страниц и убедиться в правильности стыков.
 */
export interface PrintPreviewProps {
  /** Детали выкройки. */
  pieces: readonly PatternPiece[];
  /** Формат печати. */
  format: "a4-butt" | "a4-bleed" | "a0" | "projector";
  /** Отразить детали. */
  mirror?: boolean;
  /** Ширина полотна для раскладки, мм. */
  fabricWidthMm?: number;
  /** Заголовок. */
  title?: string;
  /** Колбэк при закрытии. */
  onClose: () => void;
}

/** Размеры листов в мм. */
const PAGE_SIZES: Record<string, { width: number; height: number }> = {
  "a4-butt": { width: 210, height: 297 },
  "a4-bleed": { width: 210, height: 297 },
  a0: { width: 841, height: 1189 },
  projector: { width: 1920, height: 1080 }, // условный размер экрана проектора
};

export function PrintPreview({
  pieces,
  format,
  mirror = false,
  fabricWidthMm = 1400,
  title = "Предпросмотр печати",
  onClose,
}: PrintPreviewProps) {
  const [currentPage, setCurrentPage] = useState(0);
  const [pages, setPages] = useState<Array<{
    pieces: Array<{ piece: PatternPiece; x: number; y: number; rotate: boolean }>;
    pageNumber: number;
    totalPages: number;
    bbox: { minX: number; minY: number; maxX: number; maxY: number };
  }>>([]);

  // Вычисляем страницы при изменении данных.
  useEffect(() => {
    if (pieces.length === 0) {
      setPages([]);
      return;
    }

    // Используем ту же логику раскладки, что и в PDF.
    // layoutForPrint ожидает mutable массив, но мы не мутируем его — кастуем.
    const { placed } = layoutForPrint(pieces as PatternPiece[], { maxWidthMm: fabricWidthMm, gapMm: 20 });

    const pageSize = PAGE_SIZES[format];
    if (!pageSize) {
      setPages([]);
      return;
    }

    const pageWidth = pageSize.width;
    const pageHeight = pageSize.height;

    // Определяем границы всего полотна.
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const item of placed) {
      const box = pathBBox(item.piece.outline);
      minX = Math.min(minX, box.minX + item.offset.x);
      minY = Math.min(minY, box.minY + item.offset.y);
      maxX = Math.max(maxX, box.maxX + item.offset.x);
      maxY = Math.max(maxY, box.maxY + item.offset.y);
    }

    if (!Number.isFinite(minX)) {
      setPages([]);
      return;
    }

    // Вычисляем сетку листов.
    const cols = Math.ceil((maxX - minX) / pageWidth);
    const rows = Math.ceil((maxY - minY) / pageHeight);

    const pageData: Array<{
      pieces: Array<{ piece: PatternPiece; x: number; y: number; rotate: boolean }>;
      pageNumber: number;
      totalPages: number;
      bbox: { minX: number; minY: number; maxX: number; maxY: number };
    }> = [];

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const pageMinX = minX + col * pageWidth;
        const pageMinY = minY + row * pageHeight;
        const pageMaxX = pageMinX + pageWidth;
        const pageMaxY = pageMinY + pageHeight;

        // Находим детали, пересекающиеся с этой страницей.
        const pagePieces: Array<{ piece: PatternPiece; x: number; y: number; rotate: boolean }> = [];

        for (const item of placed) {
          const box = pathBBox(item.piece.outline);
          const pieceMinX = box.minX + item.offset.x;
          const pieceMinY = box.minY + item.offset.y;
          const pieceMaxX = box.maxX + item.offset.x;
          const pieceMaxY = box.maxY + item.offset.y;

          // Проверяем пересечение.
          if (pieceMaxX > pageMinX && pieceMinX < pageMaxX && pieceMaxY > pageMinY && pieceMinY < pageMaxY) {
            // Координаты детали относительно страницы.
            const x = (item.offset.x - pageMinX) * (format === "projector" ? 1 : 1);
            const y = (item.offset.y - pageMinY) * (format === "projector" ? 1 : 1);
            pagePieces.push({
              piece: item.piece,
              x,
              y,
              rotate: false,
            });
          }
        }

        if (pagePieces.length > 0) {
          pageData.push({
            pieces: pagePieces,
            pageNumber: pageData.length + 1,
            totalPages: 0, // заполним ниже
            bbox: { minX: pageMinX, minY: pageMinY, maxX: pageMaxX, maxY: pageMaxY },
          });
        }
      }
    }

    // Заполняем totalPages.
    const total = pageData.length;
    setPages(pageData.map((p) => ({ ...p, totalPages: total })));
    setCurrentPage(0);
  }, [pieces, format, fabricWidthMm]);

  if (pages.length === 0) {
    return (
      <Card title={title}>
        <p className="text-sm text-ink-3">Нет данных для предпросмотра.</p>
        <button className={btnCls} onClick={onClose} style={{ marginTop: 12 }}>
          Закрыть
        </button>
      </Card>
    );
  }

  const page = pages[currentPage];

  // Рендер одной страницы.
  const renderPage = () => {
    const pageSize = PAGE_SIZES[format];
    const scale = 0.4; // масштаб для предпросмотра
    const width = pageSize.width * scale;
    const height = pageSize.height * scale;

    return (
      <div className="relative" style={{ width, height }}>
        {/* Фон страницы */}
        <div
          className="absolute inset-0 border border-hair bg-paper"
          style={{ borderRadius: 4 }}
        />

        {/* Миллиметровка */}
        <svg width={width} height={height} className="absolute inset-0 pointer-events-none">
          <defs>
            <pattern id="grid" width={TILE_GRID_STEP_MM * scale} height={TILE_GRID_STEP_MM * scale} patternUnits="userSpaceOnUse">
              <path d={`M ${TILE_GRID_STEP_MM * scale} 0 L 0 0 L 0 ${TILE_GRID_STEP_MM * scale}`} fill="none" stroke="var(--hair-2)" strokeWidth={0.5 * scale} />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#grid)" />
        </svg>

        {/* Детали на странице */}
        {page.pieces.map((item, _i) => {
          const paths = pieceSvgPaths(item.piece);
          const box = pathBBox(item.piece.outline);
          const pieceWidth = (box.maxX - box.minX) * scale;
          const pieceHeight = (box.maxY - box.minY) * scale;
          const x = (item.x - box.minX) * scale;
          const y = (item.y - box.minY) * scale;

          return (
            <div
              key={item.piece.id}
              className="absolute"
              style={{
                left: x,
                top: y,
                width: pieceWidth,
                height: pieceHeight,
                transformOrigin: "0 0",
                transform: "scale(1, -1) translateY(-100%)",
              }}
            >
              <svg width={pieceWidth} height={pieceHeight} viewBox={`0 0 ${pieceWidth} ${pieceHeight}`} style={{ transform: "scale(1, -1)" }}>
                <g transform={`translate(${-box.minX * scale} ${-box.minY * scale}) scale(${scale})`}>
                  {paths.allowance && (
                    <path d={paths.allowance} fill="none" stroke="var(--ink-3)" strokeWidth={0.5 / scale} strokeDasharray="4 3" />
                  )}
                  <path d={paths.outline} fill="none" stroke="var(--ink)" strokeWidth={1 / scale} />
                  <path d={paths.notches} fill="none" stroke="var(--ink)" strokeWidth={1 / scale} />
                  <path d={paths.grain} fill="none" stroke="var(--thread)" strokeWidth={1 / scale} />
                  {paths.fold && (
                    <path d={paths.fold} fill="none" stroke="var(--ink-2)" strokeWidth={0.5 / scale} strokeDasharray="6 2 2 2" />
                  )}
                </g>
                {/* Название детали */}
                <text x={5} y={15} fontSize={10} fill="var(--ink-2)" fontFamily="var(--font-golos), sans-serif">
                  Деталь {item.piece.pieceNumber} — {item.piece.name}
                </text>
              </svg>
            </div>
          );
        })}

        {/* Номер страницы */}
        <div className="absolute bottom-2 right-2 text-xs text-ink-3 bg-paper/80 px-1 py-0.5 rounded">
          {page.pageNumber} / {page.totalPages}
        </div>

        {/* Коды листов (если A4) */}
        {format.startsWith("a4") && (
          <div className="absolute top-2 left-2 text-xs text-ink-3 bg-paper/80 px-1 py-0.5 rounded font-mono">
            {`стр. ${page.pageNumber}`}
          </div>
        )}
      </div>
    );
  };

  return (
    <Card title={title} className="max-w-4xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button className={btnGhostCls} onClick={() => setCurrentPage(Math.max(0, currentPage - 1))} disabled={currentPage === 0}>
            ← Назад
          </button>
          <span className="text-sm text-ink-2">
            Страница {currentPage + 1} из {pages.length}
          </span>
          <button className={btnGhostCls} onClick={() => setCurrentPage(Math.min(pages.length - 1, currentPage + 1))} disabled={currentPage === pages.length - 1}>
            Вперёд →
          </button>
        </div>
        <div className="flex items-center gap-2 text-xs text-ink-3">
          <span>Формат: {format}</span>
          {mirror && <span className="text-gold">🔄 Зеркально</span>}
        </div>
      </div>

      <div className="flex justify-center">
        {renderPage()}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-ink-3">
          Проверьте, что все детали помещаются на листы, стыки совпадают, и нумерация страниц верна.
        </p>
        <button className={btnCls} onClick={onClose}>
          Закрыть
        </button>
      </div>
    </Card>
  );
}