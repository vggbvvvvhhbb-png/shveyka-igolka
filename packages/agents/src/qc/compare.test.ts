import { describe, expect, it } from "vitest";
import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import { compareMetrics, ourMetrics, verdictFor } from "./compare";

/**
 * Тест численного сравнения.
 *
 * Сравнение считается независимо от движка: с фикстурой деталей видно, что
 * наши величины собраны правильно, а расхождения оцениваются по порогам.
 */

/** Прямоугольная деталь с именованными рёбрами. */
function piece(input: {
  id: string;
  name: string;
  width: number;
  height: number;
  edges?: { top?: string; right?: string; bottom?: string; left?: string };
  cutCount?: number;
  onFold?: boolean;
}): PatternPiece {
  const { width, height } = input;
  const edges = input.edges ?? {};
  return {
    id: input.id,
    name: input.name,
    outline: [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: width, y: 0 }, name: edges.top },
      { kind: "line", a: { x: width, y: 0 }, b: { x: width, y: height }, name: edges.right },
      { kind: "line", a: { x: width, y: height }, b: { x: 0, y: height }, name: edges.bottom },
      { kind: "line", a: { x: 0, y: height }, b: { x: 0, y: 0 }, name: edges.left },
    ],
    seamAllowance: { mm: 10 },
    grain: { from: { x: 0, y: 0 }, to: { x: 0, y: 100 } },
    notches: [],
    darts: [],
    cutCount: input.cutCount ?? 1,
    onFold: input.onFold ?? false,
    pieceNumber: 1,
    recipeRef: null,
  };
}

/** Юбка: перед и спинка по 350 мм в талии, бок 600 мм. */
function skirtPieces(): PatternPiece[] {
  return [
    piece({
      id: "front",
      name: "Перед",
      width: 350,
      height: 600,
      edges: { top: "waist", right: "side", bottom: "hem" },
    }),
    piece({
      id: "back",
      name: "Спинка",
      width: 350,
      height: 600,
      edges: { top: "waist", right: "side", bottom: "hem" },
    }),
  ];
}

describe("наши величины для сравнения", () => {
  it("собирает обхват талии по деталям", () => {
    const metrics = ourMetrics(skirtPieces());
    const waist = metrics.find((metric) => metric.key === "waist");
    expect(waist?.valueMm).toBe(700);
  });

  it("учитывает «резать 2» и крой по сгибу", () => {
    const metrics = ourMetrics([
      piece({
        id: "skirt",
        name: "Юбка",
        width: 350,
        height: 600,
        edges: { top: "waist", right: "side", bottom: "hem" },
        cutCount: 2,
      }),
    ]);
    expect(metrics.find((metric) => metric.key === "waist")?.valueMm).toBe(700);
    expect(metrics.find((metric) => metric.key === "hem")?.valueMm).toBe(700);
  });

  it("длину шва берёт самую длинную из деталей", () => {
    const metrics = ourMetrics([
      piece({
        id: "front",
        name: "Перед",
        width: 350,
        height: 600,
        edges: { top: "waist", right: "side", bottom: "hem" },
      }),
      piece({
        id: "back",
        name: "Спинка",
        width: 350,
        height: 610,
        edges: { top: "waist", right: "side", bottom: "hem" },
      }),
    ]);
    expect(metrics.find((metric) => metric.key === "side")?.valueMm).toBe(610);
  });

  it("не выдумывает величин, которых в выкройке нет", () => {
    const metrics = ourMetrics(skirtPieces());
    expect(metrics.map((metric) => metric.key)).not.toContain("shoulder");
    expect(metrics.map((metric) => metric.key)).not.toContain("neck");
  });
});

describe("сравнение чисел", () => {
  it("совпадение — это «ок»", () => {
    const { diffs } = compareMetrics(ourMetrics(skirtPieces()), { waist: 700, side: 600 });
    expect(diffs).toHaveLength(2);
    expect(diffs.every((diff) => diff.level === "ok")).toBe(true);
    expect(diffs[0].deltaMm).toBe(0);
  });

  it("расхождение до 2 мм — «ок», до 5 мм — «внимание», дальше — «расхождение»", () => {
    const ours = ourMetrics(skirtPieces());
    expect(compareMetrics(ours, { waist: 702 }).diffs[0].level).toBe("ok");
    expect(compareMetrics(ours, { waist: 705 }).diffs[0].level).toBe("warn");
    expect(compareMetrics(ours, { waist: 708 }).diffs[0].level).toBe("fail");
  });

  it("знак дельты показывает, кто больше", () => {
    const { diffs } = compareMetrics(ourMetrics(skirtPieces()), { waist: 690 });
    expect(diffs[0].deltaMm).toBe(10);
  });

  it("нет числа у движка — это не расхождение, а пояснение", () => {
    const { diffs, notes } = compareMetrics(ourMetrics(skirtPieces()), { side: 600 });
    expect(diffs.map((diff) => diff.metric)).toEqual(["side"]);
    expect(notes.join(" ")).toContain("обхват талии");
  });

  it("берёт первое подходящее имя из возможных", () => {
    const { diffs } = compareMetrics(ourMetrics(skirtPieces()), { waist_circumference: 700 });
    expect(diffs.find((diff) => diff.metric === "waist")?.theirs).toBe(700);
  });
});

describe("вердикт", () => {
  it("берёт худшее расхождение", () => {
    const { diffs } = compareMetrics(ourMetrics(skirtPieces()), { waist: 705, side: 620 });
    expect(verdictFor(diffs)).toBe("fail");
  });

  it("без расхождений вердикта нет", () => {
    expect(verdictFor([])).toBe("unknown");
  });
});
