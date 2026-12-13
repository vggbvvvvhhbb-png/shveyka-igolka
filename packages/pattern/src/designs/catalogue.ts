import type { DesignSpec } from "@shveyka/core/pattern/contracts";

import { DEFAULT_SEAM_ALLOWANCE_MM } from "../norms";
import { RECIPES } from "../recipes";
import { freesewingMeasurementForms } from "../supplier/form";
import { REFERENCE_BODY } from "../supplier/fixtures/reference-body";

/**
 * Перечень изделий студии: наша база и формы поставщика.
 *
 * Список один на всех прогонов: пакетный рендер, мутационный стенд и
 * gate-efficacy берут из него и якоря, и изделия. Разные списки означали бы,
 * что изделие проверяется в одном прогоне и не проверяется в другом, — а
 * отчёт показывал бы «всё прошло».
 *
 * Здесь только входные данные (спецификация и мерки): сборка живёт в своих
 * модулях, и перечень ничего не строит.
 */

/** Изделие студии. */
export type Design = {
  /** Идентификатор изделия: «own:jacket», «freesewing:jaeger». */
  id: string;
  /** Название для человека. */
  label: string;
  /** Откуда форма: своя база или корпус поставщика. */
  source: "own-base" | "freesewing";
  /** Спецификация изделия. */
  spec: DesignSpec;
  /** Мерки, по которым изделие строится. */
  measurements: Record<string, number>;
};

/**
 * Мерки нашей базы: опорное тело.
 *
 * Те же значения, что в студии по умолчанию: изделие должно собираться на
 * обычной фигуре, а не на подобранной под рецепт.
 */
export const BASE_MEASUREMENTS: Record<string, number> = {
  height: 1700,
  bust: 900,
  waist: 700,
  hip: 980,
  backLength: 420,
  backWidth: 380,
  shoulderLength: 130,
  armholeDepth: 210,
  neckGirth: 360,
  armGirth: 320,
  underarmLength: 200,
  underarmToDart: 400,
  waistToKnee: 480,
  waistToFloor: 1050,
  trouserFrontLength: 1020,
  trouserKneeLength: 620,
  trouserBottomWidth: 380,
  trouserCrotchDepth: 280,
  // Мерки основы лифа по Pivnick — в дюймах, как в книге, переведены в мм.
  pivnickFullWidth: 23 * 25.4,
  pivnickAboveBustWidth: 22.5 * 25.4,
  pivnickBustPointsDistance: 9 * 25.4,
  pivnickBustDepth: 12 * 25.4,
  pivnickFullLength: 19.25 * 25.4,
  pivnickCenterLength: 16.25 * 25.4,
  pivnickAcrossChest: 15 * 25.4,
  pivnickShoulderSlope: 19.5 * 25.4,
  pivnickShouldersWidth: 16 * 25.4,
  pivnickShoulderWidth: 5.5 * 25.4,
  pivnickFullSideLength: 18.5 * 25.4,
  pivnickCenterSideLength: 8.5 * 25.4,
  pivnickWaistFlat: 18.5 * 25.4,
  pivnickFullWidthBack: 20.75 * 25.4,
  pivnickAcrossBack: 16 * 25.4,
  pivnickFullLengthBack: 18.75 * 25.4,
  pivnickCenterLengthBack: 17.25 * 25.4,
  pivnickShoulderSlopeBack: 18.75 * 25.4,
  pivnickShouldersWidthBack: 16.5 * 25.4,
  pivnickShoulderWidthBack: 5.5 * 25.4,
};

/** Спецификация по изделию: то, что студия собирает по умолчанию. */
export function specFor(garment: string): DesignSpec {
  const base: DesignSpec = {
    garment: garment as DesignSpec["garment"],
    silhouette: "straight",
    waistFinish: "none",
    dartPlacement: "none",
    sleeve: "none",
    collar: "none",
    closure: "none",
    lengthMm: 700,
    easeProfile: "classic",
    seamAllowanceMm: DEFAULT_SEAM_ALLOWANCE_MM,
  };
  switch (garment) {
    case "circle-skirt":
    case "half-circle-skirt":
    case "quarter-circle-skirt":
      return { ...base, silhouette: "circle" };
    case "gored-skirt":
      return { ...base, silhouette: "aline" };
    case "trousers":
    case "trousers-pivnick":
      return { ...base, waistFinish: "band", lengthMm: 1020 };
    case "drawers-child":
    case "drawers-adult":
      return { ...base, lengthMm: 400 };
    case "nightgown":
    case "nightgown-blair":
      return { ...base, silhouette: "aline", lengthMm: 1250 };
    case "pencil-skirt":
      return { ...base, silhouette: "straight", waistFinish: "band", lengthMm: 600 };
    case "a-line-dress":
      return {
        ...base,
        silhouette: "aline",
        sleeve: "set-in-1",
        collar: "band",
        closure: "buttons",
        lengthMm: 1100,
      };
    case "shirt-dress":
      return {
        ...base,
        silhouette: "straight",
        sleeve: "set-in-1",
        collar: "shirt",
        closure: "buttons",
        lengthMm: 1050,
      };
    default:
      return base;
  }
}

/** Изделия нашей базы: по одному на каждый рецепт. */
export function ownDesigns(): Design[] {
  return Object.entries(RECIPES).map(([garment, recipe]) => ({
    id: `own:${garment}`,
    label: `Наша база: ${recipe.id}`,
    source: "own-base",
    spec: specFor(garment),
    measurements: BASE_MEASUREMENTS,
  }));
}

/** Формы поставщика: по одной на каждый шаблон корпуса. */
export function supplierDesigns(): Design[] {
  return freesewingMeasurementForms().map((entry) => ({
    id: `freesewing:${entry.template.id}`,
    label: `FreeSewing: ${entry.template.label}`,
    source: "freesewing",
    spec: {
      garment: "custom",
      customLabel: entry.template.label,
      silhouette: "straight",
      waistFinish: "none",
      dartPlacement: "none",
      sleeve: "set-in-1",
      collar: "none",
      closure: "none",
      lengthMm: 600,
      easeProfile: "classic",
      seamAllowanceMm: DEFAULT_SEAM_ALLOWANCE_MM,
      supplier: { supplierId: "freesewing", templateId: entry.template.id },
    },
    measurements: REFERENCE_BODY,
  }));
}

/** Все изделия студии: своя база и формы поставщика. */
export function allDesigns(): Design[] {
  return [...ownDesigns(), ...supplierDesigns()];
}
