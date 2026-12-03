/**
 * Новая база: сборка изделий.
 *
 * Здесь из блоков (корпус, рукав, воротник, юбка, брюки) собираются
 * комплекты деталей и рецепты каталога.
 *
 * Метод построения — свой, closed-form, от мерок. Книги остаются в проекте
 * как «методика и история», но геометрию они больше не задают.
 */

import type { DesignSpec, PatternPiece, Recipe } from "@shveyka/core/pattern/contracts";
import { COLLAR_TABLE, SLEEVE_TABLE, TORSO_TABLE } from "./tables";
import { draftCollar } from "./collar";
import { draftSleeve } from "./sleeve";
import { draftGatheredSkirt } from "./skirt";
import { toPatternPiece } from "./piece";
import { draftTorso, type TorsoMeasures, type TorsoOptions } from "./torso";
import { draftTrousers, type TrousersDraft, type TrousersMeasures } from "./trousers";

/** Мерки корпуса из набора студии. */
function torsoMeasuresOf(measurements: Record<string, number>): TorsoMeasures {
  return {
    neckMm: measurements.neckGirth,
    bustMm: measurements.bust,
    waistMm: measurements.waist,
    hipMm: measurements.hip,
    backLengthMm: measurements.backLength,
    backWidthMm: measurements.backWidth,
    shoulderMm: measurements.shoulderLength,
    armholeDepthMm: measurements.armholeDepth,
  };
}

/** Прибавки профиля свободы: общая таблица проекта. */
export const BASE_EASE: Record<string, { bustMm: number; waistMm: number; hipMm: number }> = {
  fitted: { bustMm: 40, waistMm: 20, hipMm: 40 },
  classic: { bustMm: 80, waistMm: 40, hipMm: 80 },
  loose: { bustMm: 160, waistMm: 80, hipMm: 140 },
  knit: { bustMm: 20, waistMm: 10, hipMm: 30 },
};

/** Шаги пошива жакета: что делать с лацканом и подкладкой. */
const JACKET_STEPS = [
  {
    order: 1,
    title: "Сметать лацкан",
    description:
      "Сметать полочку с подкладкой по линии переката лацкана. Линия переката на чертеже тонкая — по ней лацкан ложится на полочку.",
    estimated_minutes: 20,
    tip: "Не подшивайте лацкан сразу: сначала проверьте, как он ложится.",
  },
  {
    order: 2,
    title: "Вшить рукав",
    description: "Вшить рукав в пройму, совмещая надсечку на плече с надсечкой на пройме.",
    estimated_minutes: 30,
    tip: "Рукав вшивают последним: так проще свести посадку оката.",
  },
  {
    order: 3,
    title: "Пришить воротник",
    description:
      "Пришить воротник к горловине по центру спинки, затем к полочке — вырез воротника должен лечь на лацкан.",
    estimated_minutes: 25,
    tip: "Воротник пришивают к подкладке, а не к основной ткани — так он не растягивается.",
  },
];

/**
 * Жакет: полочка с лацканом, спинка, рукав, воротник.
 */
export function buildBaseJacket(
  measurements: Record<string, number>,
  spec: DesignSpec,
  options: { ease: { bustMm: number; waistMm: number; hipMm: number }; seamAllowanceMm: number }
): PatternPiece[] {
  const measures = torsoMeasuresOf(measurements);
  const torsoOptions: TorsoOptions = {
    easeBustMm: options.ease.bustMm,
    easeWaistMm: options.ease.waistMm,
    lengthMm: spec.lengthMm,
    lapel: true,
    neckline: "v",
  };
  const torso = draftTorso(measures, torsoOptions);

  // Длина руки: из «плечо — колено». Если мерки талии до колена нет, берётся
  // оценка по длине спины — хуже, но изделие всё равно собирается.
  const waistToKnee =
    typeof measurements.waistToKnee === "number"
      ? measurements.waistToKnee
      : measures.backLengthMm * 2;

  const sleeve = draftSleeve(torso.front.armhole ?? [], torso.back.armhole ?? [], {
    armGirthMm: measurements.armGirth,
    bustMm: measures.bustMm,
    armholeDepthMm: measures.armholeDepthMm,
    shoulderHeightMm: torso.landmarks.backShoulderTip.y,
    waistToKneeMm: waistToKnee,
    seamAllowanceMm: options.seamAllowanceMm,
  });

  const collar = draftCollar({
    frontNeckline: torso.front.neckline ?? [],
    backNeckline: torso.back.neckline ?? [],
    fallMm: COLLAR_TABLE.fallMm,
    standMm: COLLAR_TABLE.standMm,
  });

  return [
    toPatternPiece(
      { ...torso.front, name: "Полочка жакета" },
      { pieceNumber: 1, cutCount: 2, recipeRef: null },
      options.seamAllowanceMm
    ),
    toPatternPiece(
      { ...torso.back, name: "Спинка жакета" },
      { pieceNumber: 2, cutCount: 2, recipeRef: null },
      options.seamAllowanceMm
    ),
    toPatternPiece(
      sleeve.piece,
      // Рукав кроится одной деталью из двух слоёв ткани: подмышечный шов
      // проходит по краям самой детали, зеркалить её не нужно.
      { pieceNumber: 3, cutCount: 1, recipeRef: null },
      options.seamAllowanceMm
    ),
    toPatternPiece(
      collar,
      { pieceNumber: 4, cutCount: 2, recipeRef: null, seamAllowanceMm: 6 },
      options.seamAllowanceMm
    ),
  ];
}

/**
 * Ночная рубашка: лиф со сборкой и юбка.
 */
export function buildBaseNightgown(
  measurements: Record<string, number>,
  spec: DesignSpec,
  options: { ease: { bustMm: number; waistMm: number; hipMm: number }; seamAllowanceMm: number }
): PatternPiece[] {
  const measures = torsoMeasuresOf(measurements);

  // Лиф: от линии плеча до талии.
  const bodiceLength = measures.backLengthMm - TORSO_TABLE.backNeckRiseMm;
  const torso = draftTorso(measures, {
    easeBustMm: options.ease.bustMm,
    easeWaistMm: options.ease.waistMm,
    lengthMm: bodiceLength,
    lapel: false,
    neckline: "scoop",
  });

  const waistTotal = measures.waistMm + options.ease.waistMm;
  const skirtLength = Math.max(150, spec.lengthMm - bodiceLength);
  const skirt = draftGatheredSkirt({
    waistTotalMm: waistTotal,
    hipMm: measures.hipMm,
    lengthMm: skirtLength,
  });

  return [
    toPatternPiece(
      { ...torso.front, name: "Полочка рубашки" },
      { pieceNumber: 1, cutCount: 2, recipeRef: null },
      options.seamAllowanceMm
    ),
    toPatternPiece(
      { ...torso.back, name: "Спинка рубашки" },
      { pieceNumber: 2, cutCount: 2, recipeRef: null },
      options.seamAllowanceMm
    ),
    ...skirt.map((piece, index) =>
      toPatternPiece(
        piece,
        { pieceNumber: 3 + index, cutCount: 1, recipeRef: null },
        options.seamAllowanceMm
      )
    ),
  ];
}

/**
 * Брюки: передняя и задняя половинки, пояс.
 */
export function buildBaseTrousers(
  measurements: Record<string, number>,
  spec: DesignSpec,
  options: { ease: { bustMm: number; waistMm: number; hipMm: number }; seamAllowanceMm: number }
): PatternPiece[] {
  const measures: TrousersMeasures = {
    waistMm: measurements.waist,
    hipMm: measurements.hip,
    frontLengthMm: measurements.trouserFrontLength,
    kneeLengthMm: measurements.trouserKneeLength,
    bottomWidthMm: measurements.trouserBottomWidth,
    crotchDepthMm: measurements.trouserCrotchDepth,
  };
  const draft: TrousersDraft = draftTrousers(measures, {
    easeWaistMm: options.ease.waistMm,
    easeHipMm: options.ease.hipMm,
    bandWidthMm: 40,
    bandOverlapMm: 40,
  });

  return [
    toPatternPiece(
      draft.front,
      { pieceNumber: 1, cutCount: 2, recipeRef: null },
      options.seamAllowanceMm
    ),
    toPatternPiece(
      draft.back,
      { pieceNumber: 2, cutCount: 2, recipeRef: null },
      options.seamAllowanceMm
    ),
    toPatternPiece(
      draft.band,
      { pieceNumber: 3, cutCount: 2, recipeRef: null },
      options.seamAllowanceMm
    ),
  ];
}

/** Рецепт жакета новой базы. */
export const baseJacketRecipe: Recipe = {
  id: "jacket-base",
  garment: "jacket",
  version: "1.0.0",
  requiredMeasurements: [
    "neckGirth",
    "bust",
    "waist",
    "hip",
    "backLength",
    "backWidth",
    "shoulderLength",
    "armholeDepth",
  ],
  requiredSpec: ["lengthMm", "easeProfile", "seamAllowanceMm"],
  ease: (spec) => BASE_EASE[spec.easeProfile] ?? BASE_EASE.classic,
  build: (measurements, spec, options) =>
    buildBaseJacket(measurements, spec, {
      ease: {
        bustMm: options.modernEase.bustMm ?? 80,
        waistMm: options.modernEase.waistMm ?? 40,
        hipMm: BASE_EASE[spec.easeProfile]?.hipMm ?? 80,
      },
      seamAllowanceMm: options.seamAllowanceMm,
    }),
  steps: JACKET_STEPS,
};

/** Рецепт ночной рубашки новой базы. */
export const baseNightgownRecipe: Recipe = {
  id: "nightgown-base",
  garment: "nightgown",
  version: "1.0.0",
  requiredMeasurements: [
    "neckGirth",
    "bust",
    "waist",
    "hip",
    "backLength",
    "backWidth",
    "shoulderLength",
    "armholeDepth",
  ],
  requiredSpec: ["lengthMm", "easeProfile", "seamAllowanceMm"],
  ease: (spec) => BASE_EASE[spec.easeProfile] ?? BASE_EASE.classic,
  build: (measurements, spec, options) =>
    buildBaseNightgown(measurements, spec, {
      ease: {
        bustMm: options.modernEase.bustMm ?? 80,
        waistMm: options.modernEase.waistMm ?? 40,
        hipMm: BASE_EASE[spec.easeProfile]?.hipMm ?? 80,
      },
      seamAllowanceMm: options.seamAllowanceMm,
    }),
};

/** Рецепт брюк новой базы. */
export const baseTrousersRecipe: Recipe = {
  id: "trousers-base",
  garment: "trousers",
  version: "1.0.0",
  requiredMeasurements: [
    "waist",
    "hip",
    "trouserFrontLength",
    "trouserKneeLength",
    "trouserBottomWidth",
    "trouserCrotchDepth",
  ],
  requiredSpec: ["easeProfile", "seamAllowanceMm"],
  ease: (spec) => BASE_EASE[spec.easeProfile] ?? BASE_EASE.classic,
  build: (measurements, spec, options) =>
    buildBaseTrousers(measurements, spec, {
      ease: {
        bustMm: options.modernEase.bustMm ?? 80,
        waistMm: options.modernEase.waistMm ?? 40,
        hipMm: BASE_EASE[spec.easeProfile]?.hipMm ?? 80,
      },
      seamAllowanceMm: options.seamAllowanceMm,
    }),
};

/** Таблица рукава — наружу, чтобы на неё ссылались отчёты. */
export const SLEEVE_EASE_RANGE = {
  minMm: SLEEVE_TABLE.capEaseMm - 10,
  maxMm: SLEEVE_TABLE.capEaseMm + 10,
};
