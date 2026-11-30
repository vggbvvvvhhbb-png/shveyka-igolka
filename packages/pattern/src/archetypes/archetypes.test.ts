import { describe, expect, it } from "vitest";
import { compilePlan, FIT_PROFILES, planFromBlueprint, type DraftingPlan } from "@shveyka/core";
import type { DesignSpec, PatternPiece, Segment } from "@shveyka/core/pattern/contracts";
import { executeProgram, runProgram } from "./index";

/**
 * Проверки исполнения программы построения.
 *
 * Здесь проверяется то, что человек увидит в чертеже: длины сторон, дуги и
 * сгибы. Если архетип построится неправильно, это поймает контроль качества
 * или человек — но лучше, чтобы поймал тест.
 */

/** Мерки человека для тестов, миллиметры. */
const measurements: Record<string, number> = {
  waist: 800,
  hip: 980,
  bust: 900,
  waistToKnee: 1050,
  backLength: 420,
  neckGirth: 360,
  armGirth: 280,
  underarmLength: 190,
};

/** Спецификация для тестов. */
const spec: DesignSpec = {
  garment: "circle-skirt",
  silhouette: "circle",
  waistFinish: "band",
  dartPlacement: "none",
  sleeve: "none",
  collar: "none",
  closure: "none",
  lengthMm: 600,
  easeProfile: "classic",
  seamAllowanceMm: 10,
};

/** Длина сегмента, миллиметры. Дуги и кривые считаются численно. */
function segmentLength(segment: Segment): number {
  if (segment.kind === "line") {
    return Math.hypot(segment.b.x - segment.a.x, segment.b.y - segment.a.y);
  }
  if (segment.kind === "arc") {
    return segment.r * Math.abs(segment.to - segment.from);
  }
  const steps = 32;
  let total = 0;
  let previous = { x: segment.a.x, y: segment.a.y };
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const u = 1 - t;
    const w0 = u * u * u;
    const w1 = 3 * u * u * t;
    const w2 = 3 * u * t * t;
    const w3 = t * t * t;
    const point = {
      x: w0 * segment.a.x + w1 * segment.c1.x + w2 * segment.c2.x + w3 * segment.b.x,
      y: w0 * segment.a.y + w1 * segment.c1.y + w2 * segment.c2.y + w3 * segment.b.y,
    };
    total += Math.hypot(point.x - previous.x, point.y - previous.y);
    previous = point;
  }
  return total;
}

/** Длина ребра детали по имени. */
function edgeLength(piece: PatternPiece, name: string): number {
  const segment = piece.outline.find((item) => item.name === name);
  if (!segment) throw new Error(`У детали «${piece.name}» нет ребра «${name}».`);
  return segmentLength(segment);
}

/** Компилирует план и исполняет его. */
function build(plan: DraftingPlan): PatternPiece[] {
  const compiled = compilePlan(plan, { measurements, profiles: FIT_PROFILES });
  if (!compiled.ok) {
    throw new Error(`План не скомпилировался: ${compiled.issues.map((i) => i.message).join("; ")}`);
  }
  return executeProgram(compiled.program, { spec, measurements });
}

describe("исполнение программы построения", () => {
  it("строит круглую юбку: дуга талии равна своей доле", () => {
    const pieces = build(planFromBlueprint("circle-skirt"));
    const sector = pieces.find((piece) => piece.id.includes("circle-sector"));
    expect(sector).toBeDefined();
    if (!sector) return;

    // Талия детали с прибавкой 840 мм, секторов четыре: дуга детали 210 мм.
    expect(edgeLength(sector, "waist")).toBeCloseTo(210, 0);
    // Радиус дуги талии: 840 / (2π) ≈ 133,7 мм.
    const waistArc = sector.outline.find((item) => item.name === "waist");
    expect(waistArc?.kind).toBe("arc");
    if (waistArc?.kind !== "arc") return;
    expect(waistArc.r).toBeCloseTo(840 / (2 * Math.PI), 1);
  });

  it("строит расклешённую юбку: верх, низ и длина", () => {
    const plan = planFromBlueprint("skirt-flare");
    const pieces = build(plan);
    const panel = pieces.find((piece) => piece.id.includes("flare-panel"));
    expect(panel).toBeDefined();
    if (!panel) return;

    // Верх — половина талии с прибавкой: 400 + 40 = 440 мм.
    expect(edgeLength(panel, "top")).toBeCloseTo(440, 0);
    // Низ шире верха в 2,5 раза: 440 + 660 = 1100 мм.
    expect(edgeLength(panel, "hem")).toBeCloseTo(1100, 0);
  });

  it("строит пояс прямоугольником, а сгиб ведёт по длинному краю", () => {
    const pieces = build(planFromBlueprint("skirt-flare"));
    const band = pieces.find((piece) => piece.id.includes("band"));
    expect(band).toBeDefined();
    if (!band) return;

    expect(edgeLength(band, "band-fold")).toBeCloseTo(840, 0);
    expect(edgeLength(band, "band-side")).toBeCloseTo(50, 0);
    // Сгиб — по кромке, а не через середину полосы.
    expect(band.foldLine?.from.y).toBe(0);
    expect(band.foldLine?.to.y).toBe(0);
  });

  it("нумерует детали и переносит параметры программы", () => {
    const pieces = build(planFromBlueprint("circle-skirt"));
    expect(pieces.map((piece) => piece.pieceNumber)).toEqual([1, 2]);
    const sector = pieces[0];
    expect(sector.cutCount).toBe(2);
    expect(sector.onFold).toBe(true);
    expect(sector.seamAllowance.mm).toBe(10);
  });

  it("прогоняет контроль качества по собранной выкройке", () => {
    const plan = planFromBlueprint("circle-skirt");
    const compiled = compilePlan(plan, { measurements, profiles: FIT_PROFILES });
    expect(compiled.ok).toBe(true);
    if (!compiled.ok) return;

    const result = runProgram(compiled.program, { spec, measurements });
    expect(result.pieces.length).toBeGreaterThan(0);
    expect(result.qc).toBeDefined();
    expect(Array.isArray(result.qc.issues)).toBe(true);
  });

  it("строит рубашку: полочка, спинка, рукава, воротник и планка", () => {
    const pieces = build(planFromBlueprint("shirt"));
    expect(pieces).toHaveLength(5);
    expect(pieces.map((piece) => piece.id)).toEqual([
      "tapered-panel-1",
      "tapered-panel-2",
      "sleeve-3",
      "collar-4",
      "placket-5",
    ]);
    // Полочка: половина груди с прибавкой — 450 + 80 = 530 мм.
    const front = pieces[0];
    expect(edgeLength(front, "top")).toBeCloseTo(530, 0);
    // По талии: половина талии с прибавкой — 400 + 40 = 440 мм.
    expect(edgeLength(front, "waist")).toBeCloseTo(440, 0);
  });
});
