import { z } from "zod";
import { chat, modelChain, type ChatTurn, type ModelChain } from "../ai/llm";
import { emptyUsage, type TokenUsage } from "../ai/usage";
import { DesignSpecSchema, type DesignSpec, type QcIssue } from "../pattern/contracts";

/**
 * Агент-«Контролёр»: объясняет замечания проверки и предлагает правку.
 *
 * Проверку выполняет код: в миллиметрах модель врёт уверенно, и доверять ей
 * числам нельзя. Но человеку замечание без объяснения бесполезно, а
 * «исправь» без указания, что именно менять, — тем более.
 *
 * Поэтому у контролёра ровно две обязанности:
 * 1. объяснить замечание обычным языком: что не так и почему это важно;
 * 2. предложить правку — только параметрами спецификации, без единого
 *    нового числа в миллиметрах.
 *
 * Геометрию агент не трогает: числа считает код.
 */

/**
 * Правка спецификации, которую контролёр имеет право предложить.
 *
 * `garment` исключён намеренно: смена изделия — это не правка, а другой
 * заказ, и потерять изделие по ошибке модели нельзя.
 */
export const ControllerPatchSchema = DesignSpecSchema.partial().omit({ garment: true });

/** Ответ контролёра по одному замечанию. */
export const ControllerAdviceSchema = z.object({
  /** Код замечания из отчёта контролёра. */
  code: z.string().min(1),
  level: z.enum(["error", "warn", "info"]),
  /** Объяснение для человека: что не так и что делать. */
  explanation: z.string().min(1).max(1200),
  /** Правка параметрами; без неё замечание просто объясняется. */
  patch: ControllerPatchSchema.optional(),
});

export type ControllerAdvice = z.infer<typeof ControllerAdviceSchema>;

/** Ответ контролёра по всему отчёту. */
export const ControllerAnswerSchema = z.object({
  advices: z.array(ControllerAdviceSchema).min(1).max(20),
});

export type ControllerAnswer = z.infer<typeof ControllerAnswerSchema>;

/** Что контролёру нужно для работы. */
export type ControllerInput = {
  /** Замечания проверки: код посчитал, модель только объясняет. */
  issues: QcIssue[];
  /** Текущая спецификация изделия. */
  spec: DesignSpec;
  /** Мерки в миллиметрах — контекст для объяснения. */
  measurements?: Record<string, number>;
  /** Название изделия для человека. */
  garmentLabel?: string;
};

/** Что контролёр вернул. */
export type ControllerResult = {
  advices: ControllerAdvice[];
  /** Модель, которая ответила; `null` — обошлись без модели. */
  model: string | null;
  /**
   * Что не удалось, если не удалось.
   *
   * Отдельное поле, а не часть текста: человек должен видеть, что объяснение
   * дал код, а не модель, иначе припишет модели лишнего.
   */
  degraded: string | null;
  /**
   * Ответ дала платная модель, потому что бесплатные были недоступны.
   *
   * Человек должен знать: ответ работает, но идёт дольше и стоит денег.
   */
  paidFallback: boolean;
  /** Расход токенов. */
  usage: TokenUsage;
};

/**
 * Системный промт контролёра.
 *
 * Главное в нём — запрет считать: модель получает готовые числа и должна
 * говорить о них, а не выводить свои.
 */
export const CONTROLLER_SYSTEM_PROMPT = [
  "Ты — контролёр швейной студии. Тебе прислали замечания проверки выкройки, которые нашёл код.",
  "",
  "Твоя работа:",
  "1. Объяснить каждое замечание обычным языком для домашней швеи: что не так, почему это важно и что делать.",
  "2. Если замечание можно устранить сменой параметра изделия — предложить этот параметр в поле `patch`.",
  "",
  "Железные правила:",
  "- Ты не считаешь геометрию. Все числа в замечаниях уже посчитаны кодом в миллиметрах — не пересчитывай их и не придумывай новых.",
  "- В `patch` разрешены только поля: silhouette, waistFinish, dartPlacement, sleeve, collar, closure, lengthMm, flare, seamAllowanceMm, easeProfile, fabric.",
  '- Значение `patch` — это новый параметр, а не изменение на несколько сантиметров. Например, easeProfile: "classic" вместо "loose".',
  "- Если одним параметром замечание не устраняется, оставь `patch` пустым и объясни, что нужно поправить в мерках или в рецепте.",
  '- Отвечай строго одним объектом JSON без пояснений вокруг: {"advices":[{"code":"...","level":"error|warn|info","explanation":"...","patch":{...}}]}',
  "- В объяснении не упоминай «я», «модель» и «алгоритм» — говори с человеком о выкройке.",
  "",
  "Тон: спокойный и конкретный, без снисходительности. Одно-два предложения на замечание.",
].join("\n");

/**
 * Собирает сообщения для модели.
 *
 * В промт уходят только те замечания, которые человек и так увидит, и
 * текущая спецификация: никакого сырого чертежа и никаких секретов.
 */
export function buildControllerMessages(input: ControllerInput): ChatTurn[] {
  const lines: string[] = [];

  lines.push(`Изделие: ${input.garmentLabel ?? input.spec.garment}.`);
  lines.push("Параметры изделия:");
  for (const [key, value] of Object.entries(input.spec)) {
    if (value === undefined || value === null) continue;
    lines.push(`- ${key}: ${typeof value === "object" ? JSON.stringify(value) : String(value)}`);
  }

  if (input.measurements && Object.keys(input.measurements).length > 0) {
    const merged = Object.entries(input.measurements)
      .map(([key, value]) => `${key} ${Math.round(value)} мм`)
      .join(", ");
    lines.push(`Мерки: ${merged}.`);
  }

  lines.push("");
  lines.push("Замечания проверки:");
  for (const issue of input.issues) {
    const source = issue.source ? ` (${issue.source.book}, стр. ${issue.source.page})` : "";
    lines.push(`- [${issue.level}] ${issue.code}: ${issue.human}${source}`);
  }

  lines.push("");
  lines.push("Объясни каждое замечание и предложи правку параметром, где это возможно.");

  return [
    { role: "system", content: CONTROLLER_SYSTEM_PROMPT },
    { role: "user", content: lines.join("\n") },
  ];
}

/**
 * Достаёт JSON из ответа модели.
 *
 * Модель иногда оборачивает JSON в блок кода или добавляет слова вокруг.
 * Ищем первый объект и разбираем только его: лишний текст — не повод
 * отказывать человеку в объяснении.
 */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;

  const start = candidate.indexOf("{");
  if (start < 0) return null;

  // Ищем конец объекта по балансу скобок: в строке могут быть «}» внутри
  // текста объяснения.
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < candidate.length; index += 1) {
    const char = candidate[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(candidate.slice(start, index + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/**
 * Разбирает и проверяет ответ контролёра.
 *
 * Возвращает `null`, если ответ не проходит схему: модель ответила не тем
 * и не о чём — тогда показываем объяснения из кода.
 */
export function parseControllerAnswer(text: string): ControllerAnswer | null {
  const raw = extractJson(text);
  if (!raw) return null;
  const parsed = ControllerAnswerSchema.safeParse(raw);
  if (!parsed.success) return null;
  return parsed.data;
}

/**
 * Объяснения без модели: замечание проверки само по себе понятно.
 *
 * Это запасной путь, а не замена: контролёр должен досказать, что делать
 * и почему это важно для конкретного человека, но когда модель недоступна,
 * лучше показать точные формулировки кода, чем ничего.
 */
export function deterministicAdvice(issues: QcIssue[]): ControllerAdvice[] {
  return issues.map((issue) => ({
    code: issue.code,
    level: issue.level,
    explanation: issue.human,
  }));
}

/** Что можно подменить при вызове контролёра. */
export type ControllerDeps = {
  /** Вызов модели — по умолчанию общий клиент пайплайна. */
  chat?: typeof chat;
  /** Цепочка моделей: по умолчанию — рассуждающая. */
  models?: ModelChain;
};

/**
 * Спрашивает модель и проверяет ответ.
 *
 * Один повтор: модель, вернувшая не-JSON, часто отвечает корректно, если
 * сказать ей про формат ещё раз. Дальше повторять бессмысленно — лучше
 * показать объяснения кода.
 */
export async function runController(
  input: ControllerInput,
  deps: ControllerDeps = {}
): Promise<ControllerResult> {
  const fallback = deterministicAdvice(input.issues);
  const empty = emptyUsage();

  if (input.issues.length === 0) {
    return { advices: [], model: null, degraded: null, paidFallback: false, usage: empty };
  }

  const call = deps.chat ?? chat;
  const models = deps.models ?? modelChain("reason");
  const messages = buildControllerMessages(input);

  let lastText = "";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const request: ChatTurn[] =
      attempt === 0
        ? messages
        : [
            ...messages,
            {
              role: "assistant",
              content: lastText.slice(0, 800),
            },
            {
              role: "user",
              content:
                "Ответ не разобран: нужен только JSON без пояснений. " +
                'Формат: {"advices":[{"code":"...","level":"warn","explanation":"...","patch":{}}]}',
            },
          ];

    let result;
    try {
      result = await call({
        models,
        messages: request,
        temperature: 0.2,
        maxTokens: 1200,
        provider: "controller",
      });
    } catch {
      return {
        advices: fallback,
        model: null,
        degraded: "Контролёр не ответил — показаны замечания проверки без пояснений.",
        paidFallback: false,
        usage: empty,
      };
    }

    lastText = result.text;
    const parsed = parseControllerAnswer(result.text);
    if (parsed) {
      // Ответ пришёл не по тем замечаниям — свои коды в него не пускаем.
      const known = new Set(input.issues.map((issue) => issue.code));
      const advices = parsed.advices.filter((advice) => known.has(advice.code));
      if (advices.length > 0) {
        return {
          advices,
          model: result.model,
          degraded: null,
          paidFallback: result.paidFallback,
          usage: result.usage ?? empty,
        };
      }
    }
  }

  return {
    advices: fallback,
    model: null,
    degraded: "Контролёр ответил не по схеме — показаны замечания проверки без пояснений.",
    paidFallback: false,
    usage: empty,
  };
}
