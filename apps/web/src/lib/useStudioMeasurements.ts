"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  applyScaleToMeasurements,
  detectGarmentKey,
  gradeScales,
  measurementFormFor,
  nearestScaleSize,
  sizeFromMeasurement,
  type DesignSpec,
  type GarmentId,
  type Gender,
  type SizeTableKey,
  getMeasurementsFromSizeTable,
} from "@shveyka/core";
import { useMeasurementValidation } from "@/lib/measurementValidation";

/**
 * Хук для управления мерками в студии.
 *
 * Объединяет логику StudioClient и IntentClient:
 * - хранение мерок в мм
 * - валидация (мягкие предупреждения и жёсткая)
 * - автозаполнение из таблицы размеров (для брюк)
 * - gradaция по шкале
 * - детекция изделия по замыслу
 */
export interface UseStudioMeasurementsOptions {
  /** Начальное изделие (для IntentClient — по замыслу, для StudioClient — из каталога). */
  initialGarment?: GarmentId;
  /** Начальные мерки в мм. */
  initialMeasurements?: Record<string, number>;
  /** Начальная посадка. */
  initialEaseProfile?: DesignSpec["easeProfile"];
  /** Режим: "catalog" (StudioClient) или "intent" (IntentClient). */
  mode?: "catalog" | "intent";
}

export interface UseStudioMeasurementsReturn {
  // Состояние
  garment: GarmentId;
  setGarment: (g: GarmentId) => void;
  measurements: Record<string, number>;
  setMeasurement: (key: string, cmValue: number) => void;
  easeProfile: DesignSpec["easeProfile"];
  setEaseProfile: (e: DesignSpec["easeProfile"]) => void;
  dirty: boolean;
  setDirty: (d: boolean) => void;

  // Для IntentClient: замысел и детекция изделия
  intent: string;
  setIntent: (i: string) => void;
  detectedGarment: GarmentId | null;

  // Валидация
  warnings: string[];
  validate: () => string | null;
  getWarning: (key: string, cmValue: number) => string | undefined;

  // Таблица размеров (только для брюк)
  gender: Gender;
  setGender: (g: Gender) => void;
  heightCm: number;
  setHeightCm: (h: number) => void;
  size: number;
  setSize: (s: number) => void;
  sizeTableReady: boolean;

  // Grading
  scaleId: string;
  setScaleId: (id: string) => void;
  currentSize: number | null;
  applyScale: (targetSize: number) => void;

  // Форма мерок для текущего изделия
  measurementForm: ReturnType<typeof measurementFormFor>;
}

/**
 * Хук для управления мерками в студии.
 */
export function useStudioMeasurements(options: UseStudioMeasurementsOptions = {}): UseStudioMeasurementsReturn {
  const {
    initialGarment = "circle-skirt",
    initialMeasurements = {},
    initialEaseProfile = "classic",
    mode = "catalog",
  } = options;

  // Базовое состояние
  const [garment, setGarment] = useState<GarmentId>(initialGarment);
  const [measurements, setMeasurements] = useState<Record<string, number>>(initialMeasurements);
  const [easeProfile, setEaseProfile] = useState<DesignSpec["easeProfile"]>(initialEaseProfile);
  const [dirty, setDirty] = useState(false);

  // Замысел (для IntentClient)
  const [intent, setIntent] = useState("");

  // Детекция изделия
  const detectedGarment = useMemo(() => {
    if (mode === "intent" && intent.trim()) {
      return detectGarmentKey(intent) as GarmentId | null;
    }
    return garment;
  }, [mode, intent, garment]);

  // Валидация
  const { getWarning, validate, warnings } = useMeasurementValidation(
    detectedGarment ?? garment,
    measurements
  );

  // Сеттеры с установкой dirty
  const setMeasurement = useCallback((key: string, cmValue: number) => {
    setMeasurements((prev) => ({
      ...prev,
      [key]: Number.isFinite(cmValue) ? Math.round(cmValue * 10) : Number.NaN,
    }));
    setDirty(true);
  }, []);

  const setEaseProfileWrapper = useCallback((e: DesignSpec["easeProfile"]) => {
    setEaseProfile(e);
    setDirty(true);
  }, []);

  const setGarmentWrapper = useCallback((g: GarmentId) => {
    setGarment(g);
    setDirty(true);
  }, []);

  // Таблица размеров (для брюк)
  const [gender, setGender] = useState<Gender>("men");
  const [heightCm, setHeightCm] = useState(176);
  const [size, setSize] = useState(50);

  // Автозаполнение из таблицы размеров при смене пола/роста/размера
  useEffect(() => {
    if (detectedGarment !== "trousers") return;
    const tableKey = "trousers" as SizeTableKey;
    const preset = getMeasurementsFromSizeTable(tableKey, gender, heightCm, size);
    if (!preset) return;
    setMeasurements((current) => ({
      ...current,
      ...Object.fromEntries(
        Object.entries(preset).filter(([key]) => {
          const currentVal = current[key];
          if (typeof currentVal !== "number" || !Number.isFinite(currentVal)) return true;
          const minima: Record<string, number> = {
            trouserFrontLength: 300,
            trouserKneeLength: 200,
            trouserCrotchDepth: 100,
            trouserBottomWidth: 100,
          };
          return currentVal < (minima[key] ?? 0);
        })
      ),
    }));
  }, [detectedGarment, gender, heightCm, size]);

  // Форма мерок для текущего изделия
  const measurementForm = useMemo(() => measurementFormFor(detectedGarment ?? garment), [detectedGarment, garment]);

  // Grading
  const scales = useMemo(() => gradeScales().scales.filter((s) => s.rules.length > 0 && s.sizes.length > 0), []);
  const [scaleId, setScaleId] = useState(scales[0]?.id ?? "");
  const scale = scales.find((s) => s.id === scaleId) ?? null;

  const currentSize = useMemo(() => {
    if (!scale) return null;
    const byWaist = sizeFromMeasurement(scale, measurements, "waist");
    const byHip = sizeFromMeasurement(scale, measurements, "hip");
    const sz = byWaist ?? byHip;
    if (sz === null) return null;
    return nearestScaleSize(scale, sz)?.size ?? null;
  }, [measurements, scale]);

  const applyScale = useCallback((target: number) => {
    if (!scale || currentSize === null) return;
    setMeasurements((prev) => ({
      ...prev,
      ...applyScaleToMeasurements(scale, currentSize, target, prev),
    }));
    setDirty(true);
  }, [scale, currentSize]);

  // Для IntentClient: дефолтные мерки для брюк при первом появлении
  useEffect(() => {
    if (mode !== "intent" || detectedGarment !== "trousers") return;
    setMeasurements((current) => {
      const hasTrouserMeasures =
        typeof current.trouserFrontLength === "number" &&
        typeof current.trouserKneeLength === "number" &&
        typeof current.trouserBottomWidth === "number" &&
        typeof current.trouserCrotchDepth === "number";
      if (hasTrouserMeasures) return current;
      return {
        ...current,
        trouserFrontLength: 1050,
        trouserKneeLength: 520,
        trouserBottomWidth: 580,
        trouserCrotchDepth: 270,
      };
    });
  }, [detectedGarment, mode]);

  return {
    // Состояние
    garment,
    setGarment: setGarmentWrapper,
    measurements,
    setMeasurement,
    easeProfile,
    setEaseProfile: setEaseProfileWrapper,
    dirty,
    setDirty,

    // Замысел
    intent,
    setIntent,
    detectedGarment,

    // Валидация
    warnings,
    validate,
    getWarning,

    // Таблица размеров
    gender,
    setGender,
    heightCm,
    setHeightCm,
    size,
    setSize,
    sizeTableReady: detectedGarment === "trousers",

    // Grading
    scaleId,
    setScaleId,
    currentSize,
    applyScale,

    // Форма мерок
    measurementForm,
  };
}