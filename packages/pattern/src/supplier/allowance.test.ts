import { describe, expect, it } from "vitest";
import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import { createFreesewingAdapter } from "./freesewing";
import { REFERENCE_BODY } from "./fixtures/reference-body";
import {
  MIN_FITTING_ALLOWANCE_MM,
  allowanceFits,
  allowanceLadder,
  fitAllowance,
} from "./allowance";

/**
 * Вменяемый припуск.
 *
 * Проверяется физическое свойство: на узкой детали припуск уменьшается до
 * наибольшего, который помещается, и деталь остаётся годной к раскрою.
 */

/** Прямоугольная деталь заданной ширины. */
function rectangle(widthMm: number, heightMm = 200): PatternPiece {
  return {
    id: "test",
    name: "Полоска",
    outline: [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: widthMm, y: 0 } },
      { kind: "line", a: { x: widthMm, y: 0 }, b: { x: widthMm, y: heightMm } },
      { kind: "line", a: { x: widthMm, y: heightMm }, b: { x: 0, y: heightMm } },
      { kind: "line", a: { x: 0, y: heightMm }, b: { x: 0, y: 0 } },
    ],
    seamAllowance: { mm: 10 },
    grain: { from: { x: 0, y: 0 }, to: { x: widthMm, y: 0 } },
    notches: [],
    darts: [],
    cutCount: 1,
    onFold: false,
    pieceNumber: 0,
    recipeRef: null,
  };
}

/**
 * Стойка воротника жакета FreeSewing — узкая деталь из реального комплекта.
 *
 * Берётся из сборки поставщика, а не рисуется руками: тест должен ловить
 * настоящий случай, а не искусственный прямоугольник.
 */
async function collarStand(): Promise<PatternPiece> {
  const adapter = await createFreesewingAdapter();
  const program = {
    supplierId: "freesewing",
    templateId: "jaeger",
    options: {},
    seamAllowanceMm: 10,
  };
  const mapped = adapter.mapMeasurements(REFERENCE_BODY, program);
  const bundle = adapter.compile(program, mapped);
  const piece = bundle.pieces.find((item) => item.name === "Стойка воротника");
  if (!piece) throw new Error("Стойка воротника не собралась — тест не имеет смысла");
  return piece;
}

describe("вменяемый припуск", () => {
  it("лесенка идёт от запрошенного вниз до предела", () => {
    expect(allowanceLadder(10)).toEqual([10, 9, 8, 7, 6, 5, 4, MIN_FITTING_ALLOWANCE_MM]);
    // Ниже предела лесенка не идёт: меньше трёх миллиметров кроить нечем.
    expect(allowanceLadder(10)).not.toContain(MIN_FITTING_ALLOWANCE_MM - 1);
    expect(allowanceLadder(2)).toEqual([]);
  });

  it("на широкой детали припуск не трогает", () => {
    const piece = rectangle(400);
    const fitted = fitAllowance(piece, 10);
    expect(fitted.mm).toBe(10);
    expect(fitted.reduced).toBe(false);
    expect(fitted.piece.seamAllowance.mm).toBe(10);
  });

  it("на узкой детали припуск уменьшается до помещающегося", async () => {
    // Замеренный случай: стойка воротника жакета FreeSewing при припуске
    // 10 мм не вмещает его (линия припуска пересекает сама себя), при 6 мм
    // — вмещает (измерено 05.12.2026, решение 73).
    const piece = await collarStand();
    expect(allowanceFits(piece, 10)).toBe(false);
    const fitted = fitAllowance(piece, 10);
    expect(fitted.reduced).toBe(true);
    expect(fitted.mm).toBe(6);
    expect(allowanceFits(piece, fitted.mm)).toBe(true);
    expect(fitted.piece.seamAllowance.mm).toBe(6);
  });

  it("если ни один припуск не помещается, запрошенный остаётся", () => {
    const piece = rectangle(4);
    const fitted = fitAllowance(piece, 10);
    expect(fitted.reduced).toBe(false);
    expect(fitted.mm).toBe(10);
    expect(fitted.piece.seamAllowance.mm).toBe(10);
  });
});
