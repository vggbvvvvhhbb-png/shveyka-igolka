import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { PatternPiece } from "@shveyka/core";
import { IntentClient } from "./intent-client";

/**
 * Явный перестрой чертежа.
 *
 * Главный вопрос человека после правки мерок: «обновился чертёж или нет».
 * Здесь проверяется весь путь: правка мерки → метка «чертёж устарел» →
 * кнопка перестроения → новая версия. И главное запретное: перестроение не
 * должно снова звать модель — план тот же, меняются только числа.
 */

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Деталь выкройки: минимальный прямоугольник с долевой. */
const piece: PatternPiece = {
  id: "front",
  name: "Передняя половинка брюк",
  outline: [
    { kind: "line", a: { x: 0, y: 0 }, b: { x: 100, y: 0 } },
    { kind: "line", a: { x: 100, y: 0 }, b: { x: 100, y: 500 } },
    { kind: "line", a: { x: 100, y: 500 }, b: { x: 0, y: 500 } },
    { kind: "line", a: { x: 0, y: 500 }, b: { x: 0, y: 0 } },
  ],
  seamAllowance: { mm: 10 },
  grain: { from: { x: 50, y: 10 }, to: { x: 50, y: 490 } },
  notches: [],
  darts: [],
  cutCount: 2,
  onFold: false,
  pieceNumber: 1,
  recipeRef: null,
};

/** План постройки: сервер отдаёт его вместе с чертёжом. */
const plan = {
  garmentLabel: "Брюки классические",
  intent: "Брюки классические мужские",
  garmentKey: "trousers",
  parts: [],
};

/** Ответ сервера на сборку по замыслу. */
function intentResponse(): Response {
  return new Response(
    JSON.stringify({
      trace: [],
      plan,
      pieces: [piece],
      qc: { issues: [] },
      failure: null,
    }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
}

/** Ответ сервера на перестроение. */
function rebuildResponse(): Response {
  return new Response(
    JSON.stringify({ pieces: [piece], qc: { issues: [] }, version: 2, pdfUrl: "" }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
}

/** Собрать выкройку по замыслу через интерфейс. */
async function buildThroughUi(): Promise<void> {
  render(<IntentClient />);
  fireEvent.change(screen.getByPlaceholderText(/например/), {
    target: { value: "Брюки классические мужские" },
  });
  fetchMock.mockResolvedValueOnce(intentResponse());
  fireEvent.click(screen.getByRole("button", { name: /Собрать по замыслу/ }));
  await waitFor(() => expect(screen.getByText(/Версия 1/)).toBeTruthy());
}

describe("явный перестрой чертежа", () => {
  it("после правки мерки говорит, что чертёж устарел", async () => {
    await buildThroughUi();

    const waist = screen.getByLabelText(/Обхват талии/);
    fireEvent.change(waist, { target: { value: "82" } });

    expect(screen.getByText(/Чертёж устарел/)).toBeTruthy();
    const rebuild = screen.getByRole("button", { name: /Перестроить чертёж/ }) as HTMLButtonElement;
    expect(rebuild.disabled).toBe(false);
  });

  it("кнопка перестроения неактивна, пока мерки не менялись", async () => {
    await buildThroughUi();

    const rebuild = screen.getByRole("button", { name: /Перестроить чертёж/ }) as HTMLButtonElement;
    expect(rebuild.disabled).toBe(true);
  });

  it("перестраивает по новым меркам и показывает новую версию", async () => {
    await buildThroughUi();

    fetchMock.mockResolvedValueOnce(rebuildResponse());
    fireEvent.change(screen.getByLabelText(/Обхват талии/), { target: { value: "82" } });
    fireEvent.click(screen.getByRole("button", { name: /Перестроить чертёж/ }));

    await waitFor(() => expect(screen.getByText(/Версия 2/)).toBeTruthy());
    expect(screen.getByText(/Чертёж перестроен: версия 2/)).toBeTruthy();

    // Модель не звали: второй запрос — только перестроение.
    const urls = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(urls.filter((url) => url.includes("/api/studio/intent/rebuild")).length).toBe(1);
    expect(urls.filter((url) => url.endsWith("/api/studio/intent")).length).toBe(1);
  });

  it("спрашивает брючные мерки, а не обхват груди", async () => {
    await buildThroughUi();

    expect(screen.getByLabelText(/Глубина сидения/)).toBeTruthy();
    expect(screen.queryByLabelText(/Обхват груди/)).toBeNull();
  });
});
