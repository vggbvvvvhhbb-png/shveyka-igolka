import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Bot } from "grammy";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBot, type BotInfo } from "../bot";

/**
 * Выкройка в Telegram: бот просит файл у сайта и отдаёт его в чат.
 *
 * Сеть подменена: сайт отвечает мерками, заказом и файлом. Проверяем, что
 * бот действительно отправил документ, а не просто текст.
 */

type Update = Parameters<Bot["handleUpdate"]>[0];

interface SentCall {
  method: string;
  payload: Record<string, unknown>;
}

/** Данные о боте: нужны, чтобы grammY не ходил в сеть за getMe. */
const botInfo = {
  id: 1,
  is_bot: true,
  first_name: "Швейка",
  username: "shveyka_test_bot",
} as BotInfo;

const chat = { id: 555, type: "private" as const, first_name: "Мама" };
const from = { id: 555, is_bot: false, first_name: "Мама" };

/** Команда от пользователя. */
function commandUpdate(text: string, id: number): Update {
  return {
    update_id: id,
    message: {
      message_id: id,
      date: Math.floor(Date.now() / 1000),
      chat,
      from,
      text,
      entities: [{ type: "bot_command", offset: 0, length: text.length }],
    },
  };
}

/** Нажатие inline-кнопки. */
function buttonUpdate(data: string, id: number): Update {
  return {
    update_id: id,
    callback_query: {
      id: `cb-${id}`,
      from,
      chat_instance: "ci-1",
      data,
      message: { message_id: id, date: Math.floor(Date.now() / 1000), chat, from, text: "" },
    },
  };
}

/** Подменяет сеть: собирает обращения к Telegram API. */
function capture(bot: ReturnType<typeof createBot>): SentCall[] {
  const calls: SentCall[] = [];
  bot.api.config.use((_prev, method, payload) => {
    calls.push({ method, payload: payload as Record<string, unknown> });
    return Promise.resolve({ ok: true, result: { message_id: 1 } } as never);
  });
  return calls;
}

/** Ответы сайта: мерки, заказ, файл и отметка доставки. */
function mockSite() {
  const calls: string[] = [];
  const fetchMock = vi.fn(async (input: unknown, init?: { method?: string }) => {
    const url = String(input);
    calls.push(`${init?.method ?? "GET"} ${url}`);
    if (url.includes("/api/measurements")) {
      return new Response(JSON.stringify({ measurements: { waist: 70, hip: 98, profile: null } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.endsWith("/api/print-jobs")) {
      return new Response(
        JSON.stringify({
          id: "job-1",
          pages: 3,
          filename: "vykroyka-circle-skirt.pdf",
          status: "issued",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/api/print-jobs/job-1/pdf")) {
      return new Response(new Uint8Array([37, 80, 68, 70]), {
        status: 200,
        headers: { "Content-Type": "application/pdf" },
      });
    }
    if (url.includes("/api/print-jobs/job-1/delivered")) {
      return new Response(JSON.stringify({ id: "job-1", status: "delivered" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response("{}", { status: 404 });
  });
  return { calls, fetchMock };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("выкройка в Telegram", () => {
  it("собирает выкройку и присылает файл в чат", async () => {
    const site = mockSite();
    vi.stubGlobal("fetch", site.fetchMock);

    const dir = await mkdtemp(path.join(tmpdir(), "shveyka-bot-"));
    const bot = createBot("123:fake", dir, botInfo);
    const calls = capture(bot);

    await bot.handleUpdate(commandUpdate("/pattern", 1));
    await bot.handleUpdate(buttonUpdate("w:circle-skirt", 2));
    await bot.handleUpdate(buttonUpdate("w:60", 3));

    const documents = calls.filter((c) => c.method === "sendDocument");
    expect(documents).toHaveLength(1);
    const file = documents[0].payload.document as { filename?: string } | undefined;
    expect(file?.filename).toBe("vykroyka-circle-skirt.pdf");
    expect(String(documents[0].payload.caption)).toContain("Юбка-солнце");

    // Сайт отдал файл, а заказ отмечен доставленным.
    expect(site.calls.some((call) => call.includes("/api/print-jobs/job-1/pdf"))).toBe(true);
    expect(site.calls.some((call) => call.includes("/api/print-jobs/job-1/delivered"))).toBe(true);
  });

  it("меры берёт с сайта и переводит в миллиметры", async () => {
    const site = mockSite();
    vi.stubGlobal("fetch", site.fetchMock);

    const dir = await mkdtemp(path.join(tmpdir(), "shveyka-bot-"));
    const bot = createBot("123:fake", dir, botInfo);
    capture(bot);

    await bot.handleUpdate(commandUpdate("/pattern", 1));
    await bot.handleUpdate(buttonUpdate("w:circle-skirt", 2));
    await bot.handleUpdate(buttonUpdate("w:60", 3));

    const order = site.fetchMock.mock.calls.find((call) =>
      String(call[0]).endsWith("/api/print-jobs")
    );
    const body = JSON.parse(String((order?.[1] as { body: string }).body)) as {
      measurements: Record<string, number>;
      spec: { lengthMm: number; garment: string };
    };
    expect(body.measurements.waist).toBe(700);
    expect(body.spec.garment).toBe("circle-skirt");
    expect(body.spec.lengthMm).toBe(600);
  });

  it("без мерок талии объясняет, что их надо записать", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ measurements: null }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
      )
    );

    const dir = await mkdtemp(path.join(tmpdir(), "shveyka-bot-"));
    const bot = createBot("123:fake", dir, botInfo);
    const calls = capture(bot);

    await bot.handleUpdate(commandUpdate("/pattern", 1));
    await bot.handleUpdate(buttonUpdate("w:circle-skirt", 2));
    await bot.handleUpdate(buttonUpdate("w:60", 3));

    const messages = calls.filter((c) => c.method === "sendMessage");
    const last = messages[messages.length - 1];
    expect(String(last?.payload.text)).toContain("обхвата талии");
    expect(calls.some((c) => c.method === "sendDocument")).toBe(false);
  });
});
