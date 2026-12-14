"use client";

import { useEffect, useState } from "react";
import type { DesignSpec, GarmentId } from "@shveyka/core";

/** Ключ localStorage для черновика выкройки. */
const STORAGE_KEY = "shveyka:studio:draft";

/** Сохранённый черновик выкройки. */
export interface StudioDraft {
  /** Идентификатор изделия. */
  garment: GarmentId;
  /** Спецификация изделия. */
  spec: DesignSpec;
  /** Мерки в миллиметрах. */
  measurements: Record<string, number>;
  /** Время сохранения (ISO строка). */
  savedAt: string;
  /** Версия схемы черновика (для миграций). */
  version: number;
}

/** Текущая версия схемы черновика. */
const DRAFT_VERSION = 1;

/**
 * Хук для автосохранения и восстановления черновика выкройки.
 *
 * Черновик сохраняется при каждом изменении мерок или параметров.
 * При загрузке студии черновик восстанавливается, если он не старше 7 дней.
 */
export function useStudioDraft(
  initialGarment: GarmentId,
  initialSpec: DesignSpec,
  initialMeasurements: Record<string, number>
): [
  StudioDraft | null,
  (draft: StudioDraft) => void,
  () => void
] {
  const [draft, setDraftState] = useState<StudioDraft | null>(null);
  const [hydrated, setHydrated] = useState(false);

  // Загрузка черновика при монтировании.
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as StudioDraft;
        // Проверяем версию и возраст черновика (не старше 7 дней).
        if (
          parsed.version === DRAFT_VERSION &&
          parsed.garment === initialGarment &&
          Date.now() - new Date(parsed.savedAt).getTime() < 7 * 24 * 60 * 60 * 1000
        ) {
          setDraftState(parsed);
        } else {
          // Устаревший или несовместимый черновик — удаляем.
          localStorage.removeItem(STORAGE_KEY);
        }
      }
    } catch {
      // Игнорируем ошибки парсинга.
    } finally {
      setHydrated(true);
    }
  }, [initialGarment]);

  /** Сохранить черновик. */
  const saveDraft = (newDraft: StudioDraft) => {
    setDraftState(newDraft);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(newDraft));
    } catch {
      // localStorage может быть недоступен.
    }
  };

  /** Очистить черновик. */
  const clearDraft = () => {
    setDraftState(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Игнорируем.
    }
  };

  // Автосохранение при изменении данных (с троттлингом).
  useEffect(() => {
    if (!hydrated) return;
    const timer = setTimeout(() => {
      saveDraft({
        garment: initialGarment,
        spec: initialSpec,
        measurements: initialMeasurements,
        savedAt: new Date().toISOString(),
        version: DRAFT_VERSION,
      });
    }, 1000); // Сохраняем через секунду после последнего изменения.
    return () => clearTimeout(timer);
  }, [hydrated, initialGarment, initialSpec, initialMeasurements]);

  return [draft, saveDraft, clearDraft];
}