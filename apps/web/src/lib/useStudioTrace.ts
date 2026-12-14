"use client";

import { useCallback, useState } from "react";
import type { Trace } from "@shveyka/core";

/**
 * Хук для управления трассой (TraceChat).
 *
 * Централизует логику выбора события и подсветки деталей.
 */
export interface UseStudioTraceReturn {
  /** События трассы. */
  events: Trace[];
  /** Установить события (заменить целиком). */
  setEvents: (events: Trace[]) => void;
  /** Добавить событие в конец трассы. */
  pushEvent: (event: Trace) => void;
  /** Очистить трассу. */
  clearEvents: () => void;
  /** Индекс выбранного события. */
  selectedIndex: number | null;
  /** Выбрать событие по индексу. */
  selectEvent: (index: number) => void;
  /** Сбросить выбор. */
  clearSelection: () => void;
  /** Подсвеченные детали. */
  highlight: string[];
  /** Установить подсветку вручную. */
  setHighlight: (ids: string[]) => void;
}

/**
 * Хук для управления трассой работы агентов.
 */
export function useStudioTrace(): UseStudioTraceReturn {
  const [events, setEvents] = useState<Trace[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [highlight, setHighlight] = useState<string[]>([]);

  const pushEvent = useCallback((event: Trace) => {
    setEvents((prev) => [...prev, event]);
  }, []);

  const clearEvents = useCallback(() => {
    setEvents([]);
    setSelectedIndex(null);
    setHighlight([]);
  }, []);

  const selectEvent = useCallback((index: number) => {
    setSelectedIndex(index);
    setEvents((currentEvents) => {
      if (index >= 0 && index < currentEvents.length) {
        const event = currentEvents[index];
        if (event.t === "qc") {
          setHighlight(event.pieces);
        } else if (event.t === "artifact") {
          setHighlight(event.diff.changedPieces);
        }
      }
      return currentEvents;
    });
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedIndex(null);
    setHighlight([]);
  }, []);

  return {
    events,
    setEvents,
    pushEvent,
    clearEvents,
    selectedIndex,
    selectEvent,
    clearSelection,
    highlight,
    setHighlight,
  };
}