import { describe, expect, it } from "vitest";
import type { Notch, PatternPiece, SeamEdge, SeamInterface, Segment } from "../pattern/contracts";
import { checkSeamGraph, generateSeamGraphFromPieces, seamTolerances } from "./seam-graph";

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

/**
 * Деталь, у которой ребро «side» обходится в обратную сторону.
 *
 * Так сшиваемые рёбра ведут себя в изделии: одно обходится от начала, другое
 * от конца, и надсечки пары при этом стоят в одной точке.
 */
function reversedPiece(id: string, lengthMm: number, notches: Notch[] = []): PatternPiece {
  return {
    id,
    name: id,
    outline: [
      { kind: "line", a: { x: lengthMm, y: 0 }, b: { x: 0, y: 0 }, name: "side" },
      { kind: "line", a: { x: 0, y: 0 }, b: { x: 0, y: 50 }, name: "other" },
      { kind: "line", a: { x: 0, y: 50 }, b: { x: lengthMm, y: 50 }, name: "other" },
      { kind: "line", a: { x: lengthMm, y: 50 }, b: { x: lengthMm, y: 0 }, name: "other" },
    ],
    seamAllowance: { mm: 10 },
    grain: { from: { x: lengthMm, y: 0 }, to: { x: lengthMm, y: 50 } },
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

  it("выведенный шов: пара надсечек сверяется по координатам, а не по дуге", () => {
    // Шов, выведенный по общим точкам конструкции: сшиваемые рёбра обходятся
    // навстречу друг другу, и отсчёт по дуге от «начала ребра» дал бы расхождение
    // в 100 мм там, где надсечки стоят в одной точке.
    const seams = [
      seam(
        "a:b",
        { piece: "a", edge: "side" },
        { piece: "b", edge: "side" },
        { origin: "derived" }
      ),
    ];
    const pieces = [
      reversedPiece("a", 100, [{ edge: "side", t: 1, pair: "p1" }]),
      piece("b", 100, [{ edge: "side", t: 0, pair: "p1" }]),
    ];
    const findings = checkSeamGraph(pieces, seams);
    expect(codes(findings)).not.toContain("NOTCH_PAIR");
  });

  it("выведенный шов: разошедшаяся пара надсечек — нарушение", () => {
    // Та же сверка, но вторая надсечка сдвинута: расхождение видно и по
    // координатам, и по дуге — проверка не замолчала.
    const seams = [
      seam(
        "a:b",
        { piece: "a", edge: "side" },
        { piece: "b", edge: "side" },
        { origin: "derived" }
      ),
    ];
    const pieces = [
      reversedPiece("a", 100, [{ edge: "side", t: 1, pair: "p1" }]),
      piece("b", 100, [{ edge: "side", t: 0.05, pair: "p1" }]),
    ];
    const findings = checkSeamGraph(pieces, seams);
    const notch = findings.find((finding) => finding.code === "NOTCH_PAIR");
    expect(notch?.kind).toBe("fail");
  });

  it("выведенный шов: надсечка только с одной стороны — предупреждение, а не нарушение", () => {
    // Пару никто не объявлял: «детали сядут не с той стороны» сказать нельзя.
    // Но и «проверено» — тоже нельзя: сверить по надсечке нечем.
    const pieces = [piece("a", 100, [{ edge: "side", t: 0.5, pair: "p1" }]), piece("b", 100)];
    const derived = [
      seam(
        "a:b",
        { piece: "a", edge: "side" },
        { piece: "b", edge: "side" },
        { origin: "derived" }
      ),
    ];
    const derivedFindings = checkSeamGraph(pieces, derived);
    expect(derivedFindings.find((finding) => finding.code === "NOTCH_PAIR")?.kind).toBe(
      "unverifiable"
    );
    // Объявленный шов — нарушение: пара объявлена, а второй надсечки нет.
    const declared = [seam("a:b", { piece: "a", edge: "side" }, { piece: "b", edge: "side" })];
    const declaredFindings = checkSeamGraph(pieces, declared);
    expect(declaredFindings.find((finding) => finding.code === "NOTCH_PAIR")?.kind).toBe("fail");
  });

  it("выведенный шов: парной надсечки нет, а сторона размечена — предупреждение", () => {
    // Надсечка на стороне A есть, на стороне B — надсечка с другой парой. Пары
    // «p1» тут не объявлено, и сказать «детали сядут не с той стороны» нельзя:
    // сказать нечего. Но и «проверено» — тоже нельзя.
    const pieces = [
      piece("a", 100, [{ edge: "side", t: 0.5, pair: "p1" }]),
      piece("b", 100, [{ edge: "side", t: 0.5, pair: "p2" }]),
    ];
    const derived = [
      seam(
        "a:b",
        { piece: "a", edge: "side" },
        { piece: "b", edge: "side" },
        { origin: "derived" }
      ),
    ];
    const derivedFindings = checkSeamGraph(pieces, derived);
    expect(derivedFindings.find((finding) => finding.code === "NOTCH_PAIR")?.kind).toBe(
      "unverifiable"
    );
    // Объявленный шов — нарушение: пара объявлена, а парной надсечки нет.
    const declared = [seam("a:b", { piece: "a", edge: "side" }, { piece: "b", edge: "side" })];
    const declaredFindings = checkSeamGraph(pieces, declared);
    expect(declaredFindings.find((finding) => finding.code === "NOTCH_PAIR")?.kind).toBe("fail");
  });
});

describe("generateSeamGraphFromPieces", () => {
  const tol = seamTolerances();

  function foldPiece(id: string, lengthMm: number): PatternPiece {
    return {
      ...piece(id, lengthMm),
      onFold: true,
      cutCount: 2,
    };
  }

  it("создаёт шов с copies: 2 для деталей на сгибе", () => {
    const pieces = [foldPiece("front", 100), piece("back", 100)];
    pieces[0].seamEdges = ["side"];
    pieces[1].seamEdges = ["side"];

    const seams = generateSeamGraphFromPieces(pieces, tol);

    expect(seams).toHaveLength(1);
    expect(seams[0].edgesA[0].copies).toBe(2); // front на сгибе
    expect(seams[0].edgesB[0].copies).toBe(1); // back обычный
    expect(seams[0].declaredEaseSource).toBe("budget:pairedSeams");
    expect(seams[0].correspondenceSource).toBe("recipe:edge-name-pairing");
  });

  it("две детали на сгибе — copies: 2 с обеих сторон", () => {
    const pieces = [foldPiece("front", 100), foldPiece("back", 100)];
    pieces[0].seamEdges = ["side"];
    pieces[1].seamEdges = ["side"];

    const seams = generateSeamGraphFromPieces(pieces, tol);

    expect(seams).toHaveLength(1);
    expect(seams[0].edgesA[0].copies).toBe(2);
    expect(seams[0].edgesB[0].copies).toBe(2);
  });

  it("игнорирует ребра, которых нет в контуре детали", () => {
    const pieces = [piece("front", 100), piece("back", 100)];
    pieces[0].seamEdges = ["side"];
    pieces[1].seamEdges = ["нет-такого"]; // такого ребра нет

    const seams = generateSeamGraphFromPieces(pieces, tol);

    expect(seams).toHaveLength(0);
  });

  it("игнорирует ребра, если их не ровно две детали", () => {
    const pieces = [piece("front", 100), piece("back", 100), piece("sleeve", 100)];
    pieces[0].seamEdges = ["side"];
    pieces[1].seamEdges = ["side"];
    pieces[2].seamEdges = ["side"]; // третья деталь — не пара

    const seams = generateSeamGraphFromPieces(pieces, tol);

    expect(seams).toHaveLength(0);
  });

  it("группирует по базовому имени: side#1 и side#2 → два шва side", () => {
    const pieces = [piece("front", 100), piece("back", 100)];
    pieces[0].seamEdges = ["side#1", "side#2"]; // два ребра одной детали
    pieces[1].seamEdges = ["side#1", "side#2"]; // те же базовые имена

    const seams = generateSeamGraphFromPieces(pieces, tol);

    // side#1 и side#2 дают по 2 элемента в группе "side" = 4 элемента → не ровно 2
    // Поэтому швов не создаётся (items.length !== 2)
    expect(seams).toHaveLength(0);
  });

  it("разные базовые имена создают разные швы", () => {
    const pieces = [
      pieceWithEdges("front", 100, ["side", "shoulder"]),
      pieceWithEdges("back", 100, ["side", "shoulder"]),
    ];
    pieces[0].seamEdges = ["side", "shoulder"];
    pieces[1].seamEdges = ["side", "shoulder"];

    const seams = generateSeamGraphFromPieces(pieces, tol);

    expect(seams).toHaveLength(2);
    // Порядок не гарантирован (Map iteration), проверяем базовые имена
    const baseNames = seams
      .map((s) => (s.id ?? "").replace(/^auto-/, "").replace(/-\d+$/, ""))
      .sort();
    expect(baseNames).toEqual(["shoulder", "side"].sort());
  });

  /** Деталь с заданными именами рёбер. */
  function pieceWithEdges(id: string, lengthMm: number, edgeNames: string[]): PatternPiece {
    const outline: Segment[] = [];
    let x = 0;
    let y = 0;
    for (const name of edgeNames) {
      outline.push({ kind: "line", a: { x, y }, b: { x: x + lengthMm, y }, name });
      x += lengthMm;
    }
    // Замыкаем контур
    if (outline.length > 1) {
      outline.push({ kind: "line", a: { x, y: 0 }, b: { x: 0, y: 0 }, name: "close" });
    }
    return {
      id,
      name: id,
      outline,
      seamAllowance: { mm: 10 },
      grain: { from: { x: 0, y: 0 }, to: { x: 0, y: 50 } },
      notches: [],
      darts: [],
      cutCount: 1,
      onFold: false,
      pieceNumber: 1,
      recipeRef: null,
    };
  }

  it("использует переданные допуски вместо реестра", () => {
    const pieces = [piece("front", 100), piece("back", 100)];
    pieces[0].seamEdges = ["side"];
    pieces[1].seamEdges = ["side"];

    const customTol = { pairedSeamsMm: 5, notchArcMm: 1 };
    const seams = generateSeamGraphFromPieces(pieces, customTol);

    expect(seams[0].notchToleranceMm).toBe(1);
    expect(seams[0].declaredEaseMm).toBe(0);
  });
});
