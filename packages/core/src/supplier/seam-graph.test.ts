import { describe, expect, it } from "vitest";
import type { Notch, PatternPiece, SeamEdge, SeamInterface } from "../pattern/contracts";
import { checkSeamGraph } from "./seam-graph";

/**
 * Граф швов: каждая проверка обязана иметь ненулевую способность
 * провалиться.
 *
 * Здесь не «всё зелёное», а конкретные поломки: пустой граф, выпавший шов,
 * висячее ребро, разошедшиеся стороны, надсечка не напротив. Проверка,
 * которая проходит мимо своей поломки, хуже отсутствующей проверки: она
 * даёт зелёный отчёт.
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

/** Шов одной пары рёбер. */
function seam(
  id: string,
  a: SeamEdge,
  b: SeamEdge,
  overrides: Partial<SeamInterface> = {}
): SeamInterface {
  return {
    id,
    edgesA: [a],
    edgesB: [b],
    declaredEaseMm: 0,
    declaredEaseSource: SOURCE,
    correspondenceSource: SOURCE,
    seamType: "plain",
    mode: "arc-length",
    ...overrides,
  };
}

/** Коды замечаний графа. */
function codes(findings: ReturnType<typeof checkSeamGraph>): string[] {
  return findings.map((finding) => finding.code);
}

describe("граф швов", () => {
  it("пустой граф — это «проверять нечем», а не «проверено»", () => {
    const findings = checkSeamGraph([piece("a", 100)], []);
    const empty = findings.find((finding) => finding.code === "SEAM_GRAPH_EMPTY");
    expect(empty).toBeDefined();
    expect(empty?.kind).toBe("unverifiable");
  });

  it("шов, объявленный таблицей и выпавший из графа, — нарушение", () => {
    const findings = checkSeamGraph([piece("a", 100)], [], ["a:b"]);
    const incomplete = findings.find((finding) => finding.code === "SEAM_GRAPH_INCOMPLETE");
    expect(incomplete).toBeDefined();
    expect(incomplete?.kind).toBe("fail");
  });

  it("полный граф не даёт замечания о неполноте", () => {
    const seams = [seam("a:b", { piece: "a", edge: "side" }, { piece: "b", edge: "side" })];
    const findings = checkSeamGraph([piece("a", 100), piece("b", 100)], seams, ["a:b"]);
    expect(codes(findings)).not.toContain("SEAM_GRAPH_INCOMPLETE");
  });

  it("висячий шов — нарушение", () => {
    const seams = [seam("a:b", { piece: "a", edge: "side" }, { piece: "b", edge: "нет-такого" })];
    const findings = checkSeamGraph([piece("a", 100), piece("b", 100)], seams);
    const dangling = findings.find((finding) => finding.code === "DANGLING_SEAM");
    expect(dangling?.kind).toBe("fail");
  });

  it("разошедшиеся стороны шва — нарушение", () => {
    const seams = [seam("a:b", { piece: "a", edge: "side" }, { piece: "b", edge: "side" })];
    const findings = checkSeamGraph([piece("a", 100), piece("b", 140)], seams);
    expect(codes(findings)).toContain("SEAM_MISMATCH");
  });

  it("без источника прибавки парность не проверяется, и это видно", () => {
    const seams = [
      seam(
        "a:b",
        { piece: "a", edge: "side" },
        { piece: "b", edge: "side" },
        {
          declaredEaseSource: null,
        }
      ),
    ];
    const findings = checkSeamGraph([piece("a", 100), piece("b", 100)], seams);
    const unverifiable = findings.find((finding) => finding.code === "SEAM_UNVERIFIABLE");
    expect(unverifiable?.kind).toBe("unverifiable");
  });

  it("надсечка не напротив парной — нарушение", () => {
    const seams = [seam("a:b", { piece: "a", edge: "side" }, { piece: "b", edge: "side" })];
    const pieces = [
      piece("a", 100, [{ edge: "side", t: 0.5, pair: "p1" }]),
      piece("b", 100, [{ edge: "side", t: 0.52, pair: "p1" }]),
    ];
    const findings = checkSeamGraph(pieces, seams);
    expect(codes(findings)).toContain("NOTCH_PAIR");
  });

  it("надсечка только с одной стороны — нарушение", () => {
    const seams = [seam("a:b", { piece: "a", edge: "side" }, { piece: "b", edge: "side" })];
    const pieces = [piece("a", 100, [{ edge: "side", t: 0.5, pair: "p1" }]), piece("b", 100)];
    const findings = checkSeamGraph(pieces, seams);
    expect(codes(findings)).toContain("NOTCH_PAIR");
  });

  it("надсечки напротив друг друга — замечаний нет", () => {
    const seams = [seam("a:b", { piece: "a", edge: "side" }, { piece: "b", edge: "side" })];
    const pieces = [
      piece("a", 100, [{ edge: "side", t: 0.5, pair: "p1" }]),
      piece("b", 100, [{ edge: "side", t: 0.5, pair: "p1" }]),
    ];
    const findings = checkSeamGraph(pieces, seams);
    expect(codes(findings)).not.toContain("NOTCH_PAIR");
    expect(codes(findings)).not.toContain("SEAM_MISMATCH");
  });
});
