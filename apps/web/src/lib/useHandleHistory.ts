"use client";

import { useCallback, useState } from "react";
import type { DesignSpec } from "@shveyka/core";

/**
 * Хук для истории изменений ручек (undo/redo).
 *
 * Отслеживает изменения спецификации после перетаскивания ручек
 * и позволяет откатить/повторить изменения.
 */
export interface HandleHistoryEntry {
  /** Спецификация до изменения. */
  spec: DesignSpec;
  /** Версия выкройки. */
  version: number | null;
  /** ID выкройки (может быть null для несохраненной). */
  patternId: string | null;
  /** ID ручки, которая была перетащена. */
  handleId: string;
  /** Точка, куда была перетащена ручка. */
  point: { x: number; y: number };
  /** Временная метка. */
  timestamp: number;
}

export interface UseHandleHistoryReturn {
  /** История изменений (стек undo). */
  past: HandleHistoryEntry[];
  /** История отмененных изменений (стек redo). */
  future: HandleHistoryEntry[];
  /** Можно ли откатить. */
  canUndo: boolean;
  /** Можно ли повторить. */
  canRedo: boolean;
  /** Добавить новое изменение в историю. */
  push: (entry: HandleHistoryEntry) => void;
  /** Откатить последнее изменение. */
  undo: () => HandleHistoryEntry | null;
  /** Повторить отмененное изменение. */
  redo: () => HandleHistoryEntry | null;
  /** Очистить историю. */
  clear: () => void;
  /** Установить историю (например, при загрузке черновика). */
  setHistory: (past: HandleHistoryEntry[], future: HandleHistoryEntry[]) => void;
}

/**
 * Максимальный размер истории.
 */
const MAX_HISTORY_SIZE = 50;

/**
 * Хук для управления историей изменений ручек.
 */
export function useHandleHistory(): UseHandleHistoryReturn {
  const [past, setPast] = useState<HandleHistoryEntry[]>([]);
  const [future, setFuture] = useState<HandleHistoryEntry[]>([]);

  const push = useCallback((entry: HandleHistoryEntry) => {
    setPast((prev) => {
      const next = [...prev, entry];
      // Ограничиваем размер истории
      if (next.length > MAX_HISTORY_SIZE) {
        return next.slice(-MAX_HISTORY_SIZE);
      }
      return next;
    });
    // При новом действии очищаем будущее
    setFuture([]);
  }, []);

  const undo = useCallback((): HandleHistoryEntry | null => {
    let result: HandleHistoryEntry | null = null;
    setPast((prev) => {
      if (prev.length === 0) return prev;
      result = prev[prev.length - 1];
      setFuture((fut) => [result!, ...fut]);
      return prev.slice(0, -1);
    });
    return result;
  }, []);

  const redo = useCallback((): HandleHistoryEntry | null => {
    let result: HandleHistoryEntry | null = null;
    setFuture((fut) => {
      if (fut.length === 0) return fut;
      result = fut[0];
      setPast((prev) => [...prev, result!]);
      return fut.slice(1);
    });
    return result;
  }, []);

  const clear = useCallback(() => {
    setPast([]);
    setFuture([]);
  }, []);

  const setHistory = useCallback((newPast: HandleHistoryEntry[], newFuture: HandleHistoryEntry[]) => {
    setPast(newPast);
    setFuture(newFuture);
  }, []);

  return {
    past,
    future,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    push,
    undo,
    redo,
    clear,
    setHistory,
  };
}