"use client";

import { useCallback, useMemo } from "react";
import type { GarmentId } from "@shveyka/core";

/**
 * Предупреждения для мерок: нереалистичные значения в см.
 *
 * Возвращает строку с предупреждением или undefined, если значение в норме.
 * Не блокирует отправку, а только предупреждает пользователя.
 */
export function getMeasurementWarning(
  garment: GarmentId | string,
  key: string,
  cmValue: number
): string | undefined {
  if (!Number.isFinite(cmValue)) return undefined;

  // Общие проверки для всех изделий
  const commonWarnings: Record<string, { min: number; max: number; label: string }> = {
    waist: { min: 40, max: 200, label: "Обхват талии" },
    hip: { min: 50, max: 250, label: "Обхват бёдер" },
    bust: { min: 50, max: 200, label: "Обхват груди" },
    neckGirth: { min: 25, max: 60, label: "Обхват шеи" },
    waistToKnee: { min: 20, max: 80, label: "От талии до колена" },
    underarmToDart: { min: 15, max: 50, label: "От подмышки до вытачки" },
  };

  if (commonWarnings[key]) {
    const { min, max, label } = commonWarnings[key];
    if (cmValue < min) return `${label}: ${cmValue} см — меньше минимума ${min} см. Проверьте ввод.`;
    if (cmValue > max) return `${label}: ${cmValue} см — больше максимума ${max} см. Проверьте ввод.`;
  }

  // Проверки для мерок корпуса (лиф, жакет, ночная рубашка)
  const torsoWarnings: Record<string, { min: number; max: number; label: string }> = {
    backLength: { min: 25, max: 60, label: "Длина спины" },
    backWidth: { min: 20, max: 50, label: "Ширина спины" },
    shoulderLength: { min: 8, max: 25, label: "Длина плеча" },
    armholeDepth: { min: 12, max: 35, label: "Глубина проймы" },
  };

  const torsoGarments: GarmentId[] = ["waist", "jacket", "nightgown"];
  if (torsoGarments.includes(garment as GarmentId) && torsoWarnings[key]) {
    const { min, max, label } = torsoWarnings[key];
    if (cmValue < min) return `${label}: ${cmValue} см — меньше минимума ${min} см. Проверьте ввод.`;
    if (cmValue > max) return `${label}: ${cmValue} см — больше максимума ${max} см. Проверьте ввод.`;
  }

  // Проверки для брюк
  const trouserWarnings: Record<string, { min: number; max: number; label: string }> = {
    trouserFrontLength: { min: 80, max: 130, label: "Длина переда" },
    trouserKneeLength: { min: 35, max: 70, label: "Длина до колена" },
    trouserBackLength: { min: 80, max: 135, label: "Длина центра спинки" },
    trouserCrotchDepth: { min: 18, max: 40, label: "Глубина сидения" },
    trouserBottomWidth: { min: 30, max: 90, label: "Ширина низа" },
    trouserInseamLength: { min: 35, max: 110, label: "Внутренний шаг" },
  };

  if (garment === "trousers" && trouserWarnings[key]) {
    const { min, max, label } = trouserWarnings[key];
    if (cmValue < min) return `${label}: ${cmValue} см — меньше минимума ${min} см. Проверьте ввод.`;
    if (cmValue > max) return `${label}: ${cmValue} см — больше максимума ${max} см. Проверьте ввод.`;
  }

  // Проверки для комбинации
  if (garment === "slip") {
    if (key === "bust") {
      if (cmValue < 70) return "Обхват груди: ${cmValue} см — слишком мало для комбинации. Проверьте ввод.";
      if (cmValue > 150) return "Обхват груди: ${cmValue} см — слишком много для комбинации. Проверьте ввод.";
    }
    if (key === "hip") {
      if (cmValue < 75) return "Обхват бёдер: ${cmValue} см — слишком мало для комбинации. Проверьте ввод.";
      if (cmValue > 180) return "Обхват бёдер: ${cmValue} см — слишком много для комбинации. Проверьте ввод.";
    }
    if (key === "underarmToDart") {
      if (cmValue < 20) return "От подмышки до вытачки: ${cmValue} см — слишком мало. Проверьте ввод.";
      if (cmValue > 45) return "От подмышки до вытачки: ${cmValue} см — слишком много. Проверьте ввод.";
    }
  }

  // Проверки для юбок
  const skirtGarments: GarmentId[] = ["circle-skirt", "half-circle-skirt", "quarter-circle-skirt", "gored-skirt"];
  if (skirtGarments.includes(garment as GarmentId)) {
    if (key === "waist") {
      if (cmValue < 45) return "Обхват талии: ${cmValue} см — слишком мало для юбки. Проверьте ввод.";
      if (cmValue > 150) return "Обхват талии: ${cmValue} см — слишком много для юбки. Проверьте ввод.";
    }
    if (key === "hip") {
      if (cmValue < 50) return "Обхват бёдер: ${cmValue} см — слишком мало для юбки. Проверьте ввод.";
      if (cmValue > 180) return "Обхват бёдер: ${cmValue} см — слишком много для юбки. Проверьте ввод.";
    }
    if (key === "lengthCm" || key === "length") {
      if (cmValue < 30) return "Длина юбки: ${cmValue} см — слишком коротко. Проверьте ввод.";
      if (cmValue > 120) return "Длина юбки: ${cmValue} см — слишком длинно. Проверьте ввод.";
    }
  }

  // Проверки для панталон
  if (garment === "drawers-child" || garment === "drawers-adult") {
    if (key === "waistToKnee") {
      if (cmValue < 20) return "От талии до колена: ${cmValue} см — слишком мало. Проверьте ввод.";
      if (cmValue > 60) return "От талии до колена: ${cmValue} см — слишком много. Проверьте ввод.";
    }
  }

  return undefined;
}

/**
 * Жёсткая валидация мерок: блокирует отправку, если значения ниже минимумов архетипов.
 * Возвращает строку с ошибкой или null, если всё ок.
 */
export function validateMeasurementsStrict(
  garment: GarmentId | string,
  measurements: Record<string, number>
): string | null {
  const checks: Array<{ key: string; minMm: number; label: string }> = [];

  // Базовые проверки для всех
  checks.push(
    { key: "waist", minMm: 300, label: "Обхват талии" },
    { key: "hip", minMm: 400, label: "Обхват бёдер" }
  );

  // Проверки для мерок корпуса
  const torsoGarments: GarmentId[] = ["waist", "jacket", "nightgown"];
  if (torsoGarments.includes(garment as GarmentId)) {
    checks.push(
      { key: "neckGirth", minMm: 200, label: "Обхват шеи" },
      { key: "bust", minMm: 500, label: "Обхват груди" },
      { key: "backLength", minMm: 200, label: "Длина спины" },
      { key: "backWidth", minMm: 150, label: "Ширина спины" },
      { key: "shoulderLength", minMm: 80, label: "Длина плеча" },
      { key: "armholeDepth", minMm: 100, label: "Глубина проймы" }
    );
  }

  // Проверки для брюк
  if (garment === "trousers") {
    checks.push(
      { key: "trouserFrontLength", minMm: 300, label: "Длина переда" },
      { key: "trouserKneeLength", minMm: 200, label: "Длина до колена" },
      { key: "trouserCrotchDepth", minMm: 100, label: "Глубина сидения" },
      { key: "trouserBottomWidth", minMm: 100, label: "Ширина низа" }
    );
  }

  // Проверки для комбинации
  if (garment === "slip") {
    checks.push(
      { key: "bust", minMm: 500, label: "Обхват груди" },
      { key: "hip", minMm: 600, label: "Обхват бёдер" },
      { key: "underarmToDart", minMm: 150, label: "От подмышки до вытачки" }
    );
  }

  // Проверки для юбок
  const skirtGarments: GarmentId[] = ["circle-skirt", "half-circle-skirt", "quarter-circle-skirt", "gored-skirt"];
  if (skirtGarments.includes(garment as GarmentId)) {
    checks.push(
      { key: "waist", minMm: 350, label: "Обхват талии" },
      { key: "hip", minMm: 400, label: "Обхват бёдер" }
    );
  }

  // Проверки для панталон
  if (garment === "drawers-child" || garment === "drawers-adult") {
    checks.push(
      { key: "waist", minMm: 300, label: "Обхват талии" },
      { key: "hip", minMm: 400, label: "Обхват бёдер" },
      { key: "waistToKnee", minMm: 150, label: "От талии до колена" }
    );
  }

  for (const { key, minMm, label } of checks) {
    const val = measurements[key];
    if (typeof val !== "number" || !Number.isFinite(val)) {
      return `${label} не указана. Введите мерки или выберите размер из таблицы.`;
    }
    if (val < minMm) {
      return `${label}: ${Math.round(val / 10)} см — меньше минимума ${minMm / 10} см. Исправьте ввод.`;
    }
  }

  return null;
}

/**
 * Хук для валидации мерок в компоненте.
 */
export function useMeasurementValidation(
  garment: GarmentId | string,
  measurements: Record<string, number>
) {
  /** Получить предупреждение для конкретной мерки. */
  const getWarning = useCallback(
    (key: string, cmValue: number): string | undefined => {
      return getMeasurementWarning(garment, key, cmValue);
    },
    [garment]
  );

  /** Жёсткая валидация всех мерок. */
  const validate = useCallback((): string | null => {
    return validateMeasurementsStrict(garment, measurements);
  }, [garment, measurements]);

  /** Все предупреждения для текущих мерок. */
  const warnings = useMemo((): string[] => {
    const result: string[] = [];
    for (const [key, value] of Object.entries(measurements)) {
      if (typeof value === "number" && Number.isFinite(value)) {
        const warning = getMeasurementWarning(garment, key, value / 10);
        if (warning) result.push(warning);
      }
    }
    return result;
  }, [garment, measurements, getWarning]);

  return { getWarning, validate, warnings };
}