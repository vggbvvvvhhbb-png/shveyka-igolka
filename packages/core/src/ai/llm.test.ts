import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  chat,
  LlmError,
  modelChain,
  modelForProvider,
  parseModelChain,
  providerKeyEnv,
  resolveProvider,
  roleApiKey,
  stripThinking,
  DEFAULT_MODEL_CHAIN,
  DEFAULT_MODEL_CHAINS,
} from "./llm";

/** Ответ провайдера в формате OpenAI-совместимого API. */
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const OK_BODY = { choices: [{ message: { content: "Готово." } }] };

const MESSAGES = [{ role: "user" as const, content: "Какая игла?" }];

describe("parseModelChain", () => {
  it("разбирает список через запятую", () => {
    expect(parseModelChain("gpt-6-luna, qwen3.8-max")).toEqual(["gpt-6-luna", "qwen3.8-max"]);
  });

  it("пустая строка и undefined дают пустой список", () => {
    expect(parseModelChain("")).toEqual([]);
    expect(parseModelChain(undefined)).toEqual([]);
  });

  it("пустые элементы отбрасываются", () => {
    expect(parseModelChain("a,,b,")).toEqual(["a", "b"]);
  });
});

describe("modelChain", () => {
  it("берёт цепочку по назначению", () => {
    const env = {
      MODELS_FAST: "f1,f2",
      MODELS_REASON: "r1",
      MODELS_NAVIGATOR: "n1",
    };
    expect(modelChain("fast", env)).toEqual(["f1", "f2"]);
    expect(modelChain("reason", env)).toEqual(["r1"]);
    expect(modelChain("navigator", env)).toEqual(["n1"]);
  });

  it("незаданная цепочка — берётся цепочка по умолчанию", () => {
    expect(modelChain("fast", {})).toEqual([...DEFAULT_MODEL_CHAINS.fast]);
    expect(modelChain("reason", { MODELS_REASON: "  " })).toEqual([...DEFAULT_MODEL_CHAINS.reason]);
  });

  it("у каждого назначения своя цепочка по умолчанию", () => {
    // Рассуждение должно отличаться от быстрого ответа: раньше все три
    // назначения делили одну цепочку, и разница была только в промте.
    expect(DEFAULT_MODEL_CHAINS.reason).not.toEqual(DEFAULT_MODEL_CHAINS.fast);
    expect(DEFAULT_MODEL_CHAINS.navigator).toEqual(DEFAULT_MODEL_CHAINS.fast);
  });

  it("цепочка по умолчанию состоит из проверенных моделей", () => {
    expect(DEFAULT_MODEL_CHAIN).toContain("gpt-6-luna");
    expect(DEFAULT_MODEL_CHAIN.length).toBeGreaterThan(1);
    for (const chain of Object.values(DEFAULT_MODEL_CHAINS)) {
      expect(chain.length).toBeGreaterThan(1);
    }
  });
});

describe("resolveProvider", () => {
  it("relay выбирается по умолчанию", () => {
    const provider = resolveProvider({ RELAY_API_KEY: "relay-key" });
    expect(provider?.name).toBe("relay");
    expect(provider?.apiKey).toBe("relay-key");
    expect(provider?.baseUrl).toBe("https://relay.fast/v1");
  });

  it("базовый адрес relay берётся из переменной", () => {
    const provider = resolveProvider({
      RELAY_API_KEY: "relay-key",
      RELAY_BASE_URL: "https://my-relay.dev/",
    });
    expect(provider?.baseUrl).toBe("https://my-relay.dev/v1");
  });

  it("APInex без явного выбора не используется", () => {
    // Ключ APInex есть, но провайдер не выбран: баланса у него нет,
    // тратить на него запросы по умолчанию нельзя.
    expect(resolveProvider({ APINEX_API_KEY: "apinex-key" })).toBeNull();
  });

  it("APInex подключается только по явному выбору", () => {
    const provider = resolveProvider({
      APINEX_API_KEY: "apinex-key",
      WEB_LLM_PROVIDER: "apinex",
    });
    expect(provider?.name).toBe("apinex");
    expect(provider?.baseUrl).toBe("https://api.apinex.bond/v1");
  });

  it("без ключа провайдера — null", () => {
    expect(resolveProvider({})).toBeNull();
    expect(resolveProvider({ RELAY_API_KEY: "  " })).toBeNull();
  });
});

describe("providerKeyEnv", () => {
  it("по умолчанию спрашивается ключ relay", () => {
    expect(providerKeyEnv({ RELAY_API_KEY: "k" })).toEqual({
      name: "RELAY_API_KEY",
      present: true,
    });
    expect(providerKeyEnv({})).toEqual({ name: "RELAY_API_KEY", present: false });
  });

  it("при явном выборе APInex спрашивается его ключ", () => {
    expect(providerKeyEnv({ WEB_LLM_PROVIDER: "apinex", APINEX_API_KEY: "k" })).toEqual({
      name: "APINEX_API_KEY",
      present: true,
    });
  });
});

describe("roleApiKey", () => {
  it("у каждой роли своя переменная", () => {
    const env = {
      RELAY_KEY_COMPOSER: "composer",
      RELAY_KEY_REASON: "reason",
      RELAY_KEY_RESEARCHER: "researcher",
    };
    expect(roleApiKey("fast", env)).toBe("composer");
    expect(roleApiKey("reason", env)).toBe("reason");
    expect(roleApiKey("navigator", env)).toBe("researcher");
  });

  it("без ролевого ключа — общий", () => {
    expect(roleApiKey("fast", { RELAY_API_KEY: "common" })).toBeUndefined();
    expect(roleApiKey(undefined, { RELAY_API_KEY: "common" })).toBeUndefined();
  });
});

describe("modelForProvider", () => {
  it("у relay имя без префикса free/", () => {
    expect(modelForProvider("free/gpt-6-luna", "relay")).toBe("gpt-6-luna");
    expect(modelForProvider("gpt-6-luna", "relay")).toBe("gpt-6-luna");
  });

  it("у APInex имя с префиксом free/", () => {
    expect(modelForProvider("gpt-6-luna", "apinex")).toBe("free/gpt-6-luna");
    expect(modelForProvider("free/gpt-6-luna", "apinex")).toBe("free/gpt-6-luna");
  });
});

describe("stripThinking", () => {
  it("вырезает блок <think>", () => {
    expect(stripThinking("<think>размышление</think>Ответ")).toBe("Ответ");
  });

  it("вырезает незакрытый блок до конца", () => {
    expect(stripThinking("<think>размышление без конца")).toBe("");
  });

  it("обычный текст не трогает", () => {
    expect(stripThinking("Ответ")).toBe("Ответ");
  });
});

describe("chat", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", vi.fn());
    vi.stubEnv("RELAY_API_KEY", "test-key");
    // Пауза перед повтором не нужна: тест проверяет логику, а не ожидание.
    vi.stubEnv("LLM_RATE_LIMIT_BACKOFF_MS", "0");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("отвечает первой моделью цепочки", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(OK_BODY));

    const result = await chat({ models: ["m1", "m2"], messages: MESSAGES });

    expect(result.text).toBe("Готово.");
    expect(result.model).toBe("m1");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("в теле запроса — модель, сообщения и без потока", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(OK_BODY));

    await chat({ models: ["m1"], messages: MESSAGES, maxTokens: 321 });

    const body = JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body)) as {
      model: string;
      max_tokens: number;
      stream: boolean;
      messages: { role: string; content: string }[];
    };
    expect(body.model).toBe("m1");
    expect(body.max_tokens).toBe(321);
    expect(body.stream).toBe(false);
    expect(body.messages[0].content).toBe("Какая игла?");
  });

  it("глубина размышления попадает в тело запроса", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(OK_BODY));

    await chat({ models: ["m1"], messages: MESSAGES, reasoningEffort: "high" });

    const body = JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body)) as {
      reasoning_effort?: string;
    };
    expect(body.reasoning_effort).toBe("high");
  });

  it("без глубины размышления параметр не отправляется", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(OK_BODY));

    await chat({ models: ["m1"], messages: MESSAGES });

    const body = JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body)) as Record<
      string,
      unknown
    >;
    expect(body.reasoning_effort).toBeUndefined();
  });

  it("упавшая модель → следующая из цепочки", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response("нет такой модели", { status: 404 }))
      .mockResolvedValueOnce(jsonResponse(OK_BODY));

    const result = await chat({ models: ["m1", "m2"], messages: MESSAGES });

    expect(result.model).toBe("m2");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("все модели вернули пустоту → LlmError", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse({ choices: [] }));

    await expect(chat({ models: ["m1", "m2"], messages: MESSAGES })).rejects.toBeInstanceOf(
      LlmError
    );
  });

  it("без ключа провайдера → LlmError", async () => {
    vi.stubEnv("RELAY_API_KEY", "");

    await expect(chat({ models: ["m1"], messages: MESSAGES })).rejects.toBeInstanceOf(LlmError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("ролевой ключ подставляется в заголовок", async () => {
    vi.stubEnv("RELAY_KEY_COMPOSER", "composer-key");
    vi.mocked(fetch).mockResolvedValue(jsonResponse(OK_BODY));

    await chat({ models: ["m1"], messages: MESSAGES, modelKind: "fast" });

    const headers = (vi.mocked(fetch).mock.calls[0][1]?.headers ?? {}) as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer composer-key");
  });

  it("без ролевого ключа берётся общий", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(OK_BODY));

    await chat({ models: ["m1"], messages: MESSAGES, modelKind: "fast" });

    const headers = (vi.mocked(fetch).mock.calls[0][1]?.headers ?? {}) as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer test-key");
  });

  it("пустая цепочка моделей → LlmError", async () => {
    await expect(chat({ models: [], messages: MESSAGES })).rejects.toBeInstanceOf(LlmError);
  });

  it("429 → пауза и повтор, затем успех", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response("слишком часто", { status: 429 }))
      .mockResolvedValueOnce(jsonResponse(OK_BODY));

    const result = await chat({ models: ["m1"], messages: MESSAGES });

    expect(result.text).toBe("Готово.");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("429 держится → ошибка с кодом 429, на другую модель не переходим", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response("слишком часто", { status: 429 }));

    await expect(chat({ models: ["m1", "m2"], messages: MESSAGES })).rejects.toMatchObject({
      status: 429,
    });
    // Первый запрос и два повтора. Вторая модель не пробуется: лимит общий.
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("502 шлюза повторяется, а не роняет режим", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response("шлюз недоступен", { status: 502 }))
      .mockResolvedValueOnce(jsonResponse(OK_BODY));

    const result = await chat({ models: ["m1"], messages: MESSAGES });

    expect(result.text).toBe("Готово.");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("после исчерпания повторов 502 уходит к следующей модели", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response("шлюз недоступен", { status: 502 }))
      .mockResolvedValueOnce(new Response("шлюз недоступен", { status: 502 }))
      .mockResolvedValueOnce(new Response("шлюз недоступен", { status: 502 }))
      .mockResolvedValueOnce(jsonResponse(OK_BODY));

    const result = await chat({ models: ["m1", "m2"], messages: MESSAGES });

    expect(result.model).toBe("m2");
    expect(result.text).toBe("Готово.");
  });

  it("402 без денег повтором не лечится: идём к следующей модели", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response("нужен check-in", { status: 402 }))
      .mockResolvedValueOnce(jsonResponse(OK_BODY));

    const result = await chat({ models: ["m1", "m2"], messages: MESSAGES });

    expect(result.model).toBe("m2");
    // Повтор делаем только для временных сбоев: 402 — это аккаунт.
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
