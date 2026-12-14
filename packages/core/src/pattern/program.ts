import { z } from "zod";
import { MEASUREMENT_KEYS, MEASUREMENT_LABELS } from "./measurements";
import {
  ARCHETYPES,
  BLUEPRINTS,
  DEFAULT_SEAM_ALLOWANCE_MM,
  PRESETS,
  STANDARD_SEAM_ALLOWANCES,
  type ArchetypeId,
  type ArchetypeSpec,
} from "./archetypes";
import type { EaseTable } from "./contracts";
import { CreaseSpecSchema } from "./contracts";

/**
 * Программа построения выкройки.
 *
 * Это то, чем замысел человека превращается в чертёж.
 *
 * Главное правило системы: геометрию считает код, а не модель. Поэтому
 * программа построения — не «список точек», а **правила**: параметр детали
 * связан либо с меркой человека, либо с именованным профилем свободы, либо с
 * долей мерки. Модель выбирает архетип и правила; миллиметры появляются
 * только здесь, в коде, и только из мерок конкретного человека.
 *
 * Поэтому «юбка из каталога» и «юбка, которую человек описал словами» —
 * это один и тот же механизм: список архетипов и набор правил. Разница в
 * том, кто выбрал правила: каталог или модель после исследования.
 */

// ============================================================================
// СВЯЗЫ ПАРАМЕТРОВ С МЕРКАМИ
// ============================================================================

/** Часть фигуры, к которой относится профиль свободы. */
export const ProfileSlotSchema = z.enum(["bust", "waist", "hip", "length"]);

export type ProfileSlot = z.infer<typeof ProfileSlotSchema>;

/**
 * Откуда берётся значение параметра.
 *
 * - `measurement` — сама мерка человека (плюс, по желанию, прибавка из
 *   профиля свободы: «талия + 40 мм классической свободы»);
 * - `profile` — именованная прибавка из профиля, заданного кодом;
 * - `ratio` — доля мерки («низ в 2,5 раза шире талии»): безразмерная
 *   величина, из которой код сам получает миллиметры;
 * - `count` — целое число (число секторов, число частей);
 * - `enum` — одно из закрытого списка значений.
 *
 * Числа в миллиметрах модель не пишет: у `ratio` есть только доля, у
 * `measurement` — имя мерки. Проверка диапазонов — в компиляторе.
 */
export const ParamBindingSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("measurement"),
      /** Ключ мерки: «waist», «hip», «bust»… */
      of: z.string().min(1),
      /** Профиль свободы, прибавляемый к мерке. */
      plusProfile: z.object({ profile: z.string().min(1), slot: ProfileSlotSchema }).optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("profile"),
      profile: z.string().min(1),
      slot: ProfileSlotSchema,
    })
    .strict(),
  z
    .object({
      kind: z.literal("ratio"),
      /** Ключ мерки, доля которой берётся. */
      of: z.string().min(1),
      /** Доля: 1 — ровно мерка, 2.5 — в 2,5 раза больше. */
      value: z.number(),
      /** Прибавка профиля свободы к полученному значению. */
      plusProfile: z.object({ profile: z.string().min(1), slot: ProfileSlotSchema }).optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("count"),
      value: z.number().int().min(1).max(24),
    })
    .strict(),
  z
    .object({
      kind: z.literal("enum"),
      value: z.string().min(1).max(40),
    })
    .strict(),
  z
    .object({
      kind: z.literal("preset"),
      /** Имя константы из `PRESETS`: значения заданы кодом. */
      name: z.string().min(1).max(60),
    })
    .strict(),
]);

export type ParamBinding = z.infer<typeof ParamBindingSchema>;

// ============================================================================
// ПЛАН: ЧТО ПРИДУМАЛА МОДЕЛЬ
// ============================================================================

/** Деталь в плане: архетип и правила её параметров. */
export const PartPlanSchema = z.object({
  /** Идентификатор детали: «front», «sleeve-left»… */
  id: z.string().min(1).max(40),
  /** Роль детали в изделии: «полочка», «спинка», «рукав», «пояс». */
  role: z.string().min(1).max(60),
  /** Архетип: какое геометрическое семейство строим. */
  archetype: z.string().min(1).max(40),
  /** Параметры детали и их связи с мерками. */
  params: z.record(z.string(), ParamBindingSchema),
  /** Припуск на швы, миллиметры. */
  seamAllowanceMm: z.number().min(0).max(40).optional(),
  /** Сколько раз кроить деталь. */
  cutCount: z.number().int().min(1).max(8).optional(),
  /** Кроится по сгибу. */
  onFold: z.boolean().optional(),
  /**
   * Из какой ткани кроить деталь.
   *
   * Без этого поля модель не может сказать «эта деталь — из подкладки», и
   * подкладка снова оказывается «просто деталью с названием» (см. `D8`
   * разбора сессии T). Поле необязательное: старые планы остаются валидными.
   */
  material: z.enum(["main", "lining", "interfacing"]).optional(),
});

export type PartPlan = z.infer<typeof PartPlanSchema>;

/**
 * План построения: ответ модели на замысел человека.
 *
 * Это ещё не выкройка: здесь нет ни одного миллиметра, только правила.
 * Компилятор превращает план в программу с числами — и только там, где
 * числа выведены из мерок конкретного человека.
 */
export const DraftingPlanSchema = z.object({
  /** Как изделие называется для человека: «Юбка-миди с оборками». */
  garmentLabel: z.string().min(2).max(80),
  /** Исходный замысел: как человек это сформулировал. */
  intent: z.string().min(1).max(2000),
  /**
   * Ключ изделия каталога, если изделие каталожное: «trousers».
   *
   * Поле необязательное: старые планы остаются валидными. Но по нему видно,
   * что человек просил каталожное изделие, — и тогда чертёж строится книжным
   * рецептом, а не набором архетипов.
   */
  garmentKey: z.string().min(1).max(60).optional(),
  /**
   * Складка и стрелка — если изделие их знает.
   *
   * Необязательное поле: у юбки складки нет, и план без этого поля — обычный
   * план.
   */
  crease: CreaseSpecSchema.optional(),
  /** Схема-основа, если план опирается на неё. */
  blueprintId: z.string().min(1).max(60).optional(),
  /**
   * Класс изделия, который построил этот план.
   *
   * Модель называет класс, чтобы его можно было сверить с тем, что просил
   * человек. Расхождение — это подмена класса, и конвейер отказывает до
   * построения, а не строит чужое изделие.
   *
   * Поле необязательное: план без класса остаётся валидным, но тогда класс
   * определяется по построенным деталям, и проверка «обязательные элементы»
   * работает с фактом.
   */
  garmentClass: z
    .enum([
      "pencil-skirt",
      "gored-skirt",
      "a-line-dress",
      "fitted-jacket",
      "boxy-jacket",
      "elastic-skirt",
      "straight-dress",
      "shirt-dress",
      "blouse",
      "pillowcase",
      "curtains",
      "bedding",
    ])
    .optional(),
  /** Детали изделия. */
  parts: z.array(PartPlanSchema).min(1).max(24),
  /** Заметка для человека: что модель поняла и что взяла из источников. */
  notes: z.string().max(2000).optional(),
});

export type DraftingPlan = z.infer<typeof DraftingPlanSchema>;

// ============================================================================
// ПРОГРАММА: ПЛАН, ПЕРЕСЧИТАННЫЙ В МИЛЛИМЕТРЫ
// ============================================================================

/** Деталь программы: архетип и посчитанные параметры. */
export const ResolvedPartSchema = z.object({
  id: z.string(),
  role: z.string(),
  archetype: z.string(),
  /** Посчитанные параметры: миллиметры, счётчики или именованные значения. */
  params: z.record(z.string(), z.union([z.number(), z.string()])),
  /** Как каждый параметр связан с мерками: чтобы человек мог проверить. */
  bindings: z.record(z.string(), ParamBindingSchema),
  seamAllowanceMm: z.number(),
  cutCount: z.number().int(),
  onFold: z.boolean(),
  /** Материал детали: основная ткань, подкладка или прокладка. */
  material: z.enum(["main", "lining", "interfacing"]).optional(),
});

export type ResolvedPart = z.infer<typeof ResolvedPartSchema>;

/** Источник, на который опирался план. */
export const ProvenanceSourceSchema = z.object({
  title: z.string(),
  url: z.string(),
  snippet: z.string().optional(),
});

export type ProvenanceSource = z.infer<typeof ProvenanceSourceSchema>;

/**
 * Программа построения: готовая к исполнению инструкция для кода.
 *
 * В отличие от плана, здесь есть числа. Их вычислил компилятор — из мерок
 * человека, профилей свободы и долей, заданных правилами.
 */
export const DraftingProgramSchema = z.object({
  /** Название изделия для человека. */
  garmentLabel: z.string(),
  /** Схема-основа, если использовалась. */
  blueprintId: z.string().nullable(),
  /** Детали с посчитанными параметрами. */
  parts: z.array(ResolvedPartSchema).min(1),
  /** Откуда пришли решения и что модель поняла. */
  provenance: z.object({
    sources: z.array(ProvenanceSourceSchema),
    notes: z.string(),
  }),
});

export type DraftingProgram = z.infer<typeof DraftingProgramSchema>;

// ============================================================================
// КОМПИЛЯТОР
// ============================================================================

/** Что нужно компилятору, чтобы посчитать миллиметры. */
export type CompileContext = {
  /** Мерки человека в миллиметрах. */
  measurements: Record<string, number>;
  /** Профили свободы: именованные наборы прибавок, заданные кодом. */
  profiles?: Record<string, EaseTable>;
};

/** Замечание компилятора: что в плане не сходится. */
export type CompileIssue = {
  /** Деталь, к которой относится замечание. */
  partId: string;
  /** Параметр, если замечание к параметру. */
  param?: string;
  /** Что не так — по-русски и без внутренних деталей. */
  message: string;
};

/** Результат компиляции. */
export type CompileResult =
  | { ok: true; program: DraftingProgram }
  | { ok: false; issues: CompileIssue[] };

/** Известные ключи мерок — строкой, чтобы сравнивать без приведения типов. */
const KNOWN_MEASUREMENTS = new Set<string>(MEASUREMENT_KEYS);

/**
 * Считает значение параметра по правилу.
 *
 * Возвращает `null`, если правило выполнить нельзя: мерки нет или профиля
 * нет. Причина попадает в замечания компилятора, а не в текст ошибки.
 */
export function resolveBinding(
  binding: ParamBinding,
  context: CompileContext
): number | string | null {
  switch (binding.kind) {
    case "measurement": {
      const base = context.measurements[binding.of];
      if (typeof base !== "number" || !Number.isFinite(base)) return null;
      if (!binding.plusProfile) return base;
      const offset = profileOffset(context, binding.plusProfile.profile, binding.plusProfile.slot);
      if (offset === null) return null;
      return base + offset;
    }
    case "profile": {
      return profileOffset(context, binding.profile, binding.slot);
    }
    case "ratio": {
      const base = context.measurements[binding.of];
      if (typeof base !== "number" || !Number.isFinite(base)) return null;
      const value = base * binding.value;
      if (!binding.plusProfile) return value;
      const offset = profileOffset(context, binding.plusProfile.profile, binding.plusProfile.slot);
      if (offset === null) return null;
      return value + offset;
    }
    case "count":
    case "enum":
      return binding.value;
    case "preset": {
      const value = PRESETS[binding.name];
      return typeof value === "number" ? value : null;
    }
  }
}

/**
 * Прибавка профиля свободы, миллиметры.
 *
 * Слот профиля («waist») отыскивается по ключу «waistMm»: профили описаны
 * так же, как `EaseTable`, — с суффиксом единиц измерения.
 */
function profileOffset(
  context: CompileContext,
  profileName: string,
  slot: ProfileSlot
): number | null {
  const profile = context.profiles?.[profileName];
  if (!profile) return null;
  const value = profile[`${slot}Mm` as keyof EaseTable];
  return typeof value === "number" ? value : null;
}

/**
 * Доля от другого параметра детали: «расклешение в полтора раза от ширины
 * верха».
 *
 * Ссылка вида `param:topWidthMm` позволяет одному правилу опираться на
 * результат другого. Порядок считания задан архетипом, поэтому результат
 * детерминирован.
 */
function resolveParamRatio(
  binding: Extract<ParamBinding, { kind: "ratio" }>,
  params: Record<string, number | string>,
  context: CompileContext
): number | null {
  const sourceName = binding.of.slice("param:".length);
  const source = params[sourceName];
  if (typeof source !== "number") return null;
  const value = source * binding.value;
  if (!binding.plusProfile) return value;
  const offset = profileOffset(context, binding.plusProfile.profile, binding.plusProfile.slot);
  if (offset === null) return null;
  return value + offset;
}

/** Проверка: значение параметра в допустимых границах архетипа. */
function checkRange(spec: ArchetypeSpec, param: string, value: number | string): string | null {
  const paramSpec = spec.params.find((item) => item.name === param);
  if (!paramSpec) {
    return `Архетип «${spec.label}» не знает параметра «${param}».`;
  }
  if (paramSpec.unit === "enum") {
    const allowed = paramSpec.enumValues ?? [];
    if (!allowed.includes(String(value))) {
      return `Параметр «${param}» должен быть одним из: ${allowed.join(", ")}.`;
    }
    return null;
  }
  if (typeof value !== "number") {
    return `Параметр «${param}» должен быть числом.`;
  }
  if (paramSpec.unit === "count" && !Number.isInteger(value)) {
    return `Параметр «${param}» должен быть целым числом.`;
  }
  if (paramSpec.min !== undefined && value < paramSpec.min) {
    return `Параметр «${param}»: ${Math.round(value)} мм — меньше минимума ${paramSpec.min} мм.`;
  }
  if (paramSpec.max !== undefined && value > paramSpec.max) {
    return `Параметр «${param}»: ${Math.round(value)} мм — больше максимума ${paramSpec.max} мм.`;
  }
  return null;
}

/**
 * Компилирует план в программу: считает миллиметры и проверяет всё, что можно
 * проверить.
 *
 * Компилятор — это та часть архитектуры, которая «обвязывает» совет модели:
 * неизвестный архетип, недопустимая доля, мерка не из того списка или
 * параметр вне диапазона — всё это отсекается здесь, до геометрии. Модель
 * не может провести в чертёж ни одного числа, которое не выведено из мерок
 * человека, профиля или ограниченной доли.
 */
export function compilePlan(
  plan: DraftingPlan,
  context: CompileContext,
  provenance: { sources?: ProvenanceSource[]; notes?: string } = {}
): CompileResult {
  const issues: CompileIssue[] = [];
  const parts: ResolvedPart[] = [];

  const seenIds = new Set<string>();

  for (const part of plan.parts) {
    if (seenIds.has(part.id)) {
      issues.push({ partId: part.id, message: `Две детали с одинаковым именем «${part.id}».` });
      continue;
    }
    seenIds.add(part.id);

    const spec = ARCHETYPES[part.archetype as ArchetypeId];
    if (!spec) {
      issues.push({
        partId: part.id,
        message: `Неизвестный архетип «${part.archetype}». Доступные: ${Object.values(ARCHETYPES)
          .map((item) => item.label)
          .join(", ")}.`,
      });
      continue;
    }

    const params: Record<string, number | string> = {};
    const bindings: Record<string, ParamBinding> = {};

    // Параметры считаются в два прохода. Сначала — те, что опираются только
    // на мерки человека; потом — те, что ссылаются на другой параметр детали
    // («расклешение в полтора раза от ширины верха»). Порядок внутри прохода
    // задаёт архетип, поэтому результат детерминирован.
    for (const pass of [false, true]) {
      for (const paramSpec of spec.params) {
        if (params[paramSpec.name] !== undefined) continue;
        const binding = part.params[paramSpec.name];
        if (!binding) continue;

        const fromParam = binding.kind === "ratio" && binding.of.startsWith("param:");
        if (fromParam !== pass) continue;

        if (!paramSpec.sources.includes(binding.kind)) {
          issues.push({
            partId: part.id,
            param: paramSpec.name,
            message: `Параметр «${paramSpec.name}» нельзя задавать так (${binding.kind}). Допустимо: ${paramSpec.sources.join(", ")}.`,
          });
          continue;
        }

        if (binding.kind === "measurement" || (binding.kind === "ratio" && !fromParam)) {
          if (!KNOWN_MEASUREMENTS.has(binding.of)) {
            issues.push({
              partId: part.id,
              param: paramSpec.name,
              message: `Мерка «${binding.of}» неизвестна системе. Доступные: ${MEASUREMENT_KEYS.join(", ")}.`,
            });
            continue;
          }
          if (typeof context.measurements[binding.of] !== "number") {
            issues.push({
              partId: part.id,
              param: paramSpec.name,
              message: `Мерка «${MEASUREMENT_LABELS[binding.of as keyof typeof MEASUREMENT_LABELS] ?? binding.of}» не указана — укажите её в форме.`,
            });
            continue;
          }
        }

        if (
          binding.kind === "ratio" &&
          paramSpec.ratioMin !== undefined &&
          paramSpec.ratioMax !== undefined
        ) {
          if (binding.value < paramSpec.ratioMin || binding.value > paramSpec.ratioMax) {
            issues.push({
              partId: part.id,
              param: paramSpec.name,
              message: `Доля «${paramSpec.name}»: ${binding.value} — вне диапазона ${paramSpec.ratioMin}–${paramSpec.ratioMax}.`,
            });
            continue;
          }
        }

        const value = fromParam
          ? resolveParamRatio(binding, params, context)
          : resolveBinding(binding, context);
        if (value === null) {
          issues.push({
            partId: part.id,
            param: paramSpec.name,
            message: `Не удалось посчитать параметр «${paramSpec.name}».`,
          });
          continue;
        }

        const rangeIssue = checkRange(spec, paramSpec.name, value);
        if (rangeIssue) {
          issues.push({ partId: part.id, param: paramSpec.name, message: rangeIssue });
          continue;
        }

        params[paramSpec.name] = value;
        bindings[paramSpec.name] = binding;
      }
    }

    // Обязательные параметры: без них деталь не собрать, и это надо сказать.
    for (const paramSpec of spec.params) {
      if (!paramSpec.required) continue;
      if (params[paramSpec.name] !== undefined) continue;
      issues.push({
        partId: part.id,
        param: paramSpec.name,
        message: `У детали «${part.role}» нет параметра «${paramSpec.name}» (${paramSpec.description}).`,
      });
    }

    // Лишние параметры — это тихая ошибка модели: лучше сказать, чем молча
    // выбросить, потому что человек потом не поймёт, откуда взялась деталь.
    for (const name of Object.keys(part.params)) {
      if (!spec.params.some((item) => item.name === name)) {
        issues.push({
          partId: part.id,
          param: name,
          message: `Архетип «${spec.label}» не имеет параметра «${name}» — он проигнорирован.`,
        });
      }
    }

    // Припуск на швы: модель выбирает из стандартных значений, а не пишет
    // своё число в миллиметрах.
    let seamAllowanceMm = DEFAULT_SEAM_ALLOWANCE_MM;
    if (part.seamAllowanceMm !== undefined) {
      if (!(STANDARD_SEAM_ALLOWANCES as readonly number[]).includes(part.seamAllowanceMm)) {
        issues.push({
          partId: part.id,
          message: `Припуск на швы должен быть одним из: ${STANDARD_SEAM_ALLOWANCES.join(", ")} мм.`,
        });
        continue;
      }
      seamAllowanceMm = part.seamAllowanceMm;
    }

    parts.push({
      id: part.id,
      role: part.role,
      archetype: spec.id,
      params,
      bindings,
      seamAllowanceMm: seamAllowanceMm,
      cutCount: part.cutCount ?? 1,
      onFold: part.onFold ?? false,
      ...(part.material ? { material: part.material } : {}),
    });
  }

  if (issues.length > 0) {
    return { ok: false, issues };
  }

  return {
    ok: true,
    program: {
      garmentLabel: plan.garmentLabel,
      blueprintId: plan.blueprintId ?? null,
      parts,
      provenance: {
        sources: provenance.sources ?? [],
        notes: provenance.notes ?? plan.notes ?? "",
      },
    },
  };
}

/**
 * Схема-основа как план: детали схемы и их правила по умолчанию.
 *
 * Это честный запасной путь: если модель не справилась с замыслом, изделие
 * всё равно можно собрать — по схеме, правила которой заданы кодом.
 */
export function planFromBlueprint(
  blueprintId: string,
  options: { garmentLabel?: string; intent?: string } = {}
): DraftingPlan {
  const blueprint = BLUEPRINTS[blueprintId];
  if (!blueprint) {
    throw new Error(`Схема «${blueprintId}» неизвестна.`);
  }
  const parts: PartPlan[] = blueprint.parts.map((part, index) => ({
    id: `${part.archetype}-${index + 1}`,
    role: part.role,
    archetype: part.archetype,
    params: part.params as Record<string, ParamBinding>,
    ...(part.onFold === undefined ? {} : { onFold: part.onFold }),
    ...(part.cutCount === undefined ? {} : { cutCount: part.cutCount }),
    ...(part.material === undefined ? {} : { material: part.material }),
    ...(part.seamAllowanceMm === undefined ? {} : { seamAllowanceMm: part.seamAllowanceMm }),
  }));
  return {
    garmentLabel: options.garmentLabel ?? blueprint.label,
    intent: options.intent ?? blueprint.summary,
    blueprintId: blueprint.id,
    parts,
    notes: blueprint.summary,
  };
}

/**
 * Каталог архетипов и схем — в компактном виде.
 *
 * Это то, что уходит в промпт модели: она выбирает архетип и пишет правила,
 * а не миллиметры.
 */
export function archetypeCatalog(): {
  archetypes: {
    id: string;
    label: string;
    summary: string;
    params: {
      name: string;
      unit: string;
      sources: readonly string[];
      min?: number;
      max?: number;
      ratioMin?: number;
      ratioMax?: number;
      required: boolean;
      description: string;
    }[];
  }[];
  blueprints: { id: string; label: string; summary: string; parts: number }[];
} {
  return {
    archetypes: Object.values(ARCHETYPES).map((spec) => ({
      id: spec.id,
      label: spec.label,
      summary: spec.summary,
      params: spec.params.map((param) => ({
        name: param.name,
        unit: param.unit,
        sources: param.sources,
        ...(param.min === undefined ? {} : { min: param.min }),
        ...(param.max === undefined ? {} : { max: param.max }),
        ...(param.ratioMin === undefined ? {} : { ratioMin: param.ratioMin }),
        ...(param.ratioMax === undefined ? {} : { ratioMax: param.ratioMax }),
        required: param.required,
        description: param.description,
      })),
    })),
    blueprints: Object.values(BLUEPRINTS).map((blueprint) => ({
      id: blueprint.id,
      label: blueprint.label,
      summary: blueprint.summary,
      parts: blueprint.parts.length,
    })),
  };
}

/**
 * Проверка готовой программы: то же, что делает компилятор, но для программы,
 * которая уже посчитана.
 *
 * Нужна на границе с внешним миром: программа может прийти из хранилища или
 * из другой версии кода, и перед исполнением её надо убедиться, что она
 * пригодна.
 */
export function validateProgram(program: unknown): {
  ok: boolean;
  program?: DraftingProgram;
  issues: CompileIssue[];
} {
  const parsed = DraftingProgramSchema.safeParse(program);
  if (!parsed.success) {
    return {
      ok: false,
      issues: [
        {
          partId: "program",
          message: "Программа построения не проходит проверку: неверная структура.",
        },
      ],
    };
  }
  const issues: CompileIssue[] = [];
  for (const part of parsed.data.parts) {
    const spec = ARCHETYPES[part.archetype as ArchetypeId];
    if (!spec) {
      issues.push({
        partId: part.id,
        message: `Неизвестный архетип «${part.archetype}».`,
      });
      continue;
    }
    for (const paramSpec of spec.params) {
      if (!paramSpec.required) continue;
      const value = part.params[paramSpec.name];
      if (value === undefined) {
        issues.push({
          partId: part.id,
          param: paramSpec.name,
          message: `Нет параметра «${paramSpec.name}».`,
        });
        continue;
      }
      const rangeIssue = checkRange(spec, paramSpec.name, value);
      if (rangeIssue) {
        issues.push({ partId: part.id, param: paramSpec.name, message: rangeIssue });
      }
    }
  }
  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, program: parsed.data, issues };
}
