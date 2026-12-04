/**
 * Гейт комплектности: у изделия есть все обязательные детали.
 *
 * Проверка живёт отдельно от остальных гейтов, потому что она про набор
 * деталей, а не про геометрию: «нет подборта» не ловится ни одним числовым
 * правилом.
 */

import { describe, expect, it } from "vitest";
import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import { buildPatternSet } from "../build";
import { checkCompleteness, GARMENT_REQUIRED_PIECES } from "./completeness";

/** Мерки корпуса: шея 360, грудь 900, талия 700. */
const TORSO_MEASURES: Record<string, number> = {
  neckGirth: 360,
  bust: 900,
  waist: 700,
  hip: 980,
  backLength: 420,
  backWidth: 380,
  shoulderLength: 130,
  armholeDepth: 210,
  waistToKnee: 480,
};

const jacket = buildPatternSet({
  spec: {
    garment: "jacket",
    silhouette: "straight",
    waistFinish: "band",
    dartPlacement: "none",
    sleeve: "none",
    collar: "none",
    closure: "none",
    lengthMm: 700,
    easeProfile: "classic",
    seamAllowanceMm: 10,
  },
  measurements: TORSO_MEASURES,
});

describe("гейт комплектности", () => {
  it("полный комплект жакета замечаний не даёт", () => {
    expect(checkCompleteness(jacket.pieces, "jacket")).toHaveLength(0);
  });

  it("без подборта комплект неполон — это ошибка, а не предупреждение", () => {
    const without = jacket.pieces.filter((piece) => piece.pieceClass?.key !== "front-facing");
    const issues = checkCompleteness(without, "jacket");
    expect(issues).toHaveLength(1);
    expect(issues[0].level).toBe("error");
    expect(issues[0].code).toBe("INCOMPLETE_SET");
    expect(issues[0].human).toContain("подборт переда");
  });

  it("без рукава комплект тоже неполон", () => {
    const without = jacket.pieces.filter((piece) => piece.pieceClass?.key !== "sleeve");
    const issues = checkCompleteness(without, "jacket");
    expect(issues).toHaveLength(1);
    expect(issues[0].human).toContain("рукав");
  });

  it("подменённая деталь ловится: класс не тот", () => {
    const swapped: PatternPiece[] = jacket.pieces.map((piece) =>
      piece.pieceClass?.key === "pocket"
        ? { ...piece, pieceClass: { ...piece.pieceClass, klass: "waistband" } }
        : piece
    );
    const issues = checkCompleteness(swapped, "jacket");
    expect(issues).toHaveLength(1);
    expect(issues[0].human).toContain("класс");
  });

  it("книжный крой комплекта не объявляет — правило молчит", () => {
    const without: PatternPiece[] = jacket.pieces.map((piece) => ({
      ...piece,
      pieceClass: undefined,
    }));
    expect(checkCompleteness(without, "jacket")).toHaveLength(0);
  });

  it("манифест комплекта жакета закрывает все детали набора", () => {
    const required = GARMENT_REQUIRED_PIECES.jacket.map((item) => item.key).sort();
    const built = jacket.pieces
      .map((piece) => piece.pieceClass?.key ?? "")
      .filter((key) => key.length > 0)
      .sort();
    expect(built).toEqual(required);
  });
});
