/**
 * Клиент LLM для режимов с интернетом.
 *
 * Провайдеров два, но моделей в цепочке несколько: если модель не ответила или
 * ответила пустотой, берётся следующая из цепочки. Это спасает и от перегрузки
 * бесплатного тарифа, и от неверно указанного идентификатора модели.
 *
 * Основной провайдер — relay: у него есть баланс, и через него же работает
 * обычный чат. APInex оставлен как запасной путь, но включается только явно
 * (WEB_LLM_PROVIDER=apinex): у его ключа баланса нет, и тратить на него
 * запросы по умолчанию незачем.
 */

import { parseProviderUsage, type TokenUsage } from "./usage";
import {
  isFreeModel,
  noteCheckInRequired,
  noteProviderFailure,
  noteProviderSuccess,
} from "./providerStatus";
import { DEFAULT_RELAY_BASE_URL } from "./providers";

/** Роль сообщения в диалоге с моделью. */
export type ChatRole = "system" | "user" | "assistant";

/** Одно сообщение диалога с моделью. */
export type ChatTurn = {
  role: ChatRole;
  content: string;
};

/** Цепочка моделей: пробуются по порядку, пока одна не ответит. */
export type ModelChain = readonly string[];

/** Назначение цепочки: быстрый ответ, рассуждение или планирование. */
export type ModelKind = "fast" | "reason" | "navigator";

/** Ошибка LLM: сеть, лимит или пустой ответ у всех моделей цепочки. */
export class LlmError extends Error {
  readonly model: string | undefined;
  /** HTTP-статус провайдера, если ошибка пришла от него. */
  readonly status: number | undefined;

  constructor(message: string, model?: string, status?: number) {
    super(message);
    this.name = "LlmError";
    this.model = model;
    this.status = status;
  }
}

const DEFAULT_BASE_URL = "https://api.apinex.bond/v1";
const DEFAULT_TIMEOUT_MS = 45_000;

/** Провайдер, через который идут запросы моделей. */
export type LlmProvider = {
  /** Имя провайдера для логов и для правил именования моделей. */
  name: "relay" | "apinex";
  /** Ключ доступа. */
  apiKey: string;
  /** Базовый адрес без пути `/chat/completions`. */
  baseUrl: string;
};

/**
 * Переменная с выбором провайдера режимов с интернетом.
 *
 * Значение по умолчанию — relay. APInex выбирается только явно: у его ключа
 * нет баланса, и молча тратить на него запросы нельзя.
 */
export const WEB_LLM_PROVIDER_ENV = "WEB_LLM_PROVIDER";

/** Имя провайдера, выбранного явно. */
function requestedProvider(env: Record<string, string | undefined>): "relay" | "apinex" {
  return env[WEB_LLM_PROVIDER_ENV]?.trim().toLowerCase() === "apinex" ? "apinex" : "relay";
}

/**
 * Ключ моделей: имя переменной и задан ли он.
 *
 * Служба одна, а переменных может быть две: relay основной, APInex — запасной,
 * и он включается только по явному выбору.
 */
export function providerKeyEnv(env: Record<string, string | undefined> = process.env): {
  name: string;
  present: boolean;
} {
  if (requestedProvider(env) === "apinex") {
    return { name: "APINEX_API_KEY", present: Boolean(env.APINEX_API_KEY?.trim()) };
  }
  return { name: "RELAY_API_KEY", present: Boolean(env.RELAY_API_KEY?.trim()) };
}

/**
 * Провайдер для режимов с интернетом.
 *
 * Relay — основной: у него есть баланс, и обычный чат работает через него же.
 * APInex подключается только по явному выбору в `WEB_LLM_PROVIDER`: у его
 * ключа баланса нет, и по умолчанию тратить на него запросы незачем.
 */
export function resolveProvider(
  env: Record<string, string | undefined> = process.env
): LlmProvider | null {
  if (requestedProvider(env) === "apinex") {
    const apinexKey = env.APINEX_API_KEY?.trim();
    if (!apinexKey) return null;
    const base = (env.APINEX_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, "");
    return { name: "apinex", apiKey: apinexKey, baseUrl: base };
  }
  const relayKey = env.RELAY_API_KEY?.trim();
  if (!relayKey) return null;
  const base = (env.RELAY_BASE_URL?.trim() || DEFAULT_RELAY_BASE_URL).replace(/\/+$/, "");
  return { name: "relay", apiKey: relayKey, baseUrl: `${base}/v1` };
}

/** Переменная окружения с ключом под роль. */
const ROLE_KEY_ENV: Record<ModelKind, string> = {
  /** Композитор: обычный ответ и поиск. */
  fast: "RELAY_KEY_COMPOSER",
  /** Рассуждение: разбор вопроса. */
  reason: "RELAY_KEY_REASON",
  /** Исследователь: работа с интернетом и планирование. */
  navigator: "RELAY_KEY_RESEARCHER",
};

/**
 * Ключ под роль.
 *
 * У каждой роли может быть свой ключ: композитор, рассуждение, исследователь.
 * Если ролевого ключа нет, берётся общий `RELAY_API_KEY`.
 */
export function roleApiKey(
  kind: ModelKind | undefined,
  env: Record<string, string | undefined> = process.env
): string | undefined {
  if (!kind) return undefined;
  return env[ROLE_KEY_ENV[kind]]?.trim() || undefined;
}

/**
 * Имя модели для провайдера.
 *
 * У APInex модели называются `free/gpt-6-luna`, у relay — `gpt-6-luna`. Имя в
 * цепочке хранится в виде relay, а провайдеру отдаётся в его виде.
 */
export function modelForProvider(model: string, provider: LlmProvider["name"]): string {
  if (provider === "apinex") {
    return model.startsWith("free/") ? model : `free/${model}`;
  }
  return model.replace(/^free\//, "");
}

/**
 * Бесплатный тариф APInex отдаёт не больше 5 запросов в минуту, поэтому на
 * 429 запрос повторяется с паузой, а не падает сразу.
 */
const RATE_LIMIT_RETRIES = 2;
const DEFAULT_RATE_LIMIT_BACKOFF_MS = 4000;

/**
 * Ошибки, при которых запрос повторяют.
 *
 * 429 — упёрлись в лимит запросов. 502–524 — шлюз или его вышестоящий
 * провайдер временно не отвечают: такие сбои длятся секунды, и повтор
 * почти всегда проходит. Без повтора режим помощника падал целиком, хотя
 * через минуту тот же вопрос обрабатывался нормально.
 */
const RETRYABLE_STATUS = new Set([429, 502, 503, 504, 520, 521, 522, 523, 524]);

/** Пауза перед повтором: первая — базовая, вторая — вдвое длиннее. */
function rateLimitDelayMs(attempt: number): number {
  const raw = Number(process.env.LLM_RATE_LIMIT_BACKOFF_MS);
  const base = Number.isFinite(raw) && raw >= 0 ? raw : DEFAULT_RATE_LIMIT_BACKOFF_MS;
  return base * Math.pow(2, attempt);
}

/** Пауза в миллисекундах. */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Разбирает цепочку моделей из переменной окружения.
 *
 * Формат — список через запятую: `gpt-6-luna,qwen3.8-max`.
 */
export function parseModelChain(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

/**
 * Цепочка моделей по умолчанию.
 *
 * Используется, когда переменная с цепочкой не задана: режимы с интернетом
 * должны работать после настройки двух ключей, без списка моделей.
 * Обе модели проверены у провайдера; вторая подстраховывает на случай,
 * если первую он перестанет отдавать.
 */
export const DEFAULT_MODEL_CHAIN: readonly string[] = ["gpt-6-luna", "gpt-5.6-terra"];

/**
 * Цепочки моделей по умолчанию для каждого назначения.
 *
 * Раньше все три назначения делили одну цепочку, и «Рассуждение» работало
 * на той же модели, что и «Поиск»: разница была только в промте. Замер
 * показал, что у моделей разная склонность к развёрнутому ответу с
 * разделами, поэтому у рассуждения своя цепочка.
 *
 * Вторая модель в цепочке — страховка: если первую провайдер перестанет
 * отдавать или она вернёт пустоту, ответ всё равно появится.
 */
export const DEFAULT_MODEL_CHAINS: Record<ModelKind, readonly string[]> = {
  // Быстрый ответ: скорость важнее глубины.
  fast: ["gpt-6-luna", "qwen3.8-flash"],
  // Рассуждение: нужна модель, которая держит структуру и пишет подробно.
  reason: ["qwen3.8-max", "gpt-6.2-sol", "gpt-6-luna"],
  // Планировщик поиска: отвечает коротким списком запросов, скорость здесь главное.
  navigator: ["gpt-6-luna", "qwen3.8-flash"],
};

/**
 * Цепочка моделей для задачи.
 *
 * Читается из окружения при каждом вызове: переменные меняются при перезапуске
 * процесса, а в тестах подменяются на лету. Если переменная не задана или
 * пуста, берётся цепочка по умолчанию для этого назначения.
 */
export function modelChain(
  kind: ModelKind,
  env: Record<string, string | undefined> = process.env
): string[] {
  const key =
    kind === "fast" ? "MODELS_FAST" : kind === "reason" ? "MODELS_REASON" : "MODELS_NAVIGATOR";
  const chain = parseModelChain(env[key]);
  return chain.length > 0 ? chain : [...DEFAULT_MODEL_CHAINS[kind]];
}

/**
 * Убирает служебные размышления модели из текста.
 *
 * Часть моделей отдаёт размышления отдельным блоком `<think>…</think>`.
 * Пользователю они не нужны, а в отчёт попасть не должны.
 */
export function stripThinking(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<thinking>[\s\S]*?<\/thinking>/gi, "")
    .replace(/<think>[\s\S]*$/i, "")
    .trim();
}

/** Параметры одного вызова модели. */
export type ChatOptions = {
  /** Цепочка моделей: пробуются по порядку. */
  models: ModelChain;
  /** История диалога с моделью. */
  messages: ChatTurn[];
  /** Температура ответа. */
  temperature?: number;
  /** Предел длины ответа в токенах. */
  maxTokens?: number;
  /** Таймаут одного запроса в миллисекундах. */
  timeoutMs?: number;
  /**
   * Роль запроса: под неё выбирается ключ.
   *
   * Ролевые ключи позволяет развести роли по разным аккаунтам: композитор,
   * рассуждение, исследователь. Если ролевого ключа нет, берётся общий.
   */
  modelKind?: ModelKind;
  /** Имя провайдера для логов. */
  provider?: string;
  /**
   * Глубина размышления модели: low, medium или high.
   *
   * Отдельно от maxTokens: бюджет — это сколько модель может написать,
   * а это — сколько она обдумывает перед ответом. Замер показал, что
   * effort=high даёт заметно больше содержательного текста, чем low,
   * при том же лимите токенов.
   */
  reasoningEffort?: ReasoningEffort;
};

/** Глубина размышления модели. */
export type ReasoningEffort = "low" | "medium" | "high";

/** Ответ модели вместе с именем модели, которая его дала. */
export type ChatResult = {
  text: string;
  model: string;
  /** Расход токенов, если провайдер прислал счётчик. */
  usage: TokenUsage | null;
  /**
   * Ответ дала платная модель, потому что бесплатные были недоступны.
   *
   * Бесплатный тариф требует ежедневной проверки на сайте провайдера.
   * Когда проверки не было, он отвечает 402, и цепочка уходит на платные
   * модели. Факт отмечается явно: ответ работает, но идёт дольше и стоит
   * денег, и человек должен об этом знать.
   */
  paidFallback: boolean;
};

type ApiMessage = { role: ChatRole; content: string };
type ApiResponse = {
  choices?: { message?: { content?: string | { text?: string }[] }; finish_reason?: string }[];
  error?: { message?: string };
  /** Счётчик токенов: у провайдеров он лежит в этом поле. */
  usage?: unknown;
};

/**
 * Достаёт текст из ответа провайдера.
 *
 * Часть провайдеров отдаёт `content` строкой, часть — массивом частей.
 */
function extractContent(raw: ApiResponse): string {
  const content = raw.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((part) => (typeof part === "string" ? part : (part?.text ?? ""))).join("");
  }
  return "";
}

/**
 * Тело запроса к провайдеру.
 *
 * Тип задан явно, а не через `RequestInit`: тот живёт в библиотеке DOM и не
 * виден линтеру как глобальная переменная.
 */
type ProviderRequest = {
  method: "POST";
  headers: Record<string, string>;
  body: string;
};

async function fetchWithTimeout(
  url: string,
  init: ProviderRequest,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Один запрос к модели.
 *
 * Бросает LlmError, если провайдер ответил ошибкой или пустым текстом.
 * На 429 делает паузу и повторяет запрос: бесплатный тариф отдаёт 429 при
 * частых обращениях, и это не поломка, а ограничение.
 *
 * Возвращает текст ответа вместе с расходом токенов, если провайдер его
 * прислал.
 */
async function askModel(
  model: string,
  options: ChatOptions,
  apiKey: string,
  baseUrl: string
): Promise<{ text: string; usage: TokenUsage | null }> {
  const messages: ApiMessage[] = options.messages.map((m) => ({
    role: m.role,
    content: m.content,
  }));

  const body = JSON.stringify({
    model,
    messages,
    temperature: options.temperature ?? 0.3,
    max_tokens: options.maxTokens ?? 1200,
    stream: false,
    // Провайдеры, которые не знают параметра, его просто проигнорируют:
    // неизвестное поле в теле запроса им не мешает.
    ...(options.reasoningEffort ? { reasoning_effort: options.reasoningEffort } : {}),
  });

  for (let attempt = 0; attempt <= RATE_LIMIT_RETRIES; attempt++) {
    const response = await fetchWithTimeout(
      `${baseUrl}/chat/completions`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body,
      },
      options.timeoutMs ?? DEFAULT_TIMEOUT_MS
    );

    if (RETRYABLE_STATUS.has(response.status) && attempt < RATE_LIMIT_RETRIES) {
      const delay = rateLimitDelayMs(attempt);
      console.warn("[llm] провайдер временно не ответил, ждём и повторяем", {
        model,
        status: response.status,
        attempt: attempt + 1,
        delay,
      });
      await sleep(delay);
      continue;
    }

    if (!response.ok) {
      // Тело ответа помогает понять причину (402 — нет кредитов, 404 — нет
      // такой модели), но наружу оно не выходит: клиент получает обобщённый текст.
      const detail = await response.text().catch(() => "");
      // 402 на бесплатной модели означает одно: провайдер просит ежедневную
      // проверку. Это не поломка, но ответ уйдёт на платную модель — значит,
      // об этом надо сказать честно.
      if (response.status === 402 && isFreeModel(model)) {
        noteCheckInRequired(model);
      }
      console.error("[llm] provider responded with an error", {
        model,
        status: response.status,
        detail: detail.slice(0, 300),
      });
      throw new LlmError(
        `Модель ${model} ответила ошибкой ${response.status}`,
        model,
        response.status
      );
    }

    const payload = (await response.json()) as ApiResponse;
    const text = stripThinking(extractContent(payload));
    if (!text) {
      throw new LlmError(`Модель ${model} вернула пустой ответ`, model);
    }
    return { text, usage: parseProviderUsage(payload.usage) };
  }

  throw new LlmError(`Модель ${model} не ответила из-за лимита запросов`, model, 429);
}

/**
 * Спрашивает модель, перебирая цепочку.
 *
 * Возвращает текст и имя модели, которая ответила. Если не ответил никто —
 * бросает LlmError.
 */
export async function chat(options: ChatOptions): Promise<ChatResult> {
  const provider = resolveProvider();
  if (!provider) {
    throw new LlmError("Ключ LLM-провайдера не настроен");
  }
  if (options.models.length === 0) {
    throw new LlmError("Цепочка моделей не настроена");
  }

  // Ролевой ключ, если он есть; иначе — общий ключ провайдера.
  // Ролевые ключи относятся к relay: у APInex ролей нет.
  const apiKey =
    provider.name === "relay"
      ? (roleApiKey(options.modelKind) ?? provider.apiKey)
      : provider.apiKey;
  const baseUrl = provider.baseUrl;
  let lastError: LlmError | null = null;
  // Ответ ушёл на платную модель: хотя бы одна свободная была недоступна.
  let paidFallback = false;

  for (const model of options.models) {
    try {
      const answer = await askModel(
        modelForProvider(model, provider.name),
        options,
        apiKey,
        baseUrl
      );
      noteProviderSuccess(model);
      return { text: answer.text, model, usage: answer.usage, paidFallback };
    } catch (err) {
      lastError = err instanceof LlmError ? err : new LlmError("Модель не ответила", model);
      noteProviderFailure(model, lastError.status ?? null);
      console.warn("[llm] модель не подошла, пробуем следующую", {
        model,
        name: lastError.name,
        status: lastError.status,
      });
      // Бесплатная модель недоступна до проверки провайдера: дальше ответят
      // платные, и об этом нужно сказать человеку прямо.
      if (lastError.status === 402 && isFreeModel(model)) {
        paidFallback = true;
      }
      // Лимит запросов общий для аккаунта: следующая модель его не обойдёт,
      // поэтому дальше не идём и отдаём понятную ошибку.
      if (lastError.status === 429) throw lastError;
    }
  }

  throw lastError ?? new LlmError("Ни одна модель не ответила");
}
