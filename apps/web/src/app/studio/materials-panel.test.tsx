import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { PatternPiece } from "@shveyka/core";
import { MaterialsPanel, cutLabel, groupByMaterial } from "./materials-panel";

/**
 * Панель лекал по материалам.
 *
 * Проверяем главное: детали разложены по тканям, подпись говорит, что и из
 * чего резать, а старая деталь без пометки о материале не ломает раскрой.
 */

afterEach(cleanup);

/** Деталь выкройки с минимальным набором полей. */
function piece(overrides: Partial<PatternPiece> & { id: string; name: string }): PatternPiece {
  return {
    outline: [],
    seamAllowance: { mm: 10 },
    grain: { from: { x: 0, y: 0 }, to: { x: 0, y: 100 } },
    notches: [],
    darts: [],
    cutCount: 1,
    onFold: false,
    pieceNumber: 1,
    recipeRef: null,
    ...overrides,
  };
}

const front: PatternPiece = piece({
  id: "front",
  name: "Передние половинки брюк",
  pieceNumber: 1,
  cutCount: 2,
  material: "main",
  materialLabel: "основной ткани",
});

const lining: PatternPiece = piece({
  id: "lining",
  name: "Подкладка переда",
  pieceNumber: 4,
  cutCount: 2,
  material: "lining",
  materialLabel: "подкладки",
});

const interfacing: PatternPiece = piece({
  id: "interfacing",
  name: "Прокладка пояса",
  pieceNumber: 5,
  cutCount: 1,
  material: "interfacing",
  materialLabel: "прокладки",
});

describe("панель лекал по материалам", () => {
  it("разложила детали по тканям", () => {
    render(<MaterialsPanel pieces={[front, lining, interfacing]} />);

    expect(screen.getByText("Основная ткань")).toBeTruthy();
    expect(screen.getByText("Подкладка")).toBeTruthy();
    expect(screen.getByText("Прокладка")).toBeTruthy();
  });

  it("написала, что и из чего резать", () => {
    render(<MaterialsPanel pieces={[front, lining, interfacing]} />);

    expect(screen.getByText("резать 2 из подкладки")).toBeTruthy();
    expect(screen.getByText("резать 2 из основной ткани")).toBeTruthy();
    expect(screen.getByText("резать 1 из прокладки")).toBeTruthy();
  });

  it("считает деталь без пометки о материале основной тканью", () => {
    const old = piece({ id: "old", name: "Юбка-солнце", pieceNumber: 1, cutCount: 1 });

    render(<MaterialsPanel pieces={[old]} />);

    expect(screen.getByText("Основная ткань")).toBeTruthy();
    expect(screen.queryByText("Подкладка")).toBeNull();
    expect(screen.getByText("резать 1 из основной ткани")).toBeTruthy();
  });

  it("показывает, сколько деталей получится из детали по сгибу", () => {
    const folded = piece({
      id: "folded",
      name: "Пояс",
      pieceNumber: 3,
      cutCount: 1,
      onFold: true,
      material: "lining",
      materialLabel: "подкладки",
    });

    render(<MaterialsPanel pieces={[folded]} />);

    expect(screen.getByText("резать 1 по сгибу из подкладки (получится 2)")).toBeTruthy();
  });

  it("сообщает о клике по детали", () => {
    const onSelectPiece = vi.fn();
    render(<MaterialsPanel pieces={[front]} onSelectPiece={onSelectPiece} />);

    fireEvent.click(screen.getByRole("button", { name: /Передние половинки брюк/ }));

    expect(onSelectPiece).toHaveBeenCalledWith("front");
  });

  it("группирует детали и считает их в группах", () => {
    const groups = groupByMaterial([front, lining]);

    expect(groups.map((group) => group.material)).toEqual(["main", "lining"]);
    expect(groups[0].pieces).toHaveLength(1);
    expect(groups[1].pieces[0].id).toBe("lining");
  });

  it("подписывает количество раскроя одинаково для старых и новых деталей", () => {
    const old = piece({ id: "old", name: "Юбка-солнце", cutCount: 2 });

    expect(cutLabel(old)).toBe("резать 2 из основной ткани");
    expect(cutLabel(lining)).toBe("резать 2 из подкладки");
  });
});
