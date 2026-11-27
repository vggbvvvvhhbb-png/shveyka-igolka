import { describe, expect, it, vi } from "vitest";
import type { ChatOptions, ChatResult } from "../ai/llm";
import type { DesignSpec, QcIssue } from "../pattern/contracts";
import {
  buildControllerMessages,
  extractJson,
  parseControllerAnswer,
  runController,
} from "./controller";

/** Вызов модели, который можно подменить в тестах. */
type ChatFn = (options: ChatOptions) => Promise<ChatResult>;

const spec: DesignSpec = {
  garment: "circle-skirt",
  silhouette: "circle",
  waistFinish: "none",
  dartPlacement: "none",
  sleeve: "none",
  collar: "none",
  closure: "none",
  lengthMm: 600,
  easeProfile: "classic",
  seamAllowanceMm: 10,
};

const issues: QcIssue[] = [
  {
    level: "warn",
    code: "HEM_MIN",
    human: "Размах низа детали «Юбка-солнце (четверть)» — 900 мм, а для комфорта нужно от 1132 мм.",
    pieces: ["circle-body"],
    source: { book: "Pivnick 1949", page: 32 },
  },
];

/** Модель, которая отвечает заранее заданным текстом. */
function fakeChat(text: string): ChatFn {
  return vi.fn(async () => ({
    text,
    model: "test-model",
    usage: { promptTokens: 10, completionTokens: 20, totalTokens: 30 },
    paidFallback: false,
  }));
}

describe("агент-контролёр", () => {
  it("разбирает JSON из блока кода", () => {
    const text =
      '```json\n{"advices":[{"code":"HEM_MIN","level":"warn","explanation":"Мало"}]}\n```';
    const parsed = parseControllerAnswer(text);
    expect(parsed?.advices[0].code).toBe("HEM_MIN");
  });

  it("разбирает JSON с текстом вокруг", () => {
    const text =
      'Вот ответ: {"advices":[{"code":"HEM_MIN","level":"warn","explanation":"Мало"}]} — всё.';
    const parsed = parseControllerAnswer(text);
    expect(parsed?.advices).toHaveLength(1);
  });

  it("не путает фигурную скобку в тексте с концом объекта", () => {
    const text = '{"advices":[{"code":"A","level":"warn","explanation":"Скобка } внутри"}]}';
    expect(extractJson(text)).toEqual({
      advices: [{ code: "A", level: "warn", explanation: "Скобка } внутри" }],
    });
  });

  it("отбрасывает ответ, который не проходит схему", () => {
    expect(parseControllerAnswer('{"advices":[{"code":"A"}]}')).toBeNull();
    expect(parseControllerAnswer("вовсе не json")).toBeNull();
  });

  it("не даёт модели сменить изделие", () => {
    const text = JSON.stringify({
      advices: [
        {
          code: "HEM_MIN",
          level: "warn",
          explanation: "Размах низа мал",
          patch: { garment: "gored-skirt", easeProfile: "loose" },
        },
      ],
    });
    const parsed = parseControllerAnswer(text);
    // Ключ `garment` в правке отсутствует в схеме — Zod его отбрасывает.
    expect(parsed?.advices[0].patch).toEqual({ easeProfile: "loose" });
  });

  it("собирает промт с замечаниями и параметрами", () => {
    const messages = buildControllerMessages({ issues, spec, garmentLabel: "Юбка-солнце" });
    expect(messages[0].role).toBe("system");
    expect(messages[1].content).toContain("HEM_MIN");
    expect(messages[1].content).toContain("Юбка-солнце");
    expect(messages[1].content).toContain("lengthMm: 600");
  });

  it("возвращает объяснение и правку параметром", async () => {
    const text = JSON.stringify({
      advices: [
        {
          code: "HEM_MIN",
          level: "warn",
          explanation: "Низа не хватает: юбка будет задирать.",
          patch: { lengthMm: 700 },
        },
      ],
    });
    const result = await runController({ issues, spec }, { chat: fakeChat(text) });
    expect(result.advices[0].explanation).toContain("задирать");
    expect(result.advices[0].patch).toEqual({ lengthMm: 700 });
    expect(result.model).toBe("test-model");
    expect(result.degraded).toBeNull();
  });

  it("повторяет запрос, если модель ответила не по схеме", async () => {
    const bad = fakeChat("просто текст");
    const good = fakeChat(
      JSON.stringify({
        advices: [{ code: "HEM_MIN", level: "warn", explanation: "Низа мало" }],
      })
    );
    const chatMock = vi
      .fn()
      .mockImplementationOnce(bad)
      .mockImplementationOnce(good) as unknown as ChatFn;
    const result = await runController({ issues, spec }, { chat: chatMock });
    expect(chatMock).toHaveBeenCalledTimes(2);
    expect(result.advices[0].explanation).toBe("Низа мало");
  });

  it("отдаёт замечания кода, если модель не ответила", async () => {
    const failing = vi.fn(async () => {
      throw new Error("провайдер недоступен");
    }) as unknown as ChatFn;
    const result = await runController({ issues, spec }, { chat: failing });
    expect(result.advices[0].explanation).toBe(issues[0].human);
    expect(result.model).toBeNull();
    expect(result.degraded).toContain("Контролёр не ответил");
  });

  it("не зовёт модель, когда замечаний нет", async () => {
    const chatMock = fakeChat("{}") as unknown as ChatFn;
    const result = await runController({ issues: [], spec }, { chat: chatMock });
    expect(chatMock).not.toHaveBeenCalled();
    expect(result.advices).toHaveLength(0);
  });

  it("не пропускает в ответ коды, которых не было в отчёте", async () => {
    const text = JSON.stringify({
      advices: [{ code: "ВЫдуманный", level: "warn", explanation: "Такого не было" }],
    });
    const result = await runController({ issues, spec }, { chat: fakeChat(text) });
    // Выдуманный код отбрасывается, а вместо него показываются замечания кода.
    expect(result.advices.map((advice) => advice.code)).toEqual(["HEM_MIN"]);
    expect(result.advices[0].explanation).toBe(issues[0].human);
  });
});
