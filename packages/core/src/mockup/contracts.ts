import { z } from "zod";

/**
 * Контракты комплекта макета (§8.5 конституции V5.1).
 *
 * Макет — единственный судья «село/не село»: его нельзя подменить ни зелёным
 * CI, ни сравнением выкройки с выкройкой. Поэтому комплект макета — это не
 * «ещё один PDF», а связка из трёх вещей, которые до сих пор были разрознены:
 *
 * - **чертёж** — наш PDF 1:1 с раскладкой и припуском;
 * - **протокол** — что проверить и в каком порядке, чтобы «не село» превратилось
 *   в измеримое утверждение, а не в «ну, вроде не село»;
 * - **журнал** — что человек увидел на макете и что он после этого поменял.
 *
 * Всё это — контракт, а не текст в компоненте: журнал должен пережить смену
 * версии ядра и остаться читаемым, а чек-лист — сравнимым между изделиями.
 */

/**
 * Стадия макета.
 *
 * Стадии идут в порядке работы человека: сначала печать, потом крой, потом
 * сборка, потом примерка. «Шить» не отдельная стадия: примерка на сборе —
 * это уже ответ на вопрос «село ли».
 */
export const MockupStageSchema = z.enum(["print", "cut", "assemble", "fit"]);
export type MockupStage = z.infer<typeof MockupStageSchema>;

/** Стадии в порядке прохождения — так чек-лист и печатается, и читается. */
export const MOCKUP_STAGES: MockupStage[] = ["print", "cut", "assemble", "fit"];

/** Название стадии для человека. */
export const MOCKUP_STAGE_LABELS: Record<MockupStage, string> = {
  print: "Печать",
  cut: "Крой",
  assemble: "Сборка",
  fit: "Примерка",
};

/**
 * Вердикт человека по проверке.
 *
 * `ok` — прошло; `issue` — видно, что не так, но макет продолжают шить;
 * `blocked` — дальше идти нельзя (например, калибровка печати не сошлась).
 */
export const MockupVerdictSchema = z.enum(["ok", "issue", "blocked"]);
export type MockupVerdict = z.infer<typeof MockupVerdictSchema>;

/**
 * Проверка протокола макета.
 *
 * Проверка отвечает на три вопроса: **когда** (стадия), **как** (чем мерить) и
 * **что должно получиться**. Без последнего пункта проверка превращается в
 * «посмотрите, нравится ли», а это ровно тот режим, который конституция называет
 * самосогласованностью.
 */
export const MockupCheckSchema = z.object({
  /** Идентификатор проверки: «print-scale», «fit-shoulder». */
  id: z.string().min(1),
  /** Стадия, на которой проверка выполняется. */
  stage: MockupStageSchema,
  /** Что проверяем — коротко. */
  title: z.string().min(1),
  /** Как проверяем: чем и что делаем. */
  how: z.string().min(1),
  /** Что должно получиться, если всё в порядке. */
  expected: z.string().min(1),
  /**
   * Блокирующая ли проверка.
   *
   * Блокирующая означает: не прошла — макет не состоялся, дальше результат
   * недействителен (например, печать «подогнана под страницу»).
   */
  blocking: z.boolean(),
});
export type MockupCheck = z.infer<typeof MockupCheckSchema>;

/** Материал детали — тот же словарь, что и в контракте выкройки. */
export const MockupMaterialSchema = z.enum(["main", "lining", "interfacing"]);
export type MockupMaterial = z.infer<typeof MockupMaterialSchema>;

/**
 * Деталь в комплекте макета.
 *
 * Только то, что нужно перед кроем: сколько резать, из какой ткани, какие
 * размеры получились и где долевая. Никакой геометрии: чертёж уже напечатан.
 */
export const MockupPieceSchema = z.object({
  /** Номер детали на чертеже. */
  pieceNumber: z.number().int().nonnegative(),
  /** Название для человека: «Перед», «Рукав». */
  name: z.string().min(1),
  /** Сколько вырезать: «резать 2». */
  cutCount: z.number().int().nonnegative(),
  /** Кроится по сгибу. */
  onFold: z.boolean(),
  /** Из какой ткани кроить. */
  material: MockupMaterialSchema,
  /** Габариты детали по контуру: ширина, миллиметры. */
  widthMm: z.number().nonnegative(),
  /** Габариты детали по контуру: высота, миллиметры. */
  heightMm: z.number().nonnegative(),
  /** Припуск на швы, миллиметры. */
  seamAllowanceMm: z.number().nonnegative(),
  /** Сколько надсечек на детали: их надо перенести при раскрое. */
  notches: z.number().int().nonnegative(),
  /** Есть ли долевая: кроить «по нити» или «накрест». */
  hasGrainline: z.boolean(),
});
export type MockupPiece = z.infer<typeof MockupPieceSchema>;

/**
 * Раскрой по материалу.
 *
 * Отдельно по ткани: подкладка и прокладка идут своей тканью, и если этого не
 * сказать, человек раскроет всё из основной, а потом обнаружит, что подкладки
 * не хватило.
 */
export const MockupCutPlanSchema = z.object({
  /** Материал. */
  material: MockupMaterialSchema,
  /** Название для человека: «Основная ткань». */
  label: z.string().min(1),
  /** Номера деталей, которые кроются из этого материала. */
  pieceNumbers: z.array(z.number().int().nonnegative()),
  /** Ширина полотна, миллиметры. */
  fabricWidthMm: z.number().positive(),
  /** Расход полотна по раскладке, миллиметры. */
  lengthMm: z.number().nonnegative(),
});
export type MockupCutPlan = z.infer<typeof MockupCutPlanSchema>;

/**
 * Шаг сборки.
 *
 * Порядок пошива выводится из графа швов топологической сортировкой (§Б.2):
 * сначала швы, которые соединяют разные группы деталей, и только потом шов,
 * замыкающий группу в кольцо. Замыкать кольцо раньше нельзя — потом в него
 * не попадёшь.
 *
 * Статус шага честный: `planned` — шов подтверждён источником, `unverifiable` —
 * парность шва нечем подтвердить (у формы поставщика нет машинно-читаемого
 * соответствия точек шва, CT-2/CT-3).
 */
export const AssemblyStepSchema = z.object({
  /** Порядковый номер шага. */
  order: z.number().int().positive(),
  /** Что делаем: «Соединить полочку и спинку по боковому шву». */
  title: z.string().min(1),
  /** Подробности шага для человека. */
  description: z.string().min(1),
  /** Номера деталей, которые в этом шаге участвуют. */
  pieceNumbers: z.array(z.number().int().nonnegative()),
  /** Статус честности шага. */
  status: z.enum(["planned", "unverifiable"]),
  /** Пояснение для человека, если статус не `planned`. */
  note: z.string().optional(),
});
export type AssemblyStep = z.infer<typeof AssemblyStepSchema>;

/** План печати: что печатать и по чему потом сверять. */
export const MockupPrintPlanSchema = z.object({
  /** Формат печати: «a4-butt», «a0», «projector». */
  format: z.string().min(1),
  /**
   * Всего страниц в PDF.
   *
   * Не заполнено — значит, PDF ещё не собран: страницы не выдумываются, план
   * честно говорит, что объём печати пока не измерен.
   */
  pages: z.number().int().nonnegative().optional(),
  /** Сколько из них — тайлы с деталями. */
  tilePages: z.number().int().nonnegative().optional(),
  /** Ширина полотна раскладки, миллиметры. */
  sheetWidthMm: z.number().nonnegative().optional(),
  /** Высота полотна раскладки, миллиметры. */
  sheetHeightMm: z.number().nonnegative().optional(),
  /** Ширина ткани, из которой кроют, миллиметры. */
  fabricWidthMm: z.number().positive(),
  /** Сторона калибровочного квадрата, миллиметры. */
  calibrationSquareMm: z.number().positive(),
  /** Допуск калибровки, миллиметры. */
  calibrationToleranceMm: z.number().nonnegative(),
});
export type MockupPrintPlan = z.infer<typeof MockupPrintPlanSchema>;

/**
 * Статус комплекта: что мешает, о чём предупреждаем и чего не смогли проверить.
 *
 * Три списка вместо одного флага «готово/не готово»: ошибка контролёра и
 * непроверяемый шов — разные вещи, и человек должен видеть разницу.
 */
export const MockupStatusSchema = z.object({
  /** Что запрещает макет: ошибки контролёра. */
  blockers: z.array(z.string()),
  /** О чём предупреждаем: уменьшенный припуск, долевая и прочее. */
  warnings: z.array(z.string()),
  /** Что нечем проверить: парность швов без источника соответствия. */
  unverifiable: z.array(z.string()),
});
export type MockupStatus = z.infer<typeof MockupStatusSchema>;

/**
 * Комплект макета целиком.
 *
 * Это то, что человек получает по ссылке «комплект макета»: детали, раскрой,
 * порядок сборки, чек-лист, план печати и честный статус.
 */
export const MockupPlanSchema = z.object({
  /** Идентификатор дизайна: «freesewing:jaeger». */
  designId: z.string().min(1),
  /** Название для человека: «Жакет (Jaeger)». */
  designLabel: z.string().min(1),
  /** Откуда форма: «freesewing», «own-base». */
  source: z.string().min(1),
  /** Строка происхождения: чья это форма. */
  attribution: z.string().min(1),
  /** Детали комплекта. */
  pieces: z.array(MockupPieceSchema),
  /** Раскрой по материалам. */
  cutPlan: z.array(MockupCutPlanSchema),
  /** Порядок сборки. */
  assembly: z.array(AssemblyStepSchema),
  /** Протокол проверок. */
  checklist: z.array(MockupCheckSchema),
  /** План печати. */
  print: MockupPrintPlanSchema,
  /** Статус комплекта. */
  status: MockupStatusSchema,
});
export type MockupPlan = z.infer<typeof MockupPlanSchema>;

/**
 * Наблюдение по макету — одна запись журнала.
 *
 * Это событие лога намерений (§Б.1, тип `fit-delta`): из таких записей потом
 * собирается профиль посадки. Поэтому запись хранит не «впечатление», а
 * измеримое: вердикт по стадии, что померили и какие параметры решили
 * поменять.
 */
export const FitObservationSchema = z.object({
  /** Идентификатор записи. */
  id: z.string().min(1),
  /** Дизайн, к которому относится наблюдение: «freesewing:jaeger». */
  designId: z.string().min(1),
  /** Стадия, на которой сделан вывод. */
  stage: MockupStageSchema,
  /** Вердикт человека. */
  verdict: MockupVerdictSchema,
  /** Что не так — своими словами. */
  note: z.string().default(""),
  /** Что померили на макете: имя мерки → миллиметры. */
  measured: z.record(z.string(), z.number()).default({}),
  /**
   * Структурированная дельта параметров: ручка → новое значение.
   *
   * Формат тот же, что у события `fit-delta` в логе намерений (§Б.1): дельта
   * программы, а не свободный текст. Именно из неё потом собирается профиль.
   */
  delta: z.record(z.string(), z.number()).default({}),
  /** Ссылка на фото макета: фото остаётся у человека, мы храним только имя. */
  photoRef: z.string().nullable().default(null),
  /** Кто записал: человек или система. */
  actor: z.enum(["user", "fit", "system"]).default("user"),
  /** Когда записали. */
  createdAt: z.string().min(1),
});
export type FitObservation = z.infer<typeof FitObservationSchema>;

/**
 * Тело новой записи журнала — то, что приходит от человека.
 *
 * Отдельно от самой записи: у записи есть идентификатор и время, а их назначает
 * база. Схема лежит в ядре, чтобы веб не проверял тело сам: правило проверки
 * одно на всех, иначе веб и база будут сходиться по-разному.
 */
export const MockupObservationInputSchema = z.object({
  /** Изделие, к которому относится наблюдение. */
  designId: z.string().min(1).max(120),
  /** Стадия, на которой сделан вывод. */
  stage: MockupStageSchema,
  /** Вердикт человека. */
  verdict: MockupVerdictSchema,
  /** Что не так — своими словами. */
  note: z.string().max(2000).optional(),
  /** Что померили: имя мерки → миллиметры. */
  measured: z.record(z.string(), z.number()).optional(),
  /** Дельта параметров: ручка → новое значение. */
  delta: z.record(z.string(), z.number()).optional(),
  /** Ссылка на фото макета. */
  photoRef: z.string().max(300).nullable().optional(),
});
export type MockupObservationInput = z.infer<typeof MockupObservationInputSchema>;

/**
 * Свод по журналу: что макет показал.
 *
 * Считается из записей, а не хранится: правило одно — факты живут в записях,
 * своды считаются, иначе они разъезжаются.
 */
export const FitReportSchema = z.object({
  /** Дизайн. */
  designId: z.string().min(1),
  /** Сколько записей. */
  observations: z.number().int().nonnegative(),
  /** Сколько записей со статусом «прошло». */
  passed: z.number().int().nonnegative(),
  /** Сколько записей с проблемой. */
  issues: z.number().int().nonnegative(),
  /** Сколько записей блокирующих. */
  blocked: z.number().int().nonnegative(),
  /** Проблемы по стадиям: стадия → число записей с проблемой. */
  issuesByStage: z.record(z.string(), z.number()),
});
export type FitReport = z.infer<typeof FitReportSchema>;
