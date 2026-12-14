"use client";

import { useEffect, useState } from "react";
import type { PatternFormat } from "@shveyka/core";

/** Ключ localStorage для настроек экспорта. */
const STORAGE_KEY = "shveyka:studio:export";

/** Настройки экспорта, сохраняемые между сессиями. */
export interface StudioExportSettings {
  /** Формат листа: A4 встык, A4 в обрез, A0, проектор. */
  format: PatternFormat;
  /** Отразить детали для проектора. */
  mirror: boolean;
  /** Коэффициент калибровки проектора (пиксели на мм). */
  projectorCalibrationFactor?: number;
}

/** Значения по умолчанию. */
const DEFAULT_SETTINGS: StudioExportSettings = {
  format: "a4-butt",
  mirror: false,
  projectorCalibrationFactor: undefined,
};

/**
 * Хук для работы с настройками экспорта в localStorage.
 *
 * Настройки применяются ко всем вариантам студии: каталог, замысел, поставщик.
 * Изменения сохраняются автоматически.
 */
export function useStudioExportSettings(): [
  StudioExportSettings,
  (partial: Partial<StudioExportSettings>) => void,
  () => void
] {
  const [settings, setSettings] = useState<StudioExportSettings>(() => {
    if (typeof window === "undefined") return DEFAULT_SETTINGS;
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as Partial<StudioExportSettings>;
        return { ...DEFAULT_SETTINGS, ...parsed };
      }
    } catch {
      // Игнорируем ошибки парсинга — вернём дефолты.
    }
    return DEFAULT_SETTINGS;
  });

  // Синхронизация с localStorage при изменении.
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // localStorage может быть недоступен (приватный режим, квота).
    }
  }, [settings]);

  /** Обновить часть настроек. */
  const updateSettings = (partial: Partial<StudioExportSettings>) => {
    setSettings((current) => ({ ...current, ...partial }));
  };

  /** Сбросить к дефолтам. */
  const resetSettings = () => {
    setSettings(DEFAULT_SETTINGS);
  };

  return [settings, updateSettings, resetSettings];
}