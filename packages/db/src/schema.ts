import {
  pgTable,
  pgSchema,
  text,
  jsonb,
  timestamp,
  index,
  uniqueIndex,
  integer,
  boolean,
} from "drizzle-orm/pg-core";

/**
 * Источник из интернета в том виде, в котором он хранится рядом с ответом.
 *
 * Повторяет Source из @shveyka/core, но объявлен здесь: пакет базы не должен
 * зависеть от формата ответа помощника.
 */
export type SourceRow = {
  title: string;
  url: string;
  snippet: string;
  date?: string;
};

/**
 * Запись каталога, попавшая в ответ: подпись, адрес страницы и настройки.
 *
 * Повторяет RelatedCard из @shveyka/core, но объявлен здесь: пакет базы не должен
 * зависеть от формата ответа помощника.
 */
export type RelatedRow = {
  label: string;
  href: string;
  /** Настройки машины для записи: подпись и значение. */
  settings?: { label: string; value: string }[];
};

// ============================================================================
// FABRICS
// ============================================================================

export const fabrics = pgTable(
  "fabrics",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    aliases: jsonb("aliases").$type<string[]>().notNull(),
    composition: text("composition").notNull(),
    category: text("category").notNull(),
    weight_class: text("weight_class").notNull(),
    density_min_gsm: integer("density_min_gsm").notNull(),
    density_max_gsm: integer("density_max_gsm").notNull(),
    stretch: text("stretch").notNull(),
    shrinkage_percent: integer("shrinkage_percent").notNull(),
    requires_decatizing: boolean("requires_decatizing").notNull(),
    suitable_for: jsonb("suitable_for").$type<string[]>().notNull(),
    default_machine_settings: jsonb("default_machine_settings").notNull(),
    recommended_edge_finish: jsonb("recommended_edge_finish").$type<string[]>().notNull(),
    difficulty_to_work_with: text("difficulty_to_work_with").notNull(),
    care_instructions: text("care_instructions").notNull(),
    common_issues: jsonb("common_issues").$type<string[]>().notNull(),
    photo_url: text("photo_url"),
    created_at: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updated_at: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("fabrics_weight_class_idx").on(table.weight_class),
    index("fabrics_category_idx").on(table.category),
    index("fabrics_stretch_idx").on(table.stretch),
    index("fabrics_suitable_for_idx").on(table.suitable_for),
  ]
);

// ============================================================================
// SEAMS
// ============================================================================

export const seams = pgTable(
  "seams",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    aliases: jsonb("aliases").$type<string[]>().notNull(),
    type: text("type").notNull(),
    difficulty: text("difficulty").notNull(),
    suitable_weight_classes: jsonb("suitable_weight_classes").$type<string[]>().notNull(),
    preferred_fabrics: jsonb("preferred_fabrics").$type<string[]>(),
    when_to_use: text("when_to_use").notNull(),
    default_machine_settings: jsonb("default_machine_settings").notNull(),
    steps: jsonb("steps").notNull(),
    common_mistakes: jsonb("common_mistakes").$type<string[]>().notNull(),
    variants: jsonb("variants"),
    diagram_url: text("diagram_url"),
    created_at: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updated_at: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("seams_type_idx").on(table.type),
    index("seams_difficulty_idx").on(table.difficulty),
    index("seams_suitable_weight_classes_idx").on(table.suitable_weight_classes),
  ]
);

// ============================================================================
// PROJECTS
// ============================================================================

export const projects = pgTable(
  "projects",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    category: text("category").notNull(),
    garment_type: text("garment_type").notNull(),
    difficulty: text("difficulty").notNull(),
    estimated_time_hours: jsonb("estimated_time_hours").notNull(),
    required_seams: jsonb("required_seams").$type<string[]>().notNull(),
    recommended_fabrics: jsonb("recommended_fabrics").$type<string[]>().notNull(),
    recommended_weight_classes: jsonb("recommended_weight_classes").$type<string[]>().notNull(),
    fabric_amount_formula: text("fabric_amount_formula").notNull(),
    seam_allowances: jsonb("seam_allowances").notNull(),
    materials: jsonb("materials").notNull(),
    steps: jsonb("steps").notNull(),
    final_checklist: jsonb("final_checklist").$type<string[]>().notNull(),
    pattern_source: jsonb("pattern_source"),
    created_at: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updated_at: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("projects_garment_type_idx").on(table.garment_type),
    index("projects_difficulty_idx").on(table.difficulty),
    index("projects_required_seams_idx").on(table.required_seams),
  ]
);

// ============================================================================
// CONVERSATIONS
// ============================================================================

export const conversations = pgTable("conversations", {
  id: text("id").primaryKey(),
  // Заголовок берётся из первого сообщения диалога, поэтому пустой диалог
  // остаётся без названия.
  title: text("title"),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updated_at: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

// ============================================================================
// MESSAGES
// ============================================================================

export const messages = pgTable(
  "messages",
  {
    id: text("id").primaryKey(),
    conversation_id: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    content: text("content").notNull(),
    // Записи каталога («тип/slug»), попавшие в контекст ответа ассистента.
    // По ним в открытом заново диалоге ссылки на каталог снова становятся
    // кликабельными — как в том ответе, который был только что получен.
    context_slugs: jsonb("context_slugs").$type<string[]>().notNull().default([]),
    // Режим работы, в котором получен ответ: поиск, рассуждение или ресёрч.
    // Для обычных ответов по каталогу остаётся пустым.
    mode: text("mode"),
    // Источники из интернета, на которые опирается ответ.
    // Хранятся вместе с сообщением, чтобы в открытом заново диалоге
    // список источников остался под ответом.
    sources: jsonb("sources").$type<SourceRow[]>().notNull().default([]),
    // Вопросы, которые модель предложила задать дальше: интерфейс показывает
    // их кнопками под ответом. Хранятся вместе с сообщением, чтобы в открытом
    // заново диалоге кнопки остались, как были при получении ответа.
    follow_ups: jsonb("follow_ups").$type<string[]>().notNull().default([]),
    // Записи каталога, попавшие в ответ: интерфейс показывает их карточками.
    related: jsonb("related").$type<RelatedRow[]>().notNull().default([]),
    created_at: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("messages_conversation_id_idx").on(table.conversation_id),
    index("messages_created_at_idx").on(table.created_at),
  ]
);

// ============================================================================
// MEASUREMENTS
// ============================================================================

/**
 * Профиль мерок в том виде, в котором он лежит в базе.
 *
 * Повторяет MeasurementProfile из @shveyka/core/pattern/profile, но объявлен
 * здесь: пакет базы не должен зависеть от формата ответа помощника, а
 * значения профиля — это данные, а не контракт интерфейса.
 */
export type MeasurementProfileRow = {
  /** Единицы значений: мм, см или дюймы. */
  units: "mm" | "cm" | "inch";
  /** Мерки: «ключ → число» в единицах `units`. */
  values: Record<string, number>;
  /** Откуда взялись мерки. */
  source: "manual" | "bot" | "photo" | "derived";
  /** Пометки: оценка, правка человека, подозрение на ошибку. */
  flags: string[];
  /** Сведения о фигуре, которые не выводятся из обхватов. */
  shape?: {
    type: "hourglass" | "pear" | "apple" | "rectangle" | "triangle";
    hipProjection: "high" | "normal" | "low";
    pelvisWidth: "wide" | "medium" | "narrow";
  };
};

/**
 * Мерки хранятся плоской таблицей, а не в виде пар «название — значение».
 *
 * В приложении мерки заполняет один человек для себя, набор значений
 * фиксирован (обхват груди, талии, бёдер, рост), и разбирать их по названиям
 * приходилось бы только в одном месте — в форме и в подсказках ассистента.
 * Плоская таблица даёт одну строку, у которой все поля опциональны, и не
 * требует справочника названий.
 *
 * Колонка `profile` добавляет полный набор мерок студии выкроек: глубины,
 * длины до пола, обхват бедра и сведения о фигуре. Старые записи остаются
 * валидными: полей `bust`, `waist`, `hip`, `height` по-прежнему хватает,
 * а профиль для них просто пуст.
 */
export const measurements = pgTable("measurements", {
  id: text("id").primaryKey(),
  bust: integer("bust"),
  waist: integer("waist"),
  hip: integer("hip"),
  height: integer("height"),
  /** Полный профиль мерок студии: ключи, значения, флаги и тип фигуры. */
  profile: jsonb("profile").$type<MeasurementProfileRow | null>(),
  updated_at: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

// ============================================================================
// AGENT RUNS
// ============================================================================

/**
 * Запуск агентов студии выкроек.
 *
 * В `trace` лежит трасса событий (план → инструмент → артефакт → замечание
 * контролёра → готово). Трасса — единственное, что показывает человеку, как
 * получилась выкройка, поэтому её можно перечитать позже и показать заново.
 */
export const agentRuns = pgTable(
  "agent_runs",
  {
    id: text("id").primaryKey(),
    /** Изделие, которое собирали. */
    garment: text("garment").notNull(),
    /** Идентификатор выкройки, если она уже сохранена. */
    pattern_id: text("pattern_id").references(() => patterns.id, { onDelete: "set null" }),
    /** Как закончился запуск: done или failed. */
    status: text("status").notNull(),
    /** События трассы. */
    trace: jsonb("trace").$type<unknown[]>().notNull(),
    /** Модель, которая дала пояснения контролёра. */
    model: text("model"),
    /** Расход токенов. */
    usage: jsonb("usage").$type<{
      promptTokens: number;
      completionTokens: number;
      totalTokens: number;
    } | null>(),
    created_at: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("agent_runs_created_at_idx").on(table.created_at),
    // Ссылка на выкройку ищется часто: по ней открывают трассу и PDF.
    index("agent_runs_pattern_id_idx").on(table.pattern_id),
  ]
);

// ============================================================================
// MESSAGE FEEDBACK
// ============================================================================

/**
 * Оценка ответа помощника: одна на сообщение (повторная оценка заменяет
 * прежнюю). В context_slugs лежат записи каталога, попавшие в контекст ответа, —
 * по ним видно, где поиск контекста недобирает.
 */
export const messageFeedback = pgTable(
  "message_feedback",
  {
    id: text("id").primaryKey(),
    message_id: text("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    rating: text("rating").notNull(),
    comment: text("comment"),
    context_slugs: jsonb("context_slugs").$type<string[]>().notNull(),
    created_at: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("message_feedback_message_id_uq").on(table.message_id),
    index("message_feedback_rating_idx").on(table.rating),
  ]
);

// ============================================================================
// SEWN ITEMS
// ============================================================================

/** Журнал сшитых вещей: из него считаются итоги года и экономия. */
export const sewnItems = pgTable(
  "sewn_items",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    fabric_slug: text("fabric_slug"),
    // Рубли целым числом: копейки в домашнем учёте не нужны.
    cost: integer("cost").notNull(),
    market_price: integer("market_price"),
    // Подарок не считается в экономии: его себестоимость — не выгода.
    gift: boolean("gift").notNull().default(false),
    sewn_at: timestamp("sewn_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("sewn_items_sewn_at_idx").on(table.sewn_at)]
);

// ============================================================================
// CONTACT REQUESTS
// ============================================================================

/**
 * Обращения через форму на сайте: предложения, жалобы и вопросы владельцу.
 *
 * Письмо уходит на почту владельца, но остаётся и в базе: если почта не
 * настроена или письмо затерялось, обращение всё равно можно прочитать и
 * ответить.
 */
export const contactRequests = pgTable(
  "contact_requests",
  {
    id: text("id").primaryKey(),
    /** Тема обращения: suggestion, problem, bug, question, other. */
    topic: text("topic").notNull(),
    /** Как обращаться к человеку. Может быть пустым. */
    name: text("name"),
    /** Почта или телеграм для ответа. Может быть пустым. */
    contact: text("contact"),
    /** Текст обращения. */
    message: text("message").notNull(),
    /** Страница сайта, с которой пришло обращение. */
    page: text("page"),
    /** Отправлено ли письмо на почту владельца. */
    emailed: boolean("emailed").notNull().default(false),
    created_at: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("contact_requests_created_at_idx").on(table.created_at),
    index("contact_requests_topic_idx").on(table.topic),
  ]
);

// ============================================================================
// AI USAGE
// ============================================================================

/**
 * Расход токенов по обращениям к помощнику.
 *
 * По этой таблице владелец видит, кто пользовался помощником, каким режимом
 * и сколько токенов на это ушло. Запись появляется на каждый ответ: и для
 * сайта, и для Telegram-бота — бот спрашивает тот же API.
 */
export const aiUsage = pgTable(
  "ai_usage",
  {
    id: text("id").primaryKey(),
    /**
     * Кто спрашивал: `tg:<id>` для Telegram-бота, `web:<id>` для сайта.
     * Идентификатор анонимный: личных данных человека тут нет.
     */
    user_key: text("user_key").notNull(),
    /** Как обращаться к человеку, если это известно (имя или ник в Telegram). */
    user_label: text("user_label"),
    /** Откуда пришёл запрос: `web` или `bot`. */
    source: text("source").notNull(),
    /** Чем воспользовались: `catalog`, `search`, `reason` или `research`. */
    feature: text("feature").notNull(),
    /** Режим ответа: `short`, `steps` или `why`. */
    mode: text("mode"),
    /** Модель, которая дала ответ. */
    model: text("model"),
    /** Токены вопроса вместе с системным промтом и контекстом. */
    prompt_tokens: integer("prompt_tokens").notNull().default(0),
    /** Токены ответа. */
    completion_tokens: integer("completion_tokens").notNull().default(0),
    /** Всего токенов. */
    total_tokens: integer("total_tokens").notNull().default(0),
    /** Счётчик пришёл от провайдера или посчитан приблизительно. */
    estimated: boolean("estimated").notNull().default(false),
    /** Ответ взят из кэша: модель не звали, токены не потрачены. */
    cached: boolean("cached").notNull().default(false),
    /** Диалог, в котором был задан вопрос. */
    conversation_id: text("conversation_id"),
    created_at: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("ai_usage_created_at_idx").on(table.created_at),
    index("ai_usage_user_key_idx").on(table.user_key),
    index("ai_usage_feature_idx").on(table.feature),
  ]
);

// ============================================================================
// PRINT JOBS
// ============================================================================

/**
 * Заказ на печать выкройки.
 *
 * Запись появляется, когда выкройку собрали в PDF и отдали человеку: через
 * бота или со страницы студии. По ней видно, что именно выдавали, кому и
 * когда — и можно отдать тот же файл ещё раз.
 *
 * `pdf_path` — путь к файлу на диске сервера. Сам файл живёт отдельно от
 * таблицы: база хранит заказ, а не картинку.
 */
export const printJobs = pgTable(
  "print_jobs",
  {
    id: text("id").primaryKey(),
    /** Кто заказал: `tg:<id>` для Telegram-бота, `web:<id>` для сайта. */
    user_key: text("user_key").notNull(),
    /** Изделие, которое напечатали. */
    garment: text("garment").notNull(),
    /** Выкройка, если заказ вырос из сохранённой. */
    pattern_id: text("pattern_id").references(() => patterns.id, { onDelete: "set null" }),
    /** Формат печати: `a4-butt`, `a4-bleed`, `a0`, `projector`. */
    format: text("format"),
    /** Спецификация, по которой строили. */
    spec: jsonb("spec").$type<Record<string, unknown>>().notNull(),
    /** Мерки, по которым строили, миллиметры. */
    measurements: jsonb("measurements").$type<Record<string, number>>().notNull(),
    /** Сколько страниц в PDF. */
    pages: integer("pages"),
    /** Где лежит файл. */
    pdf_path: text("pdf_path"),
    /** Как прошло: `issued` — выдан, `delivered` — доставлен, `failed` — не вышло. */
    status: text("status").notNull().default("issued"),
    /** Что пошло не так, если не удалось. */
    error: text("error"),
    created_at: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    delivered_at: timestamp("delivered_at", { withTimezone: true }),
  },
  (table) => [
    index("print_jobs_created_at_idx").on(table.created_at),
    index("print_jobs_user_key_idx").on(table.user_key),
    index("print_jobs_pattern_id_idx").on(table.pattern_id),
  ]
);

// ============================================================================
// BOOK CHUNKS
// ============================================================================

/**
 * Куски исторических книг: то, по чему ищется «а как в книге».
 *
 * Книгу нарезают на куски по печатным страницам, и каждый кусок хранит
 * триграммы своего текста. Поиск идёт по триграммам, а не по словам: в трёх
 * книгах из семи слова в OCR слиплись, и обычный поиск по словам там не
 * работает вовсе.
 *
 * Найденное показывают человеку как цитату с номером страницы, поэтому важен
 * именно **печатный** номер страницы, а не номер скана.
 */
export const bookChunks = pgTable(
  "book_chunks",
  {
    /** Идентификатор куска: книга, номер скана и номер куска на странице. */
    id: text("id").primaryKey(),
    /** Книга, из которой взят кусок: идентификатор из каталога книг. */
    book: text("book").notNull(),
    /** Печатный номер страницы (не номер скана). */
    page: integer("page").notNull(),
    /** Раздел книги, если кусок попал в него. */
    chapter: text("chapter"),
    /** Текст куска — его и цитируют. */
    text: text("text").notNull(),
    /** Нормализованный текст: по нему ищется. */
    norm: text("norm").notNull(),
    /** Триграммы нормализованного текста: по ним ищется в базе. */
    tri: text("tri").array().notNull(),
    created_at: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    // GIN по триграммам: без него поиск перебирал бы все куски подряд.
    index("book_chunks_tri_idx").using("gin", table.tri),
    // Страница книги: по ней находят куски одной страницы.
    index("book_chunks_book_page_idx").on(table.book, table.page),
    // Список книг, по которым куски есть.
    index("book_chunks_book_idx").on(table.book),
  ]
);

// ============================================================================
// STUDIO: DESIGN SPECS, PATTERNS, PATTERN VERSIONS
// ============================================================================

/**
 * Замысел изделия: спецификация и мерки, из которых выкройка строится.
 *
 * Это «вход» студии. Спецификация отвечает на вопрос «что шьём и с какой
 * посадкой», мерки — «с какого размера». Хранятся вместе, потому что вместе
 * они и дают выкройку: по одной спецификации без мерок построить нечего.
 *
 * Мерки лежат здесь же, а не только ссылкой на профиль, потому что студия
 * работает с теми мерками, которые человек ввёл прямо сейчас, ещё не
 * сохраняя их в профиль.
 */
export const designSpecs = pgTable(
  "design_specs",
  {
    id: text("id").primaryKey(),
    /** Кто придумал: `tg:<id>` для бота, `web:<id>` для сайта. */
    user_key: text("user_key").notNull(),
    /** Изделие, к которому относится спецификация. */
    garment: text("garment").notNull(),
    /** Спецификация изделия. */
    spec: jsonb("spec").$type<Record<string, unknown>>().notNull(),
    /** Мерки, по которым строили, миллиметры. */
    measurements: jsonb("measurements").$type<Record<string, number>>().notNull(),
    created_at: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("design_specs_user_key_idx").on(table.user_key),
    index("design_specs_created_at_idx").on(table.created_at),
  ]
);

/**
 * Выкройка: результат построения по спецификации.
 *
 * Ссылается на замысел (`spec_id`), на мерки (`measurement_set_id` — если мерки
 * сохранены в профиль) и на рецепт, которым построена. Здесь же лежит отчёт
 * контролёра: по нему видно, что было замечание и чем оно кончилось.
 */
export const patterns = pgTable(
  "patterns",
  {
    id: text("id").primaryKey(),
    /** Замысел, из которого выкройка собрана. */
    spec_id: text("spec_id").notNull(),
    /** Профиль мерок, если мерки сохранены. */
    measurement_set_id: text("measurement_set_id"),
    /** Рецепт, которым построена выкройка. */
    recipe: text("recipe").notNull(),
    /**
     * Версия рецепта (semver) на момент построения.
     *
     * Версия геометрии хранится рядом, но она не говорит, каким кодом
     * построена: после правки рецепта старая выкройка выглядит иначе при той
     * же версии. Версия рецепта делает расхождение объяснимым.
     */
    recipe_version: text("recipe_version"),
    /** Номер версии: каждая правка параметров — новая версия. */
    version: integer("version").notNull().default(1),
    /** Отчёт контролёра по этой версии. */
    qc: jsonb("qc").$type<Record<string, unknown>>(),
    /**
     * Отчёт независимого движка (OpenSloper) по этой версии.
     *
     * Наше построение — первый источник истины, внешний движок — второе
     * мнение: он строит свою основу из тех же мерок, и здесь лежит разница
     * чисел. Пусто, если движок недоступен или его не запускали.
     */
    qc_report_opensloper: jsonb("qc_report_opensloper").$type<Record<string, unknown>>(),
    created_at: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("patterns_spec_id_idx").on(table.spec_id),
    index("patterns_created_at_idx").on(table.created_at),
  ]
);

/**
 * Версия выкройки: сами детали.
 *
 * Детали хранятся как данные (контуры, припуски, долевые, надсечки), а не как
 * картинка: из одних и тех же данных собирается и SVG, и PDF, и DXF. `svg`
 * хранит готовую отрисовку, чтобы не пересобирать её ради показа.
 *
 * `created_by` отвечает, кто предложил версию: `agent` — поправка
 * контролёра, `user` — правка человека на канвасе.
 */
export const patternVersions = pgTable(
  "pattern_versions",
  {
    id: text("id").primaryKey(),
    /** Выкройка, к которой относится версия. */
    pattern_id: text("pattern_id").notNull(),
    /** Номер версии. */
    version: integer("version").notNull(),
    /** Детали выкройки. */
    pieces: jsonb("pieces").$type<unknown[]>().notNull(),
    /** Готовый SVG чертежа. */
    svg: text("svg"),
    /**
     * Снимок спецификации на момент этой версии.
     *
     * `design_specs.spec` хранит текущее состояние и перезаписывается, поэтому
     * версию нельзя воспроизвести по нему: нужен снимок того, что именно
     * строилось. С мерками из `design_specs.measurements` этого достаточно.
     */
    spec_snapshot: jsonb("spec_snapshot").$type<Record<string, unknown>>(),
    /**
     * Параметры печати версии: формат, отражение деталей, заголовок.
     *
     * PDF — производная: чтобы после перезапуска собрать тот же файл, нужно
     * знать, как он печатался. Сами байты здесь не хранятся — только то, по чему
     * экспортёр собирает файл заново.
     */
    print_params: jsonb("print_params").$type<Record<string, unknown>>(),
    /** Кто предложил версию: `agent` или `user`. */
    created_by: text("created_by").notNull(),
    created_at: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("pattern_versions_pattern_id_idx").on(table.pattern_id),
    uniqueIndex("pattern_versions_pattern_version_idx").on(table.pattern_id, table.version),
  ]
);

// ============================================================================
// FIT IDENTITY
// ============================================================================

/**
 * Анонимный субъект — тот, кто пришёл (A12, §10.10).
 *
 * Схема `fit` отделена от `public`: в ней то, что относится к фигуре
 * человека, а не к каталогу. Записывается только анонимный идентификатор —
 * ни имени, ни мерок; мерки лежат в своих таблицах и привязаны к субъекту.
 *
 * Пока идентификатора нет, все посетители сайта — один человек: квоты,
 * «мои выкройки» и удаление по запросу субъекта не работают. Миграция с
 * разделением задним числом запрещена (§10.10), поэтому идентификатор
 * заводится с первого дня.
 */
export const fitIdentities = pgSchema("fit").table(
  "identity",
  {
    /** Идентификатор субъекта: `sub_<uuid>` для сайта, `tg:<id>` для бота. */
    id: text("id").primaryKey(),
    /** Откуда пришёл: `web` или `bot`. */
    source: text("source").notNull().default("web"),
    /** Когда субъект появился впервые. */
    created_at: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    /** Когда субъект был виден в последний раз. */
    last_seen_at: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("fit_identity_last_seen_idx").on(table.last_seen_at)]
);

// ============================================================================
// MOCKUP JOURNAL
// ============================================================================

/**
 * Журнал примерки макета — третья часть комплекта макета (§8.5).
 *
 * Макет — единственный судья «село/не село», и его вывод нельзя выбросить:
 * без записи о том, что человек увидел на макете и что после этого поменял,
 * профиль посадки не собрать. Поэтому журнал — append-only лог: записи
 * добавляются и не перезаписываются, а свод по журналу считается на лету
 * (`fitReport` в @shveyka/core/mockup/report) — иначе свод рано или поздно
 * разойдётся с записями.
 *
 * Схема `fit`, а не `public`: в ней то, что относится к фигуре человека и его
 * изделию, а не к каталогу (та же мысль, что в `fitIdentities`).
 */
export const mockupEvents = pgSchema("fit").table(
  "mockup_events",
  {
    /** Идентификатор записи журнала. */
    id: text("id").primaryKey(),
    /** Дизайн, к которому относится запись: «freesewing:jaeger». */
    design_id: text("design_id").notNull(),
    /**
     * Кому принадлежит запись: анонимный идентификатор субъекта.
     *
     * Журнал макета — запись о фигуре конкретного человека, поэтому он
     * привязан к субъекту так же, как «мои выкройки» (§10.10): два разных
     * посетителя не должны видеть записи друг друга, а по запросу человека
     * его записи должны удаляться.
     */
    subject_id: text("subject_id").notNull(),
    /** Стадия работы, на которой сделан вывод: `print`, `cut`, `assemble`, `fit`. */
    stage: text("stage").notNull(),
    /** Вердикт человека: `ok`, `issue`, `blocked`. */
    verdict: text("verdict").notNull(),
    /** Что не так — своими словами. */
    note: text("note").notNull().default(""),
    /** Что померили на макете: имя мерки → миллиметры. */
    measured: jsonb("measured").$type<Record<string, number>>().notNull().default({}),
    /**
     * Структурированная дельта параметров: ручка → новое значение.
     *
     * Формат тот же, что у события `fit-delta` лога намерений (§Б.1): дельта
     * программы, а не свободный текст. Именно из неё потом собирается профиль
     * посадки, поэтому она лежит числами, а не словами.
     */
    delta: jsonb("delta").$type<Record<string, number>>().notNull().default({}),
    /** Ссылка на фото макета: фото остаётся у человека, мы храним только имя. */
    photo_ref: text("photo_ref"),
    /** Кто записал: `user`, `fit` или `system`. */
    actor: text("actor").notNull().default("user"),
    /** Когда записали. */
    created_at: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    // Журнал читают по дизайну: свод по макету собирается целиком по нему.
    index("mockup_events_design_idx").on(table.design_id),
    // Чужие записи не показываем: выборка всегда по своему субъекту.
    index("mockup_events_subject_idx").on(table.subject_id),
    // Общий список журнала — по свежести.
    index("mockup_events_created_idx").on(table.created_at),
  ]
);
