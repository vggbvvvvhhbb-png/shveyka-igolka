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
import { COLLAR_TABLE, FACING_TABLE, POCKET_TABLE, SLEEVE_TABLE, TORSO_TABLE } from "./tables";
import { draftCollar } from "./collar";
import { draftSleeve } from "./sleeve";
import { draftGatheredSkirt } from "./skirt";
import { draftFacing } from "./facing";
import { draftLining } from "./lining";
import { draftPatchPocket, draftPocketFlap } from "./pocket";
import { toPatternPiece } from "./piece";
import { draftTorso, type TorsoMeasures, type TorsoOptions } from "./torso";
import { draftTrousers, type TrousersDraft, type TrousersMeasures } from "./trousers";
import { PIECE_ALLOWANCE_MM } from "../norms";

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
 * Жакет: полочка с лацканом, спинка, рукав, воротник, подборты, подкладка
 * и карман с клапаном.
 *
 * Жакет собирается **комплектом**: каждая деталь, без которой изделие не
 * сшить, объявлена в манифесте комплекта (`qc/completeness.ts`). Подборты и
 * подкладка — не украшение: без подборта край не держит форму, без
 * подкладки изделие шьётся «наизнанку», а карман без клапана отворачивается
 * на ходу.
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

  // Подборты идут по краю детали: переднему краю, лацкану, горловине и
  // плечу. Передний и задний подборты сходятся на плечевом шве.
  const frontFacing = draftFacing({
    id: "front-facing",
    name: "Подборт переда",
    edge: torso.front.facingEdge ?? [],
    widthMm: FACING_TABLE.frontWidthMm,
    seamName: "facing-front-seam",
    hemName: "facing-front-hem",
  });
  const backFacing = draftFacing({
    id: "back-facing",
    name: "Подборт горловины спинки",
    edge: torso.back.facingEdge ?? [],
    widthMm: FACING_TABLE.backWidthMm,
    seamName: "facing-back-seam",
    hemName: "facing-back-hem",
  });

  // Подкладка строится той же базой с меньшей прибавкой: её пройма меньше
  // проймы изделия, и подкладка не тянет рукав.
  const lining = draftLining(measures, {
    lengthMm: spec.lengthMm,
    ease: { bustMm: options.ease.bustMm, waistMm: options.ease.waistMm },
    lapel: true,
    neckline: "v",
  });

  // Карман стоит на груди: по точке груди и ширине полочки.
  const pocketAnchor = {
    centerX: torso.landmarks.frontBustWidth * POCKET_TABLE.atShareOfFrontWidth,
    topY: torso.landmarks.bustPoint.y - POCKET_TABLE.topBelowBustMm,
  };
  const pocket = draftPatchPocket(pocketAnchor);
  const pocketFlap = draftPocketFlap(pocketAnchor);

  return [
    toPatternPiece(
      { ...torso.front, name: "Полочка жакета" },
      {
        pieceNumber: 1,
        cutCount: 2,
        recipeRef: null,
        material: "main",
        pieceClass: { klass: "body-front", key: "front" },
      },
      options.seamAllowanceMm
    ),
    toPatternPiece(
      { ...torso.back, name: "Спинка жакета" },
      {
        pieceNumber: 2,
        cutCount: 2,
        recipeRef: null,
        material: "main",
        pieceClass: { klass: "body-back", key: "back" },
      },
      options.seamAllowanceMm
    ),
    toPatternPiece(
      sleeve.piece,
      // Рукав кроится одной деталью из двух слоёв ткани: подмышечный шов
      // проходит по краям самой детали, зеркалить её не нужно.
      {
        pieceNumber: 3,
        cutCount: 1,
        recipeRef: null,
        material: "main",
        pieceClass: { klass: "sleeve", key: "sleeve" },
      },
      options.seamAllowanceMm
    ),
    toPatternPiece(
      collar,
      {
        pieceNumber: 4,
        cutCount: 2,
        recipeRef: null,
        seamAllowanceMm: PIECE_ALLOWANCE_MM.collar,
        material: "main",
        pieceClass: { klass: "collar", key: "collar" },
      },
      options.seamAllowanceMm
    ),
    toPatternPiece(
      frontFacing,
      {
        pieceNumber: 5,
        cutCount: 2,
        recipeRef: null,
        material: "main",
        pieceClass: { klass: "facing", key: "front-facing" },
      },
      options.seamAllowanceMm
    ),
    toPatternPiece(
      backFacing,
      {
        pieceNumber: 6,
        cutCount: 2,
        recipeRef: null,
        material: "main",
        pieceClass: { klass: "facing", key: "back-facing" },
      },
      options.seamAllowanceMm
    ),
    toPatternPiece(
      pocket,
      {
        pieceNumber: 7,
        cutCount: 2,
        recipeRef: null,
        material: "main",
        pieceClass: { klass: "pocket", key: "pocket" },
      },
      options.seamAllowanceMm
    ),
    toPatternPiece(
      pocketFlap,
      {
        pieceNumber: 8,
        cutCount: 2,
        recipeRef: null,
        material: "main",
        pieceClass: { klass: "pocket", key: "pocket-flap" },
      },
      options.seamAllowanceMm
    ),
    toPatternPiece(
      { ...lining.front, name: "Подкладка переда" },
      {
        pieceNumber: 9,
        cutCount: 2,
        recipeRef: null,
        material: "lining",
        materialLabel: "из подкладки",
        pieceClass: { klass: "lining", key: "front-lining" },
      },
      options.seamAllowanceMm
    ),
    toPatternPiece(
      { ...lining.back, name: "Подкладка спинки" },
      {
        pieceNumber: 10,
        cutCount: 2,
        recipeRef: null,
        material: "lining",
        materialLabel: "из подкладки",
        pieceClass: { klass: "lining", key: "back-lining" },
      },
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
      {
        pieceNumber: 1,
        cutCount: 2,
        recipeRef: null,
        material: "main",
        pieceClass: { klass: "body-front", key: "front" },
      },
      options.seamAllowanceMm
    ),
    toPatternPiece(
      { ...torso.back, name: "Спинка рубашки" },
      {
        pieceNumber: 2,
        cutCount: 2,
        recipeRef: null,
        material: "main",
        pieceClass: { klass: "body-back", key: "back" },
      },
      options.seamAllowanceMm
    ),
    ...skirt.map((piece, index) =>
      toPatternPiece(
        piece,
        {
          pieceNumber: 3 + index,
          cutCount: 1,
          recipeRef: null,
          material: "main",
          pieceClass: {
            klass: index === 0 ? "body-front" : "body-back",
            key: index === 0 ? "skirt-front" : "skirt-back",
          },
        },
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
      {
        pieceNumber: 1,
        cutCount: 2,
        recipeRef: null,
        material: "main",
        pieceClass: { klass: "body-front", key: "front" },
      },
      options.seamAllowanceMm
    ),
    toPatternPiece(
      draft.back,
      {
        pieceNumber: 2,
        cutCount: 2,
        recipeRef: null,
        material: "main",
        pieceClass: { klass: "body-back", key: "back" },
      },
      options.seamAllowanceMm
    ),
    toPatternPiece(
      draft.band,
      {
        pieceNumber: 3,
        cutCount: 2,
        recipeRef: null,
        material: "main",
        pieceClass: { klass: "waistband", key: "waistband" },
      },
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
