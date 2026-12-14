"use client";

import { useCallback, useEffect, useState } from "react";
import type { DesignSpec } from "@shveyka/core";

/**
 * Кодирует черновик выкройки в URL-хеш для шеринга.
 *
 * Формат: #studio/garment/{garment}?spec={base64}&measurements={base64}
 * Длина URL ограничена браузером (~2000 символов), поэтому храним только необходимое.
 */
export function encodeStudioUrl(
  garment: string,
  spec: DesignSpec,
  measurements: Record<string, number>
): string {
  // Фильтруем только заполненные мерки.
  const filteredMeasurements: Record<string, number> = {};
  for (const [key, value] of Object.entries(measurements)) {
    if (typeof value === "number" && Number.isFinite(value)) {
      filteredMeasurements[key] = value;
    }
  }

  // Убираем из спецификации значения по умолчанию, чтобы сократить размер.
  const minimalSpec: Partial<DesignSpec> = { garment: spec.garment };
  if (spec.silhouette !== "straight") minimalSpec.silhouette = spec.silhouette;
  if (spec.waistFinish !== "band") minimalSpec.waistFinish = spec.waistFinish;
  if (spec.easeProfile !== "classic") minimalSpec.easeProfile = spec.easeProfile;
  if (spec.dartPlacement !== "none") minimalSpec.dartPlacement = spec.dartPlacement;
  if (spec.sleeve !== "none") minimalSpec.sleeve = spec.sleeve;
  if (spec.collar !== "none") minimalSpec.collar = spec.collar;
  if (spec.closure !== "none") minimalSpec.closure = spec.closure;
  if (spec.lengthMm !== 600) minimalSpec.lengthMm = spec.lengthMm;
  if (spec.seamAllowanceMm !== 10) minimalSpec.seamAllowanceMm = spec.seamAllowanceMm;

  const specB64 = btoa(JSON.stringify(minimalSpec));
  const measurementsB64 = btoa(JSON.stringify(filteredMeasurements));

  return `#studio/garment/${garment}?spec=${specB64}&measurements=${measurementsB64}`;
}

/**
 * Декодирует черновик из URL-хеша.
 */
export function decodeStudioUrl(hash: string): {
  garment: string;
  spec: Partial<DesignSpec>;
  measurements: Record<string, number>;
} | null {
  try {
    const match = hash.match(/^#studio\/garmet\/([^?]+)\?spec=([^&]+)&measurements=(.+)$/);
    if (!match) return null;

    const garment = decodeURIComponent(match[1]);
    const spec = JSON.parse(atob(match[2])) as Partial<DesignSpec>;
    const measurements = JSON.parse(atob(match[3])) as Record<string, number>;

    return { garment, spec, measurements };
  } catch {
    return null;
  }
}

/**
 * Хук для работы с шарингом выкройки через URL.
 */
export function useStudioShare(
  garment: string,
  spec: DesignSpec,
  measurements: Record<string, number>
): [
  string,
  () => Promise<void>,
  { garment: string; spec: Partial<DesignSpec>; measurements: Record<string, number> } | null
] {
  const [shareUrl, setShareUrl] = useState("");
  const [parsedFromUrl, setParsedFromUrl] = useState<{
    garment: string;
    spec: Partial<DesignSpec>;
    measurements: Record<string, number>;
  } | null>(null);

  // Обновляем shareUrl при изменении данных.
  useEffect(() => {
    setShareUrl(encodeStudioUrl(garment, spec, measurements));
  }, [garment, spec, measurements]);

  // Парсим URL при загрузке.
  useEffect(() => {
    if (typeof window !== "undefined" && window.location.hash) {
      const parsed = decodeStudioUrl(window.location.hash);
      if (parsed) setParsedFromUrl(parsed);
    }
  }, []);

  /** Скопировать ссылку в буфер обмена. */
  const copyShareUrl = useCallback(async () => {
    const url = `${window.location.origin}${window.location.pathname}${shareUrl}`;
    await navigator.clipboard.writeText(url);
  }, [shareUrl]);

  return [shareUrl, copyShareUrl, parsedFromUrl];
}