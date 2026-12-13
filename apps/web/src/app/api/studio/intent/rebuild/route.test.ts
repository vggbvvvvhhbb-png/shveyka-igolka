// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Тест маршрута /api/studio/intent/rebuild.
 *
 * Перестроение — это пересборка того же плана с новыми мерками. Главное
 * свойство здесь отрицательное: модель не участвует. Если перестроение
 * начнёт звать провайдера, оно станет медленным, дорогим и недетерминированным,
 * а человек всё равно ждёт простой кнопки. Поэтому заглушки модели и поиска
 * стоят с ошибкой: вызвать их нельзя.
 */

const mocks = vi.hoisted(() => ({
  chat: vi.fn(),
  exaSearch: vi.fn(),
}));

vi.mock("@shveyka/core/ai/llm", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@shveyka/core/ai/llm")>();
  return {
    ...actual,
    chat: mocks.chat,
  };
});

vi.mock("@shveyka/core/ai/exa", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@shveyka/core/ai/exa")>();
  return {
    ...actual,
    exaSearch: mocks.exaSearch,
  };
});

const { POST } = await import("./route");
const { planFromBlueprint } = await import("@shveyka/core/pattern/program");

/** Мерки брюк по фикстуре сессии: полный набор главы XX. */
const MEASUREMENTS = {
  waist: 1000,
  hip: 1000,
  trouserKneeLength: 500,
  trouserBottomWidth: 600,
  trouserCrotchDepth: 270,
  trouserFrontLength: 780,
};

beforeEach(() => {
  mocks.chat.mockReset();
  mocks.exaSearch.mockReset();
});

/** Запрос к маршруту. */
function post(body: unknown): Request {
  return new Request("http://localhost/api/studio/intent/rebuild", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("перестроение чертежа", () => {
  it("пересобирает план с новыми мерками и не зовёт модель", async () => {
    const plan = planFromBlueprint("trousers");

    const response = await POST(
      post({ plan, measurements: MEASUREMENTS, easeProfile: "classic", version: 1 })
    );
    const data = (await response.json()) as {
      pieces?: unknown[];
      version?: number;
      error?: string;
    };

    expect(response.status).toBe(200);
    expect(Array.isArray(data.pieces)).toBe(true);
    expect((data.pieces ?? []).length).toBeGreaterThan(0);
    // Версия растёт: человек видит, что чертёж новый.
    expect(data.version).toBe(2);
    // Главное: модель и поиск не участвовали.
    expect(mocks.chat).not.toHaveBeenCalled();
    expect(mocks.exaSearch).not.toHaveBeenCalled();
  });

  it("требует недостающие мерки по-человечески", async () => {
    const plan = planFromBlueprint("trousers");
    // Глубина сидения — мерка, без которой брюки не построить.
    const withoutDepth: Record<string, number> = { ...MEASUREMENTS };
    delete withoutDepth.trouserCrotchDepth;

    const response = await POST(post({ plan, measurements: withoutDepth }));
    const data = (await response.json()) as { error?: string };

    expect(response.status).toBe(400);
    // Ошибка теперь содержит человекочитаемое название
    expect(data.error).toContain("Глубина сидения");
    expect(mocks.chat).not.toHaveBeenCalled();
  });

  it("не принимает план, который не проходит проверку", async () => {
    const response = await POST(post({ plan: { parts: [] }, measurements: MEASUREMENTS }));
    const data = (await response.json()) as { error?: string };

    expect(response.status).toBe(400);
    expect(data.error).toContain("План постройки");
  });

  it("не принимает мерки, которые не числа", async () => {
    const plan = planFromBlueprint("trousers");

    const response = await POST(post({ plan, measurements: { waist: "много" } }));
    const data = (await response.json()) as { error?: string };

    expect(response.status).toBe(400);
    expect(data.error).toContain("мерки");
  });
});
