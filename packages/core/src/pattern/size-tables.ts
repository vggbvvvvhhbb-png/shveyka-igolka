/**
 * Таблицы размеров по ГОСТ и международным стандартам.
 *
 * Позволяют человеку не замеряться самому, а выбрать свой рост и размер.
 * Мерки рассчитаны для среднего телосложения.
 */

import type { GarmentMeasurementForm } from "./measurement-form";

/** Пол. */
export type Gender = "men" | "women";

/** Рост (в см). */
export type Height = 152 | 158 | 164 | 170 | 176 | 182 | 188 | 194;

/** Размер (рост/обхват груди/талии в см для женщин; рост/обхват груди для мужчин). */
export type Size = 38 | 40 | 42 | 44 | 46 | 48 | 50 | 52 | 54 | 56 | 58 | 60 | 62;

/** Ключ набора мерок для конкретного изделия. */
export type SizeTableKey = "trousers" | "shirt" | "skirt" | "custom";

/** Строка таблицы размеров: размер → мерки в мм. */
export interface SizeTableRow {
  size: Size;
  /** Мерки в миллиметрах для данного размера/роста. */
  measurements: Record<string, number>;
}

/** Таблица размеров для одного пола и одного изделия. */
export interface SizeTable {
  gender: Gender;
  garmentKey: SizeTableKey;
  /** Рост → таблица размеров. */
  byHeight: Record<Height, SizeTableRow[]>;
}

/** Все доступные росты. */
export const HEIGHTS: Height[] = [152, 158, 164, 170, 176, 182, 188, 194];

/** Все доступные размеры. */
export const SIZES: Size[] = [38, 40, 42, 44, 46, 48, 50, 52, 54, 56, 58, 60, 62];

/**
 * Найти ближайший рост из таблицы.
 */
export function nearestHeight(heightCm: number): Height {
  return HEIGHTS.reduce((prev, curr) =>
    Math.abs(curr - heightCm) < Math.abs(prev - heightCm) ? curr : prev
  );
}

/**
 * Найти ближайший размер из таблицы.
 */
export function nearestSize(size: number): Size {
  return SIZES.reduce((prev, curr) =>
    Math.abs(curr - size) < Math.abs(prev - size) ? curr : prev
  );
}

/**
 * Мужские брюки: таблица размеров (ГОСТ 23433-79, адаптировано).
 *
 * Размер = полуобхват груди в см. Рост в см.
 * Мерки в мм.
 */
const MEN_TROUSERS_TABLE: SizeTable = {
  gender: "men",
  garmentKey: "trousers",
  byHeight: {
    152: [
      {
        size: 44,
        measurements: {
          waist: 760,
          hip: 920,
          trouserFrontLength: 920,
          trouserKneeLength: 480,
          trouserBottomWidth: 440,
          trouserCrotchDepth: 230,
        },
      },
      {
        size: 46,
        measurements: {
          waist: 800,
          hip: 960,
          trouserFrontLength: 930,
          trouserKneeLength: 485,
          trouserBottomWidth: 460,
          trouserCrotchDepth: 240,
        },
      },
      {
        size: 48,
        measurements: {
          waist: 840,
          hip: 1000,
          trouserFrontLength: 940,
          trouserKneeLength: 490,
          trouserBottomWidth: 480,
          trouserCrotchDepth: 250,
        },
      },
      {
        size: 50,
        measurements: {
          waist: 880,
          hip: 1040,
          trouserFrontLength: 950,
          trouserKneeLength: 495,
          trouserBottomWidth: 500,
          trouserCrotchDepth: 260,
        },
      },
      {
        size: 52,
        measurements: {
          waist: 920,
          hip: 1080,
          trouserFrontLength: 960,
          trouserKneeLength: 500,
          trouserBottomWidth: 520,
          trouserCrotchDepth: 270,
        },
      },
      {
        size: 54,
        measurements: {
          waist: 960,
          hip: 1120,
          trouserFrontLength: 970,
          trouserKneeLength: 505,
          trouserBottomWidth: 540,
          trouserCrotchDepth: 280,
        },
      },
      {
        size: 56,
        measurements: {
          waist: 1000,
          hip: 1160,
          trouserFrontLength: 980,
          trouserKneeLength: 510,
          trouserBottomWidth: 560,
          trouserCrotchDepth: 290,
        },
      },
      {
        size: 58,
        measurements: {
          waist: 1040,
          hip: 1200,
          trouserFrontLength: 990,
          trouserKneeLength: 515,
          trouserBottomWidth: 580,
          trouserCrotchDepth: 300,
        },
      },
      {
        size: 60,
        measurements: {
          waist: 1080,
          hip: 1240,
          trouserFrontLength: 1000,
          trouserKneeLength: 520,
          trouserBottomWidth: 600,
          trouserCrotchDepth: 310,
        },
      },
    ],
    158: [
      {
        size: 44,
        measurements: {
          waist: 760,
          hip: 920,
          trouserFrontLength: 960,
          trouserKneeLength: 500,
          trouserBottomWidth: 440,
          trouserCrotchDepth: 230,
        },
      },
      {
        size: 46,
        measurements: {
          waist: 800,
          hip: 960,
          trouserFrontLength: 970,
          trouserKneeLength: 505,
          trouserBottomWidth: 460,
          trouserCrotchDepth: 240,
        },
      },
      {
        size: 48,
        measurements: {
          waist: 840,
          hip: 1000,
          trouserFrontLength: 980,
          trouserKneeLength: 510,
          trouserBottomWidth: 480,
          trouserCrotchDepth: 250,
        },
      },
      {
        size: 50,
        measurements: {
          waist: 880,
          hip: 1040,
          trouserFrontLength: 990,
          trouserKneeLength: 515,
          trouserBottomWidth: 500,
          trouserCrotchDepth: 260,
        },
      },
      {
        size: 52,
        measurements: {
          waist: 920,
          hip: 1080,
          trouserFrontLength: 1000,
          trouserKneeLength: 520,
          trouserBottomWidth: 520,
          trouserCrotchDepth: 270,
        },
      },
      {
        size: 54,
        measurements: {
          waist: 960,
          hip: 1120,
          trouserFrontLength: 1010,
          trouserKneeLength: 525,
          trouserBottomWidth: 540,
          trouserCrotchDepth: 280,
        },
      },
      {
        size: 56,
        measurements: {
          waist: 1000,
          hip: 1160,
          trouserFrontLength: 1020,
          trouserKneeLength: 530,
          trouserBottomWidth: 560,
          trouserCrotchDepth: 290,
        },
      },
      {
        size: 58,
        measurements: {
          waist: 1040,
          hip: 1200,
          trouserFrontLength: 1030,
          trouserKneeLength: 535,
          trouserBottomWidth: 580,
          trouserCrotchDepth: 300,
        },
      },
      {
        size: 60,
        measurements: {
          waist: 1080,
          hip: 1240,
          trouserFrontLength: 1040,
          trouserKneeLength: 540,
          trouserBottomWidth: 600,
          trouserCrotchDepth: 310,
        },
      },
    ],
    164: [
      {
        size: 44,
        measurements: {
          waist: 760,
          hip: 920,
          trouserFrontLength: 1000,
          trouserKneeLength: 520,
          trouserBottomWidth: 440,
          trouserCrotchDepth: 230,
        },
      },
      {
        size: 46,
        measurements: {
          waist: 800,
          hip: 960,
          trouserFrontLength: 1010,
          trouserKneeLength: 525,
          trouserBottomWidth: 460,
          trouserCrotchDepth: 240,
        },
      },
      {
        size: 48,
        measurements: {
          waist: 840,
          hip: 1000,
          trouserFrontLength: 1020,
          trouserKneeLength: 530,
          trouserBottomWidth: 480,
          trouserCrotchDepth: 250,
        },
      },
      {
        size: 50,
        measurements: {
          waist: 880,
          hip: 1040,
          trouserFrontLength: 1030,
          trouserKneeLength: 535,
          trouserBottomWidth: 500,
          trouserCrotchDepth: 260,
        },
      },
      {
        size: 52,
        measurements: {
          waist: 920,
          hip: 1080,
          trouserFrontLength: 1040,
          trouserKneeLength: 540,
          trouserBottomWidth: 520,
          trouserCrotchDepth: 270,
        },
      },
      {
        size: 54,
        measurements: {
          waist: 960,
          hip: 1120,
          trouserFrontLength: 1050,
          trouserKneeLength: 545,
          trouserBottomWidth: 540,
          trouserCrotchDepth: 280,
        },
      },
      {
        size: 56,
        measurements: {
          waist: 1000,
          hip: 1160,
          trouserFrontLength: 1060,
          trouserKneeLength: 550,
          trouserBottomWidth: 560,
          trouserCrotchDepth: 290,
        },
      },
      {
        size: 58,
        measurements: {
          waist: 1040,
          hip: 1200,
          trouserFrontLength: 1070,
          trouserKneeLength: 555,
          trouserBottomWidth: 580,
          trouserCrotchDepth: 300,
        },
      },
      {
        size: 60,
        measurements: {
          waist: 1080,
          hip: 1240,
          trouserFrontLength: 1080,
          trouserKneeLength: 560,
          trouserBottomWidth: 600,
          trouserCrotchDepth: 310,
        },
      },
    ],
    170: [
      {
        size: 44,
        measurements: {
          waist: 760,
          hip: 920,
          trouserFrontLength: 1040,
          trouserKneeLength: 540,
          trouserBottomWidth: 440,
          trouserCrotchDepth: 230,
        },
      },
      {
        size: 46,
        measurements: {
          waist: 800,
          hip: 960,
          trouserFrontLength: 1050,
          trouserKneeLength: 545,
          trouserBottomWidth: 460,
          trouserCrotchDepth: 240,
        },
      },
      {
        size: 48,
        measurements: {
          waist: 840,
          hip: 1000,
          trouserFrontLength: 1060,
          trouserKneeLength: 550,
          trouserBottomWidth: 480,
          trouserCrotchDepth: 250,
        },
      },
      {
        size: 50,
        measurements: {
          waist: 880,
          hip: 1040,
          trouserFrontLength: 1070,
          trouserKneeLength: 555,
          trouserBottomWidth: 500,
          trouserCrotchDepth: 260,
        },
      },
      {
        size: 52,
        measurements: {
          waist: 920,
          hip: 1080,
          trouserFrontLength: 1080,
          trouserKneeLength: 560,
          trouserBottomWidth: 520,
          trouserCrotchDepth: 270,
        },
      },
      {
        size: 54,
        measurements: {
          waist: 960,
          hip: 1120,
          trouserFrontLength: 1090,
          trouserKneeLength: 565,
          trouserBottomWidth: 540,
          trouserCrotchDepth: 280,
        },
      },
      {
        size: 56,
        measurements: {
          waist: 1000,
          hip: 1160,
          trouserFrontLength: 1100,
          trouserKneeLength: 570,
          trouserBottomWidth: 560,
          trouserCrotchDepth: 290,
        },
      },
      {
        size: 58,
        measurements: {
          waist: 1040,
          hip: 1200,
          trouserFrontLength: 1110,
          trouserKneeLength: 575,
          trouserBottomWidth: 580,
          trouserCrotchDepth: 300,
        },
      },
      {
        size: 60,
        measurements: {
          waist: 1080,
          hip: 1240,
          trouserFrontLength: 1120,
          trouserKneeLength: 580,
          trouserBottomWidth: 600,
          trouserCrotchDepth: 310,
        },
      },
    ],
    176: [
      {
        size: 44,
        measurements: {
          waist: 760,
          hip: 920,
          trouserFrontLength: 1080,
          trouserKneeLength: 560,
          trouserBottomWidth: 440,
          trouserCrotchDepth: 230,
        },
      },
      {
        size: 46,
        measurements: {
          waist: 800,
          hip: 960,
          trouserFrontLength: 1090,
          trouserKneeLength: 565,
          trouserBottomWidth: 460,
          trouserCrotchDepth: 240,
        },
      },
      {
        size: 48,
        measurements: {
          waist: 840,
          hip: 1000,
          trouserFrontLength: 1100,
          trouserKneeLength: 570,
          trouserBottomWidth: 480,
          trouserCrotchDepth: 250,
        },
      },
      {
        size: 50,
        measurements: {
          waist: 880,
          hip: 1040,
          trouserFrontLength: 1110,
          trouserKneeLength: 575,
          trouserBottomWidth: 500,
          trouserCrotchDepth: 260,
        },
      },
      {
        size: 52,
        measurements: {
          waist: 920,
          hip: 1080,
          trouserFrontLength: 1120,
          trouserKneeLength: 580,
          trouserBottomWidth: 520,
          trouserCrotchDepth: 270,
        },
      },
      {
        size: 54,
        measurements: {
          waist: 960,
          hip: 1120,
          trouserFrontLength: 1130,
          trouserKneeLength: 585,
          trouserBottomWidth: 540,
          trouserCrotchDepth: 280,
        },
      },
      {
        size: 56,
        measurements: {
          waist: 1000,
          hip: 1160,
          trouserFrontLength: 1140,
          trouserKneeLength: 590,
          trouserBottomWidth: 560,
          trouserCrotchDepth: 290,
        },
      },
      {
        size: 58,
        measurements: {
          waist: 1040,
          hip: 1200,
          trouserFrontLength: 1150,
          trouserKneeLength: 595,
          trouserBottomWidth: 580,
          trouserCrotchDepth: 300,
        },
      },
      {
        size: 60,
        measurements: {
          waist: 1080,
          hip: 1240,
          trouserFrontLength: 1160,
          trouserKneeLength: 600,
          trouserBottomWidth: 600,
          trouserCrotchDepth: 310,
        },
      },
    ],
    182: [
      {
        size: 44,
        measurements: {
          waist: 760,
          hip: 920,
          trouserFrontLength: 1120,
          trouserKneeLength: 580,
          trouserBottomWidth: 440,
          trouserCrotchDepth: 230,
        },
      },
      {
        size: 46,
        measurements: {
          waist: 800,
          hip: 960,
          trouserFrontLength: 1130,
          trouserKneeLength: 585,
          trouserBottomWidth: 460,
          trouserCrotchDepth: 240,
        },
      },
      {
        size: 48,
        measurements: {
          waist: 840,
          hip: 1000,
          trouserFrontLength: 1140,
          trouserKneeLength: 590,
          trouserBottomWidth: 480,
          trouserCrotchDepth: 250,
        },
      },
      {
        size: 50,
        measurements: {
          waist: 880,
          hip: 1040,
          trouserFrontLength: 1150,
          trouserKneeLength: 595,
          trouserBottomWidth: 500,
          trouserCrotchDepth: 260,
        },
      },
      {
        size: 52,
        measurements: {
          waist: 920,
          hip: 1080,
          trouserFrontLength: 1160,
          trouserKneeLength: 600,
          trouserBottomWidth: 520,
          trouserCrotchDepth: 270,
        },
      },
      {
        size: 54,
        measurements: {
          waist: 960,
          hip: 1120,
          trouserFrontLength: 1170,
          trouserKneeLength: 605,
          trouserBottomWidth: 540,
          trouserCrotchDepth: 280,
        },
      },
      {
        size: 56,
        measurements: {
          waist: 1000,
          hip: 1160,
          trouserFrontLength: 1180,
          trouserKneeLength: 610,
          trouserBottomWidth: 560,
          trouserCrotchDepth: 290,
        },
      },
      {
        size: 58,
        measurements: {
          waist: 1040,
          hip: 1200,
          trouserFrontLength: 1190,
          trouserKneeLength: 615,
          trouserBottomWidth: 580,
          trouserCrotchDepth: 300,
        },
      },
      {
        size: 60,
        measurements: {
          waist: 1080,
          hip: 1240,
          trouserFrontLength: 1200,
          trouserKneeLength: 620,
          trouserBottomWidth: 600,
          trouserCrotchDepth: 310,
        },
      },
    ],
    188: [
      {
        size: 44,
        measurements: {
          waist: 760,
          hip: 920,
          trouserFrontLength: 1160,
          trouserKneeLength: 600,
          trouserBottomWidth: 440,
          trouserCrotchDepth: 230,
        },
      },
      {
        size: 46,
        measurements: {
          waist: 800,
          hip: 960,
          trouserFrontLength: 1170,
          trouserKneeLength: 605,
          trouserBottomWidth: 460,
          trouserCrotchDepth: 240,
        },
      },
      {
        size: 48,
        measurements: {
          waist: 840,
          hip: 1000,
          trouserFrontLength: 1180,
          trouserKneeLength: 610,
          trouserBottomWidth: 480,
          trouserCrotchDepth: 250,
        },
      },
      {
        size: 50,
        measurements: {
          waist: 880,
          hip: 1040,
          trouserFrontLength: 1190,
          trouserKneeLength: 615,
          trouserBottomWidth: 500,
          trouserCrotchDepth: 260,
        },
      },
      {
        size: 52,
        measurements: {
          waist: 920,
          hip: 1080,
          trouserFrontLength: 1200,
          trouserKneeLength: 620,
          trouserBottomWidth: 520,
          trouserCrotchDepth: 270,
        },
      },
      {
        size: 54,
        measurements: {
          waist: 960,
          hip: 1120,
          trouserFrontLength: 1210,
          trouserKneeLength: 625,
          trouserBottomWidth: 540,
          trouserCrotchDepth: 280,
        },
      },
      {
        size: 56,
        measurements: {
          waist: 1000,
          hip: 1160,
          trouserFrontLength: 1220,
          trouserKneeLength: 630,
          trouserBottomWidth: 560,
          trouserCrotchDepth: 290,
        },
      },
      {
        size: 58,
        measurements: {
          waist: 1040,
          hip: 1200,
          trouserFrontLength: 1230,
          trouserKneeLength: 635,
          trouserBottomWidth: 580,
          trouserCrotchDepth: 300,
        },
      },
      {
        size: 60,
        measurements: {
          waist: 1080,
          hip: 1240,
          trouserFrontLength: 1240,
          trouserKneeLength: 640,
          trouserBottomWidth: 600,
          trouserCrotchDepth: 310,
        },
      },
    ],
    194: [
      {
        size: 44,
        measurements: {
          waist: 760,
          hip: 920,
          trouserFrontLength: 1200,
          trouserKneeLength: 620,
          trouserBottomWidth: 440,
          trouserCrotchDepth: 230,
        },
      },
      {
        size: 46,
        measurements: {
          waist: 800,
          hip: 960,
          trouserFrontLength: 1210,
          trouserKneeLength: 625,
          trouserBottomWidth: 460,
          trouserCrotchDepth: 240,
        },
      },
      {
        size: 48,
        measurements: {
          waist: 840,
          hip: 1000,
          trouserFrontLength: 1220,
          trouserKneeLength: 630,
          trouserBottomWidth: 480,
          trouserCrotchDepth: 250,
        },
      },
      {
        size: 50,
        measurements: {
          waist: 880,
          hip: 1040,
          trouserFrontLength: 1230,
          trouserKneeLength: 635,
          trouserBottomWidth: 500,
          trouserCrotchDepth: 260,
        },
      },
      {
        size: 52,
        measurements: {
          waist: 920,
          hip: 1080,
          trouserFrontLength: 1240,
          trouserKneeLength: 640,
          trouserBottomWidth: 520,
          trouserCrotchDepth: 270,
        },
      },
      {
        size: 54,
        measurements: {
          waist: 960,
          hip: 1120,
          trouserFrontLength: 1250,
          trouserKneeLength: 645,
          trouserBottomWidth: 540,
          trouserCrotchDepth: 280,
        },
      },
      {
        size: 56,
        measurements: {
          waist: 1000,
          hip: 1160,
          trouserFrontLength: 1260,
          trouserKneeLength: 650,
          trouserBottomWidth: 560,
          trouserCrotchDepth: 290,
        },
      },
      {
        size: 58,
        measurements: {
          waist: 1040,
          hip: 1200,
          trouserFrontLength: 1270,
          trouserKneeLength: 655,
          trouserBottomWidth: 580,
          trouserCrotchDepth: 300,
        },
      },
      {
        size: 60,
        measurements: {
          waist: 1080,
          hip: 1240,
          trouserFrontLength: 1280,
          trouserKneeLength: 660,
          trouserBottomWidth: 600,
          trouserCrotchDepth: 310,
        },
      },
    ],
  },
};

/**
 * Женские брюки: таблица размеров (ГОСТ 23433-79, адаптировано).
 *
 * Размер = полуобхват груди в см. Рост в см.
 * Мерки в мм.
 */
const WOMEN_TROUSERS_TABLE: SizeTable = {
  gender: "women",
  garmentKey: "trousers",
  byHeight: {
    152: [
      {
        size: 38,
        measurements: {
          waist: 600,
          hip: 840,
          trouserFrontLength: 880,
          trouserKneeLength: 460,
          trouserBottomWidth: 380,
          trouserCrotchDepth: 220,
        },
      },
      {
        size: 40,
        measurements: {
          waist: 640,
          hip: 880,
          trouserFrontLength: 890,
          trouserKneeLength: 465,
          trouserBottomWidth: 400,
          trouserCrotchDepth: 230,
        },
      },
      {
        size: 42,
        measurements: {
          waist: 680,
          hip: 920,
          trouserFrontLength: 900,
          trouserKneeLength: 470,
          trouserBottomWidth: 420,
          trouserCrotchDepth: 240,
        },
      },
      {
        size: 44,
        measurements: {
          waist: 720,
          hip: 960,
          trouserFrontLength: 910,
          trouserKneeLength: 475,
          trouserBottomWidth: 440,
          trouserCrotchDepth: 250,
        },
      },
      {
        size: 46,
        measurements: {
          waist: 760,
          hip: 1000,
          trouserFrontLength: 920,
          trouserKneeLength: 480,
          trouserBottomWidth: 460,
          trouserCrotchDepth: 260,
        },
      },
      {
        size: 48,
        measurements: {
          waist: 800,
          hip: 1040,
          trouserFrontLength: 930,
          trouserKneeLength: 485,
          trouserBottomWidth: 480,
          trouserCrotchDepth: 270,
        },
      },
      {
        size: 50,
        measurements: {
          waist: 840,
          hip: 1080,
          trouserFrontLength: 940,
          trouserKneeLength: 490,
          trouserBottomWidth: 500,
          trouserCrotchDepth: 280,
        },
      },
      {
        size: 52,
        measurements: {
          waist: 880,
          hip: 1120,
          trouserFrontLength: 950,
          trouserKneeLength: 495,
          trouserBottomWidth: 520,
          trouserCrotchDepth: 290,
        },
      },
      {
        size: 54,
        measurements: {
          waist: 920,
          hip: 1160,
          trouserFrontLength: 960,
          trouserKneeLength: 500,
          trouserBottomWidth: 540,
          trouserCrotchDepth: 300,
        },
      },
    ],
    158: [
      {
        size: 38,
        measurements: {
          waist: 600,
          hip: 840,
          trouserFrontLength: 920,
          trouserKneeLength: 480,
          trouserBottomWidth: 380,
          trouserCrotchDepth: 220,
        },
      },
      {
        size: 40,
        measurements: {
          waist: 640,
          hip: 880,
          trouserFrontLength: 930,
          trouserKneeLength: 485,
          trouserBottomWidth: 400,
          trouserCrotchDepth: 230,
        },
      },
      {
        size: 42,
        measurements: {
          waist: 680,
          hip: 920,
          trouserFrontLength: 940,
          trouserKneeLength: 490,
          trouserBottomWidth: 420,
          trouserCrotchDepth: 240,
        },
      },
      {
        size: 44,
        measurements: {
          waist: 720,
          hip: 960,
          trouserFrontLength: 950,
          trouserKneeLength: 495,
          trouserBottomWidth: 440,
          trouserCrotchDepth: 250,
        },
      },
      {
        size: 46,
        measurements: {
          waist: 760,
          hip: 1000,
          trouserFrontLength: 960,
          trouserKneeLength: 500,
          trouserBottomWidth: 460,
          trouserCrotchDepth: 260,
        },
      },
      {
        size: 48,
        measurements: {
          waist: 800,
          hip: 1040,
          trouserFrontLength: 970,
          trouserKneeLength: 505,
          trouserBottomWidth: 480,
          trouserCrotchDepth: 270,
        },
      },
      {
        size: 50,
        measurements: {
          waist: 840,
          hip: 1080,
          trouserFrontLength: 980,
          trouserKneeLength: 510,
          trouserBottomWidth: 500,
          trouserCrotchDepth: 280,
        },
      },
      {
        size: 52,
        measurements: {
          waist: 880,
          hip: 1120,
          trouserFrontLength: 990,
          trouserKneeLength: 515,
          trouserBottomWidth: 520,
          trouserCrotchDepth: 290,
        },
      },
      {
        size: 54,
        measurements: {
          waist: 920,
          hip: 1160,
          trouserFrontLength: 1000,
          trouserKneeLength: 520,
          trouserBottomWidth: 540,
          trouserCrotchDepth: 300,
        },
      },
    ],
    164: [
      {
        size: 38,
        measurements: {
          waist: 600,
          hip: 840,
          trouserFrontLength: 960,
          trouserKneeLength: 500,
          trouserBottomWidth: 380,
          trouserCrotchDepth: 220,
        },
      },
      {
        size: 40,
        measurements: {
          waist: 640,
          hip: 880,
          trouserFrontLength: 970,
          trouserKneeLength: 505,
          trouserBottomWidth: 400,
          trouserCrotchDepth: 230,
        },
      },
      {
        size: 42,
        measurements: {
          waist: 680,
          hip: 920,
          trouserFrontLength: 980,
          trouserKneeLength: 510,
          trouserBottomWidth: 420,
          trouserCrotchDepth: 240,
        },
      },
      {
        size: 44,
        measurements: {
          waist: 720,
          hip: 960,
          trouserFrontLength: 990,
          trouserKneeLength: 515,
          trouserBottomWidth: 440,
          trouserCrotchDepth: 250,
        },
      },
      {
        size: 46,
        measurements: {
          waist: 760,
          hip: 1000,
          trouserFrontLength: 1000,
          trouserKneeLength: 520,
          trouserBottomWidth: 460,
          trouserCrotchDepth: 260,
        },
      },
      {
        size: 48,
        measurements: {
          waist: 800,
          hip: 1040,
          trouserFrontLength: 1010,
          trouserKneeLength: 525,
          trouserBottomWidth: 480,
          trouserCrotchDepth: 270,
        },
      },
      {
        size: 50,
        measurements: {
          waist: 840,
          hip: 1080,
          trouserFrontLength: 1020,
          trouserKneeLength: 530,
          trouserBottomWidth: 500,
          trouserCrotchDepth: 280,
        },
      },
      {
        size: 52,
        measurements: {
          waist: 880,
          hip: 1120,
          trouserFrontLength: 1030,
          trouserKneeLength: 535,
          trouserBottomWidth: 520,
          trouserCrotchDepth: 290,
        },
      },
      {
        size: 54,
        measurements: {
          waist: 920,
          hip: 1160,
          trouserFrontLength: 1040,
          trouserKneeLength: 540,
          trouserBottomWidth: 540,
          trouserCrotchDepth: 300,
        },
      },
    ],
    170: [
      {
        size: 38,
        measurements: {
          waist: 600,
          hip: 840,
          trouserFrontLength: 1000,
          trouserKneeLength: 520,
          trouserBottomWidth: 380,
          trouserCrotchDepth: 220,
        },
      },
      {
        size: 40,
        measurements: {
          waist: 640,
          hip: 880,
          trouserFrontLength: 1010,
          trouserKneeLength: 525,
          trouserBottomWidth: 400,
          trouserCrotchDepth: 230,
        },
      },
      {
        size: 42,
        measurements: {
          waist: 680,
          hip: 920,
          trouserFrontLength: 1020,
          trouserKneeLength: 530,
          trouserBottomWidth: 420,
          trouserCrotchDepth: 240,
        },
      },
      {
        size: 44,
        measurements: {
          waist: 720,
          hip: 960,
          trouserFrontLength: 1030,
          trouserKneeLength: 535,
          trouserBottomWidth: 440,
          trouserCrotchDepth: 250,
        },
      },
      {
        size: 46,
        measurements: {
          waist: 760,
          hip: 1000,
          trouserFrontLength: 1040,
          trouserKneeLength: 540,
          trouserBottomWidth: 460,
          trouserCrotchDepth: 260,
        },
      },
      {
        size: 48,
        measurements: {
          waist: 800,
          hip: 1040,
          trouserFrontLength: 1050,
          trouserKneeLength: 545,
          trouserBottomWidth: 480,
          trouserCrotchDepth: 270,
        },
      },
      {
        size: 50,
        measurements: {
          waist: 840,
          hip: 1080,
          trouserFrontLength: 1060,
          trouserKneeLength: 550,
          trouserBottomWidth: 500,
          trouserCrotchDepth: 280,
        },
      },
      {
        size: 52,
        measurements: {
          waist: 880,
          hip: 1120,
          trouserFrontLength: 1070,
          trouserKneeLength: 555,
          trouserBottomWidth: 520,
          trouserCrotchDepth: 290,
        },
      },
      {
        size: 54,
        measurements: {
          waist: 920,
          hip: 1160,
          trouserFrontLength: 1080,
          trouserKneeLength: 560,
          trouserBottomWidth: 540,
          trouserCrotchDepth: 300,
        },
      },
    ],
    176: [
      {
        size: 38,
        measurements: {
          waist: 600,
          hip: 840,
          trouserFrontLength: 1040,
          trouserKneeLength: 540,
          trouserBottomWidth: 380,
          trouserCrotchDepth: 220,
        },
      },
      {
        size: 40,
        measurements: {
          waist: 640,
          hip: 880,
          trouserFrontLength: 1050,
          trouserKneeLength: 545,
          trouserBottomWidth: 400,
          trouserCrotchDepth: 230,
        },
      },
      {
        size: 42,
        measurements: {
          waist: 680,
          hip: 920,
          trouserFrontLength: 1060,
          trouserKneeLength: 550,
          trouserBottomWidth: 420,
          trouserCrotchDepth: 240,
        },
      },
      {
        size: 44,
        measurements: {
          waist: 720,
          hip: 960,
          trouserFrontLength: 1070,
          trouserKneeLength: 555,
          trouserBottomWidth: 440,
          trouserCrotchDepth: 250,
        },
      },
      {
        size: 46,
        measurements: {
          waist: 760,
          hip: 1000,
          trouserFrontLength: 1080,
          trouserKneeLength: 560,
          trouserBottomWidth: 460,
          trouserCrotchDepth: 260,
        },
      },
      {
        size: 48,
        measurements: {
          waist: 800,
          hip: 1040,
          trouserFrontLength: 1090,
          trouserKneeLength: 565,
          trouserBottomWidth: 480,
          trouserCrotchDepth: 270,
        },
      },
      {
        size: 50,
        measurements: {
          waist: 840,
          hip: 1080,
          trouserFrontLength: 1100,
          trouserKneeLength: 570,
          trouserBottomWidth: 500,
          trouserCrotchDepth: 280,
        },
      },
      {
        size: 52,
        measurements: {
          waist: 880,
          hip: 1120,
          trouserFrontLength: 1110,
          trouserKneeLength: 575,
          trouserBottomWidth: 520,
          trouserCrotchDepth: 290,
        },
      },
      {
        size: 54,
        measurements: {
          waist: 920,
          hip: 1160,
          trouserFrontLength: 1120,
          trouserKneeLength: 580,
          trouserBottomWidth: 540,
          trouserCrotchDepth: 300,
        },
      },
    ],
    182: [
      {
        size: 38,
        measurements: {
          waist: 600,
          hip: 840,
          trouserFrontLength: 1080,
          trouserKneeLength: 560,
          trouserBottomWidth: 380,
          trouserCrotchDepth: 220,
        },
      },
      {
        size: 40,
        measurements: {
          waist: 640,
          hip: 880,
          trouserFrontLength: 1090,
          trouserKneeLength: 565,
          trouserBottomWidth: 400,
          trouserCrotchDepth: 230,
        },
      },
      {
        size: 42,
        measurements: {
          waist: 680,
          hip: 920,
          trouserFrontLength: 1100,
          trouserKneeLength: 570,
          trouserBottomWidth: 420,
          trouserCrotchDepth: 240,
        },
      },
      {
        size: 44,
        measurements: {
          waist: 720,
          hip: 960,
          trouserFrontLength: 1110,
          trouserKneeLength: 575,
          trouserBottomWidth: 440,
          trouserCrotchDepth: 250,
        },
      },
      {
        size: 46,
        measurements: {
          waist: 760,
          hip: 1000,
          trouserFrontLength: 1120,
          trouserKneeLength: 580,
          trouserBottomWidth: 460,
          trouserCrotchDepth: 260,
        },
      },
      {
        size: 48,
        measurements: {
          waist: 800,
          hip: 1040,
          trouserFrontLength: 1130,
          trouserKneeLength: 585,
          trouserBottomWidth: 480,
          trouserCrotchDepth: 270,
        },
      },
      {
        size: 50,
        measurements: {
          waist: 840,
          hip: 1080,
          trouserFrontLength: 1140,
          trouserKneeLength: 590,
          trouserBottomWidth: 500,
          trouserCrotchDepth: 280,
        },
      },
      {
        size: 52,
        measurements: {
          waist: 880,
          hip: 1120,
          trouserFrontLength: 1150,
          trouserKneeLength: 595,
          trouserBottomWidth: 520,
          trouserCrotchDepth: 290,
        },
      },
      {
        size: 54,
        measurements: {
          waist: 920,
          hip: 1160,
          trouserFrontLength: 1160,
          trouserKneeLength: 600,
          trouserBottomWidth: 540,
          trouserCrotchDepth: 300,
        },
      },
    ],
    188: [
      {
        size: 38,
        measurements: {
          waist: 600,
          hip: 840,
          trouserFrontLength: 1120,
          trouserKneeLength: 580,
          trouserBottomWidth: 380,
          trouserCrotchDepth: 220,
        },
      },
      {
        size: 40,
        measurements: {
          waist: 640,
          hip: 880,
          trouserFrontLength: 1130,
          trouserKneeLength: 585,
          trouserBottomWidth: 400,
          trouserCrotchDepth: 230,
        },
      },
      {
        size: 42,
        measurements: {
          waist: 680,
          hip: 920,
          trouserFrontLength: 1140,
          trouserKneeLength: 590,
          trouserBottomWidth: 420,
          trouserCrotchDepth: 240,
        },
      },
      {
        size: 44,
        measurements: {
          waist: 720,
          hip: 960,
          trouserFrontLength: 1150,
          trouserKneeLength: 595,
          trouserBottomWidth: 440,
          trouserCrotchDepth: 250,
        },
      },
      {
        size: 46,
        measurements: {
          waist: 760,
          hip: 1000,
          trouserFrontLength: 1160,
          trouserKneeLength: 600,
          trouserBottomWidth: 460,
          trouserCrotchDepth: 260,
        },
      },
      {
        size: 48,
        measurements: {
          waist: 800,
          hip: 1040,
          trouserFrontLength: 1170,
          trouserKneeLength: 605,
          trouserBottomWidth: 480,
          trouserCrotchDepth: 270,
        },
      },
      {
        size: 50,
        measurements: {
          waist: 840,
          hip: 1080,
          trouserFrontLength: 1180,
          trouserKneeLength: 610,
          trouserBottomWidth: 500,
          trouserCrotchDepth: 280,
        },
      },
      {
        size: 52,
        measurements: {
          waist: 880,
          hip: 1120,
          trouserFrontLength: 1190,
          trouserKneeLength: 615,
          trouserBottomWidth: 520,
          trouserCrotchDepth: 290,
        },
      },
      {
        size: 54,
        measurements: {
          waist: 920,
          hip: 1160,
          trouserFrontLength: 1200,
          trouserKneeLength: 620,
          trouserBottomWidth: 540,
          trouserCrotchDepth: 300,
        },
      },
    ],
    194: [
      {
        size: 38,
        measurements: {
          waist: 600,
          hip: 840,
          trouserFrontLength: 1160,
          trouserKneeLength: 600,
          trouserBottomWidth: 380,
          trouserCrotchDepth: 220,
        },
      },
      {
        size: 40,
        measurements: {
          waist: 640,
          hip: 880,
          trouserFrontLength: 1170,
          trouserKneeLength: 605,
          trouserBottomWidth: 400,
          trouserCrotchDepth: 230,
        },
      },
      {
        size: 42,
        measurements: {
          waist: 680,
          hip: 920,
          trouserFrontLength: 1180,
          trouserKneeLength: 610,
          trouserBottomWidth: 420,
          trouserCrotchDepth: 240,
        },
      },
      {
        size: 44,
        measurements: {
          waist: 720,
          hip: 960,
          trouserFrontLength: 1190,
          trouserKneeLength: 615,
          trouserBottomWidth: 440,
          trouserCrotchDepth: 250,
        },
      },
      {
        size: 46,
        measurements: {
          waist: 760,
          hip: 1000,
          trouserFrontLength: 1200,
          trouserKneeLength: 620,
          trouserBottomWidth: 460,
          trouserCrotchDepth: 260,
        },
      },
      {
        size: 48,
        measurements: {
          waist: 800,
          hip: 1040,
          trouserFrontLength: 1210,
          trouserKneeLength: 625,
          trouserBottomWidth: 480,
          trouserCrotchDepth: 270,
        },
      },
      {
        size: 50,
        measurements: {
          waist: 840,
          hip: 1080,
          trouserFrontLength: 1220,
          trouserKneeLength: 630,
          trouserBottomWidth: 500,
          trouserCrotchDepth: 280,
        },
      },
      {
        size: 52,
        measurements: {
          waist: 880,
          hip: 1120,
          trouserFrontLength: 1230,
          trouserKneeLength: 635,
          trouserBottomWidth: 520,
          trouserCrotchDepth: 290,
        },
      },
      {
        size: 54,
        measurements: {
          waist: 920,
          hip: 1160,
          trouserFrontLength: 1240,
          trouserKneeLength: 640,
          trouserBottomWidth: 540,
          trouserCrotchDepth: 300,
        },
      },
    ],
  },
};

/** Все таблицы размеров. */
const SIZE_TABLES: SizeTable[] = [MEN_TROUSERS_TABLE, WOMEN_TROUSERS_TABLE];

/**
 * Получить таблицу размеров для изделия и пола.
 */
export function getSizeTable(garmentKey: SizeTableKey, gender: Gender): SizeTable | undefined {
  return SIZE_TABLES.find((t) => t.garmentKey === garmentKey && t.gender === gender);
}

/**
 * Получить мерки из таблицы размеров.
 *
 * @param garmentKey - ключ изделия (trousers)
 * @param gender - пол
 * @param heightCm - рост в см (будет округлён до ближайшего в таблице)
 * @param size - размер (будет округлён до ближайшего в таблице)
 * @returns Мерки в мм или null, если таблицы нет
 */
export function getMeasurementsFromSizeTable(
  garmentKey: SizeTableKey,
  gender: Gender,
  heightCm: number,
  size: number
): Record<string, number> | null {
  const table = getSizeTable(garmentKey, gender);
  if (!table) return null;

  const height = nearestHeight(heightCm);
  const sizeRounded = nearestSize(size);

  const rows = table.byHeight[height];
  if (!rows) return null;

  const row = rows.find((r) => r.size === sizeRounded);
  if (!row) return null;

  return row.measurements;
}

/**
 * Преобразовать форму мерок: добавить выбор из таблицы размеров.
 */
export function enhanceFormWithSizeTable(
  form: GarmentMeasurementForm,
  gender: Gender,
  heightCm: number | null,
  size: number | null
): GarmentMeasurementForm & { sizeTablePreset?: Record<string, number> } {
  if (!heightCm || !size) return form;

  const measurements = getMeasurementsFromSizeTable(
    form.garmentKey as SizeTableKey,
    gender,
    heightCm,
    size
  );

  if (!measurements) return form;

  return {
    ...form,
    sizeTablePreset: measurements,
    fields: form.fields.map((field) => ({
      ...field,
      // Если есть пресет из таблицы — подсказываем его в hint
      hint:
        measurements[field.key] !== undefined
          ? `Таблица: ${Math.round(measurements[field.key] / 10)} см. ${field.hint ?? ""}`
          : field.hint,
    })),
  };
}
