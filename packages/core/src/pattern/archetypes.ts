/**
 * Архетипы деталей и схемы изделий.
 *
 * Архетип — это геометрическое семейство: «расклёшенная полочка»,
 * «сектор круглой юбки», «пояс», «рукав». Их немного, и каждый умеет
 * строиться кодом.
 *
 * Из этого следует главное свойство системы: изделие — это не готовая
 * картинка, а **композиция архетипов**. Человек может описать словами то,
 * чего нет в каталоге, а модель — собрать это из архетипов; числа при этом
 * считает код, по меркам человека.
 *
 * Здесь же живут профили свободы: именованные наборы прибавок, заданные
 * кодом. Модель выбирает профиль («классическая свобода»), но не пишет
 * миллиметры.
 */

import { PIECE_ALLOWANCE_MM } from "../registry/norms";

/** Способы связать параметр детали с мерками. */
export type BindingKind = "measurement" | "profile" | "ratio" | "count" | "enum" | "preset";

/**
 * Связь параметра с мерками — для схем-основ.
 *
 * Структурно совпадает с `ParamBinding` из `program.ts`: здесь тип описан
 * заново, чтобы файл словаря не зависел от компилятора.
 */
export type BlueprintBinding =
  | {
      kind: "measurement";
      of: string;
      plusProfile?: { profile: string; slot: "bust" | "waist" | "hip" | "length" };
    }
  | { kind: "profile"; profile: string; slot: "bust" | "waist" | "hip" | "length" }
  | {
      kind: "ratio";
      of: string;
      value: number;
      plusProfile?: { profile: string; slot: "bust" | "waist" | "hip" | "length" };
    }
  | { kind: "count"; value: number }
  | { kind: "enum"; value: string }
  | { kind: "preset"; name: string };

/**
 * Константы, заданные кодом.
 *
 * Модель может выбрать константу по имени, но не может задать своё число в
 * миллиметрах: значения живут здесь и только здесь.
 */
export const PRESETS: Record<string, number> = {
  /** Ширина пояса в сложенном виде. */
  "band-width-standard": 50,
  /** Стандартная глубина кармана. */
  "pocket-depth-standard": 140,
  /** Стандартная ширина планки. */
  "placket-width-standard": 40,
  /** Стандартная высота стойки воротника. */
  "collar-height-standard": 35,
  /** Ширина пояса брюк: 35 мм (методика Швейки, пояса в книге нет). */
  "trousers-band-width": 35,
  /** Ширина полосы-отрезки кармана брюк: 35 мм. */
  "trousers-pocket-welt-height": 35,
  /** Длина полосы-отрезки кармана брюк: 140 мм. */
  "trousers-pocket-welt-width": 140,
};

/** Описание одного параметра архетипа. */
export type ParamSpec = {
  /** Имя параметра. */
  name: string;
  /** Единица измерения. */
  unit: "mm" | "count" | "enum";
  /** Какими способами параметр можно задать. */
  sources: readonly BindingKind[];
  /** Минимум, миллиметры (для `unit: "mm"`). */
  min?: number;
  /** Максимум, миллиметры (для `unit: "mm"`). */
  max?: number;
  /** Допустимая доля мерки (для `sources`, содержащих `ratio`). */
  ratioMin?: number;
  ratioMax?: number;
  /** Допустимые именованные значения (для `unit: "enum"`). */
  enumValues?: readonly string[];
  /** Обязателен ли параметр. */
  required: boolean;
  /** Что параметр означает — по-русски, для подсказок модели и человека. */
  description: string;
};

/** Описание архетипа. */
export type ArchetypeSpec = {
  id: string;
  /** Название для человека. */
  label: string;
  /** Что это за деталь, одной строкой. */
  summary: string;
  /** Параметры детали. */
  params: readonly ParamSpec[];
};

/** Идентификаторы архетипов. */
export const ARCHETYPE_IDS = [
  "flare-panel",
  "tapered-panel",
  "circle-sector",
  "band",
  "sleeve",
  "collar",
  "placket",
  "pocket",
  "gore-panel",
  "trousers-front",
  "trousers-back",
  "trousers-waistband",
  "trousers-pocket",
  "trousers-lining",
] as const;

export type ArchetypeId = (typeof ARCHETYPE_IDS)[number];

/**
 * Каталог архетипов.
 *
 * Порядок и состав — часть контракта: модель получает этот список в промпте
 * и выбирает из него. Новый архетип появляется здесь и только вместе с
 * построением в `packages/pattern`.
 */
export const ARCHETYPES: Record<ArchetypeId, ArchetypeSpec> = {
  "flare-panel": {
    id: "flare-panel",
    label: "Расклёшенная деталь",
    summary:
      "Деталь, широкая сверху и расходящаяся книзу: полочка или спинка юбки, передник, основа платья.",
    params: [
      {
        name: "topWidthMm",
        unit: "mm",
        sources: ["measurement", "profile", "ratio"],
        min: 100,
        max: 1600,
        ratioMin: 0.2,
        ratioMax: 4,
        required: true,
        description: "Ширина детали по верху (пояс или грудь)",
      },
      {
        name: "lengthMm",
        unit: "mm",
        sources: ["measurement", "ratio"],
        min: 80,
        max: 2500,
        ratioMin: 0.05,
        ratioMax: 3,
        required: true,
        description: "Длина детали сверху вниз",
      },
      {
        name: "flareMm",
        unit: "mm",
        sources: ["measurement", "profile", "ratio"],
        min: 0,
        max: 2000,
        ratioMin: 0,
        ratioMax: 4,
        required: true,
        description: "Насколько подол шире верха (всего, на обе стороны)",
      },
    ],
  },
  "tapered-panel": {
    id: "tapered-panel",
    label: "Сужающаяся деталь",
    summary: "Полочка или спинка: шире сверху, уже по талии. Вытачка считается кодом.",
    params: [
      {
        name: "topWidthMm",
        unit: "mm",
        sources: ["measurement", "profile", "ratio"],
        min: 80,
        max: 1600,
        ratioMin: 0.2,
        ratioMax: 4,
        required: true,
        description: "Ширина детали по груди или плечам",
      },
      {
        name: "waistWidthMm",
        unit: "mm",
        sources: ["measurement", "profile", "ratio"],
        min: 60,
        max: 1600,
        ratioMin: 0.2,
        ratioMax: 4,
        required: true,
        description: "Ширина детали по талии",
      },
      {
        name: "lengthMm",
        unit: "mm",
        sources: ["measurement", "ratio"],
        min: 150,
        max: 1200,
        ratioMin: 0.05,
        ratioMax: 2,
        required: true,
        description: "Длина детали от верха до талии",
      },
    ],
  },
  "circle-sector": {
    id: "circle-sector",
    label: "Сектор круглой юбки",
    summary: "Деталь круглой юбки: талия внутренней дугой, низ внешней.",
    params: [
      {
        name: "waistMm",
        unit: "mm",
        sources: ["measurement", "profile", "ratio"],
        min: 100,
        max: 2000,
        ratioMin: 0.2,
        ratioMax: 4,
        required: true,
        description: "Обхват талии детали (линия шва)",
      },
      {
        name: "lengthMm",
        unit: "mm",
        sources: ["measurement", "ratio"],
        min: 100,
        max: 2500,
        ratioMin: 0.05,
        ratioMax: 3,
        required: true,
        description: "Длина юбки от талии",
      },
      {
        name: "sectors",
        unit: "count",
        sources: ["count"],
        min: 1,
        max: 12,
        required: true,
        description: "Сколько секторов сшивается в юбку",
      },
    ],
  },
  band: {
    id: "band",
    label: "Пояс или манжета",
    summary: "Прямоугольная полоса, сгибаемая вдоль.",
    params: [
      {
        name: "lengthMm",
        unit: "mm",
        sources: ["measurement", "profile", "ratio"],
        min: 100,
        max: 3000,
        ratioMin: 0.2,
        ratioMax: 4,
        required: true,
        description: "Длина полосы",
      },
      {
        name: "widthMm",
        unit: "mm",
        sources: ["measurement", "profile", "ratio", "preset"],
        min: 15,
        max: 300,
        ratioMin: 0.05,
        ratioMax: 1,
        required: true,
        description: "Ширина полосы в сложенном виде",
      },
    ],
  },
  sleeve: {
    id: "sleeve",
    label: "Рукав",
    summary: "Рукав от проймы до манжеты: широкий у плеча, уже у запястья.",
    params: [
      {
        name: "bicepWidthMm",
        unit: "mm",
        sources: ["measurement", "profile", "ratio"],
        min: 40,
        max: 400,
        ratioMin: 0.1,
        ratioMax: 0.6,
        required: true,
        description: "Ширина рукава у плеча",
      },
      {
        name: "cuffWidthMm",
        unit: "mm",
        sources: ["measurement", "profile", "ratio"],
        min: 30,
        max: 300,
        ratioMin: 0.05,
        ratioMax: 0.5,
        required: true,
        description: "Ширина рукава у манжеты",
      },
      {
        name: "lengthMm",
        unit: "mm",
        sources: ["measurement", "ratio"],
        min: 100,
        max: 1200,
        ratioMin: 0.05,
        ratioMax: 2,
        required: true,
        description: "Длина рукава от плеча",
      },
    ],
  },
  collar: {
    id: "collar",
    label: "Воротник или стойка",
    summary: "Полоса вокруг горловины: воротник, стойка, отложной воротник.",
    params: [
      {
        name: "neckWidthMm",
        unit: "mm",
        sources: ["measurement", "profile", "ratio"],
        min: 60,
        max: 600,
        ratioMin: 0.1,
        ratioMax: 0.6,
        required: true,
        description: "Ширина горловины в сложенном виде",
      },
      {
        name: "heightMm",
        unit: "mm",
        sources: ["measurement", "profile", "ratio", "preset"],
        min: 10,
        max: 200,
        ratioMin: 0.02,
        ratioMax: 1,
        required: true,
        description: "Высота воротника или стойки",
      },
    ],
  },
  placket: {
    id: "placket",
    label: "Планка застёжки",
    summary: "Планка с пуговицами или молнией на полочке.",
    params: [
      {
        name: "lengthMm",
        unit: "mm",
        sources: ["measurement", "ratio"],
        min: 50,
        max: 2500,
        ratioMin: 0.05,
        ratioMax: 3,
        required: true,
        description: "Длина планки",
      },
      {
        name: "widthMm",
        unit: "mm",
        sources: ["measurement", "profile", "ratio", "preset"],
        min: 10,
        max: 200,
        ratioMin: 0.02,
        ratioMax: 1,
        required: true,
        description: "Ширина планки",
      },
    ],
  },
  pocket: {
    id: "pocket",
    label: "Карман",
    summary: "Карман: накладной или притачной — прямоугольник с запасом на подгибку.",
    params: [
      {
        name: "widthMm",
        unit: "mm",
        sources: ["measurement", "profile", "ratio", "preset"],
        min: 40,
        max: 600,
        ratioMin: 0.05,
        ratioMax: 2,
        required: true,
        description: "Ширина кармана",
      },
      {
        name: "heightMm",
        unit: "mm",
        sources: ["measurement", "profile", "ratio", "preset"],
        min: 40,
        max: 800,
        ratioMin: 0.05,
        ratioMax: 2,
        required: true,
        description: "Глубина кармана",
      },
    ],
  },
  "gore-panel": {
    id: "gore-panel",
    label: "Клин",
    summary: "Клин: трапеция от пояса книзу — основа клиньевой юбки.",
    params: [
      {
        name: "topWidthMm",
        unit: "mm",
        sources: ["measurement", "profile", "ratio"],
        min: 20,
        max: 800,
        ratioMin: 0.05,
        ratioMax: 3,
        required: true,
        description: "Ширина клина по талии",
      },
      {
        name: "bottomWidthMm",
        unit: "mm",
        sources: ["measurement", "profile", "ratio"],
        min: 20,
        max: 1200,
        ratioMin: 0.05,
        ratioMax: 4,
        required: true,
        description: "Ширина клина по подолу",
      },
      {
        name: "lengthMm",
        unit: "mm",
        sources: ["measurement", "ratio"],
        min: 100,
        max: 2500,
        ratioMin: 0.05,
        ratioMax: 3,
        required: true,
        description: "Длина клина",
      },
    ],
  },
  // ── Брюки ────────────────────────────────────────────────────────────────
  // Архетипы брюк нужны не для того, чтобы кроить штанину по частям, а чтобы
  // модель знала: у брюк есть свои детали, и собирать их из юбочных
  // архетипов нельзя. Геометрию этих деталей всегда даёт книжный рецепт
  // «Pivnick 1949, глава XX» (см. `packages/pattern/src/recipes/trousers-pivnick.ts`),
  // а параметры ниже — это мерки главы XX, по которым рецепт считает чертёж.
  "trousers-front": {
    id: "trousers-front",
    label: "Передняя половинка брюк",
    summary:
      "Передняя половинка мужских брюк: подъём, кривая сиденья, шаговый шов и стрелка по долевой (Pivnick 1949, гл. XX).",
    params: [
      {
        name: "frontLengthMm",
        unit: "mm",
        sources: ["measurement", "ratio"],
        min: 300,
        max: 2000,
        ratioMin: 0.2,
        ratioMax: 3,
        required: true,
        description: "Длина переда от талии до низа",
      },
      {
        name: "kneeLengthMm",
        unit: "mm",
        sources: ["measurement", "ratio"],
        min: 200,
        max: 1200,
        ratioMin: 0.2,
        ratioMax: 3,
        required: true,
        description: "Длина от талии до колена",
      },
      {
        name: "crotchDepthMm",
        unit: "mm",
        sources: ["measurement", "ratio"],
        min: 100,
        max: 600,
        ratioMin: 0.2,
        ratioMax: 3,
        required: true,
        description: "Глубина сидения",
      },
      {
        name: "bottomWidthMm",
        unit: "mm",
        sources: ["measurement", "ratio"],
        min: 100,
        max: 2000,
        ratioMin: 0.2,
        ratioMax: 3,
        required: true,
        description: "Ширина низа брюк в сложенном виде",
      },
    ],
  },
  "trousers-back": {
    id: "trousers-back",
    label: "Задняя половинка брюк",
    summary:
      "Задняя половинка мужских брюк: две вытачки по талии, кривая сиденья и выровненный шаговый шов (Pivnick 1949, гл. XX).",
    params: [
      {
        name: "backLengthMm",
        unit: "mm",
        sources: ["measurement", "ratio"],
        min: 300,
        max: 2000,
        ratioMin: 0.2,
        ratioMax: 3,
        required: true,
        description: "Длина центра спинки",
      },
      {
        name: "waistMm",
        unit: "mm",
        sources: ["measurement", "profile", "ratio"],
        min: 200,
        max: 2000,
        ratioMin: 0.2,
        ratioMax: 3,
        required: true,
        description: "Обхват талии, по которому считается линия талии спинки",
      },
    ],
  },
  "trousers-waistband": {
    id: "trousers-waistband",
    label: "Пояс брюк",
    summary:
      "Пояс мужских брюк: полоса вокруг талии, кроится вдоль нити основы; в книге пояса нет — это методика Швейки.",
    params: [
      {
        name: "waistMm",
        unit: "mm",
        sources: ["measurement", "profile", "ratio"],
        min: 200,
        max: 2000,
        ratioMin: 0.2,
        ratioMax: 3,
        required: true,
        description: "Обхват талии: по нему и по линии талии спинки считается длина пояса",
      },
      {
        name: "widthMm",
        unit: "mm",
        sources: ["measurement", "profile", "ratio", "preset"],
        min: 10,
        max: 300,
        ratioMin: 0.02,
        ratioMax: 1,
        required: true,
        description: "Ширина пояса в сложенном виде",
      },
    ],
  },
  "trousers-pocket": {
    id: "trousers-pocket",
    label: "Карман брюк",
    summary:
      "Карман брюк: полоса-отрезка у бокового шва переда; в книге карманов нет — это методика Швейки.",
    params: [
      {
        name: "widthMm",
        unit: "mm",
        sources: ["measurement", "profile", "ratio", "preset"],
        min: 40,
        max: 600,
        ratioMin: 0.05,
        ratioMax: 2,
        required: true,
        description: "Длина полосы-отрезки кармана",
      },
      {
        name: "heightMm",
        unit: "mm",
        sources: ["measurement", "profile", "ratio", "preset"],
        min: 10,
        max: 200,
        ratioMin: 0.02,
        ratioMax: 1,
        required: true,
        description: "Ширина полосы-отрезки кармана",
      },
    ],
  },
  "trousers-lining": {
    id: "trousers-lining",
    label: "Подкладка брюк",
    summary:
      "Подкладка переда или спинки брюк: от линии талии вниз, до уровня сидения; в книге подкладки нет — это методика Швейки.",
    params: [
      {
        name: "heightMm",
        unit: "mm",
        sources: ["measurement", "profile", "ratio"],
        min: 100,
        max: 600,
        ratioMin: 0.2,
        ratioMax: 2,
        required: true,
        description: "Высота подкладки: от талии до уровня сидения",
      },
    ],
  },
};

/**
 * Стандартные припуски на швы, миллиметры.
 *
 * Модель выбирает припуск из этого списка, а не пишет своё число: припуск —
 * часть кроя, и «свой» миллиметр из ответа модели сделал бы чертёж
 * непроверяемым.
 */
export const STANDARD_SEAM_ALLOWANCES = [0, 5, 10, 15, 20] as const;

/** Припуск на швы по умолчанию. */
export const DEFAULT_SEAM_ALLOWANCE_MM = 10;

/**
 * Профили свободы: именованные наборы прибавок.
 *
 * Значения — современная практика, а не книжные доли: книги XIX века строили
 * одежду на фигурах в корсете, и их пропорции без сканов переносить нельзя.
 * Модель выбирает профиль по имени, а миллиметры берутся отсюда.
 */
export const FIT_PROFILES: Record<
  string,
  { bustMm?: number; waistMm?: number; hipMm?: number; lengthMm?: number }
> = {
  fitted: { bustMm: 40, waistMm: 20, hipMm: 40, lengthMm: 0 },
  classic: { bustMm: 80, waistMm: 40, hipMm: 80, lengthMm: 0 },
  loose: { bustMm: 160, waistMm: 80, hipMm: 140, lengthMm: 0 },
  knit: { bustMm: 20, waistMm: 10, hipMm: 30, lengthMm: 0 },
};

/** Деталь схемы-основы. */
export type BlueprintPart = {
  /** Роль детали: «Полочка», «Рукав», «Пояс». */
  role: string;
  /** Архетип детали. */
  archetype: ArchetypeId;
  /** Правила параметров по умолчанию. */
  params: Record<string, BlueprintBinding>;
  /** Кроится по сгибу. */
  onFold?: boolean;
  /** Сколько раз кроить. */
  cutCount?: number;
  /**
   * Из какой ткани кроить деталь.
   *
   * Поле необязательное: деталь без пометки считается основной тканью.
   */
  material?: "main" | "lining" | "interfacing";
  /** Припуск на швы детали, миллиметры. */
  seamAllowanceMm?: number;
};

/**
 * Схема изделия: композиция архетипов.
 *
 * Схемы — это «скелеты» известных изделий. Собранная по замыслу человека
 * выкройка состоит из тех же архетипов, поэтому код кроит их одинаково.
 */
export type Blueprint = {
  id: string;
  /** Название для человека. */
  label: string;
  /** Что это за изделие. */
  summary: string;
  /** Детали изделия. */
  parts: readonly BlueprintPart[];
};

/** Схемы изделий. */
export const BLUEPRINTS: Record<string, Blueprint> = {
  "skirt-flare": {
    id: "skirt-flare",
    label: "Юбка с расклешем",
    summary: "Юбка-миди с расклешем, кроится по сгибу, с поясом.",
    parts: [
      {
        role: "Юбка (по сгибу)",
        archetype: "flare-panel",
        onFold: true,
        cutCount: 1,
        params: {
          topWidthMm: {
            kind: "ratio",
            of: "waist",
            value: 0.5,
            plusProfile: { profile: "classic", slot: "waist" },
          },
          lengthMm: { kind: "measurement", of: "waistToKnee" },
          flareMm: { kind: "ratio", of: "param:topWidthMm", value: 1.5 },
        },
      },
      {
        role: "Пояс",
        archetype: "band",
        params: {
          lengthMm: {
            kind: "measurement",
            of: "waist",
            plusProfile: { profile: "classic", slot: "waist" },
          },
          widthMm: { kind: "preset", name: "band-width-standard" },
        },
      },
    ],
  },
  "circle-skirt": {
    id: "circle-skirt",
    label: "Юбка-солнце",
    summary: "Круглая юбка: четыре сектора и пояс.",
    parts: [
      {
        role: "Юбка-солнце (сектор)",
        archetype: "circle-sector",
        onFold: true,
        cutCount: 2,
        params: {
          waistMm: {
            kind: "measurement",
            of: "waist",
            plusProfile: { profile: "classic", slot: "waist" },
          },
          lengthMm: { kind: "measurement", of: "waistToKnee" },
          sectors: { kind: "count", value: 4 },
        },
      },
      {
        role: "Пояс",
        archetype: "band",
        params: {
          lengthMm: {
            kind: "measurement",
            of: "waist",
            plusProfile: { profile: "classic", slot: "waist" },
          },
          widthMm: { kind: "preset", name: "band-width-standard" },
        },
      },
    ],
  },
  shirt: {
    id: "shirt",
    label: "Рубашка",
    summary: "Рубашка: полочка, спинка, два рукава, воротник и планка.",
    parts: [
      {
        role: "Полочка",
        archetype: "tapered-panel",
        params: {
          topWidthMm: {
            kind: "ratio",
            of: "bust",
            value: 0.5,
            plusProfile: { profile: "classic", slot: "bust" },
          },
          waistWidthMm: {
            kind: "ratio",
            of: "waist",
            value: 0.5,
            plusProfile: { profile: "classic", slot: "waist" },
          },
          lengthMm: { kind: "measurement", of: "backLength" },
        },
      },
      {
        role: "Спинка",
        archetype: "tapered-panel",
        params: {
          topWidthMm: {
            kind: "ratio",
            of: "bust",
            value: 0.5,
            plusProfile: { profile: "classic", slot: "bust" },
          },
          waistWidthMm: {
            kind: "ratio",
            of: "waist",
            value: 0.5,
            plusProfile: { profile: "classic", slot: "waist" },
          },
          lengthMm: { kind: "measurement", of: "backLength" },
        },
      },
      {
        role: "Рукав",
        archetype: "sleeve",
        cutCount: 2,
        params: {
          bicepWidthMm: { kind: "ratio", of: "armGirth", value: 0.32 },
          cuffWidthMm: { kind: "ratio", of: "armGirth", value: 0.25 },
          lengthMm: { kind: "measurement", of: "underarmLength" },
        },
      },
      {
        role: "Воротник",
        archetype: "collar",
        params: {
          neckWidthMm: { kind: "ratio", of: "neckGirth", value: 0.25 },
          heightMm: { kind: "preset", name: "collar-height-standard" },
        },
      },
      {
        role: "Планка",
        archetype: "placket",
        params: {
          lengthMm: { kind: "measurement", of: "backLength" },
          widthMm: { kind: "preset", name: "placket-width-standard" },
        },
      },
    ],
  },
  apron: {
    id: "apron",
    label: "Фартук",
    summary: "Фартук: полотнище с расклешем, пояс и накладной карман.",
    parts: [
      {
        role: "Полотнище фартука",
        archetype: "flare-panel",
        cutCount: 1,
        params: {
          topWidthMm: { kind: "ratio", of: "hip", value: 0.9 },
          lengthMm: { kind: "ratio", of: "waistToKnee", value: 0.75 },
          flareMm: { kind: "ratio", of: "hip", value: 0.3 },
        },
      },
      {
        role: "Пояс",
        archetype: "band",
        params: {
          lengthMm: { kind: "measurement", of: "waist" },
          widthMm: { kind: "preset", name: "band-width-standard" },
        },
      },
      {
        role: "Карман",
        archetype: "pocket",
        params: {
          widthMm: { kind: "preset", name: "pocket-depth-standard" },
          heightMm: { kind: "ratio", of: "waistToKnee", value: 0.2 },
        },
      },
    ],
  },
  trousers: {
    id: "trousers",
    label: "Брюки классические (мужские)",
    summary:
      "Мужские классические брюки по Pivnick 1949, глава XX: передняя и задняя половинки, " +
      "пояс, карман и подкладка. Чертёж половинок — из книги; пояс, карман и подкладка — " +
      "методика Швейки.",
    parts: [
      {
        role: "Передняя половинка брюк",
        archetype: "trousers-front",
        cutCount: 2,
        params: {
          frontLengthMm: { kind: "measurement", of: "trouserFrontLength" },
          kneeLengthMm: { kind: "measurement", of: "trouserKneeLength" },
          crotchDepthMm: { kind: "measurement", of: "trouserCrotchDepth" },
          bottomWidthMm: { kind: "measurement", of: "trouserBottomWidth" },
        },
      },
      {
        role: "Задняя половинка брюк",
        archetype: "trousers-back",
        cutCount: 2,
        params: {
          backLengthMm: { kind: "measurement", of: "trouserBackLength" },
          waistMm: { kind: "measurement", of: "waist" },
        },
      },
      {
        role: "Пояс брюк",
        archetype: "trousers-waistband",
        cutCount: 1,
        seamAllowanceMm: PIECE_ALLOWANCE_MM.trousersWaistband,
        params: {
          waistMm: { kind: "measurement", of: "waist" },
          widthMm: { kind: "preset", name: "trousers-band-width" },
        },
      },
      {
        role: "Карман брюк",
        archetype: "trousers-pocket",
        cutCount: 2,
        seamAllowanceMm: PIECE_ALLOWANCE_MM.trousersPocket,
        params: {
          widthMm: { kind: "preset", name: "trousers-pocket-welt-width" },
          heightMm: { kind: "preset", name: "trousers-pocket-welt-height" },
        },
      },
      {
        role: "Подкладка брюк",
        archetype: "trousers-lining",
        cutCount: 2,
        material: "lining",
        params: {
          heightMm: { kind: "measurement", of: "trouserCrotchDepth" },
        },
      },
    ],
  },
  "pencil-skirt": {
    id: "pencil-skirt",
    label: "Юбка-карандаш",
    summary: "Юбка-карандаш: сужающиеся полочка и спинка с вытачками по талии, пояс.",
    parts: [
      {
        role: "Полочка",
        archetype: "tapered-panel",
        params: {
          topWidthMm: {
            kind: "ratio",
            of: "hip",
            value: 0.5,
            plusProfile: { profile: "classic", slot: "hip" },
          },
          waistWidthMm: {
            kind: "ratio",
            of: "waist",
            value: 0.5,
            plusProfile: { profile: "classic", slot: "waist" },
          },
          lengthMm: { kind: "measurement", of: "waistToKnee" },
        },
        onFold: true,
        cutCount: 1,
      },
      {
        role: "Спинка",
        archetype: "tapered-panel",
        params: {
          topWidthMm: {
            kind: "ratio",
            of: "hip",
            value: 0.5,
            plusProfile: { profile: "classic", slot: "hip" },
          },
          waistWidthMm: {
            kind: "ratio",
            of: "waist",
            value: 0.5,
            plusProfile: { profile: "classic", slot: "waist" },
          },
          lengthMm: { kind: "measurement", of: "waistToKnee" },
        },
        onFold: true,
        cutCount: 1,
      },
      {
        role: "Пояс",
        archetype: "band",
        params: {
          lengthMm: {
            kind: "measurement",
            of: "waist",
            plusProfile: { profile: "classic", slot: "waist" },
          },
          widthMm: { kind: "preset", name: "band-width-standard" },
        },
      },
    ],
  },
  "a-line-dress": {
    id: "a-line-dress",
    label: "Платье А-силуэта",
    summary: "Платье А-силуэта: расклёшенные полочка и спинка, рукава, стойка воротника, застёжка.",
    parts: [
      {
        role: "Полочка",
        archetype: "flare-panel",
        params: {
          topWidthMm: {
            kind: "ratio",
            of: "bust",
            value: 0.5,
            plusProfile: { profile: "classic", slot: "bust" },
          },
          lengthMm: { kind: "measurement", of: "backLength" },
          flareMm: { kind: "ratio", of: "param:topWidthMm", value: 1.5 },
        },
      },
      {
        role: "Спинка",
        archetype: "flare-panel",
        params: {
          topWidthMm: {
            kind: "ratio",
            of: "bust",
            value: 0.5,
            plusProfile: { profile: "classic", slot: "bust" },
          },
          lengthMm: { kind: "measurement", of: "backLength" },
          flareMm: { kind: "ratio", of: "param:topWidthMm", value: 1.5 },
        },
      },
      {
        role: "Рукав",
        archetype: "sleeve",
        cutCount: 2,
        params: {
          bicepWidthMm: { kind: "ratio", of: "armGirth", value: 0.32 },
          cuffWidthMm: { kind: "ratio", of: "armGirth", value: 0.25 },
          lengthMm: { kind: "measurement", of: "underarmLength" },
        },
      },
      {
        role: "Стойка воротника",
        archetype: "collar",
        params: {
          neckWidthMm: { kind: "ratio", of: "neckGirth", value: 0.25 },
          heightMm: { kind: "preset", name: "collar-height-standard" },
        },
      },
      {
        role: "Планка застёжки",
        archetype: "placket",
        params: {
          lengthMm: { kind: "measurement", of: "backLength" },
          widthMm: { kind: "preset", name: "placket-width-standard" },
        },
      },
    ],
  },
  "shirt-dress": {
    id: "shirt-dress",
    label: "Платье-рубашка",
    summary:
      "Платье-рубашка: прямые полочка и спинка, рукава с манжетами, воротник, застёжка на планке.",
    parts: [
      {
        role: "Полочка",
        archetype: "tapered-panel",
        params: {
          topWidthMm: {
            kind: "ratio",
            of: "bust",
            value: 0.5,
            plusProfile: { profile: "classic", slot: "bust" },
          },
          waistWidthMm: {
            kind: "ratio",
            of: "waist",
            value: 0.5,
            plusProfile: { profile: "classic", slot: "waist" },
          },
          lengthMm: { kind: "measurement", of: "backLength" },
        },
      },
      {
        role: "Спинка",
        archetype: "tapered-panel",
        params: {
          topWidthMm: {
            kind: "ratio",
            of: "bust",
            value: 0.5,
            plusProfile: { profile: "classic", slot: "bust" },
          },
          waistWidthMm: {
            kind: "ratio",
            of: "waist",
            value: 0.5,
            plusProfile: { profile: "classic", slot: "waist" },
          },
          lengthMm: { kind: "measurement", of: "backLength" },
        },
      },
      {
        role: "Рукав",
        archetype: "sleeve",
        cutCount: 2,
        params: {
          bicepWidthMm: { kind: "ratio", of: "armGirth", value: 0.32 },
          cuffWidthMm: { kind: "ratio", of: "armGirth", value: 0.25 },
          lengthMm: { kind: "measurement", of: "underarmLength" },
        },
      },
      {
        role: "Воротник",
        archetype: "collar",
        params: {
          neckWidthMm: { kind: "ratio", of: "neckGirth", value: 0.25 },
          heightMm: { kind: "preset", name: "collar-height-standard" },
        },
      },
      {
        role: "Планка застёжки",
        archetype: "placket",
        params: {
          lengthMm: { kind: "measurement", of: "backLength" },
          widthMm: { kind: "preset", name: "placket-width-standard" },
        },
      },
    ],
  },
};
