import type { DesignSpec, GarmentId } from "@shveyka/core";

/**
 * Общие параметры студии.
 *
 * Форма студии и страница раскладки должны собирать спецификацию одинаково:
 * иначе раскладка считается для одного изделия, а печать — для другого, и
 * человек получит два разных ответа на один и тот же вопрос.
 */

/** Силуэт под изделие: он следует из самого изделия. */
export const STUDIO_SILHOUETTE: Record<string, DesignSpec["silhouette"]> = {
  "circle-skirt": "circle",
  "half-circle-skirt": "half-circle",
  "quarter-circle-skirt": "quarter-circle",
  waist: "straight",
  jacket: "straight",
  nightgown: "aline",
};

/**
 * Изделия, которым нужны мерки корпуса.
 *
 * У лифа, жакета и ночной рубашки книжный чертёж идёт от шести мерок:
 * горловина, грудь, талия, длина спины, ширина спины, плечо и пройма.
 * Поэтому форма студии для них показывает другой набор полей.
 */
export const TORSO_GARMENTS = new Set<string>(["waist", "jacket", "nightgown"]);

/** Параметры спецификации, которые задаёт человек. */
export type StudioSpecInput = {
  garment: GarmentId;
  /** Длина изделия, миллиметры. */
  lengthMm: number;
  waistFinish: DesignSpec["waistFinish"];
  easeProfile: DesignSpec["easeProfile"];
};

/** Спецификация изделия по параметрам формы студии. */
export function studioSpec(input: StudioSpecInput): DesignSpec {
  return {
    garment: input.garment,
    silhouette: STUDIO_SILHOUETTE[input.garment] ?? "straight",
    waistFinish: input.waistFinish,
    dartPlacement: "none",
    sleeve: "none",
    collar: "none",
    closure: "none",
    lengthMm: input.lengthMm,
    easeProfile: input.easeProfile,
    seamAllowanceMm: 10,
  };
}

/** Мерки из формы студии, миллиметры. */
export function studioMeasurements(input: {
  waistMm: number;
  hipMm: number;
  waistToKneeMm: number;
  /** Мерки корпуса: нужны лифу, жакету и ночной рубашке. */
  neckMm?: number;
  bustMm?: number;
  backLengthMm?: number;
  backWidthMm?: number;
  shoulderMm?: number;
  armholeMm?: number;
}): Record<string, number> {
  const result: Record<string, number> = {
    waist: input.waistMm,
    hip: input.hipMm,
    waistToKnee: input.waistToKneeMm,
  };
  if (typeof input.neckMm === "number") result.neckGirth = input.neckMm;
  if (typeof input.bustMm === "number") result.bust = input.bustMm;
  if (typeof input.backLengthMm === "number") result.backLength = input.backLengthMm;
  if (typeof input.backWidthMm === "number") result.backWidth = input.backWidthMm;
  if (typeof input.shoulderMm === "number") result.shoulderLength = input.shoulderMm;
  if (typeof input.armholeMm === "number") result.armholeDepth = input.armholeMm;
  return result;
}
