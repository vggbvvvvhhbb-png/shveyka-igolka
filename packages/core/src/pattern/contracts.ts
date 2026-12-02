import { z } from "zod";
import type { GarmentType } from "../calculator/cutting";
import type { ProjectStep } from "../schemas/knowledge";
import type { HandleProvider } from "./handles";

/**
 * Шаг пошива переиспользуется из каталога проектов: формат один и тот же, чтобы
 * шаги рецепта и шаги проекта читались одним кодом.
 */
export type { ProjectStep };

/**
 * Шаг пошива рецепта.
 *
 * Это шаг проекта из каталога плюс ссылка на детали выкройки: без неё шаг
 * «Стачайте шаговые швы» не знает, какие именно лекала соединяются, и
 * человек видит общий текст вместо инструкции по своей выкройке.
 *
 * Висячая ссылка (детали, которой нет в комплекте) — ошибка данных, а не
 * пустой текст: её показывают, а не прячут.
 */
export type SewingStep = ProjectStep & {
  /** Детали, которые шаг соединяет: идентификаторы деталей выкройки. */
  pieceRefs?: readonly string[];
};

/**
 * Контракты данных студии выкроек.
 *
 * Здесь описано, что значит «выкройка» для всей системы: контур в
 * миллиметрах, припуски, долевая, надсечки, вытачки. Геометрию считает код,
 * модель выбирает рецепт и его параметры — поэтому словарь закрытый и
 * проверяется схемой, а не доверием к тексту модели.
 */

// ============================================================================
// ТОЧКА И СЕГМЕНТ
// ============================================================================

/** Точка на плоскости выкройки, миллиметры. */
export type Point = { x: number; y: number };

/**
 * Отрезок контура.
 *
 * Три вида: прямая, дуга и кубическая кривая Безье. У дуги угол идёт от `from`
 * к `to`; знак разности (`to − from`) задаёт направление: положительный —
 * против часовой стрелки, отрицательный — по часовой. Полный круг задаётся
 * как `to = from ± 2π`.
 *
 * Направление важно для припусков: у выпуклого края детали (низ юбки) центр
 * дуги лежит внутри детали, и припуск увеличивает радиус; у вогнутого края
 * (линия талии круглой юбки) — наоборот, радиус уменьшается.
 *
 * `name` — имя ребра («талия», «бок», «низ»). По нему привязываются надсечки
 * и припуски по отдельным рёбрам.
 */
export type Segment =
  | { kind: "line"; a: Point; b: Point; name?: string }
  | { kind: "bezier"; a: Point; c1: Point; c2: Point; b: Point; name?: string }
  | { kind: "arc"; center: Point; r: number; from: number; to: number; name?: string };

// ============================================================================
// МЕРКИ
// ============================================================================

/** Откуда взялись мерки: вручную, из бота, с фото или посчитаны из других. */
export const MeasurementSourceSchema = z.enum(["manual", "bot", "photo", "derived"]);

/** Пометки к меркам: оценка, правка пользователя, подозрение на ошибку. */
export const MeasurementFlagSchema = z.enum(["estimated", "user_corrected", "anomaly"]);

/**
 * Набор мерок.
 *
 * `values` — плоская карта «ключ → число» в единицах `units`. Ключи берутся из
 * `MEASUREMENT_KEYS`, но словарь не закрыт: рецепт может попросить мерку,
 * которую ядро ещё не знает.
 */
export const MeasurementSetSchema = z.object({
  id: z.string().uuid(),
  units: z.enum(["mm", "cm", "inch"]),
  values: z.record(z.string(), z.number()),
  source: MeasurementSourceSchema,
  flags: z.array(MeasurementFlagSchema),
  createdAt: z.date(),
});

export type MeasurementSet = z.infer<typeof MeasurementSetSchema>;

// ============================================================================
// КАТАЛОГ ИЗДЕЛИЙ
// ============================================================================

/**
 * Словарь изделий.
 *
 * Новые изделия добавляются только сюда и только вместе с рецептом в
 * `packages/pattern`: изделие без построения — это обещание, которое продукт
 * не сможет выполнить.
 */
export const GARMENT_CATALOG = [
  {
    id: "circle-skirt",
    label: "Юбка-солнце",
    stage: 1,
    status: "ready",
    difficulty: "простое",
    source: { book: "Pivnick 1949", chapter: "IX", page: 101 },
  },
  {
    id: "half-circle-skirt",
    label: "Юбка-полусолнце",
    stage: 1,
    status: "ready",
    difficulty: "простое",
    source: { book: "Pivnick 1949", chapter: "IX", page: 102 },
  },
  {
    id: "quarter-circle-skirt",
    label: "Юбка-четверть солнца",
    stage: 1,
    status: "ready",
    difficulty: "простое",
    source: { book: "Pivnick 1949", chapter: "IX", page: 103 },
  },
  {
    id: "gored-skirt",
    label: "Юбка клиньевая (4–12 клиньев)",
    stage: 4,
    // Клинья строятся прямо от мерок: обхват талии делится на число клиньев,
    // а размах низа — это бёдра плюс 6 дюймов (Pivnick 1949, стр. 32).
    // Число клиньев задаёт силуэт: gored-4, gored-6, gored-12.
    status: "ready",
    difficulty: "среднее",
    source: { book: "Pivnick 1949", chapter: "IX", page: 88 },
  },
  {
    id: "drawers-child",
    label: "Панталоны детские",
    stage: 3,
    status: "ready",
    difficulty: "простое",
    source: { book: "Blair 1897", chapter: "Child's Drawers", page: 15 },
  },
  {
    id: "drawers-adult",
    label: "Панталоны взрослые",
    stage: 3,
    status: "ready",
    difficulty: "простое",
    source: { book: "Blair 1897", chapter: "Drawers", page: 31 },
  },
  {
    id: "slip",
    label: "Комбинация (слип)",
    stage: 4,
    // Кроится прямо на ткани, без лекал: четыре мерки — грудь, бёдра,
    // подмышечная и длина (ICS 1926, стр. 3–4).
    status: "ready",
    difficulty: "среднее",
    source: { book: "ICS 1926", chapter: "Two-Piece Slip", page: 3 },
  },
  {
    id: "bodice-sloper",
    label: "Основа лифа (sloper)",
    stage: 4,
    // Основа построена по главам II–III: перед и спина по меркам фигуры,
    // со встроенной проверкой сходимости (Pivnick 1949, печатная стр. 23).
    status: "ready",
    difficulty: "сложное",
    source: { book: "Pivnick 1949", chapter: "II–III", page: 15 },
  },
  {
    id: "waist",
    label: "Лиф (корсетка)",
    stage: 4,
    status: "ready",
    difficulty: "среднее",
    source: { book: "Blair 1897", chapter: "Plain Waist", page: 57 },
  },
  {
    id: "jacket",
    label: "Жакет",
    stage: 4,
    status: "ready",
    difficulty: "среднее",
    source: { book: "Blair 1897", chapter: "Jacket", page: 78 },
  },
  {
    id: "nightgown",
    label: "Ночная рубашка",
    stage: 4,
    status: "ready",
    difficulty: "простое",
    source: { book: "Blair 1897", chapter: "Night Gown", page: 37 },
  },
  {
    id: "trousers",
    label: "Брюки классические (мужские)",
    stage: 5,
    // Перед и спинка построены по главе XX Пивник; пояс, гульфик, карман и
    // подкладка в книжном корпусе отсутствуют и построены по классической
    // технологии (Pivnick 1949, печатные стр. 261–268).
    status: "ready",
    difficulty: "сложное",
    source: { book: "Pivnick 1949", chapter: "XX", page: 261 },
  },
] as const;

export type GarmentId = (typeof GARMENT_CATALOG)[number]["id"];

/**
 * Тип изделия для калькулятора раскроя.
 *
 * Калькулятор считает расход ткани по типу изделия («юбка», «брюки»), а студия
 * работает с конкретными изделиями. Связь одна и явная, чтобы раскладка и
 * калькулятор считали одно и то же.
 */
export const GARMENT_CUTTING_TYPE: Record<GarmentId, GarmentType> = {
  "circle-skirt": "skirt",
  "half-circle-skirt": "skirt",
  "quarter-circle-skirt": "skirt",
  "gored-skirt": "skirt",
  "drawers-child": "pants",
  "drawers-adult": "pants",
  slip: "dress",
  "bodice-sloper": "dress",
  waist: "shirt",
  jacket: "jacket",
  nightgown: "dress",
  trousers: "pants",
};

/** Изделия, для которых в ядре есть построение. */
export const READY_GARMENTS = GARMENT_CATALOG.filter((g) => g.status === "ready").map(
  (g) => g.id
) as GarmentId[];

/** Схема ключа изделия: только то, что действительно можно построить. */
export const GarmentIdSchema = z.enum(READY_GARMENTS as [GarmentId, ...GarmentId[]]);

/**
 * Ключ изделия в спецификации.
 *
 * Кроме изделий каталога здесь есть `custom` — изделие, которое человек
 * описал словами. Рецепта у него нет: его строит программа, собранная из
 * архетипов по замыслу (см. `pattern/program.ts`).
 */
export const SpecGarmentSchema = z.union([GarmentIdSchema, z.literal("custom")]);

/**
 * Тип изделия для калькулятора раскроя по ключу спецификации.
 *
 * У изделия «по замыслу» (`custom`) своего типа в каталоге нет: расход ткани
 * для него считается приблизительно — как для платья. Точная оценка
 * появится, когда у программы появятся свои правила раскроя.
 */
export function cuttingTypeFor(garment: string): GarmentType {
  return GARMENT_CUTTING_TYPE[garment as GarmentId] ?? "dress";
}

// ============================================================================
// ДИЗАЙН-СПЕЦИФИКАЦИЯ
// ============================================================================

/** Силуэт: как деталь расходится от талии или бёдер. */
export const SilhouetteSchema = z.enum([
  "straight",
  "aline",
  "circle",
  "half-circle",
  "quarter-circle",
  "gored-4",
  "gored-6",
  "gored-12",
  "princess",
]);

/**
 * Обработка талии.
 *
 * `none` — «без пояса»: талия не обрабатывается отдельной деталью (например,
 * круглая юбка под резинкой или с подгибкой). Вариант нужен и в студии, и в
 * спецификации: без него нельзя описать изделие, у которого пояса нет.
 */
export const WaistFinishSchema = z.enum(["band", "elastic", "yoke", "drawstring", "none"]);

/** Расположение вытачек. */
export const DartPlacementSchema = z.enum(["waist", "side", "shoulder", "none", "gathered"]);

/** Рукав. */
export const SleeveSchema = z.enum([
  "none",
  "set-in-1",
  "set-in-2",
  "raglan",
  "kimono",
  "cap",
  "puff",
]);

/** Воротник. */
export const CollarSchema = z.enum(["none", "flat", "peter-pan", "band", "shirt", "shawl"]);

/** Застёжка. */
export const ClosureSchema = z.enum([
  "none",
  "side-placket",
  "center-front",
  "back-zip",
  "buttons",
]);

/** Профиль свободы: сколько ткани добавляем к меркам тела. */
export const EaseProfileSchema = z.enum(["fitted", "classic", "loose", "knit"]);

/**
 * Складка и стрелка.
 *
 * Это единственные параметры изделия, которые человек называет словами, а
 * мерками не измеряются: «брюки под стрелки» — значит на ноге заутюжена
 * складка, а на талии есть запас ткани под неё.
 *
 * Запас по книге — полтора дюйма (Pivnick 1949, гл. XX, рис. 11: «extending
 * the waistline through point N»), поэтому верхняя граница ограничена:
 * больше полутора дюймов на талии уже не складка, а сборка.
 */
export const CreaseSpecSchema = z.object({
  /** Заутюженная стрелка на ноге: по долевой передней половинки. */
  on: z.boolean(),
  /** Запас ткани под складку на талии, миллиметры. 0 — без складки. */
  pleatMm: z.number().min(0).max(60),
});

export type CreaseSpec = z.infer<typeof CreaseSpecSchema>;

/** Свойства ткани, влияющие на построение. */
export const FabricSpecSchema = z.object({
  stretch: z.enum(["none", "low", "medium", "high"]),
  shrinkagePercent: z.number().min(0).max(10),
  widthMm: z.number().positive(),
});

/**
 * Дизайн-спецификация: закрытый словарь параметров изделия.
 *
 * Всё, чего здесь нет, отклоняется с понятным объяснением. Свободный текст
 * вместо спецификации означал бы, что модель сама придумывает числа в
 * миллиметрах, а этого делать нельзя.
 */
export const DesignSpecSchema = z.object({
  garment: SpecGarmentSchema,
  /** Название изделия по замыслу — для `garment: "custom"`. */
  customLabel: z.string().max(80).optional(),
  silhouette: SilhouetteSchema,
  waistFinish: WaistFinishSchema,
  dartPlacement: DartPlacementSchema,
  sleeve: SleeveSchema,
  collar: CollarSchema,
  closure: ClosureSchema,
  /** Длина изделия от талии (или от плеча — по рецепту), миллиметры. */
  lengthMm: z.number().positive(),
  /** Расширение книлеза: от какой линии и на сколько миллиметров. */
  flare: z
    .object({
      from: z.enum(["waist", "hip"]),
      mm: z.number(),
    })
    .optional(),
  /** Припуск на швы; если не задан, берётся дефолт рецепта. */
  seamAllowanceMm: z.number().min(5).max(40).optional(),
  easeProfile: EaseProfileSchema,
  /** Складка и стрелка — если изделие их знает (брюки). */
  crease: CreaseSpecSchema.optional(),
  fabric: FabricSpecSchema.optional(),
});

export type DesignSpec = z.infer<typeof DesignSpecSchema>;

/** Правка спецификации: агент-«Контролёр» предлагает изменить параметры. */
export type DesignSpecPatch = Partial<DesignSpec>;

// ============================================================================
// ДЕТАЛЬ ВЫКРОЙКИ
// ============================================================================

/** Припуски детали: общий и, при необходимости, по отдельным рёбрам. */
export type SeamAllowance = {
  mm: number;
  perEdge?: Record<string, number>;
};

/**
 * Долевая: стрелка от точки к точке.
 *
 * Долевая — не украшение: по ней кроят, и «косая» вместо «долевой» означает
 * растянутое изделие.
 */
export type Grain = { from: Point; to: Point };

/**
 * Ребро, относительно которого проверяется долевая.
 *
 * Тело изделия (юбка, брюки, лиф) кроится поперёк нити основы: долевая идёт
 * перпендикулярно талии, и это проверяется. Детали, у которых эталон другой
 * (пояс вдоль нити, тесьма, карман), называют своё ребро здесь — иначе
 * правило ругало бы правильные детали.
 *
 * Если поле не задано, проверка ищет ребро «талия». Если и его нет, деталь
 * не с чем сравнить, и человек получает предупреждение: молча пропускать
 * проверку нельзя.
 */
export type GrainReference = {
  /** Имя ребра-эталона — как в контуре детали. */
  edge: string;
  /** Долевая должна идти перпендикулярно ребру (тело изделия). */
  perpendicular: boolean;
};

/** Надсечка: метка на ребре, по которой детали сшиваются. */
export type Notch = {
  /** Имя ребра — как в контуре (см. `segmentLabel`). */
  edge: string;
  /** Положение надсечки на ребре: доля 0..1 от начала ребра. */
  t: number;
  /** Имя пары: надсечки с одинаковым `pair` сшиваются друг с другом. */
  pair: string;
};

/** Вытачка: вершина и две ноги. */
export type Dart = {
  apex: Point;
  legs: [Point, Point];
  widthMm: number;
  /**
   * Вытачка собирается, а не заутюживается.
   *
   * У такой вытачки ноги по книге разной длины: разницу съедает сборка, а не
   * подшивание. Пример — комбинация ICS (1926, стр. 5): передняя вытачка
   * наклонена на дюйм, чтобы комбинация «сидела», и собрана двумя рядами
   * ниток. Проверка равных ног к таким вытачкам не применяется.
   */
  gathered?: boolean;
  /**
   * Ноги вытачки намеренно разной длины.
   *
   * Так вычерчена вытачка на талии спинки по Пивник (печатная стр. 22): одна
   * нога идёт вертикально, другая наклонно, и уравнивать их нельзя —
   * контролёр равенства ног такой вытачке не предъявляет.
   */
  asymmetric?: boolean;
};

/**
 * Плиссировка: складки на детали.
 *
 * Нужна контролёру, чтобы проверить метраж: по Pivnick (стр. 96) на складку
 * шириной `widthMm` идёт троекратная длина ткани, поэтому
 * `3 × ширина × количество` — это метраж, который пойдёт в изделие.
 */
export type Pleats = {
  /** Ребро, на котором собраны складки. */
  edge: string;
  /** Сколько складок. */
  count: number;
  /** Ширина одной складки, миллиметры. */
  widthMm: number;
};

/**
 * Материал детали.
 *
 * Лекала одного изделия часто идут из разных тканей: основная, подкладка,
 * прокладка. Без этого поля человек не может понять, что резать из чего, а
 * раскладка не может положить подкладку на свой, более узкий рулон.
 *
 * Значение по умолчанию — «main»: старые записи остаются валидными, а
 * деталь без пометки считается основной тканью.
 */
export const MaterialSchema = z.enum(["main", "lining", "interfacing"]);

export type Material = z.infer<typeof MaterialSchema>;

/** Деталь выкройки — главный артефакт системы. */
export interface PatternPiece {
  id: string;
  /** Название для человека: «Перед», «Спинка», «Рукав». */
  name: string;
  /** Замкнутый контур детали, миллиметры. */
  outline: Segment[];
  seamAllowance: SeamAllowance;
  grain: Grain;
  /**
   * Из какой ткани кроить деталь.
   *
   * Не задано — считаем основной тканью: разделять лекала по материалам
   * можно не для всех изделий, и пустое поле не должно ломать старые записи.
   */
  material?: Material;
  /** Как называть материал в подписи: «из подкладки». */
  materialLabel?: string;
  /**
   * Ребро, относительно которого проверяется долевая.
   *
   * Не задано — проверка сама ищет ребро «талия». Задано — берётся это ребро
   * (так пояс и тесьма объявляют, что их кроят вдоль нити, а не поперёк).
   */
  grainReference?: GrainReference;
  notches: Notch[];
  darts: Dart[];
  /** Плиссировка: складки и их ширина — для проверки метража. */
  pleats?: Pleats;
  /** Линия сгиба: «резать по сгибу». */
  foldLine?: { from: Point; to: Point };
  /**
   * Линии разреза кругового клёша.
   *
   * После клёша деталь состоит из секций, которые при пошиве раздвигаются.
   * Сами линии разреза остаются на детали как складки, поэтому их нужно
   * хранить: без них нельзя ни показать швею, где раздвигать, ни собрать
   * деталь обратно.
   */
  slashLines?: Array<{ from: Point; to: Point }>;
  /**
   * Рёбра, которые сшиваются с другой деталью.
   *
   * По этим рёбрам контролёр требует надсечки и сравнивает длины: если ребро
   * не сшивается ни с чем (линия талии, низ), надсечки на нём не нужны.
   */
  seamEdges?: string[];
  /** Сколько деталей вырезать: «резать 2». */
  cutCount: number;
  /** Деталь кроится по сгибу ткани. */
  onFold: boolean;
  pieceNumber: number;
  /** Откуда взят рецепт: книга, глава, страница. */
  recipeRef: { book: string; chapter: string; page: number } | null;
}

/** Комплект деталей одной выкройки. */
export interface PatternSet {
  id: string;
  spec: DesignSpec;
  measurementSetId: string;
  pieces: PatternPiece[];
  version: number;
  qc: QcReport;
}

// ============================================================================
// КОНТРОЛЬ КАЧЕСТВА
// ============================================================================

/** Замечание контролёра. */
export interface QcIssue {
  level: "error" | "warn" | "info";
  /** Код правила: SEAM_MISMATCH, OPEN_CONTOUR, HEM_MIN… */
  code: string;
  /** Объяснение для человека: «Шов спинки 612 мм ≠ шов полочки 604 мм». */
  human: string;
  /** Детали, которые нужно подсветить на канвасе. */
  pieces: string[];
  /** Предлагаемая правка — только параметрами, геометрию руками не трогаем. */
  fix?: { description: string; patch: DesignSpecPatch };
  /** Откуда правило: книга и страница. */
  source?: { book: string; page: number };
}

/** Отчёт контролёра. */
export interface QcReport {
  issues: QcIssue[];
  passed: boolean;
}

// ============================================================================
// ТРАССА АГЕНТОВ
// ============================================================================

/** Что изменилось между версиями выкройки. */
export type PathDiff = {
  fromVersion: number;
  toVersion: number;
  changedPieces: string[];
  summary: string;
};

/**
 * Событие трассы.
 *
 * Пользователь видит не сырой chain-of-thought, а понятные шаги:
 * план → вызов инструмента → артефакт → замечание контролёра → готово.
 */
export type Trace =
  | { t: "plan"; agent: string; steps: string[] }
  | { t: "tool"; agent: string; name: string; args: unknown }
  | { t: "artifact"; patternId: string; version: number; diff: PathDiff }
  | {
      t: "qc";
      level: "error" | "warn" | "info";
      code: string;
      human: string;
      /**
       * Детали, к которым относится замечание.
       *
       * По ним клик по событию в чате подсвечивает нужные детали на канвасе.
       */
      pieces: string[];
      /** Что предложил агент-«Контролёр» изменить: только параметры. */
      fix?: DesignSpecPatch;
      /** Пояснение контролёра для человека: зачем и что делать. */
      explanation?: string;
    }
  | {
      t: "done";
      pdfUrl: string;
      pages: number;
      /**
       * Итоговая спецификация.
       *
       * Если контролёр что-то поправил, спецификация отличается от исходной:
       * по ней клиент перестраивает чертёж и показывает уже исправленную
       * выкройку, а не ту, что была до правки.
       */
      spec?: DesignSpec;
    }
  | { t: "error"; message: string }
  | {
      t: "notice";
      agent: string;
      /** Что человек должен знать: например, что объяснил не контролёр, а код. */
      message: string;
    };

// ============================================================================
// РЕЦЕПТ
// ============================================================================

/**
 * Современные прибавки поверх книжной геометрии.
 *
 * Книги XIX века строили одежду на фигурах в корсете и тканях без эластана.
 * Их пропорции живут, но свободу в них задаём мы сами — по профилю.
 */
export type EaseTable = {
  bustMm?: number;
  waistMm?: number;
  hipMm?: number;
  lengthMm?: number;
};

/** Настройки рецепта: прибавки, припуски, имя пользователя для подписи. */
export type RecipeOptions = {
  modernEase: EaseTable;
  seamAllowanceMm: number;
  /** Имя на подписи деталей: «Деталь 1 — Юбка-солнце». */
  label?: string;
};

/**
 * Размерные ограничения рецепта.
 *
 * У некоторых книжных кроёв есть честный предел: комбинация ICS (1926)
 * рассчитана на бёдра не больше 44 дюймов, и на более крупной фигуре она
 * просто не сядет. Ограничение — часть рецепта, а не замечание на стороне.
 */
export type SizeLimits = {
  /** Нижняя граница по мерке, миллиметры. */
  min?: Record<string, number>;
  /** Верхняя граница по мерке, миллиметры. */
  max?: Record<string, number>;
  /** Пояснение для человека: почему мерка вне диапазона. */
  human?: string;
};

/**
 * Рецепт построения.
 *
 * `build` — чистая функция: одни и те же мерки и спецификация всегда дают
 * одну и ту же выкройку. Именно поэтому «прибавь 2 см к бёдрам» — это
 * пересчёт, а не перерисовывание.
 */
export interface Recipe {
  id: string;
  garment: GarmentId;
  /**
   * Версия рецепта — semver-константа в метаданных.
   *
   * Записывается в `patterns.recipe_version`, поэтому по любой сохранённой
   * выкройке видно, каким кодом она построена: после правки рецепта старая
   * выкройка не «поехала», а осталась такой, какой была сделана.
   */
  version?: string;
  /** Мерки, без которых построение невозможно. */
  requiredMeasurements: string[];
  /** Поля спецификации, которые рецепт использует. */
  requiredSpec: (keyof DesignSpec)[];
  build(
    measurements: Record<string, number>,
    spec: DesignSpec,
    options: RecipeOptions
  ): PatternPiece[];
  /**
   * Современные прибавки для этого изделия.
   *
   * Книги строили одежду на фигурах в корсете; свободу в них задаём мы сами.
   */
  ease?(spec: DesignSpec): EaseTable;
  /** Допустимый диапазон мерок: за его пределами крой не сядет. */
  sizeLimits?: SizeLimits;
  /** Откуда взят алгоритм. */
  source?: { book: string; chapter: string; page: number };
  /**
   * Шаги пошива: порядок сборки и книжные приёмы.
   *
   * Формат — тот же `ProjectStep`, что и у проектов каталога, поэтому шаги
   * рецепта и шаги проекта читаются одним кодом. Инструкция печатается
   * отдельными страницами в PDF с выкройкой.
   */
  steps?: SewingStep[];
  /**
   * «Ручки» — точки выкройки, за которые можно тянуть мышью.
   *
   * Рецепт объявляет их декларативно: движок сам переводит движение в
   * изменение параметра и пересобирает выкройку целиком. Геометрия руками
   * не правится никогда — ручка меняет параметр, а не путь.
   */
  handles?: HandleProvider;
}
