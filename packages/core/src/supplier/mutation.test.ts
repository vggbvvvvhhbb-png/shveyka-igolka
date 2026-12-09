import { describe, expect, it } from "vitest";
import type { Notch, PatternPiece, SeamInterface } from "../pattern/contracts";
import { checkContourHealth } from "../pattern/contour";
import { checkSeamGraph, edgeLength } from "./seam-graph";
import {
  buildMutationCases,
  cloneState,
  judgeMutation,
  measureThreshold,
  scalePieceInState,
  type MutationIssue,
  type MutationState,
} from "./mutation";

/**
 * Мутационный стенд — сам подлежит проверке.
 *
 * Стенд, который ничего не ломает или ломает не то, даёт зелёный отчёт о
 * зелёном контролёре. Поэтому здесь стенд гоняют на заведомо сломанной
 * выкройке и требуют, чтобы каждая поломка была поймана тем кодом, который
 * объявлен в описании случая.
 */

/** Источник прибавки и соответствия: объявлен честно. */
const SOURCE = "тест: обе стороны построены по одним и тем же точкам";

/** Прямолинейная деталь с одним именованным ребром нужной длины. */
function piece(id: string, lengthMm: number, notches: Notch[] = []): PatternPiece {
  return {
    id,
    name: id,
    outline: [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: lengthMm, y: 0 }, name: "side" },
      { kind: "line", a: { x: lengthMm, y: 0 }, b: { x: lengthMm, y: 50 }, name: "other" },
      { kind: "line", a: { x: lengthMm, y: 50 }, b: { x: 0, y: 50 }, name: "other" },
      { kind: "line", a: { x: 0, y: 50 }, b: { x: 0, y: 0 }, name: "other" },
    ],
    seamAllowance: { mm: 10 },
    grain: { from: { x: 0, y: 0 }, to: { x: 0, y: 50 } },
    notches,
    darts: [],
    cutCount: 1,
    onFold: false,
    pieceNumber: 1,
    recipeRef: null,
  };
}

/** Заведомо исправная выкройка: две детали, один шов, одна пара надсечек. */
function state(): MutationState {
  const seams: SeamInterface[] = [
    {
      id: "a:b",
      edgesA: [{ piece: "a", edge: "side" }],
      edgesB: [{ piece: "b", edge: "side" }],
      declaredEaseMm: 0,
      declaredEaseSource: SOURCE,
      correspondenceSource: SOURCE,
      seamType: "plain",
      mode: "arc-length",
    },
  ];
  return {
    pieces: [
      piece("a", 100, [{ edge: "side", t: 0.5, pair: "p1" }]),
      piece("b", 100, [{ edge: "side", t: 0.5, pair: "p1" }]),
    ],
    seams,
  };
}

/** Замечание заданного уровня и кода. */
function issue(level: MutationIssue["level"], code: string): MutationIssue {
  return { level, code, human: `${code}: текст` };
}

describe("мутационный стенд", () => {
  it("копия комплекта не связана с оригиналом", () => {
    const original = state();
    const copy = cloneState(original);
    copy.pieces[0].notches[0].t = 0.9;
    copy.seams[0].declaredEaseMm = 5;
    expect(original.pieces[0].notches[0].t).toBe(0.5);
    expect(original.seams[0].declaredEaseMm).toBe(0);
  });

  it("масштаб детали растягивает рёбра в заданный раз", () => {
    const target = state();
    scalePieceInState(target, "a", 1.05);
    const scaled = target.pieces[0];
    expect(edgeLength(scaled, "side")).toBeCloseTo(105, 6);
    expect(edgeLength(target.pieces[1], "side")).toBeCloseTo(100, 6);
  });

  it("каждый случай стенда ломает выкройку так, как объявлено", () => {
    const baseline = state();
    const cases = buildMutationCases(baseline);
    expect(cases.length).toBeGreaterThan(0);
    for (const item of cases) {
      const mutated = cloneState(baseline);
      item.apply(mutated);
      // Контролёр проверяет выкройку в двух частях: граф швов и здоровье
      // контура. Обе должны быть видны стенду — иначе объявленный код
      // замечания нечем подтвердить.
      const findings = [
        ...checkSeamGraph(mutated.pieces, mutated.seams, ["a:b"]).map((finding) => ({
          kind: finding.kind,
          code: finding.code,
        })),
        ...checkContourHealth(mutated.pieces).map((issue) => ({
          kind: issue.level === "error" ? "fail" : "note",
          code: issue.code,
        })),
      ];
      const codes = findings.map((finding) => finding.code);
      if (item.expectCode) {
        expect(codes, `случай ${item.id}`).toContain(item.expectCode);
      }
      if (item.expect === "clean") {
        expect(
          findings.filter((finding) => finding.kind === "fail"),
          `случай ${item.id}`
        ).toHaveLength(0);
      }
    }
  });

  it("исход исправляется по ожиданию, а не по наличию любого замечания", () => {
    expect(judgeMutation("error", "SEAM_MISMATCH", [issue("error", "SEAM_MISMATCH")])).toEqual({
      verdict: "detected",
      rightCode: true,
    });
    expect(judgeMutation("error", "SEAM_MISMATCH", [issue("error", "NOTCH_PAIR")])).toEqual({
      verdict: "wrong-code",
      rightCode: false,
    });
    expect(judgeMutation("error", "SEAM_MISMATCH", [issue("warn", "SEAM_UNVERIFIABLE")])).toEqual({
      verdict: "flagged",
      rightCode: false,
    });
    expect(judgeMutation("error", "SEAM_MISMATCH", [])).toEqual({
      verdict: "silent",
      rightCode: false,
    });
    expect(judgeMutation("clean", null, [issue("info", "PIECE_UNATTACHED")])).toEqual({
      verdict: "clean",
      rightCode: true,
    });
    expect(judgeMutation("clean", null, [issue("error", "SEAM_MISMATCH")])).toEqual({
      verdict: "false-positive",
      rightCode: false,
    });
  });

  it("порог обнаружения ищется двоичным делением", () => {
    const threshold = measureThreshold((delta) => delta >= 2.5, 0, 10);
    expect(threshold).not.toBeNull();
    expect(threshold ?? 0).toBeGreaterThan(2.4);
    expect(threshold ?? 0).toBeLessThanOrEqual(2.6);
  });

  it("порог не выдумывается, если поломка не ловится вовсе", () => {
    expect(measureThreshold(() => false, 0, 10)).toBeNull();
  });
});
