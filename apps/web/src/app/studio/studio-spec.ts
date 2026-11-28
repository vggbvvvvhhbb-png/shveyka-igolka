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
};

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
}): Record<string, number> {
  return {
    waist: input.waistMm,
    hip: input.hipMm,
    waistToKnee: input.waistToKneeMm,
  };
}
