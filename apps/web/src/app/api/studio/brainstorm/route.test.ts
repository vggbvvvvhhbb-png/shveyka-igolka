// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Тест маршрута /api/studio/brainstorm.
 *
 * Маршрут отдаёт поток событий: человек должен видеть, что подбор идёт.
 * Проверяем порядок кадров, форму готового ответа и то, что сбой не роняет
 * страницу, а объясняется по-человечески.
 *
 * Окружение — node, а не jsdom: `Request` и `AbortSignal` должны быть из
 * одного реалма, иначе нельзя проверить отмену запроса клиентом.
 */

/** Опции подбора, которые маршрут передаёт ядру. */
type BrainstormOptions = {
  onDelta?: (text: string) => void;
  signal?: AbortSignal;
};

/** Идеи, которые подбор возвращает. */
type BrainstormResult = Array<Record<string, unknown>>;

const mocks = vi.hoisted(() => ({
  brainstorm:
    vi.fn<
      (
        request: { wish: string },
        options?: BrainstormOptions
      ) => BrainstormResult | Promise<BrainstormResult>
    >(),
}));

vi.mock("@shveyka/core/pattern/brainstorm", () => ({
  brainstorm: mocks.brainstorm,
}));

const { POST } = await import("./route");

/** Идея из подбора: сервер отдаёт её как есть. */
const IDEA = {
  id: "circle-skirt-1",
  title: "Юбка-солнце",
  summary: "Круглая юбка в пол.",
  spec: { garment: "circle-skirt", lengthMm: 800 },
  sketch: "<svg></svg>",
  reasons: ["Под запрос «юбка в пол»."],
};

beforeEach(() => {
  mocks.brainstorm.mockReset();
});

/** Запрос к маршруту. */
function post(body: unknown): Request {
  return new Request("http://localhost/api/studio/brainstorm", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

/** Кадры потока: разбираем ответ на события. */
async function readFrames(response: Response): Promise<Array<Record<string, unknown>>> {
  const text = await response.text();
  return text
    .split("\n\n")
    .filter((chunk) => chunk.startsWith("data:"))
    .map((chunk) => JSON.parse(chunk.slice(5).trim()) as Record<string, unknown>);
}

describe("маршрут подбора изделия", () => {
  it("ответ — поток событий с правильными заголовками", async () => {
    mocks.brainstorm.mockReturnValue([IDEA]);

    const response = await POST(post({ wish: "юбка в пол" }));

    expect(response.headers.get("Content-Type")).toBe("text/event-stream; charset=utf-8");
    expect(response.headers.get("Cache-Control")).toBe("no-cache");
    expect(response.headers.get("X-Accel-Buffering")).toBe("no");
    await response.body?.cancel();
  });

  it("кадры идут по порядку: статус, куски, готовый результат", async () => {
    mocks.brainstorm.mockImplementation((_request, options) => {
      options?.onDelta?.("Юбка-солнце");
      options?.onDelta?.("Юбка-солнце: в пол");
      options?.onDelta?.("Юбка-солнце: на резинке");
      return [IDEA];
    });

    const response = await POST(post({ wish: "юбка в пол" }));
    const frames = await readFrames(response);

    expect(frames.map((frame) => frame.t)).toEqual(["status", "delta", "delta", "delta", "done"]);
    expect(frames[0]).toMatchObject({ t: "status", phase: "thinking" });
  });

  it("готовый результат несёт те же поля, что прежний ответ", async () => {
    mocks.brainstorm.mockReturnValue([IDEA]);

    const response = await POST(post({ wish: "юбка в пол" }));
    const frames = await readFrames(response);
    const done = frames[frames.length - 1];

    expect(done?.t).toBe("done");
    expect(done?.wish).toBe("юбка в пол");
    expect(done?.ideas).toEqual([IDEA]);
  });

  it("сбой в середине — кадр error и никаких внутренних деталей", async () => {
    mocks.brainstorm.mockImplementation(() => {
      throw new Error("boom: token=abc123");
    });

    const response = await POST(post({ wish: "юбка в пол" }));
    const frames = await readFrames(response);
    const last = frames[frames.length - 1];

    expect(last?.t).toBe("error");
    expect(String(last?.message)).not.toContain("abc123");
    expect(String(last?.message)).not.toContain("boom");
    expect(String(last?.message).length).toBeGreaterThan(0);
  });

  it("обрыв клиента отменяет подбор", async () => {
    let captured: AbortSignal | undefined;
    mocks.brainstorm.mockImplementation((_request, options) => {
      captured = options?.signal;
      // Подбор сам не заканчивается: ждём, пока клиент отключится.
      return new Promise<BrainstormResult>(() => {});
    });

    const response = await POST(post({ wish: "юбка в пол" }));

    expect(captured).toBeDefined();
    expect(captured?.aborted).toBe(false);

    await response.body?.cancel();

    expect(captured?.aborted).toBe(true);
  });

  it("отменённый запрос отменяет подбор", async () => {
    let captured: AbortSignal | undefined;
    mocks.brainstorm.mockImplementation((_request, options) => {
      captured = options?.signal;
      return new Promise<BrainstormResult>(() => {});
    });

    const controller = new AbortController();
    const request = new Request("http://localhost/api/studio/brainstorm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ wish: "юбка в пол" }),
      signal: controller.signal,
    });

    const response = await POST(request);

    expect(captured).toBeDefined();
    controller.abort();
    expect(captured?.aborted).toBe(true);
    await response.body?.cancel();
  });

  it("пустое желание — понятная ошибка, а не поток", async () => {
    const response = await POST(post({ wish: "   " }));

    expect(response.status).toBe(400);
    const data = (await response.json()) as { error?: string };
    expect(data.error).toContain("юбка в пол");
    expect(mocks.brainstorm).not.toHaveBeenCalled();
  });

  it("нечитаемый запрос — 400", async () => {
    const request = new Request("http://localhost/api/studio/brainstorm", {
      method: "POST",
      body: "не json",
    });

    const response = await POST(request);
    expect(response.status).toBe(400);
    expect(mocks.brainstorm).not.toHaveBeenCalled();
  });
});
