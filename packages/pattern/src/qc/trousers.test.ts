import { describe, expect, it } from "vitest";

import type { PatternPiece } from "@shveyka/core/pattern/contracts";

import { checkTrouserSeams, trouserInseamDiffMm } from "./trousers";

/**
 * Сторож измерения швов брюк.
 *
 * Шов состоит из нескольких рёбер («inseam» и «inseam#2»), и длина шва — это
 * сумма их длин. Раньше рёбра сравнивались по точному имени, и второй кусок в
 * измерение не попадал: контролёр мерил половину шва, показывал человеку
 * неверную длину, а поломку второго куска не видел вовсе.
 */
function trouserHalf(id: string, firstMm: number, secondMm: number): PatternPiece {
  return {
    id,
    name: id === "trousers-front" ? "Перед" : "Спинка",
    outline: [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: 0, y: -firstMm }, name: "inseam" },
      {
        kind: "line",
        a: { x: 0, y: -firstMm },
        b: { x: 0, y: -firstMm - secondMm },
        name: "inseam#2",
      },
    ],
    seamAllowance: { mm: 10 },
    grain: { from: { x: 0, y: 0 }, to: { x: 0, y: 100 } },
    notches: [],
    darts: [],
    cutCount: 1,
    onFold: false,
    pieceNumber: 1,
    recipeRef: null,
  };
}

describe("швы брюк", () => {
  it("шаговый шов меряется целиком: оба куска складываются", () => {
    const front = trouserHalf("trousers-front", 300, 300);
    const back = trouserHalf("trousers-back", 300, 300);
    expect(trouserInseamDiffMm([front, back])).toBe(0);
  });

  it("поломка второго куска шагового шва видна", () => {
    const front = trouserHalf("trousers-front", 300, 300);
    const back = trouserHalf("trousers-back", 300, 290);
    expect(trouserInseamDiffMm([front, back])).toBe(10);

    const issues = checkTrouserSeams([front, back]);
    const inseam = issues.find((issue) => issue.code === "TROUSERS_INSEAM");
    expect(inseam).toBeDefined();
    expect(inseam?.level).toBe("error");
    // В сообщении — полная длина шва, а не половина.
    expect(inseam?.human).toContain("600.0 мм");
    expect(inseam?.human).toContain("590.0 мм");
  });

  it("деталей брюк в комплекте нет — проверка молчит", () => {
    expect(trouserInseamDiffMm([trouserHalf("полочка", 300, 300)])).toBeNull();
    expect(checkTrouserSeams([trouserHalf("полочка", 300, 300)])).toEqual([]);
  });
});
