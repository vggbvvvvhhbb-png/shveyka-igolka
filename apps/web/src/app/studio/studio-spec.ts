import type { DesignSpec, GarmentId } from "@shveyka/core";
import { PIVNICK_MEASUREMENTS, inchToMm, mmToInch } from "@shveyka/core";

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
  // Клиньевая юбка по умолчанию шестиклинная: так она сидит ровнее, чем
  // четыре клипа, а двенадцать — это уже мелкий клин для пышной юбки.
  "gored-skirt": "gored-6",
  slip: "straight",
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

/**
 * Комбинация: у неё своя пара мерок.
 *
 * По ICS 1926 (стр. 3–4) комбинация кроится «без лекал», прямо на ткани, и
 * нуждается в четырёх мерках: грудь, бёдра, подмышечная (от подмышки до
 * положения боковых вытачек) и длина. Эта подмышечная мерка — не «боковая
 * длина до талии», которой студия пользуется для лифа и ночной рубашки:
 * у книги в примере 14 дюймов (стр. 5), а боковая длина до талии — около
 * 8½ дюймов. Поэтому для комбинации мерку спрашивают отдельно.
 */
export const SLIP_GARMENTS = new Set<string>(["slip"]);

/**
 * Основа лифа: у неё своя пара мерок — плоские ширины по Пивник.
 *
 * Обхваты груди и талии тут не годятся: книга меряет «от бока до бока», и
 * смешивать эти две разные вещи в одном наборе нельзя. Поэтому у основа лифа
 * в студии свой набор полей, а не общий с остальными изделиями.
 */
export const SLOPER_GARMENTS = new Set<string>(["bodice-sloper"]);

/**
 * Брюки: у них набор мерок главы XX (Pivnick 1949, стр. 261–262).
 *
 * Общий набор студии — талия, бёдра, талия–колено — для брюк неверен: длина
 * шага, глубина сидения и ширина низа нужны обязательно, а обхват груди не
 * нужен вовсе. Поэтому у брюк в форме свои поля.
 */
export const TROUSERS_GARMENTS = new Set<string>(["trousers"]);

/**
 * Мерки основа лифа из формы студии, миллиметры.
 *
 * В форме мерки в дюймах — так их снимает книга («1½ дюйма ниже проймы»), и
 * шаг ¼″ совпадает с книжной точностью. В расчёт уходят миллиметры.
 *
 * Незаполненные мерки в результат не попадают: пустое поле — это «мерки
 * нет», а не «ноль сантиметров». Так рецепт честно скажет, чего не хватает.
 */
export function studioSloperMeasurements(inches: Record<string, number>): Record<string, number> {
  const result: Record<string, number> = {};
  for (const def of PIVNICK_MEASUREMENTS) {
    const value = inches[def.key];
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      result[def.key] = inchToMm(value);
    }
  }
  return result;
}

/**
 * Мерки основа лифа из профиля, дюймы.
 *
 * В профиле мерки лежат в миллиметрах, а в форме — в дюймах: человек снимает
 * их так, как их снимает книга.
 */
export function sloperInchesFromProfile(mm: Record<string, number>): Record<string, number> {
  const result: Record<string, number> = {};
  for (const def of PIVNICK_MEASUREMENTS) {
    const value = mm[def.key];
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      result[def.key] = mmToInch(value);
    }
  }
  return result;
}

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
    // У комбинации вытачка на боку собирается, а не заутюживается
    // (ICS 1926, стр. 5). У остальных изделий вытачки считает сам рецепт.
    dartPlacement: input.garment === "slip" ? "gathered" : "none",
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
  /** Подмышечная мерка комбинации: от подмышки до линии вытачки (ICS 1926, стр. 4). */
  underarmToDartMm?: number;
  /** Мерки брюк (глава XX): длина переда, до колена, ширина низа, глубина сидения. */
  trouserFrontLengthMm?: number;
  trouserKneeLengthMm?: number;
  trouserBottomWidthMm?: number;
  trouserCrotchDepthMm?: number;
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
  if (typeof input.underarmToDartMm === "number") {
    result.underarmToDart = input.underarmToDartMm;
  }
  // Мерки брюк: без них крой невозможен, поэтому они идут теми же ключами,
  // что и словарь (глава XX, Pivnick 1949, стр. 261–262).
  if (typeof input.trouserFrontLengthMm === "number") {
    result.trouserFrontLength = input.trouserFrontLengthMm;
  }
  if (typeof input.trouserKneeLengthMm === "number") {
    result.trouserKneeLength = input.trouserKneeLengthMm;
  }
  if (typeof input.trouserBottomWidthMm === "number") {
    result.trouserBottomWidth = input.trouserBottomWidthMm;
  }
  if (typeof input.trouserCrotchDepthMm === "number") {
    result.trouserCrotchDepth = input.trouserCrotchDepthMm;
  }
  return result;
}
