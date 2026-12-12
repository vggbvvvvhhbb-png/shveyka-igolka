import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import type { PatternPiece, QcIssue, DesignSpec } from "@shveyka/core";
import type { Provenance } from "@shveyka/core/pattern/provenance";
import { StudioClient } from "./studio-client";

/**
 * Smoke-тест для StudioClient.
 *
 * Проверяет:
 * 1. Компонент рендерится без исключения.
 * 2. Карточка «Лекала, пошив, методика и швы» ровно одна.
 * 3. Ряд кнопок экспорта содержит все 6 форматов.
 * 4. Бейдж provenance не показывается, когда его нет.
 * 5. Бейдж provenance показывается, когда он есть.
 */

const fetchMock = vi.fn();

// Используем vi.hoisted для определения мока ДО vi.mock (hoisting)
const { mockBuildPatternSetClient } = vi.hoisted(() => ({
  mockBuildPatternSetClient: vi.fn(),
}));

/** Минимальная деталь выкройки для тестов. */
function makePiece(overrides: Partial<PatternPiece> = {}): PatternPiece {
  return {
    id: overrides.id ?? "front",
    name: overrides.name ?? "Перед",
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
    ...overrides,
  };
}

/** Мок выкройки С provenance для теста бейджа. */
function makePatternWithProvenance(
  overrides: Partial<{
    pieces: PatternPiece[];
    provenance: Provenance;
    version: number;
    qcIssues: QcIssue[];
  }> = {}
) {
  const provenance: Provenance = overrides.provenance ?? {
    supplierId: "own-base",
    supplierVersion: "kernel-v0",
    supplierDigest: "test-supplier-digest",
    baseProgramId: "circle-skirt",
    settingsDigest: "test-digest",
    delta: {},
    attribution: "Основа: FreeSewing circle-skirt, MIT, мерки ваши",
    status: "corpus",
    instructionsUrl: "https://example.com/instructions",
  };

  return {
    id: "studio",
    spec: {} as DesignSpec,
    measurementSetId: "test",
    version: overrides.version ?? 1,
    pieces: overrides.pieces ?? [makePiece()],
    qc: { issues: overrides.qcIssues ?? [], passed: true },
    provenance,
  };
}

/** Мок выкройки БЕЗ provenance (по умолчанию). */
function makePatternWithoutProvenance() {
  return {
    id: "studio",
    spec: {} as DesignSpec,
    measurementSetId: "test",
    version: 1,
    pieces: [makePiece()],
    qc: { issues: [], passed: true },
    provenance: undefined,
  };
}

// Мок модуля @shveyka/pattern/client — используем importOriginal для остальных экспортов
vi.mock("@shveyka/pattern/client", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    buildPatternSetClient: mockBuildPatternSetClient,
    RECIPES: {},
    buildHandles: vi.fn(() => []),
    MissingMeasurementsError: class extends Error {
      constructor(message: string) {
        super(message);
        this.name = "MissingMeasurementsError";
      }
    },
  };
});

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  mockBuildPatternSetClient.mockClear();
  mockBuildPatternSetClient.mockImplementation(() => makePatternWithoutProvenance());
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("StudioClient — smoke", () => {
  it("рендерится без исключения и показывает форму мерок", () => {
    render(<StudioClient />);

    expect(screen.getByText("Что шьём")).toBeInTheDocument();
    expect(screen.getByText("Чертёж")).toBeInTheDocument();
  });

  it("показывает карточку «Лекала, пошив, методика и швы» ровно один раз", async () => {
    render(<StudioClient />);

    await waitFor(() => {
      expect(screen.getByText("Лекала, пошив, методика и швы")).toBeInTheDocument();
    });

    // Проверяем, что карточка ровно одна
    const cards = screen.getAllByText("Лекала, пошив, методика и швы");
    expect(cards).toHaveLength(1);
  });

  it("содержит все 6 кнопок экспорта в ряду кнопок", async () => {
    render(<StudioClient />);

    await waitFor(() => {
      // Ждём появления кнопок экспорта (после построения выкройки)
      expect(
        screen.getByRole("button", { name: /Скачать PDF \(A4, листы встык\)/ })
      ).toBeInTheDocument();
    });

    // Проверяем все 6 форматов
    const exportButtons = [
      "Скачать PDF (A4, листы встык)",
      "Скачать PDF (A4, в обрез — лист не режем)",
      "Скачать PDF (A0)",
      "Скачать PDF (проектор)",
      "Скачать SVG (для плоттера и редактора)",
      "Скачать DXF (для режущего плоттера)",
    ];

    for (const buttonName of exportButtons) {
      expect(
        screen.getByRole("button", {
          name: new RegExp(buttonName.replace("(", "\\(").replace(")", "\\)")),
        })
      ).toBeInTheDocument();
    }
  });

  it("не показывает бейдж provenance, когда его нет", async () => {
    render(<StudioClient />);

    // По умолчанию мок возвращает выкройку БЕЗ provenance
    // Бейдж не должен рендериться
    await waitFor(() => {
      expect(screen.queryByText(/форма взята из корпуса поставщика/)).not.toBeInTheDocument();
    });
  });

  it("показывает бейдж provenance, когда он есть в выкройке", async () => {
    // Настраиваем мок на возврат выкройки С provenance
    mockBuildPatternSetClient.mockImplementation(() => makePatternWithProvenance());

    render(<StudioClient />);

    await waitFor(() => {
      expect(screen.getByText(/форма взята из корпуса поставщика/)).toBeInTheDocument();
    });
  });
});
