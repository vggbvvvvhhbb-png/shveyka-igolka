import { z } from "zod";
import { extractJson } from "@shveyka/core";
import { detectGarmentClass, garmentClassLabel } from "@shveyka/core/pattern/garmentClass";
import { checkClassSpecPreGate } from "@shveyka/pattern/qc/class-requirements";
import type { GarmentClassId } from "@shveyka/core/pattern/garmentClass";
import { chat, modelChain, type ChatTurn } from "@shveyka/core/ai/llm";
import { dedupeSources, exaSearch } from "@shveyka/core/ai/exa";
import type { Source } from "@shveyka/core/ai/source";
import { FIT_PROFILES } from "@shveyka/core/pattern/archetypes";
import {
  DesignSpecSchema,
  EaseProfileSchema,
  type DesignSpec,
  type PatternPiece,
  type PatternSet,
  type QcReport,
  type Trace,
} from "@shveyka/core/pattern/contracts";
import {
  compilePlan,
  DraftingPlanSchema,
  type CompileIssue,
  type DraftingPlan,
  type DraftingProgram,
} from "@shveyka/core/pattern/program";
import { buildBookQueries, type BookCitation } from "@shveyka/core/pattern/bookSearch";
import { MEASUREMENT_LABELS, type MeasurementKey } from "@shveyka/core/pattern/measurements";
import { withDerivedTrouserMeasures } from "@shveyka/core/pattern/trousers";
import { ownBaseProvenance, type Provenance } from "@shveyka/core/pattern/provenance";
import { DEFAULT_SEAM_ALLOWANCE_MM } from "@shveyka/core/registry/norms";
import { MissingMeasurementsError, runProgram } from "@shveyka/pattern";
import { CONTROLLER_AGENT, CONSTRUCTOR_AGENT } from "./orchestrator";
import { buildRedThreadMessages, buildRedThreadRepairMessages } from "./red-thread-prompt";
import { searchBooksInLibrary, TEACHER_AGENT, type BookSearcher } from "./teacher";

/**
 * «Красная нить»: путь от замысла человека к его собственной выкройке.
 *
 * Конвейер состоит из шести шагов, и каждый из них виден человеку в трассе:
 *
 * 1. ИССЛЕДОВАНИЕ — два запроса в поиск по замыслу. Если поиск недоступен,
 *    конвейер идёт дальше без источников: отсутствие интернета не должно
 *    отменять выкройку.
 * 2. УЧИТЕЛЬ — поиск по историческим книгам: выдержки с проверяемым номером
 *    печатной страницы. Книга даёт основание, но не размеры; если поиск по
 *    книгам не задан или ничего не нашлось, конвейер идёт дальше.
 * 3. АНАЛИЗ — модель получает замысел, мерки человека, каталог архетипов,
 *    правила и найденные выдержки и отвечает планом построения.
 * 4. РАЗБОР — ответ проверяется схемой `DraftingPlanSchema`. Один повтор с
 *    текстом ошибок; если и он не подошёл — честная неудача.
 * 5. КОМПИЛЯЦИЯ — код считает миллиметры из мерок, профилей свободы и
 *    долей и проверяет всё. Один повтор модели с текстом замечаний.
 * 6. ПОСТРОЕНИЕ — детали строятся по программе, затем их проверяет
 *    контролёр.
 *
 * Главное свойство конвейера: миллиметры в чертёж попадают только из мерок
 * конкретного человека. Модель выбирает архетип и правила, компилятор
 * «обвязывает» её совет и отсекает то, что не сошлось.
 */

/** Имя агента-исследователя в трассе. */
export const RESEARCHER_AGENT = "Исследователь";

/** Сколько источников уходит в промпт и в программу. */
export const MAX_SOURCES = 5;

/**
 * Сколько раз модель повторяет план, прежде чем конвейер сдаётся.
 *
 * Три — потому что дальше крутить бессмысленно: если модель три раза не
 * поняла требование, человек должен получить честное «не получилось», а не
 * бесконечный цикл. Первый ответ не считается повтором: повторов три.
 */
export const MAX_PLAN_REPAIRS = 3;

/**
 * Предел длины ответа модели с планом, токены.
 *
 * План изделия — это JSON на несколько деталей, и на две тысячи токенов он
 * не помещался: ответ обрывался, объект JSON не закрывался, и человек
 * получал «в ответе нет объекта JSON». Четыре тысячи — с запасом на
 * шесть-восемь деталей.
 */
export const PLAN_MAX_TOKENS = 4000;

/** Сколько результатов берём из одного поискового запроса. */
const RESULTS_PER_QUERY = 3;

/** Профиль свободы: сколько ткани добавляем к меркам человека. */
export type RedThreadEaseProfile = z.infer<typeof EaseProfileSchema>;

/** Что человек рассказал о своём изделии. */
export type RedThreadInput = {
  /** Замысел своими словами: «хочу юбку в пол с оборками». */
  intent: string;
  /** Мерки человека, миллиметры. */
  measurements: Record<string, number>;
  /** Параметры изделия, если человек назвал их сам. */
  spec?: Partial<DesignSpec>;
  /** Профиль свободы: сколько ткани добавляем к меркам. */
  easeProfile?: RedThreadEaseProfile;
};

/** Что можно подменить при запуске — для тестов без сети. */
export type RedThreadDeps = {
  /** Поиск в интернете: по умолчанию Exa. */
  search?: (query: string, options?: { numResults?: number }) => Promise<Source[]>;
  /** Модель: по умолчанию рассуждающая цепочка. */
  analyze?: (messages: ChatTurn[]) => Promise<string>;
  /**
   * Публикация готового файла: адрес и число страниц для события «готово».
   *
   * Сам конвейер файл не собирает: PDF требует серверных шрифтов, и этим
   * занимается веб. Без этой зависимости событие «готово» всё равно будет в
   * трассе, но без адреса файла.
   *
   * В контексте — отчёт контролёра: при ошибке в нём файл выдавать нельзя,
   * и веб решает это на своей стороне.
   */
  publish?: (
    pieces: PatternPiece[],
    context: { garmentLabel: string; qc: QcReport; provenance: Provenance | null }
  ) => Promise<{ pdfUrl: string; pages: number }>;
  /**
   * Поиск по историческим книгам: агент-«Учитель».
   *
   * Зависимость внедряется, потому что книги лежат в базе, а пакет агентов о
   * ней не знает. Если поиск не задан — шаг пропускается.
   */
  searchBooks?: BookSearcher;
  /** Куда отправлять события по мере появления. */
  onEvent?: (event: Trace) => void;
};

/** Что получилось. */
export type RedThreadResult = {
  /** Готовая выкройка; `null`, если конвейер не дошёл до построения. */
  pattern: PatternSet | null;
  /** План: что придумала модель. */
  plan: DraftingPlan | null;
  /** Программа: план, пересчитанный в миллиметры. */
  program: DraftingProgram | null;
  /** События трассы. */
  trace: Trace[];
  /** Что не получилось, если не получилось. */
  failure: string | null;
};

/** Запросы в поиск: по-английски и по-русски. */
function searchQueries(intent: string): string[] {
  return [`${intent} pattern drafting`, `${intent} как построить выкройку`];
}

/**
 * Модель по умолчанию: рассуждающая цепочка.
 *
 * Ответ нужен строгий и структурный, поэтому берём назначение «reason».
 */
async function defaultAnalyze(messages: ChatTurn[]): Promise<string> {
  const result = await chat({
    messages,
    models: modelChain("reason"),
    modelKind: "reason",
    temperature: 0.2,
    maxTokens: PLAN_MAX_TOKENS,
    provider: "red-thread",
  });
  return result.text;
}

/**
 * Описание ошибки схемы по-русски.
 *
 * Текст уходит обратно в модель, поэтому он должен быть понятен и ей: что
 * не так и в каком поле.
 */
function issueText(issue: z.ZodIssue): string {
  switch (issue.code) {
    case "invalid_type":
      return `ожидается ${issue.expected}, получено ${issue.received}`;
    case "invalid_enum_value":
      return `значение не из списка: ${issue.options.join(", ")}`;
    case "too_small":
      if (issue.type === "array") {
        return `в списке меньше элементов, чем нужно (минимум ${issue.minimum})`;
      }
      if (issue.type === "string") {
        return `строка короче, чем нужно (минимум ${issue.minimum} символов)`;
      }
      return `значение меньше минимума (${issue.minimum})`;
    case "too_big":
      if (issue.type === "array") {
        return `в списке больше элементов, чем нужно (максимум ${issue.maximum})`;
      }
      if (issue.type === "string") {
        return `строка длиннее, чем нужно (максимум ${issue.maximum} символов)`;
      }
      return `значение больше максимума (${issue.maximum})`;
    case "unrecognized_keys":
      return `лишние поля: ${issue.keys.join(", ")}`;
    case "invalid_literal":
      return `ожидается значение ${String(issue.expected)}`;
    case "invalid_union":
      return "значение не подходит ни одному из вариантов";
    default:
      return issue.message;
  }
}

/** Разбор ответа модели: план и список претензий к нему. */
function parsePlan(text: string): { plan: DraftingPlan | null; problems: string[] } {
  const raw = extractJson(text);
  if (raw === null) {
    // Обрыв и «объекта нет» — разные поломки, и чинить их по-разному:
    // обрыв лечится коротким ответом, отсутствие объекта — форматом.
    return {
      plan: null,
      problems: [looksCutOff(text) ? "ответ оборвался на середине" : "в ответе нет объекта JSON"],
    };
  }
  const parsed = DraftingPlanSchema.safeParse(raw);
  if (parsed.success) {
    return { plan: parsed.data, problems: [] };
  }
  const problems = parsed.error.issues.map((issue) => {
    const path = issue.path.join(".");
    return path ? `${path}: ${issueText(issue)}` : issueText(issue);
  });
  return { plan: null, problems };
}

/**
 * Похоже ли, что ответ оборвался.
 *
 * Обрыв — обычное дело при длинном JSON: модель исчерпала лимит токенов, и
 * объект не закрылся. Такой ответ разбирать бесполезно, и повторять надо с
 * другим требованием: ответить короче.
 */
export function looksCutOff(text: string): boolean {
  return text.includes("{") && !text.includes("}");
}

/** Замечания компилятора — коротким списком для модели и для человека. */
function issueList(issues: CompileIssue[]): string[] {
  return issues.map((issue) => {
    const where = issue.param ? `${issue.partId}.${issue.param}` : issue.partId;
    return `${where}: ${issue.message}`;
  });
}

/**
 * Ответ человеку, когда детали не собрались.
 *
 * Не хватает мерок — это данные, а не сбой: человеку нужно сказать, каких
 * мерок не хватает, и назвать их по-человечески (в форме это «Длина от талии
 * до колена», а не `trouserKneeLength`). Остальные причины — вопрос к замыслу,
 * а не к коду: подробности остаются в журнале сервера.
 */
function describeBuildFailure(err: unknown): string {
  if (err instanceof MissingMeasurementsError) {
    const names = err.missing.map((key) => {
      const label = MEASUREMENT_LABELS[key as MeasurementKey];
      return label ?? key;
    });
    return `Не хватает мерок: ${names.join(", ")}. Заполните их в форме — и выкройка построится.`;
  }
  return (
    "Не удалось построить детали по этому плану. " +
    "Опишите изделие подробнее: какие детали нужны и какой силуэт."
  );
}

/**
 * Спецификация изделия для программы.
 *
 * Изделие всегда «по замыслу»: у него нет рецепта в каталоге, и строит его
 * программа. Остальные поля — разумные значения по умолчанию; то, что человек
 * назвал сам, накладывается поверх.
 *
 * `garmentClass` — класс, который человек назвал в замысле. По нему
 * контролёр проверяет, что построенное изделие того класса, о котором
 * просили: без него подмена класса не видна.
 */
export function buildRedThreadSpec(
  input: RedThreadInput,
  label: string,
  garmentClass?: GarmentClassId
): DesignSpec {
  const base: DesignSpec = {
    garment: "custom",
    customLabel: label,
    ...(garmentClass ? { garmentClass } : {}),
    silhouette: "straight",
    waistFinish: "none",
    dartPlacement: "none",
    sleeve: "none",
    collar: "none",
    closure: "none",
    lengthMm: 600,
    easeProfile: input.easeProfile ?? "classic",
    seamAllowanceMm: DEFAULT_SEAM_ALLOWANCE_MM,
  };
  const merged: DesignSpec = { ...base, ...(input.spec ?? {}) };
  // Каталожные изделия здесь не участвуют: программа всегда строится по замыслу.
  merged.garment = "custom";
  merged.customLabel = input.spec?.customLabel ?? label;
  return merged;
}

/**
 * Прогоняет «красную нить»: замысел и мерки → своя выкройка.
 *
 * Конвейер не бросает исключений из-за ответа модели: неудача возвращается
 * в `failure` и в трассу. Ошибки провайдера (нет ключа, сеть) наоборот
 * проходят наружу — их разбирает вызывающий код.
 */
/** Проверка мерок на реалистичность ДО обращения к модели (входные мерки). */
function validateMeasurementsEarly(
  intent: string,
  measurements: Record<string, number>
): string | null {
  const hasTrousers = /брюк|штаны|шорты|джинс/i.test(intent);
  if (!hasTrousers) return null;

  const checks: Array<{ key: string; minMm: number; maxMm: number; label: string }> = [
    { key: "trouserFrontLength", minMm: 300, maxMm: 2000, label: "Длина переда" },
    { key: "trouserKneeLength", minMm: 200, maxMm: 1200, label: "Длина до колена" },
    { key: "trouserCrotchDepth", minMm: 100, maxMm: 600, label: "Глубина сидения" },
    { key: "trouserBottomWidth", minMm: 100, maxMm: 2000, label: "Ширина низа" },
  ];

  for (const { key, minMm, maxMm, label } of checks) {
    const val = measurements[key];
    if (typeof val !== "number" || !Number.isFinite(val)) {
      return `${label} не указана. Введите мерки или выберите размер из таблицы.`;
    }
    if (val < minMm) {
      return `${label}: ${Math.round(val / 10)} см — меньше минимума ${minMm / 10} см. Исправьте ввод.`;
    }
    if (val > maxMm) {
      return `${label}: ${Math.round(val / 10)} см — больше максимума ${maxMm / 10} см. Проверьте ввод.`;
    }
  }
  return null;
}

/** Проверка ВСЕХ мерок брюк (включая derived) ПЕРЕД компиляцией. */
function validateTrouserMeasurementsForCompile(
  measurements: Record<string, number>
): string | null {
  const checks: Array<{ key: string; minMm: number; maxMm: number; label: string }> = [
    { key: "trouserFrontLength", minMm: 300, maxMm: 2000, label: "Длина переда" },
    { key: "trouserKneeLength", minMm: 200, maxMm: 1200, label: "Длина до колена" },
    { key: "trouserCrotchDepth", minMm: 100, maxMm: 600, label: "Глубина сидения" },
    { key: "trouserBottomWidth", minMm: 100, maxMm: 2000, label: "Ширина низа" },
    // Derived параметры, которые вычисляются в withDerivedTrouserMeasures
    { key: "trouserBackLength", minMm: 300, maxMm: 2000, label: "Длина центра спинки" },
    { key: "trouserSideLength", minMm: 300, maxMm: 2000, label: "Длина бока" },
  ];

  for (const { key, minMm, maxMm, label } of checks) {
    const val = measurements[key];
    if (typeof val !== "number" || !Number.isFinite(val)) {
      continue; // derived может отсутствовать, если нет базовых мерок — компилятор сам ругнется
    }
    if (val < minMm) {
      return `${label}: ${Math.round(val / 10)} см — меньше минимума ${minMm / 10} см. Исправьте ввод.`;
    }
    if (val > maxMm) {
      return `${label}: ${Math.round(val / 10)} см — больше максимума ${maxMm / 10} см. Проверьте ввод.`;
    }
  }
  return null;
}

export async function runRedThread(
  input: RedThreadInput,
  deps: RedThreadDeps = {}
): Promise<RedThreadResult> {
  const trace: Trace[] = [];
  const emit = (event: Trace) => {
    trace.push(event);
    deps.onEvent?.(event);
  };

  const search = deps.search ?? exaSearch;
  const analyze = deps.analyze ?? defaultAnalyze;
  const intent = input.intent.trim();
  const measurements = input.measurements;

  // Ранняя валидация: не пускаем в модель явно нереалистичные мерки.
  const earlyError = validateMeasurementsEarly(intent, measurements);
  if (earlyError) {
    emit({ t: "error", message: earlyError });
    return { pattern: null, plan: null, program: null, trace, failure: earlyError };
  }

  // ── Шаг 1: исследование ────────────────────────────────────────────────
  const queries = searchQueries(intent);
  emit({
    t: "plan",
    agent: RESEARCHER_AGENT,
    steps: [`Ищу, как строят «${intent}»`, `Запросов: ${queries.length}`],
  });

  const found: Source[] = [];
  let searchFailed = false;
  for (const query of queries) {
    emit({ t: "tool", agent: RESEARCHER_AGENT, name: "search/exa", args: { query } });
    try {
      const results = await search(query, { numResults: RESULTS_PER_QUERY });
      found.push(...results);
    } catch (err) {
      searchFailed = true;
      console.warn("[red-thread] поиск не ответил", {
        name: err instanceof Error ? err.name : "unknown",
      });
    }
  }
  const sources = dedupeSources(found, MAX_SOURCES);
  if (searchFailed && sources.length === 0) {
    emit({
      t: "notice",
      agent: RESEARCHER_AGENT,
      message: "Поиск в интернете недоступен — строю по каталогу архетипов и вашим меркам.",
    });
  }

  // ── Шаг 2: книжный поиск («Учитель») ───────────────────────────────────
  // Книга отвечает не «как надо», а «как это делали в 1917 году»: выдержка
  // с номером страницы. Размеры оттуда не берутся — их считает код.
  const citations: BookCitation[] = [];
  if (!deps.searchBooks) {
    emit({
      t: "notice",
      agent: TEACHER_AGENT,
      message: "Поиск по книгам не подключён — строю по каталогу архетипов и вашим меркам.",
    });
  } else {
    // Запросы строим здесь, чтобы план в трассе появился до поиска.
    const bookQueries = buildBookQueries(intent);
    emit({
      t: "plan",
      agent: TEACHER_AGENT,
      steps: [`Ищу, как это делали в книгах`, `Запросов: ${bookQueries.length}`],
    });

    let foundCitations: BookCitation[] = [];
    try {
      const teacher = await searchBooksInLibrary(intent, deps.searchBooks);
      foundCitations = teacher.citations;
    } catch (err) {
      // Отказ поиска по книгам не должен ронять конвейер — как и отказ Exa.
      console.warn("[red-thread] поиск по книгам не ответил", {
        name: err instanceof Error ? err.name : "unknown",
      });
    }
    citations.push(...foundCitations);

    emit({
      t: "tool",
      agent: TEACHER_AGENT,
      name: "books/search",
      // Цитаты едут в трассе сами, а не их количество: клик по событию
      // открывает панель методики, где человек видит выдержку и страницу.
      args: {
        queries: bookQueries,
        found: citations.length,
        citations: citations.map((citation) => ({
          book: citation.book,
          title: citation.title,
          chapter: citation.chapter ?? null,
          page: citation.page,
          text: citation.text,
        })),
      },
    });

    if (citations.length === 0) {
      emit({
        t: "notice",
        agent: TEACHER_AGENT,
        message:
          "В книгах по этому замыслу ничего не нашлось — строю по каталогу архетипов и вашим меркам.",
      });
    }
  }

  // ── Шаг 3: анализ ───────────────────────────────────────────────────────
  emit({
    t: "plan",
    agent: CONSTRUCTOR_AGENT,
    steps: [
      `Составляю план построения: ${Object.keys(measurements).length} мерок`,
      "Выбираю архетипы и правила; миллиметры считает код",
    ],
  });
  emit({
    t: "tool",
    agent: CONSTRUCTOR_AGENT,
    name: "pattern/plan",
    // Источники едут в трассе сами: человек должен видеть, на чём стоял
    // чертёж, а не «найдено столько-то источников».
    args: {
      intent,
      sources: sources.map((source) => ({
        title: source.title,
        url: source.url,
        snippet: source.snippet,
      })),
    },
  });

  // Класс изделия по замыслу: человек назвал «юбку-карандаш» — значит, класс
  // «юбка-карандаш». Дальше этот класс живёт в промпте, в плане и в
  // спецификации, и контролёр сверяет с ним то, что реально построено.
  const requestedClass = detectGarmentClass(intent);

  const messages = buildRedThreadMessages({
    intent,
    measurements,
    sources,
    citations,
    garmentClass: requestedClass,
  });

  // ── Шаг 4: разбор ответа ────────────────────────────────────────────────
  let lastAnswer = "";
  let problems: string[] = [];
  let plan: DraftingPlan | null = null;

  for (let attempt = 0; attempt <= MAX_PLAN_REPAIRS && !plan; attempt += 1) {
    const request =
      attempt === 0
        ? messages
        : buildRedThreadRepairMessages(messages, problems, lastAnswer, {
            short: looksCutOff(lastAnswer),
          });
    let answer: string;
    try {
      answer = await analyze(request);
    } catch (err) {
      const reason = err instanceof Error ? err.message : "Модель не ответила.";
      emit({ t: "error", message: `Модель не ответила: ${reason}` });
      throw err;
    }
    lastAnswer = answer;
    const parsed = parsePlan(answer);
    plan = parsed.plan;
    problems = parsed.problems;
  }

  if (!plan) {
    // Подробности разбора — в журнал сервера: человеку они ничего не
    // говорят, а «в ответе нет объекта JSON» — не объяснение, а деталь
    // реализации.
    console.warn("[red-thread] план построения не разобран", { problems });
    emit({ t: "error", message: "Ответ модели не подошёл: план построения не собран." });
    const failure =
      "Не получилось собрать план построения. " +
      "Опишите изделие подробнее: какие детали нужны и какой силуэт.";
    return { pattern: null, plan: null, program: null, trace, failure };
  }

  // Класс не подменяется: если модель объявила другое изделие, конвейер
  // отказывает до построения. Строить чужое изделие и отдавать его как
  // заказанное — значит обмануть человека.
  if (requestedClass && plan.garmentClass && plan.garmentClass !== requestedClass) {
    const failure =
      `Вы просили «${garmentClassLabel(requestedClass)}», а план получился для другого изделия — ` +
      `«${garmentClassLabel(plan.garmentClass)}». Подменять класс нельзя: уточните замысел.`;
    emit({ t: "error", message: failure });
    return { pattern: null, plan: null, program: null, trace, failure };
  }

  // ── Шаг 5: компиляция ───────────────────────────────────────────────────
  emit({
    t: "tool",
    agent: CONSTRUCTOR_AGENT,
    name: "pattern/compile",
    args: { parts: plan.parts.length, profiles: Object.keys(FIT_PROFILES) },
  });

  // Если план содержит архетипы брюк, добавляем выводимые меры (длина спинки, длина бока)
  const hasTrousers = plan.parts.some(
    (part) => part.archetype === "trousers-front" || part.archetype === "trousers-back"
  );
  const measurementsForCompile = hasTrousers
    ? withDerivedTrouserMeasures(measurements)
    : measurements;

  // Валидация ВСЕХ мерок брюк (включая derived) ПЕРЕД компиляцией
  if (hasTrousers) {
    const compileValidationError = validateTrouserMeasurementsForCompile(measurementsForCompile);
    if (compileValidationError) {
      emit({ t: "error", message: compileValidationError });
      return { pattern: null, plan, program: null, trace, failure: compileValidationError };
    }
  }

  const context = { measurements: measurementsForCompile, profiles: FIT_PROFILES };
  // Источники и заметка модели едут вместе с программой: по ним человек
  // видит, на чём стоял чертёж.
  const provenance = {
    sources: sources.map((source) => ({
      title: source.title,
      url: source.url,
      ...(source.snippet ? { snippet: source.snippet } : {}),
    })),
    ...(plan.notes ? { notes: plan.notes } : {}),
  };
  let program: DraftingProgram | null = null;
  let compileIssues: CompileIssue[] = [];

  const first = compilePlan(plan, context, provenance);
  if (first.ok) {
    program = first.program;
  } else {
    compileIssues = first.issues;
    // Один повтор модели с замечаниями компилятора: чаще всего дело в одной
    // доле или в имени мерки, и подсказка это исправляет.
    const complaints = issueList(compileIssues);
    const request = buildRedThreadRepairMessages(messages, complaints, lastAnswer);
    let answer: string;
    try {
      answer = await analyze(request);
    } catch (err) {
      const reason = err instanceof Error ? err.message : "Модель не ответила.";
      emit({ t: "error", message: `Модель не ответила: ${reason}` });
      throw err;
    }
    lastAnswer = answer;
    const repaired = parsePlan(answer);
    if (repaired.plan) {
      const repairedHasTrousers = repaired.plan.parts.some(
        (part) => part.archetype === "trousers-front" || part.archetype === "trousers-back"
      );
      const measurementsForRepair = repairedHasTrousers
        ? withDerivedTrouserMeasures(measurements)
        : measurements;

      // Валидация перед повторной компиляцией
      if (repairedHasTrousers) {
        const repairValidationError = validateTrouserMeasurementsForCompile(measurementsForRepair);
        if (repairValidationError) {
          emit({ t: "error", message: repairValidationError });
          return { pattern: null, plan, program: null, trace, failure: repairValidationError };
        }
      }

      const second = compilePlan(
        repaired.plan,
        { measurements: measurementsForRepair, profiles: FIT_PROFILES },
        provenance
      );
      if (second.ok) {
        program = second.program;
        plan = repaired.plan;
      } else {
        compileIssues = second.issues;
      }
    }
  }

  if (!program) {
    // Подробности компилятора — в журнал сервера.
    console.warn("[red-thread] компиляция не сошлась", { issues: compileIssues });
    // Человеку показываем, что именно не сошлось: замечания компилятора
    // actionable — по ним видно, какую долю или какую мерку поправить.
    const failure = `Не получилось посчитать выкройку: ${issueList(compileIssues).join("; ")}`;
    emit({ t: "error", message: failure });
    return { pattern: null, plan, program: null, trace, failure };
  }

  // ── Шаг 6: построение ───────────────────────────────────────────────────
  let spec: DesignSpec;
  try {
    spec = DesignSpecSchema.parse(
      buildRedThreadSpec(input, plan.garmentLabel, requestedClass ?? undefined)
    );
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Параметры изделия не проходят проверку.";
    console.warn("[red-thread] спецификация изделия не прошла проверку", { reason });
    const failure =
      "Не получилось собрать параметры изделия. Опишите замысел подробнее или поправьте его в форме.";
    emit({ t: "error", message: failure });
    return { pattern: null, plan, program, trace, failure };
  }

  // Pre-gate: проверка требований класса против объявленных параметров спецификации
  const preGate = checkClassSpecPreGate(spec, requestedClass ?? undefined);
  if (!preGate.ok) {
    for (const issue of preGate.issues) {
      emit({ t: "qc", level: issue.level, code: issue.code, human: issue.human, pieces: issue.pieces });
    }
    let failure = preGate.issues.map((i) => i.human).join("; ");
    if (preGate.suggestedClass) {
      const suggestedLabel = garmentClassLabel(preGate.suggestedClass as any);
      failure += ` Рекомендуемый класс: «${suggestedLabel}». Уточните замысел или смените класс.`;
    } else {
      failure += ` Подходящего класса в базе нет. Уточните замысел.`;
    }
    emit({ t: "error", message: failure });
    return { pattern: null, plan, program, trace, failure };
  }

  let pieces: PatternPiece[];
  let qc: QcReport;
  try {
    const built = runProgram(program, { spec, measurements });
    pieces = built.pieces;
    qc = built.qc;
  } catch (err) {
    // Подробности — в журнал сервера. Человеку отдавать текст исключения
    // нельзя: «Не удалось построить детали: TypeError…» — это техническая
    // ошибка вместо ответа. Наружу идёт просьба уточнить замысел, а в
    // журнале остаётся причина, по которой чинить.
    console.warn("[red-thread] детали не собрались", {
      reason: err instanceof Error ? err.message : "причина неизвестна",
    });
    const failure = describeBuildFailure(err);
    emit({ t: "error", message: failure });
    return { pattern: null, plan, program, trace, failure };
  }

  const patternId = "red-thread";
  const pattern: PatternSet = {
    id: patternId,
    spec,
    measurementSetId: "measurements",
    pieces,
    version: 1,
    qc,
    // Provenance: выкройка построена нашей базой по программе, а не взята из
    // корпуса поставщика (§3.3). Без него выгрузка заблокирована (гейт 26).
    provenance: ownBaseProvenance({
      programId: program.blueprintId ?? "red-thread",
      measurements,
    }),
    seams: [],
  };

  emit({
    t: "artifact",
    patternId,
    version: 1,
    diff: {
      fromVersion: 0,
      toVersion: 1,
      changedPieces: pieces.map((piece) => piece.id),
      summary: `Собрана выкройка: ${pieces.length} деталей`,
    },
  });

  emit({
    t: "tool",
    agent: CONTROLLER_AGENT,
    name: "qc/check",
    args: { pieces: pieces.length, issues: qc.issues.length },
  });

  for (const issue of qc.issues) {
    emit({
      t: "qc",
      level: issue.level,
      code: issue.code,
      human: issue.human,
      pieces: issue.pieces,
    });
  }

  // Проверка QC: если есть ошибки — не публикуем и не выдаём «Готово»
  const hasErrors = qc.issues.some((issue) => issue.level === "error");
  const hasWarnings = qc.issues.some((issue) => issue.level === "warn");

  if (hasErrors) {
    // Ошибки QC: изделие не выдано, причины в трассе
    const errorMessages = qc.issues
      .filter((issue) => issue.level === "error")
      .map((issue) => issue.human);
    const failure = `Не выдано: ${errorMessages.join("; ")}`;
    emit({ t: "notice", agent: "Контролёр", message: failure });
    return { pattern, plan, program, trace, failure };
  }

  let pdfUrl = "";
  let pages = 0;
  if (deps.publish) {
    const published = await deps.publish(pieces, {
      garmentLabel: plan.garmentLabel,
      qc,
      provenance: pattern.provenance ?? null,
    });
    pdfUrl = published.pdfUrl;
    pages = published.pages;
  }

  // «Готово» при 0 страницах запрещено
  if (pages === 0) {
    const failure = "Не выдано: PDF не сформирован (0 страниц).";
    emit({ t: "notice", agent: "Контролёр", message: failure });
    return { pattern, plan, program, trace, failure };
  }

  emit({ t: "done", pdfUrl, pages, spec });

  return { pattern, plan, program, trace, failure: null };
}
