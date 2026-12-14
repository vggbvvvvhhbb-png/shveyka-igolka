"use client";

import { useState } from "react";
import { type DimensionLevel } from "@/app/studio/canvas-legibility";

/**
 * Общий хук для панелей студии: Лекала, Пошив, Методика, Граф швов.
 *
 * Убирает дублирование логики вкладок между StudioClient, IntentClient и SupplierStudio.
 */
export interface UseStudioPanelsReturn {
  /** Текущая активная вкладка. */
  studioTab: "materials" | "sewing" | "methodology" | "seam-graph";
  /** Сменить вкладку. */
  setStudioTab: (tab: "materials" | "sewing" | "methodology" | "seam-graph") => void;
  /** Уровень размерных подписей. */
  dimensionLevel: DimensionLevel;
  /** Сменить уровень размерных подписей. */
  setDimensionLevel: (level: DimensionLevel) => void;
  /** ID детали в фокусе. */
  focusPieceId: string | null;
  /** Установить деталь в фокус. */
  setFocusPieceId: (id: string | null) => void;
  /** Подсвеченные детали. */
  highlight: string[];
  /** Установить подсветку. */
  setHighlight: (ids: string[]) => void;
}

/**
 * Хук для управления панелями студии.
 */
export function useStudioPanels(): UseStudioPanelsReturn {
  const [studioTab, setStudioTab] = useState<"materials" | "sewing" | "methodology" | "seam-graph">("materials");
  const [dimensionLevel, setDimensionLevel] = useState<DimensionLevel>("bounds");
  const [focusPieceId, setFocusPieceId] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<string[]>([]);

  return {
    studioTab,
    setStudioTab,
    dimensionLevel,
    setDimensionLevel,
    focusPieceId,
    setFocusPieceId,
    highlight,
    setHighlight,
  };
}