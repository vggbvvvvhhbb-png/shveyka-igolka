import { z } from "zod";
import {
  DesignSpecSchema,
  EaseProfileSchema,
  type CreaseSpec,
  type DesignSpec,
  type GarmentId,
  type PatternPiece,
  type QcReport,
  type RecipeOptions,
  type SewingStep,
} from "@shveyka/core/pattern/contracts";
import { FIT_PROFILES } from "@shveyka/core/pattern/archetypes";
import {
  compilePlan,
  planFromBlueprint,
  type CompileIssue,
  type DraftingPlan,
  type DraftingProgram,
  type ProvenanceSource,
} from "@shveyka/core/pattern/program";
import { withDerivedTrouserMeasures } from "@shveyka/core/pattern/trousers";
import { ownBaseProvenance, type Provenance } from "@shveyka/core/pattern/provenance";
import { DEFAULT_SEAM_ALLOWANCE_MM } from "@shveyka/core/registry/norms";
import { MissingMeasurementsError, runProgram, runQc } from "@shveyka/pattern";
import {
  missingTrouserMeasurements,
  TROUSERS_ALLOWANCE,
  trousersPivnickRecipe,
} from "@shveyka/pattern/recipes/trousers-pivnick";

/**
 * Сборка выкройки по плану: план + мерки → детали и проверка контролёра.
 *
 * Это место, где «красная нить» (замысел человека) и перестроение (те же
 * мерки, другие числа) сходятся в одном коде. Правило простое: **модель
 * здесь не участвует**. План — это правила и мерки; дальше считает код.
 * Поэтому один и тот же план с новыми мерками даёт новый чертёж, и перестроить
 * выкройку можно без повторного обращения к модели.
 *
 * ## Два пути сборки
 *
 * - **Брюки** строятся книжным рецептом (`Pivnick 1949`, гл. XX): настоящие
 *   передняя и задняя половинки, пояс, гульфик, карман и подкладка. Собирать
 *   брюки из юбочных архетипов нельзя — получится не штанина, а юбка с
 *   переименованными деталями.
 * - **Остальное** собирается из архетипов: план компилируется в миллиметры
 *   (`compilePlan`), детали строятся по программе (`runProgram`).
 */

/** Имя профиля свободы: сколько ткани добавить к меркам. */
export type EaseProfileName = z.infer<typeof EaseProfileSchema>;

/**
 * Шаг пошива: формат шага рецепта (тот же, что у проектов каталога), плюс
 * ссылка на детали выкройки, к которым шаг относится.
 */
export type { SewingStep } from "@shveyka/core";
/** Ключ изделия, которое строится книжным рецептом. */
export const TROUSERS_GARMENT = "trousers";

/** Что нужно, чтобы собрать выкройку по плану. */
export type ProgramBuildOptions = {
  /** Профиль свободы: сколько ткани добавить к меркам. */
  easeProfile?: EaseProfileName;
  /** Параметры изделия, если человек назвал их сам. */
  spec?: Partial<DesignSpec>;
  /**
   * Откуда пришли решения: источники и заметка модели.
   *
   * Поле необязательное — программа собирается и без него, но человек должен
   * видеть, на чём стоял чертёж.
   */
  provenance?: { sources?: ProvenanceSource[]; notes?: string };
};

/** Что получилось. */
export type ProgramBuildResult = {
  /** Скомпилированная программа — как отдаётся в ответе. */
  program: DraftingProgram;
  /** Готовые детали. */
  pieces: PatternPiece[];
  /** Проверка контролёра. */
  qc: QcReport;
  /** Подпись изделия по-русски. */
  garmentLabel: string;
  /** Ключ изделия, если изделие каталожное («trousers»), иначе undefined. */
  garmentKey?: string;
  /** Шаги шитья для рецепта — если есть. */
  steps?: SewingStep[];
  /**
   * Откуда взялась выкройка (§3.3).
   *
   * Это наша база: форма построена по программе, а не взята из корпуса
   * поставщика. Без provenance выгрузка заблокирована (гейт 26), поэтому
   * строка едет вместе с деталями.
   */
  provenance: Provenance;
};

/** План не компилируется: замечания компилятора — по-русски. */
export class ProgramBuildError extends Error {
  readonly issues: CompileIssue[];

  constructor(issues: CompileIssue[]) {
    super(issues.map((issue) => `${issue.partId}: ${issue.message}`).join("; "));
    this.name = "ProgramBuildError";
    this.issues = issues;
  }
}

/** Что за изделие получилось из плана. */
export type PlanTarget = {
  /** Ключ каталожного изделия, если изделие каталожное. */
  garment?: GarmentId;
  /** Складка и стрелка, если человек назвал их. */
  crease?: CreaseSpec;
};

/** Слова, по которым замысел читается как брюки. */
const TROUSERS_WORDS = /брюк|штаны|штанин|панталон/i;

/**
 * Панталоны Blair (детские и взрослые) — другое изделие.
 *
 * Слово «панталоны» общее, поэтому слова «детские» и «взрослые» исключают
 * брюки: иначе заказ на детские панталоны ушёл бы в мужской крой.
 */
const DRAWERS_WORDS = /детск|взросл/i;

/**
 * Изделие по плану.
 *
 * Брюки узнаются тремя честными способами: модель назвала ключ каталога,
 * модель взяла архетипы брюк или человек написал про брюки своими словами.
 * Любого из них достаточно — иначе модель, собравшая брюки из юбочных
 * архетипов, увела бы заказ в юбку.
 */
export function planTarget(plan: DraftingPlan): PlanTarget {
  if (plan.garmentKey === TROUSERS_GARMENT) {
    return { garment: TROUSERS_GARMENT, crease: plan.crease };
  }
  for (const part of plan.parts) {
    if (part.archetype === "trousers-front" || part.archetype === "trousers-back") {
      return { garment: TROUSERS_GARMENT, crease: plan.crease };
    }
  }
  if (DRAWERS_WORDS.test(plan.intent)) return {};
  if (TROUSERS_WORDS.test(plan.intent) || TROUSERS_WORDS.test(plan.garmentLabel)) {
    return { garment: TROUSERS_GARMENT, crease: plan.crease };
  }
  return {};
}

/**
 * Спецификация изделия «по замыслу».
 *
 * Изделие всегда «по замыслу»: у него нет рецепта в каталоге, и строит его
 * программа. Остальные поля — разумные значения по умолчанию; то, что человек
 * назвал сам, накладывается поверх.
 */
export function customSpec(label: string, options: ProgramBuildOptions): DesignSpec {
  const base: DesignSpec = {
    garment: "custom",
    customLabel: label,
    silhouette: "straight",
    waistFinish: "none",
    dartPlacement: "none",
    sleeve: "none",
    collar: "none",
    closure: "none",
    lengthMm: 600,
    easeProfile: options.easeProfile ?? "classic",
    seamAllowanceMm: DEFAULT_SEAM_ALLOWANCE_MM,
  };
  const merged: DesignSpec = { ...base, ...(options.spec ?? {}) };
  // Каталожные изделия здесь не участвуют: программа всегда строится по замыслу.
  merged.garment = "custom";
  merged.customLabel = options.spec?.customLabel ?? label;
  return parseSpec(merged, base);
}

/**
 * Спецификация мужских классических брюк.
 *
 * Длина изделия — длина переда (с прибавкой или по шагу), а припуск на швы и
 * профиль свободы — как у любого изделия: их задаёт человек или рецепт.
 */
export function trousersSpec(
  measurements: Record<string, number>,
  options: ProgramBuildOptions
): DesignSpec {
  const derived = withDerivedTrouserMeasures(measurements);
  const base: DesignSpec = {
    garment: "trousers",
    silhouette: "straight",
    waistFinish: "band",
    dartPlacement: "waist",
    sleeve: "none",
    collar: "none",
    closure: "buttons",
    lengthMm: derived.trouserFrontLength ?? 600,
    easeProfile: options.easeProfile ?? "classic",
    seamAllowanceMm: TROUSERS_ALLOWANCE.default,
  };
  const merged: DesignSpec = { ...base, ...(options.spec ?? {}), garment: "trousers" };
  return parseSpec(merged, base);
}

/**
 * Проверка спецификации.
 *
 * Если человек прислал значения, которые не проходят схему, берётся базовая
 * спецификация: чертёж лучше собрать с разумными значениями по умолчанию, чем
 * не собрать его вовсе.
 */
function parseSpec(candidate: DesignSpec, fallback: DesignSpec): DesignSpec {
  const parsed = DesignSpecSchema.safeParse(candidate);
  return parsed.success ? parsed.data : fallback;
}

/**
 * Детерминированная сборка по плану: план + мерки → детали и проверка.
 *
 * Модель здесь не участвует: тот же план с новыми мерками даёт новый чертёж.
 */
export function buildFromPlan(
  plan: DraftingPlan,
  measurements: Record<string, number>,
  options: ProgramBuildOptions = {}
): ProgramBuildResult {
  const target = planTarget(plan);
  if (target.garment === TROUSERS_GARMENT) {
    return buildTrousersFromPlan(plan, measurements, options, target.crease);
  }
  return buildArchetypesFromPlan(plan, measurements, options);
}

/**
 * Брюки: комплект деталей по книжному рецепту.
 *
 * Геометрию даёт рецепт «Pivnick 1949», глава XX (печатные стр. 261–268):
 * передняя и задняя половинки с подъёмом, кривой сиденья, вытачками и
 * стрелкой; пояс, гульфик, карман и подкладка — методика Швейки (в книге их
 * нет, и они честно помечены `recipeRef: null`).
 */
function buildTrousersFromPlan(
  plan: DraftingPlan,
  measurements: Record<string, number>,
  options: ProgramBuildOptions,
  crease: CreaseSpec | undefined
): ProgramBuildResult {
  // Мерок не хватает — это ошибка данных, а не сбой: человек увидит список
  // недостающих мерок и заполнит форму.
  const missing = missingTrouserMeasurements(measurements);
  if (missing.length > 0) throw new MissingMeasurementsError(missing);

  const merged = crease ? { ...options.spec, crease } : options.spec;
  const spec = trousersSpec(measurements, { ...options, spec: merged });

  const recipe = trousersPivnickRecipe;
  const ease = recipe.ease?.(spec) ?? {};
  const recipeOptions: RecipeOptions = {
    modernEase: ease,
    seamAllowanceMm: spec.seamAllowanceMm ?? TROUSERS_ALLOWANCE.default,
  };

  const pieces = recipe.build(measurements, spec, recipeOptions);
  const expectedWaist = measurements.waist + (ease.waistMm ?? 0);
  const qc = runQc(pieces, spec, expectedWaist, measurements.hip, {
    measurements,
    sizeLimits: recipe.sizeLimits,
  });

  const program = trousersProgram(plan, measurements, options, spec, ease);

  return {
    program,
    pieces,
    qc,
    garmentLabel: plan.garmentLabel,
    garmentKey: TROUSERS_GARMENT,
    ...(recipe.steps ? { steps: recipe.steps } : {}),
    provenance: ownBaseProvenance({
      programId: recipe.id,
      measurements,
      options: { seamAllowanceMm: recipeOptions.seamAllowanceMm },
    }),
  };
}

/**
 * Программа брюк: правила и мерки, из которых рецепт строит чертёж.
 *
 * Собирается компилятором из схемы-основы «trousers» — той самой, что видит
 * модель в промпте. Числа здесь — те же мерки главы XX, по которым считается
 * чертёж, поэтому программа и лекала не расходятся.
 */
function trousersProgram(
  plan: DraftingPlan,
  measurements: Record<string, number>,
  options: ProgramBuildOptions,
  spec: DesignSpec,
  ease: { waistMm?: number; hipMm?: number }
): DraftingProgram {
  const blueprint = planFromBlueprint("trousers");
  const trousersPlan: DraftingPlan = {
    ...blueprint,
    garmentLabel: plan.garmentLabel,
    intent: plan.intent,
    parts: blueprint.parts.map((part) => ({ ...part, id: part.archetype })),
  };

  const notes = [
    plan.notes ?? "",
    "Мужские брюки по «Pivnick 1949», глава XX (печатные стр. 261–268): " +
      "передняя и задняя половинки — из книги; пояс, гульфик, карман и подкладка — " +
      "методика Швейки.",
    `Прибавка профиля «${spec.easeProfile}»: талия +${ease.waistMm ?? 0} мм, ` +
      `бёдра +${ease.hipMm ?? 0} мм — её добавляет рецепт.`,
  ]
    .filter((line) => line.length > 0)
    .join(" ");

  const compiled = compilePlan(
    trousersPlan,
    { measurements: withDerivedTrouserMeasures(measurements), profiles: FIT_PROFILES },
    { sources: options.provenance?.sources ?? [], notes }
  );
  if (!compiled.ok) throw new ProgramBuildError(compiled.issues);
  return compiled.program;
}

/**
 * Остальные изделия: план → программа → детали.
 *
 * Путь прежний: компилятор считает миллиметры из мерок человека, программа
 * исполняется архетипами.
 */
function buildArchetypesFromPlan(
  plan: DraftingPlan,
  measurements: Record<string, number>,
  options: ProgramBuildOptions
): ProgramBuildResult {
  const spec = customSpec(plan.garmentLabel, options);
  const compiled = compilePlan(
    plan,
    { measurements: withDerivedTrouserMeasures(measurements), profiles: FIT_PROFILES },
    {
      sources: options.provenance?.sources ?? [],
      notes: options.provenance?.notes ?? plan.notes ?? "",
    }
  );
  if (!compiled.ok) throw new ProgramBuildError(compiled.issues);

  const built = runProgram(compiled.program, { spec, measurements });
  return {
    program: compiled.program,
    pieces: built.pieces,
    qc: built.qc,
    garmentLabel: plan.garmentLabel,
    provenance: ownBaseProvenance({
      programId: compiled.program.blueprintId ?? "own-base",
      measurements,
    }),
  };
}
