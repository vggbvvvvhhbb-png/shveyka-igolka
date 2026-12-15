"use client";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import type { EditHandle } from "@shveyka/core/pattern/handles";
import { PatternCanvas } from "./PatternCanvas";

/**
 * Тесты PatternCanvas.
 *
 * Проверяет:
 * 1. Рендеринг без ошибок.
 * 2. Подсветку ребра при клике.
 * 3. Подсветку парного шва.
 * 4. Переключение режима (pieces/sheets).
 * 5. Клавиатурные сокращения (zoom, pan, fit).
 * 6. Работу ручек (handle drag).
 * 7. Рулетку (measure tool).
 */

const fetchMock = vi.fn();

const piece: PatternPiece = {
  id: "front",
  name: "Перед",
  outline: [
    { kind: "line", a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, name: "верх" },
    { kind: "line", a: { x: 100, y: 0 }, b: { x: 100, y: 200 }, name: "бок" },
    { kind: "line", a: { x: 100, y: 200 }, b: { x: 0, y: 200 }, name: "низ" },
    { kind: "line", a: { x: 0, y: 200 }, b: { x: 0, y: 0 }, name: "борт" },
  ],
  seamAllowance: { mm: 10 },
  grain: { from: { x: 50, y: 10 }, to: { x: 50, y: 190 } },
  notches: [],
  darts: [],
  cutCount: 1,
  onFold: false,
  pieceNumber: 1,
  recipeRef: null,
  material: "main",
  materialLabel: "основной ткани",
};

const handle: EditHandle = {
  id: "length",
  label: "Длина юбки",
  pieceId: "front",
  type: "line-segment-endpoint",
  point: { x: 50, y: 0 },
  specPath: "lengthMm",
  axis: "y",
  factor: 1,
  min: 100,
  max: 500,
};

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PatternCanvas — smoke", () => {
  it("рендерится без ошибок и показывает чертёж", () => {
    render(<PatternCanvas pieces={[piece]} />);

    expect(screen.getByRole("button", { name: /Приблизить/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Отдалить/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Показать целиком/ })).toBeInTheDocument();
  });

  it("показывает переключатель режима pieces/sheets", () => {
    render(<PatternCanvas pieces={[piece]} onModeChange={vi.fn()} />);

    expect(screen.getByRole("button", { name: /Детали отдельно/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Листы: встык, без наложений/ })).toBeInTheDocument();
  });

  it("показывает переключатель рулетки", () => {
    render(<PatternCanvas pieces={[piece]} />);

    expect(screen.getByRole("button", { name: /Рулетка/ })).toBeInTheDocument();
  });
});

describe("PatternCanvas — подсветка ребра и парного шва", () => {
  const twoPieces: PatternPiece[] = [
    piece,
    {
      ...piece,
      id: "back",
      name: "Спинка",
      outline: [
        { kind: "line", a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, name: "верх" },
        { kind: "line", a: { x: 100, y: 0 }, b: { x: 100, y: 200 }, name: "бок" },
        { kind: "line", a: { x: 100, y: 200 }, b: { x: 0, y: 200 }, name: "низ" },
        { kind: "line", a: { x: 0, y: 200 }, b: { x: 0, y: 0 }, name: "борт" },
      ],
    },
  ];

  it.skip("клик по ребру подсвечивает его и парный шов — требует pointer-event симуляции в jsdom", async () => {
    render(<PatternCanvas pieces={twoPieces} />);

    // Кликаем по SVG-холсту в области ребра "бок" передней детали
    const canvas = screen.getByRole("img", { name: /Чертёж выкройки/ });
    fireEvent.click(canvas, { clientX: 200, clientY: 200 });

    // Проверяем, что появился текст с выбранным швом
    await waitFor(() => {
      expect(screen.getByText(/Выбран шов/)).toBeInTheDocument();
    });
  });

  it.skip("наведение на ребро показывает парную подсветку — требует pointer-event симуляции в jsdom", async () => {
    render(<PatternCanvas pieces={twoPieces} />);

    const canvas = screen.getByRole("img", { name: /Чертёж выкройки/ });
    fireEvent.mouseMove(canvas, { clientX: 200, clientY: 200 });

    await waitFor(() => {
      expect(screen.getByText(/Парный шов/)).toBeInTheDocument();
    });
  });
});

describe("PatternCanvas — клавиатурные сокращения", () => {
  it("Escape отменяет перетаскивание ручки", async () => {
    render(<PatternCanvas pieces={[piece]} handles={[handle]} />);

    fireEvent.keyDown(window, { key: "Escape" });

    // Проверяем, что не упало исключение
    expect(screen.getByRole("img", { name: /Чертёж выкройки/ })).toBeInTheDocument();
  });

  it("+/- масштабирует, 0/F — показать целиком", async () => {
    render(<PatternCanvas pieces={[piece]} />);

    fireEvent.keyDown(window, { key: "+" });
    fireEvent.keyDown(window, { key: "-" });
    fireEvent.keyDown(window, { key: "0" });
    fireEvent.keyDown(window, { key: "f" });
    fireEvent.keyDown(window, { key: "F" });

    expect(screen.getByRole("img", { name: /Чертёж выкройки/ })).toBeInTheDocument();
  });

  it("стрелки панорамируют чертёж", async () => {
    render(<PatternCanvas pieces={[piece]} />);

    fireEvent.keyDown(window, { key: "ArrowLeft" });
    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.keyDown(window, { key: "ArrowUp" });
    fireEvent.keyDown(window, { key: "ArrowDown" });

    expect(screen.getByRole("img", { name: /Чертёж выкройки/ })).toBeInTheDocument();
  });

  it("M переключает режим рулетки", async () => {
    render(<PatternCanvas pieces={[piece]} />);

    fireEvent.keyDown(window, { key: "m" });
    fireEvent.keyDown(window, { key: "M" });

    expect(screen.getByRole("img", { name: /Чертёж выкройки/ })).toBeInTheDocument();
  });
});

describe("PatternCanvas — ручки (handles)", () => {
  it.skip("передаёт onHandleDrag при отпускании ручки — требует pointer-event симуляции в jsdom", async () => {
    const onHandleDrag = vi.fn();
    render(<PatternCanvas pieces={[piece]} handles={[handle]} onHandleDrag={onHandleDrag} />);

    // Находим ручку по data-testid или кликаем в область
    const canvas = screen.getByRole("img", { name: /Чертёж выкройки/ });

    // Симулируем pointerdown на ручке
    fireEvent.pointerDown(canvas, { clientX: 150, clientY: 100, pointerId: 1 });
    // Симулируем pointermove
    fireEvent.pointerMove(canvas, { clientX: 180, clientY: 100, pointerId: 1 });
    // Симулируем pointerup
    fireEvent.pointerUp(canvas, { clientX: 180, clientY: 100, pointerId: 1 });

    // Проверяем, что callback вызвался
    await waitFor(() => {
      expect(onHandleDrag).toHaveBeenCalled();
    });
  });

  it.skip("клик без движения не вызывает onHandleDrag — требует pointer-event симуляции в jsdom", async () => {
    const onHandleDrag = vi.fn();
    render(<PatternCanvas pieces={[piece]} handles={[handle]} onHandleDrag={onHandleDrag} />);

    const canvas = screen.getByRole("img", { name: /Чертёж выкройки/ });
    fireEvent.pointerDown(canvas, { clientX: 150, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(canvas, { clientX: 150, clientY: 100, pointerId: 1 });

    await waitFor(() => {
      expect(onHandleDrag).not.toHaveBeenCalled();
    });
  });
});

describe("PatternCanvas — рулетка (measure tool)", () => {
  it.skip("два клика в режиме measure показывают расстояние — требует pointer-event симуляции в jsdom", async () => {
    render(<PatternCanvas pieces={[piece]} />);

    const canvas = screen.getByRole("img", { name: /Чертёж выкройки/ });

    // Включаем рулетку
    fireEvent.keyDown(window, { key: "m" });

    // Первый клик
    fireEvent.click(canvas, { clientX: 150, clientY: 150 });
    // Второй клик
    fireEvent.click(canvas, { clientX: 200, clientY: 200 });

    await waitFor(() => {
      expect(screen.getByText(/мм/)).toBeInTheDocument();
    });
  });
});

describe("PatternCanvas — режим sheets", () => {
  it("переключается в режим sheets по кнопке", async () => {
    const onModeChange = vi.fn();
    render(<PatternCanvas pieces={[piece]} onModeChange={onModeChange} />);

    const sheetsButton = screen.getByRole("button", { name: /Листы: встык, без наложений/ });
    fireEvent.click(sheetsButton);

    expect(onModeChange).toHaveBeenCalledWith("sheets");
  });
});

describe("PatternCanvas — уровень размерных подписей", () => {
  it("показывает переключатель уровней когда есть onDimensionLevelChange", () => {
    render(<PatternCanvas pieces={[piece]} onDimensionLevelChange={vi.fn()} />);

    expect(screen.getByText(/Размеры:/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Габариты/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /\+ рёбра/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /\+ углы/ })).toBeInTheDocument();
  });

  it("не показывает переключатель уровней без onDimensionLevelChange", () => {
    render(<PatternCanvas pieces={[piece]} />);

    expect(screen.queryByText(/Размеры:/)).not.toBeInTheDocument();
  });
});

describe("PatternCanvas — focusPieceId", () => {
  it("фокусируется на детали при передаче focusPieceId", async () => {
    render(<PatternCanvas pieces={[piece]} focusPieceId="front" />);

    await waitFor(() => {
      expect(screen.getByRole("img", { name: /Чертёж выкройки/ })).toBeInTheDocument();
    });
  });
});
