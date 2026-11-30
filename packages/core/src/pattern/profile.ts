import { z } from "zod";
import { toMillimeters } from "./units";

/**
 * Профиль мерок: полный набор, который нужен студии выкроек.
 *
 * В ядре уже есть «рецептные» мерки (`waist`, `hip`, `bust` — обхваты, от
 * которых считается выкройка). Профиль — это то, что снимают с человека
 * сантиметром: полные обхваты, глубины, длины до пола и сведения о фигуре.
 *
 * Профиль нужен по двум причинам:
 * 1. Рецепту нужны мерки, которых нет в коротком списке: глубина бедра,
 *    задняя длина до талии, глубина сидения, обхват бедра.
 * 2. Фигура не описывается обхватами: у грушевидной фигуры бедро глубже и
 *    выше, чем у прямоугольной, и построение «по средним таблицам» сядет
 *    винтом. Профиль хранит эту поправку рядом с числами.
 *
 * Единицы хранения — миллиметры. В форме и в базе профиль может прийти в
 * сантиметрах, поэтому значения приводятся к миллиметрам при нормализации.
 */

/** Тип фигуры по соотношению обхватов. */
export const BodyShapeSchema = z.enum(["hourglass", "pear", "apple", "rectangle", "triangle"]);

/** Высокое или низкое бедро: от этой поправки зависит глубина бокового шва. */
export const HipProjectionSchema = z.enum(["high", "normal", "low"]);

/** Ширина таза: от неё зависит, сколько места нужно на бёдрах. */
export const PelvisWidthSchema = z.enum(["wide", "medium", "narrow"]);

/** Сведения о фигуре, которые не выводятся из обхватов. */
export const BodyShapeSchemaFull = z.object({
  type: BodyShapeSchema,
  hipProjection: HipProjectionSchema,
  pelvisWidth: PelvisWidthSchema,
});

export type BodyShape = z.infer<typeof BodyShapeSchemaFull>;

/** Откуда взялись мерки профиля. */
export const ProfileSourceSchema = z.enum(["manual", "bot", "photo", "derived"]);

/** Пометки к меркам профиля. */
export const ProfileFlagSchema = z.enum(["estimated", "user_corrected", "anomaly"]);

/**
 * Профиль мерок.
 *
 * `values` — плоская карта «ключ → число» в единицах `units`. Ключи берутся
 * из `PROFILE_KEYS`, но словарь не закрыт: рецепт вправе попросить мерку,
 * которой ядро ещё не знает, и она придёт из формы.
 */
export const MeasurementProfileSchema = z.object({
  units: z.enum(["mm", "cm", "inch"]),
  values: z.record(z.string(), z.number()),
  source: ProfileSourceSchema,
  flags: z.array(ProfileFlagSchema),
  shape: BodyShapeSchemaFull.optional(),
});

export type MeasurementProfile = z.infer<typeof MeasurementProfileSchema>;

/** Тип профиля: какова мерка по важности для построения. */
export type ProfileKeyKind = "обхват" | "длина" | "глубина" | "ширина" | "рост";

/** Описание одного ключа профиля. */
export type ProfileKeySpec = {
  /** Ключ в карте значений. */
  key: string;
  /** Подпись для человека. */
  label: string;
  /** Что это за мерка. */
  kind: ProfileKeyKind;
  /** Правдоподобные пределы, миллиметры. */
  range: { min: number; max: number };
  /**
   * Критичность: `true` — без этой мерки построение врёт, `false` — мерка
   * полезна, но заменяется табличным значением.
   */
  critical: boolean;
  /** Какой рецептный ключ ей соответствует; `null` — прямого соответствия нет. */
  recipeKey: string | null;
  /** Зачем нужна: показывается в подсказке формы. */
  hint: string;
};

/**
 * Канонические ключи профиля.
 *
 * Порядок — от главного к второстепенному: сначала обхваты, которыми
 * определяется размер, потом длины и глубины, которые отвечают за посадку.
 */
export const PROFILE_KEYS: ProfileKeySpec[] = [
  {
    key: "height",
    label: "Рост",
    kind: "рост",
    range: { min: 900, max: 2000 },
    critical: false,
    recipeKey: "height",
    hint: "От пола до макушки",
  },
  {
    key: "bustFull",
    label: "Обхват груди",
    kind: "обхват",
    range: { min: 500, max: 1600 },
    critical: true,
    recipeKey: "bust",
    hint: "По самым выступающим точкам, лента прилегает, но не сжимает",
  },
  {
    key: "underbustFull",
    label: "Обхват под грудью",
    kind: "обхват",
    range: { min: 450, max: 1400 },
    critical: false,
    recipeKey: null,
    hint: "Там, где грудь заканчивается — по этой мерке ставят резинку",
  },
  {
    key: "waistFull",
    label: "Обхват талии",
    kind: "обхват",
    range: { min: 400, max: 1500 },
    critical: true,
    recipeKey: "waist",
    hint: "По самому узкому месту, не затягивая",
  },
  {
    key: "hipFull",
    label: "Обхват бёдер",
    kind: "обхват",
    range: { min: 500, max: 1700 },
    critical: true,
    recipeKey: "hip",
    hint: "По самым выступающим точкам ягодиц",
  },
  {
    key: "upperHipFull",
    label: "Верхнее бедро (9 см ниже талии)",
    kind: "обхват",
    range: { min: 450, max: 1600 },
    critical: false,
    recipeKey: null,
    hint: "Прямая юбка упирается именно сюда",
  },
  {
    key: "upperHipDepth",
    label: "Глубина верхнего бедра от талии",
    kind: "глубина",
    range: { min: 30, max: 300 },
    critical: false,
    recipeKey: null,
    hint: "Обычно 9 см",
  },
  {
    key: "hipDepth",
    label: "Глубина бедра от талии",
    kind: "глубина",
    range: { min: 100, max: 350 },
    critical: true,
    recipeKey: null,
    hint: "Вниз по боку до самой выступающей точки бедра. Обычно 18 см, у грушевидной фигуры больше",
  },
  {
    key: "neckFull",
    label: "Обхват шеи",
    kind: "обхват",
    range: { min: 280, max: 600 },
    critical: false,
    recipeKey: "neckGirth",
    hint: "У основания шеи",
  },
  {
    key: "armholeFull",
    label: "Обхват проймы",
    kind: "обхват",
    range: { min: 300, max: 900 },
    critical: false,
    recipeKey: null,
    hint: "Вокруг проймы, по подмышке, груди и спине",
  },
  {
    key: "bustApexDistance",
    label: "Расстояние от основания шеи до груди",
    kind: "длина",
    range: { min: 150, max: 350 },
    critical: false,
    recipeKey: null,
    hint: "По центру переда",
  },
  {
    key: "bustDepth",
    label: "Глубина груди от плеча",
    kind: "глубина",
    range: { min: 200, max: 450 },
    critical: false,
    recipeKey: null,
    hint: "От плечевой точки до точки груди",
  },
  {
    key: "acrossBack",
    label: "Ширина спины",
    kind: "ширина",
    range: { min: 150, max: 600 },
    critical: false,
    recipeKey: "backWidth",
    hint: "Прямая, на 4 см ниже уровня плечевых точек",
  },
  {
    key: "acrossChest",
    label: "Ширина груди",
    kind: "ширина",
    range: { min: 120, max: 550 },
    critical: false,
    recipeKey: null,
    hint: "Прямая, на 3 см ниже основания шеи",
  },
  {
    key: "shoulderWidth",
    label: "Ширина плеч",
    kind: "ширина",
    range: { min: 250, max: 600 },
    critical: false,
    recipeKey: null,
    hint: "От акромиона до акромиона",
  },
  {
    key: "shoulderLength",
    label: "Длина плеча",
    kind: "длина",
    range: { min: 90, max: 180 },
    critical: false,
    recipeKey: "shoulderLength",
    hint: "От шеи до плечевой точки",
  },
  {
    key: "backLengthToWaist",
    label: "Длина спины до талии",
    kind: "длина",
    range: { min: 250, max: 700 },
    critical: true,
    recipeKey: "backLength",
    hint: "От основания шеи до талии по позвоночнику",
  },
  {
    key: "frontLengthToWaist",
    label: "Длина переда до талии",
    kind: "длина",
    range: { min: 250, max: 700 },
    critical: false,
    recipeKey: null,
    hint: "От основания шеи до талии по центру переда",
  },
  {
    key: "sideLengthToWaist",
    label: "Боковая длина до талии",
    kind: "длина",
    range: { min: 100, max: 400 },
    critical: false,
    recipeKey: "underarmLength",
    hint: "От подмышки до талии",
  },
  {
    key: "armShoulderToElbow",
    label: "Длина руки до локтя",
    kind: "длина",
    range: { min: 200, max: 500 },
    critical: false,
    recipeKey: null,
    hint: "От плечевой точки до локтя",
  },
  {
    key: "armElbowToWrist",
    label: "Длина руки до запястья",
    kind: "длина",
    range: { min: 100, max: 350 },
    critical: false,
    recipeKey: null,
    hint: "От локтя до запястья",
  },
  {
    key: "bicepsFull",
    label: "Обхват бицепса",
    kind: "обхват",
    range: { min: 200, max: 700 },
    critical: false,
    recipeKey: null,
    hint: "Самое широкое место руки, рука опущена",
  },
  {
    key: "elbowFull",
    label: "Обхват локтя",
    kind: "обхват",
    range: { min: 150, max: 600 },
    critical: false,
    recipeKey: null,
    hint: "При согнутой руке",
  },
  {
    key: "wristFull",
    label: "Обхват запястья",
    kind: "обхват",
    range: { min: 100, max: 350 },
    critical: false,
    recipeKey: null,
    hint: "Над костью",
  },
  {
    key: "handFull",
    label: "Обхват кисти",
    kind: "обхват",
    range: { min: 150, max: 400 },
    critical: false,
    recipeKey: null,
    hint: "Вокруг ладони без большого пальца",
  },
  {
    key: "thighFull",
    label: "Обхват бедра",
    kind: "обхват",
    range: { min: 350, max: 900 },
    critical: false,
    recipeKey: null,
    hint: "Самое широкое место бедра, выше колена",
  },
  {
    key: "kneeFull",
    label: "Обхват колена",
    kind: "обхват",
    range: { min: 250, max: 700 },
    critical: false,
    recipeKey: null,
    hint: "Через колено",
  },
  {
    key: "crotchDepthSeated",
    label: "Глубина сидения",
    kind: "глубина",
    range: { min: 150, max: 450 },
    critical: false,
    recipeKey: null,
    hint: "От талии до сиденья сидя",
  },
  {
    key: "waistToKnee",
    label: "От талии до колена",
    kind: "длина",
    range: { min: 300, max: 900 },
    critical: false,
    recipeKey: "waistToKnee",
    hint: "Через бедро, по боку",
  },
  {
    key: "waistToFloorFront",
    label: "От талии до пола (спереди)",
    kind: "длина",
    range: { min: 500, max: 1400 },
    critical: false,
    recipeKey: null,
    hint: "По центру переда",
  },
  {
    key: "waistToFloorSide",
    label: "От талии до пола (сбоку)",
    kind: "длина",
    range: { min: 500, max: 1400 },
    critical: false,
    recipeKey: "waistToFloor",
    hint: "По боку",
  },
  {
    key: "waistToFloorBack",
    label: "От талии до пола (сзади)",
    kind: "длина",
    range: { min: 500, max: 1400 },
    critical: false,
    recipeKey: null,
    hint: "По позвоночнику. Если больше, чем спереди, низ юбки будет косым",
  },
];

/** Ключ профиля по названию — для быстрого доступа. */
export const PROFILE_SPECS: Record<string, ProfileKeySpec> = Object.fromEntries(
  PROFILE_KEYS.map((spec) => [spec.key, spec])
);

/**
 * Псевдонимы мерок.
 *
 * Люди и старые записи называют одно и то же по-разному: «обхват талии» и
 * «талия», `waist` и `waistFull`. Приводим к канону на входе, чтобы профиль
 * не расползался по двум половинам.
 */
export const PROFILE_ALIASES: Record<string, string> = {
  bust: "bustFull",
  chest: "bustFull",
  bustGirth: "bustFull",
  waist: "waistFull",
  waistGirth: "waistFull",
  hip: "hipFull",
  hipGirth: "hipFull",
  neck: "neckFull",
  neckGirth: "neckFull",
  armhole: "armholeFull",
  thigh: "thighFull",
  knee: "kneeFull",
  wrist: "wristFull",
  elbow: "elbowFull",
  biceps: "bicepsFull",
  hand: "handFull",
  crotchDepth: "crotchDepthSeated",
  seatDepth: "crotchDepthSeated",
  backLength: "backLengthToWaist",
  acrossShoulders: "shoulderWidth",
  shoulderWidth: "shoulderWidth",
};

/**
 * Приводит значения профиля к каноническим ключам.
 *
 * Числа не трогаются — только имена. Значения приводятся к миллиметрам
 * отдельной функцией, чтобы единицы менялись в одном месте.
 */
export function normalizeProfileKeys(values: Record<string, number>): Record<string, number> {
  const result: Record<string, number> = {};
  for (const [key, value] of Object.entries(values)) {
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    const canonical = PROFILE_ALIASES[key] ?? key;
    // Канонический ключ важнее псевдонима: если оба пришли, живёт канон.
    if (result[canonical] === undefined) result[canonical] = value;
  }
  return result;
}

/** Приводит значения профиля к миллиметрам. */
export function toMillimeterProfile(
  values: Record<string, number>,
  units: "mm" | "cm" | "inch"
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const [key, value] of Object.entries(normalizeProfileKeys(values))) {
    result[key] = toMillimeters(value, units);
  }
  return result;
}

/**
 * Мерки профиля в том виде, в котором их ждут рецепты.
 *
 * Рецепты знают короткие имена (`waist`, `hip`, `backLength`), а профиль
 * хранит полные (`waistFull`, `hipFull`, `backLengthToWaist`). Здесь одно
 * превращается в другое — только для тех мерок, которые означают одно и то же.
 *
 * Мерки без соответствия (глубина бедра, обхват проймы) в рецепты не идут:
 * подставлять вместо них что-то похожее — это выдумывание, а мерки нужны
 * точные. Их читают рецепты, которым они нужны, по ключу профиля.
 */
export function recipeMeasurementsFromProfile(
  values: Record<string, number>
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const spec of PROFILE_KEYS) {
    if (!spec.recipeKey) continue;
    const value = values[spec.key];
    if (typeof value === "number" && Number.isFinite(value)) {
      result[spec.recipeKey] = value;
    }
  }
  // Подмышечная мерка комбинации — это не «длина подмышечной линии»
  // (`underarmLength`, от подмышки до талии), а расстояние от подмышки до
  // положения боковых вытачек (ICS 1926, стр. 4). Вытачка стоит на линии
  // бёдер, поэтому нужная мерка — это «подмышка → талия» + «талия → бедро».
  // Складываются две измеренные величины: ни одна не подменяется похожей.
  const sideToWaist = values.sideLengthToWaist;
  const hipDepth = values.hipDepth;
  if (
    typeof sideToWaist === "number" &&
    Number.isFinite(sideToWaist) &&
    typeof hipDepth === "number" &&
    Number.isFinite(hipDepth)
  ) {
    result.underarmToDart = sideToWaist + hipDepth;
  }
  return result;
}

/** Замечание к профилю мерок. */
export type ProfileIssue = {
  /** Ключ мерки, к которой относится замечание. */
  key: string;
  level: "error" | "warn" | "info";
  human: string;
};

/**
 * Глубина бедра, при которой линия бёдер ставится ниже стандартной.
 *
 * В таблицах книг линия бедра стоит на 18 см (7 дюймов) ниже талии. У фигуры
 * с широким и высоким тазом бедро глубже, и боковой шов юбки, поставленный по
 * таблице, встанет винтом. Порог — 20 см: это уже не «чуть глубже», это
 * другая посадка.
 */
export const HIP_DEPTH_STANDARD_MM = 180;

/** Порог, за которым глубину бедра считают нестандартной, миллиметры. */
export const HIP_DEPTH_HIGH_MM = 200;

/**
 * Проверяет профиль и возвращает замечания.
 *
 * Проверки двух видов: одиночная мерка вне правдоподобного диапазона и
 * невозможные соотношения между мерками — именно они отвечают за посадку.
 */
export function checkProfile(values: Record<string, number>): ProfileIssue[] {
  const issues: ProfileIssue[] = [];
  const get = (key: string): number | undefined => {
    const value = values[key];
    return typeof value === "number" && Number.isFinite(value) ? value : undefined;
  };

  for (const spec of PROFILE_KEYS) {
    const value = get(spec.key);
    if (value === undefined) continue;
    if (value < spec.range.min || value > spec.range.max) {
      issues.push({
        key: spec.key,
        level: "warn",
        human:
          `${spec.label} — ${Math.round(value)} мм: значение выходит за обычные пределы ` +
          `(${spec.range.min}–${spec.range.max} мм). Проверьте единицы измерения.`,
      });
    }
  }

  const waist = get("waistFull");
  const bust = get("bustFull");
  const hip = get("hipFull");
  const hipDepth = get("hipDepth");
  const upperHip = get("upperHipFull");
  const backLength = get("backLengthToWaist");
  const frontLength = get("frontLengthToWaist");
  const floorBack = get("waistToFloorBack");
  const floorFront = get("waistToFloorFront");
  const thigh = get("thighFull");
  const crotchDepth = get("crotchDepthSeated");
  const armhole = get("armholeFull");
  const biceps = get("bicepsFull");

  if (waist !== undefined && bust !== undefined && waist > bust) {
    issues.push({
      key: "waistFull",
      level: "error",
      human:
        `Обхват талии (${Math.round(waist)} мм) больше обхвата груди (${Math.round(bust)} мм). ` +
        "Похоже, значения перепутаны местами.",
    });
  }

  if (waist !== undefined && hip !== undefined && hip < waist - 20) {
    issues.push({
      key: "hipFull",
      level: "warn",
      human:
        `Обхват бёдер (${Math.round(hip)} мм) заметно меньше обхвата талии (${Math.round(waist)} мм). ` +
        "Если это не осознанный выбор, проверьте значения.",
    });
  }

  if (hipDepth !== undefined && hipDepth > HIP_DEPTH_HIGH_MM) {
    issues.push({
      key: "hipDepth",
      level: "warn",
      human:
        `Глубина бедра — ${Math.round(hipDepth)} мм, а в таблицах книг линия бёдер стоит на ` +
        `${HIP_DEPTH_STANDARD_MM} мм ниже талии. Боковой шов юбки, поставленный по таблице, ` +
        "встанет винтом: линию бёдер нужно опустить.",
    });
  }

  if (upperHip !== undefined && hip !== undefined && upperHip > hip + 30) {
    issues.push({
      key: "upperHipFull",
      level: "warn",
      human:
        `Верхнее бедро (${Math.round(upperHip)} мм) шире бёдер (${Math.round(hip)} мм). ` +
        "Прямая юбка упирается в верхнее бедро раньше, чем в самое широкое место.",
    });
  }

  if (backLength !== undefined && frontLength !== undefined && backLength > frontLength + 10) {
    issues.push({
      key: "backLengthToWaist",
      level: "info",
      human:
        `Спина до талии (${Math.round(backLength)} мм) длиннее переда (${Math.round(frontLength)} мм). ` +
        "Пояс сзади подскочит, если не учесть эту разницу.",
    });
  }

  if (floorBack !== undefined && floorFront !== undefined && floorBack > floorFront + 10) {
    issues.push({
      key: "waistToFloorBack",
      level: "warn",
      human:
        `Сзади до пола ${Math.round(floorBack - floorFront)} мм длиннее, чем спереди. ` +
        "Низ юбки получится косым — либо подрезка по высоте, либо занижение сзади.",
    });
  }

  if (waist !== undefined && hip !== undefined && hip - waist > 250) {
    // Вытачки живут на полуобхвате: разница обхватов делится пополам.
    const dartsCm = Math.round(((hip - waist) / 2 / 10) * 10) / 10;
    const dartsText = String(dartsCm).replace(".", ",");
    issues.push({
      key: "hipFull",
      level: "info",
      human:
        `Обхват бёдер больше талии на ${Math.round(hip - waist)} мм: на полуобхват это ` +
        `${dartsText} см вытачки. Проверьте, что они не потерялись при построении.`,
    });
  }

  if (thigh !== undefined && waist !== undefined && thigh - waist > 250) {
    issues.push({
      key: "thighFull",
      level: "warn",
      human:
        `Обхват бедра (${Math.round(thigh)} мм) намного больше талии (${Math.round(waist)} мм). ` +
        "Брюки по обхвату талии сядут в обнимашки — их придётся строить по бедру.",
    });
  }

  if (crotchDepth !== undefined && waist !== undefined && crotchDepth > 290) {
    issues.push({
      key: "crotchDepthSeated",
      level: "warn",
      human:
        `Глубина сидения — ${Math.round(crotchDepth)} мм: это глубокая посадка. ` +
        "Шаговый шов будет длинным, а ширина задинки — больше обычной.",
    });
  }

  if (armhole !== undefined && biceps !== undefined) {
    const ease = armhole - biceps;
    if (ease < 30) {
      issues.push({
        key: "armholeFull",
        level: "warn",
        human:
          `Обхват проймы (${Math.round(armhole)} мм) почти равен обхвату бицепса ` +
          `(${Math.round(biceps)} мм): посадки на рукав нет. Минимум — 30 мм.`,
      });
    }
  }

  return issues;
}

/**
 * Критичные мерки, которых не хватает.
 *
 * Недостающая мерка — это ошибка данных, а не падение в середине расчёта:
 * список можно показать пользователю до построения.
 */
export function missingCriticalProfileKeys(values: Record<string, number>): string[] {
  return PROFILE_KEYS.filter(
    (spec) => spec.critical && !Number.isFinite(values[spec.key] as number)
  ).map((spec) => spec.key);
}
