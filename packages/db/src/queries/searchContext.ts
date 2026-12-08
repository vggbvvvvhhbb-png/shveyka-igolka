import type { DatabaseClient } from "../client";
import type {
  AssistantContext,
  BodyMeasurements,
  FabricContext,
  ProjectContext,
  SeamContext,
} from "@shveyka/core";
import type { ContextEntry, PageKind } from "@shveyka/core";
import {
  AssistantContextSchema,
  buildSizeHint,
  detectGarmentClass,
  garmentClassOfCatalogType,
  hasMeasurements,
  isClassCompatible,
  matchesSearchTerm,
  normalizeSearchText,
  rankByTier,
} from "@shveyka/core";
import { searchFabricsByKeywords, getFabricBySlug, type Fabric } from "./fabrics";
import { listSeams, getSeamById, type Seam } from "./seams";
import { listProjects, getProjectById, type Project } from "./projects";
import { getMeasurements } from "./measurements";
import { withRetry } from "../utils/withRetry";

const STOP_WORDS = new Set([
  "что",
  "как",
  "какой",
  "какую",
  "какие",
  "где",
  "для",
  "про",
  "или",
  "это",
  "мне",
  "взять",
  "есть",
  "нужно",
  "можно",
  // Общие слова ничего не различают в каталоге, а место в контексте занимают.
  // «Ткань» совпадало с названиями «Костюмная стрейч-ткань» и «Подкладочная
  // ткань»: в контекст попадали ткани, о которых не спрашивали.
  "ткань",
  "материал",
  "изделие",
  "вещь",
]);

const MAX_PER_KIND = 8;
const MAX_FABRICS = 4;

/**
 * Сколько кандидатов берём из базы, прежде чем отобрать лучшие.
 *
 * Запрос может совпасть с несколькими тканями по-разному: «Лён» назван прямо,
 * а «Хлопок-стрейч» упомянут в тексте ухода. В контекст должны попасть те,
 * что названы прямо, поэтому берём с запасом и отбираем сами.
 */
const FABRIC_CANDIDATES = 12;

/** Читает мерки пользователя и приводит их к виду, удобному для контекста. */
async function loadMeasurements(db: DatabaseClient): Promise<BodyMeasurements | undefined> {
  const row = await withRetry(() => getMeasurements(db));
  if (!row) return undefined;
  const measurements: BodyMeasurements = {
    bust: row.bust ?? undefined,
    waist: row.waist ?? undefined,
    hip: row.hip ?? undefined,
    height: row.height ?? undefined,
  };
  return hasMeasurements(measurements) ? measurements : undefined;
}

// ============================================================================
// ПРЕОБРАЗОВАНИЕ ЗАПИСЕЙ В КОНТЕКСТ
// ============================================================================

/** Запись ткани → блок контекста. */
export function toFabricContext(fabric: Fabric): FabricContext {
  return {
    slug: fabric.id,
    name: fabric.name,
    aliases: fabric.aliases as string[],
    category: fabric.category,
    weight_class: fabric.weight_class,
    stretch: fabric.stretch,
    suitable_for: fabric.suitable_for as string[],
    default_machine_settings: fabric.default_machine_settings as Record<string, unknown>,
    care_instructions: fabric.care_instructions,
    common_issues: fabric.common_issues as string[],
  };
}

/** Запись шва → блок контекста. */
export function toSeamContext(seam: Seam): SeamContext {
  return {
    slug: seam.id,
    name: seam.name,
    aliases: seam.aliases as string[],
    type: seam.type,
    difficulty: seam.difficulty,
    suitable_weight_classes: seam.suitable_weight_classes as string[],
    when_to_use: seam.when_to_use,
    default_machine_settings: seam.default_machine_settings as Record<string, unknown>,
    steps: (seam.steps as Array<{ order: number; instruction: string; tip?: string }>).map(
      (st) => ({
        order: st.order,
        instruction: st.instruction,
        ...(st.tip ? { tip: st.tip } : {}),
      })
    ),
    common_mistakes: seam.common_mistakes as string[],
  };
}

/**
 * Запись проекта → блок контекста.
 *
 * Подсказка по размеру появляется, только если мерки есть и для этого
 * типа изделия есть правило вывода размера.
 */
export function toProjectContext(
  project: Project,
  measurements?: BodyMeasurements
): ProjectContext {
  const sizeHint = measurements ? buildSizeHint(project.garment_type, measurements) : null;
  return {
    slug: project.id,
    name: project.name,
    category: project.category,
    garment_type: project.garment_type,
    difficulty: project.difficulty,
    estimated_time_hours: project.estimated_time_hours as [number, number],
    fabric_amount_formula: project.fabric_amount_formula,
    required_seams: project.required_seams as string[],
    final_checklist: project.final_checklist as string[],
    ...(sizeHint ? { size_hint: sizeHint } : {}),
  };
}

// ============================================================================
// ПОИСК КОНТЕКСТА
// ============================================================================

/**
 * Извлекает значимые слова запроса: нижний регистр, без коротких и стоп-слов.
 *
 * Слова приводятся к общему виду: «ё» становится «е», поэтому запрос «из льна»
 * и запись «Лён» сравнимы. Падежные формы («льня», «льна») находятся по
 * «скелету» слова — см. matchesSearchTerm.
 */
export function extractKeywords(query: string): string[] {
  const words = query
    .toLowerCase()
    .split(/[^a-zа-яё0-9]+/iu)
    .map((w) => normalizeSearchText(w))
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));

  // Грубая основа: отбрасываем последнюю букву у длинных слов,
  // чтобы падежные формы («джинсы», «джинсу») находили «Джинса».
  const stems = words.filter((w) => w.length > 4).map((w) => w.slice(0, -1));

  return [...new Set([...words, ...stems])];
}

/**
 * Проверяет, совпадает ли текст каталога хотя бы с одним словом запроса.
 *
 * Сравнение учитывает нормализацию текста и падежные формы: «льня» находит
 * «Лён», «кулирка» — «Трикотаж кулирная гладь».
 */
function matchesAny(text: string, keywords: string[]): boolean {
  return keywords.some((keyword) => matchesSearchTerm(text, keyword));
}

/** Опции поиска контекста. */
export interface SearchOptions {
  /**
   * Добавлять ли мерки пользователя.
   *
   * Мерки — личные данные, поэтому их видит только владелец сайта (см. 08).
   */
  withMeasurements?: boolean;
}

/**
 * Ищет релевантные записи каталога для вопроса пользователя.
 * Ткани — через searchFabricsByKeywords по ключевым словам.
 * Швы и проекты — фильтрация в JS по name и aliases/steps (объёмы каталога малы).
 */
export async function searchContext(
  db: DatabaseClient,
  query: string,
  options: SearchOptions = {}
): Promise<AssistantContext> {
  const keywords = extractKeywords(query);
  const measurements = options.withMeasurements === false ? undefined : await loadMeasurements(db);

  if (keywords.length === 0) {
    // Мерки возвращаются даже без ключевых слов: вопрос «а сколько ткани
    // нужно?» состоит из одних общих слов, и ответ считается по меркам.
    return { fabrics: [], seams: [], projects: [], ...(measurements ? { measurements } : {}) };
  }

  // Ткани — один запрос по всем ключевым словам сразу. Совпадение по названию
  // приоритетнее совпадения по алиасу или составу, дедупликация — по id.
  const fabricCandidates = await withRetry(() =>
    searchFabricsByKeywords(db, keywords, FABRIC_CANDIDATES)
  );

  // Среди найденных первыми идут записи, названные прямо, — только они
  // отвечают на вопрос. Совпадения по составу и по свободным текстам — ниже.
  const fabricRows = rankByTier(fabricCandidates, keywords, (fabric) => ({
    name: fabric.name,
    aliases: fabric.aliases as string[],
    composition: fabric.composition,
    care: fabric.care_instructions,
    issues: fabric.common_issues as string[],
  })).slice(0, MAX_FABRICS);

  const allSeams = await listSeams(db);
  const seamRows = allSeams
    .filter(
      (s) =>
        matchesAny(s.name, keywords) || (s.aliases as string[]).some((a) => matchesAny(a, keywords))
    )
    .slice(0, MAX_PER_KIND);

  const allProjects = await listProjects(db);
  // Класс изделия по вопросу: человек спросил «юбку-карандаш», а в базе
  // лежит «Юбка на резинке». Это разные изделия, и отвечать на вопрос о
  // карандаше инструкцией кроить прямоугольник на резинке — подмена класса.
  // Поэтому проект другого класса в контекст не попадает: ассистент скажет
  // честно, что такого изделия в базе нет.
  const requestedClass = detectGarmentClass(query);
  const projectRows = allProjects
    .filter((p) => matchesAny(p.name, keywords))
    .filter((p) => {
      if (!requestedClass) return true;
      return isClassCompatible(requestedClass, {
        name: p.name,
        garmentClass: garmentClassOfCatalogType(p.garment_type) ?? undefined,
      });
    })
    .slice(0, MAX_PER_KIND);

  const context = {
    fabrics: fabricRows.map(toFabricContext),
    seams: seamRows.map(toSeamContext),
    projects: projectRows.map((p) => toProjectContext(p, measurements)),
    ...(measurements ? { measurements } : {}),
  };

  return AssistantContextSchema.parse(context);
}

/**
 * Запись каталога по ссылке страницы.
 *
 * Нужна для контекста страницы: запись, на которой задан вопрос, должна
 * попасть в ответ, даже если поиск по вопросу её не нашёл. Такой страницы
 * может не быть — тогда возвращается null.
 */
export async function findContextEntry(
  db: DatabaseClient,
  kind: PageKind,
  slug: string,
  options: SearchOptions = {}
): Promise<ContextEntry | null> {
  if (kind === "fabric") {
    const row = await withRetry(() => getFabricBySlug(db, slug));
    if (!row) return null;
    const data = toFabricContext(row);
    return { kind: "fabric", slug: data.slug, name: data.name, data };
  }

  if (kind === "seam") {
    const row = await withRetry(() => getSeamById(db, slug));
    if (!row) return null;
    const data = toSeamContext(row);
    return { kind: "seam", slug: data.slug, name: data.name, data };
  }

  // Мерки нужны только проекту: из них считается подсказка по размеру.
  const measurements = options.withMeasurements === false ? undefined : await loadMeasurements(db);
  const row = await withRetry(() => getProjectById(db, slug));
  if (!row) return null;
  const data = toProjectContext(row, measurements);
  return { kind: "project", slug: data.slug, name: data.name, data };
}
