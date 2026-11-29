import type { PatternPiece, Recipe, RecipeOptions } from "@shveyka/core/pattern/contracts";
import { buildTorsoPieces, torsoMeasuresFrom } from "./blair-waist";

/**
 * Жакет по Margaret Blair, «System of Cutting», 1897, стр. 78–82.
 *
 * ## Что задаёт книга
 *
 * Чертёж жакета — тот же, что у лифа (стр. 57–60), с двумя отличиями:
 *
 * - «for side body measure off two and one-fourth inches for a twenty-four
 *   inch waist measure» (стр. 78) — боковина у жакета шире, чем у лифа;
 * - «18 is a slanting line extending five inches down from waist line and
 *   slanting outward three-fourth inch» (стр. 81) — деталь жакета продолжается
 *   ниже талии: это баска, закрывающая бёдра.
 *
 * Обе цитары сверены со сканом книги (стр. 78–79 в «ИЗОБРАЗЕНИЯ ВЫКРОЕК С
 * КНИЖКИ»).
 *
 * ## Честные оговорки
 *
 * - **Воротник не строим.** Книга даёт его отдельным раскроем («the separate
 *   cut of collar»), но без размеров: в коде нет чисел — значит, нет и
 *   детали. Жакет строится без воротника, и это сказано в интерфейсе.
 * - **Двойной ряд пуговиц и лацканы** — это раскрой и сборка, а не геометрия
 *   чертежа; в выкройке их нет.
 * - **Современных прибавок нет**: книга сама закладывает свободу.
 */

/** Боковина жакета при талии 24″, дюймы: «two and one-fourth inches». */
const JACKET_SIDE_BODY_IN = 2.25;

/** Продление ниже талии, дюймы: «extending five inches down from waist line». */
const JACKET_BELOW_WAIST_IN = 5;

/**
 * Строит жакет.
 *
 * Нужны те же мерки, что лифу: горловина, грудь, талия, длина спины, ширина
 * спины, плечо и пройма.
 */
export function buildBlairJacket(
  measurements: Record<string, number>,
  _spec: unknown,
  options: RecipeOptions
): PatternPiece[] {
  const measures = torsoMeasuresFrom(measurements);
  if (!measures) {
    throw new Error(
      "Для жакета нужны мерки: горловина, грудь, талия, длина спины, ширина спины, плечо и пройма."
    );
  }
  return buildTorsoPieces(measures, options, {
    sideBodyIn: JACKET_SIDE_BODY_IN,
    belowWaistIn: JACKET_BELOW_WAIST_IN,
    label: "Жакет",
    page: 78,
  });
}

/** Рецепт жакета. */
export const blairJacketRecipe: Recipe = {
  id: "jacket-blair",
  garment: "jacket",
  requiredMeasurements: [
    "neckGirth",
    "bust",
    "waist",
    "backLength",
    "backWidth",
    "shoulderLength",
    "armholeDepth",
  ],
  requiredSpec: ["easeProfile", "seamAllowanceMm"],
  source: { book: "Blair 1897", chapter: "Jacket", page: 78 },
  build(measurements, spec, options) {
    void spec;
    return buildBlairJacket(measurements, spec, options);
  },
};
