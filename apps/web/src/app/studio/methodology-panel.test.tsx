import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { PatternPiece } from "@shveyka/core";
import { MethodologyPanel, sourceLabel } from "./methodology-panel";

/**
 * Панель методики построения.
 *
 * Проверяем главное: источник виден, отсутствие источника видно прямо, а
 * несверенный ГОСТ не показан нигде.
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

const fromBook: PatternPiece = piece({
  id: "front",
  name: "Передние половинки брюк",
  pieceNumber: 1,
  recipeRef: { book: "Pivnick 1949", chapter: "XX", page: 262 },
});

const fromStudio: PatternPiece = piece({
  id: "band",
  name: "Пояс брюк",
  pieceNumber: 3,
  recipeRef: null,
});

describe("панель методики построения", () => {
  it("показывает источник детали", () => {
    render(<MethodologyPanel pieces={[fromBook]} />);

    expect(screen.getByText("Pivnick 1949, гл. XX, печатная стр. 262")).toBeTruthy();
  });

  it("показывает честное отсутствие методики", () => {
    render(<MethodologyPanel pieces={[fromStudio]} />);

    expect(screen.getByText("Архетип Швейки, методика не сверена с книгой")).toBeTruthy();
  });

  it("показывает источник изделия", () => {
    render(
      <MethodologyPanel
        pieces={[fromBook]}
        garmentSource={{ book: "Pivnick 1949", chapter: "XX", page: 261 }}
      />
    );

    expect(screen.getByText("Pivnick 1949, гл. XX, печатная стр. 261")).toBeTruthy();
  });

  it("говорит, что ГОСТ не сверен, и не показывает номеров", () => {
    const { container } = render(<MethodologyPanel pieces={[fromBook]} />);

    expect(screen.getByText(/ГОСТ не сверен/)).toBeTruthy();
    expect(container.textContent).not.toMatch(/ГОСТ\s*\d/);
  });

  it("показывает источники плана, а не их количество", () => {
    render(
      <MethodologyPanel
        pieces={[fromBook]}
        sources={[{ title: "Pivnick 1949, глава XX", url: "https://example.org/pivnick" }]}
        notes="Пояс построен по классической технологии."
      />
    );

    expect(screen.getByText("Pivnick 1949, глава XX")).toBeTruthy();
    expect(screen.getByText("Пояс построен по классической технологии.")).toBeTruthy();
  });

  it("подписывает источник одним форматом", () => {
    expect(sourceLabel({ book: "Pivnick 1949", chapter: "XX", page: 262 })).toBe(
      "Pivnick 1949, гл. XX, печатная стр. 262"
    );
  });
});
