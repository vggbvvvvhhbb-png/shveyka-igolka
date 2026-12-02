import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { PatternPiece, QcIssue } from "@shveyka/core";
import { SewingPanel, resolveStepPieces, type SewingStep } from "./sewing-panel";

/**
 * Панель пошива.
 *
 * Проверяем главное: шаги идут в порядке сборки, ссылаются на детали этой
 * выкройки, висячая ссылка видна как ошибка, а название шва берётся из
 * каталога.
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
  seamEdges: ["side-front-lower", "crotch"],
});

const lining: PatternPiece = piece({
  id: "lining",
  name: "Подкладка переда",
  pieceNumber: 4,
  cutCount: 2,
  material: "lining",
  materialLabel: "подкладки",
});

const seams = [
  { id: "straight-seam", name: "Стачной шов (базовый)" },
  { id: "french-seam", name: "Французский шов" },
];

const steps: SewingStep[] = [
  {
    order: 2,
    title: "Стачайте боковые швы",
    description: "Сшейте переднюю и заднюю половинки по боковому шву.",
    seam_ref: "straight-seam",
    pieceRefs: ["front"],
  },
  {
    order: 1,
    title: "Подготовка ткани",
    description: "Отутюжьте ткань перед раскроем.",
  },
];

describe("панель пошива", () => {
  it("ведёт по порядку сборки", () => {
    render(<SewingPanel steps={steps} pieces={[front, lining]} seams={seams} />);

    const titles = screen.getAllByRole("heading", { level: 4 }).map((node) => node.textContent);
    expect(titles[0]).toContain("1. Подготовка ткани");
    expect(titles[1]).toContain("2. Стачайте боковые швы");
  });

  it("показывает детали, к которым относится шаг", () => {
    render(<SewingPanel steps={steps} pieces={[front, lining]} seams={seams} />);

    const detailLines = screen.getAllByText(/Детали:/);
    expect(detailLines.length).toBeGreaterThan(0);
    expect(detailLines[0].textContent).toContain("Передние половинки брюк");
  });

  it("показывает ошибку, если шаг ссылается на детали, которых нет", () => {
    const broken: SewingStep[] = [
      {
        order: 1,
        title: "Притачайте пояс",
        description: "Притачайте пояс к талии.",
        pieceRefs: ["band"],
      },
    ];

    render(<SewingPanel steps={broken} pieces={[front]} seams={seams} />);

    expect(screen.getByText(/нет в выкройке: band/)).toBeTruthy();
  });

  it("показывает название шва из каталога", () => {
    render(<SewingPanel steps={steps} pieces={[front]} seams={seams} />);

    expect(screen.getByText("Стачной шов (базовый)")).toBeTruthy();
  });

  it("показывает ошибку, если шва нет в каталоге", () => {
    const unknown: SewingStep[] = [
      {
        order: 1,
        title: "Стачайте боковые швы",
        description: "Сшейте половинки по боку.",
        seam_ref: "no-such-seam",
      },
    ];

    render(<SewingPanel steps={unknown} pieces={[front]} seams={seams} />);

    expect(screen.getByText(/не найден в каталоге швов/)).toBeTruthy();
  });

  it("выносит предупреждение об усадке на видное место", () => {
    const issues: QcIssue[] = [
      {
        level: "info",
        code: "SHRINK_WARN",
        human: "Ткань даёт усадку около 3%. Декатируйте её до раскроя.",
        pieces: [],
      },
    ];

    render(<SewingPanel steps={steps} pieces={[front]} seams={seams} issues={issues} />);

    expect(screen.getByText("Усадка ткани")).toBeTruthy();
    expect(screen.getByText(/Декатируйте её до раскроя/)).toBeTruthy();
  });

  it("советует ткань под каждый материал выкройки", () => {
    render(<SewingPanel steps={steps} pieces={[front, lining]} seams={seams} />);

    expect(screen.getByText(/Основная ткань — шерсть/)).toBeTruthy();
    expect(screen.getByText(/Подкладка — вискоза/)).toBeTruthy();
  });

  it("говорит, что шагов пошива нет, если их нет", () => {
    render(<SewingPanel steps={[]} pieces={[front]} seams={seams} />);

    expect(screen.getByText(/шагов пошива нет/)).toBeTruthy();
  });

  it("ищет детали по названию в тексте шага", () => {
    const spoken: SewingStep[] = [
      {
        order: 1,
        title: "Стачайте шаговые швы",
        description: "Сшейте переднюю и заднюю половинки по шаговому шву.",
      },
    ];

    const resolved = resolveStepPieces(spoken[0], [front, lining]);

    expect(resolved.found.map((item) => item.id)).toEqual(["front"]);
    expect(resolved.missing).toEqual([]);
  });

  it("показывает, что шов по ребру не назначен", () => {
    render(<SewingPanel steps={[]} pieces={[front]} seams={seams} />);

    expect(screen.getByText(/ребро «crotch» — шов не назначен/)).toBeTruthy();
  });
});
