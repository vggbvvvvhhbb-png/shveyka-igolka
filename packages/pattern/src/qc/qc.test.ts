import { describe, expect, it } from "vitest";
import type { DesignSpec, PatternPiece } from "@shveyka/core/pattern/contracts";
import { buildCircleSkirt, CIRCLE_SKIRT_EASE } from "../recipes/circle-skirt";
import { checkClosed, runQc, walkSeams } from "./index";

const spec: DesignSpec = {
  garment: "circle-skirt",
  silhouette: "circle",
  waistFinish: "none",
  dartPlacement: "none",
  sleeve: "none",
  collar: "none",
  closure: "none",
  lengthMm: 600,
  easeProfile: "classic",
  seamAllowanceMm: 10,
};

const options = {
  modernEase: { waistMm: CIRCLE_SKIRT_EASE.classic.waistMm },
  seamAllowanceMm: 10,
};

/**
 * Пара деталей с общим швом: как перед и спинка лифа.
 *
 * Настоящий проверяющий сценарий для `walkSeams`: две детали, которые
 * сшиваются по боковому шву.
 */
function bodicePair(sideLength: number): [PatternPiece, PatternPiece] {
  const make = (id: string): PatternPiece => ({
    id,
    name: id === "front" ? "Перед" : "Спинка",
    outline: [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: 200, y: 0 }, name: "waist" },
      { kind: "line", a: { x: 200, y: 0 }, b: { x: 200, y: sideLength }, name: "side" },
      { kind: "line", a: { x: 200, y: sideLength }, b: { x: 0, y: sideLength }, name: "top" },
      { kind: "line", a: { x: 0, y: sideLength }, b: { x: 0, y: 0 }, name: "side" },
    ],
    seamAllowance: { mm: 10 },
    grain: { from: { x: 100, y: 0 }, to: { x: 100, y: sideLength } },
    notches: [{ edge: "side", t: 0.5, pair: "side" }],
    darts: [],
    cutCount: 1,
    onFold: false,
    pieceNumber: 1,
    recipeRef: null,
  });
  return [make("front"), make("back")];
}

describe("контролёр", () => {
  it("ровная выкройка проходит проверку без ошибок", () => {
    const pieces = buildCircleSkirt("circle", { waist: 700 }, spec, options);
    const report = runQc(pieces, spec, 740, 980);
    expect(report.passed).toBe(true);
    expect(report.issues.filter((issue) => issue.level === "error")).toHaveLength(0);
  });

  it("ловит разные длины стачиваемых швов", () => {
    const [front, back] = bodicePair(400);
    expect(walkSeams([front, back])).toHaveLength(0);

    const broken = {
      ...back,
      outline: back.outline.map((segment) =>
        segment.kind === "line" && segment.name === "side" && segment.a.x === 200
          ? { ...segment, b: { x: segment.b.x, y: segment.b.y + 12 } }
          : segment
      ),
    };
    const issues = walkSeams([front, broken]);
    expect(issues.some((issue) => issue.code === "SEAM_MISMATCH")).toBe(true);
  });

  it("ловит незамкнутый контур", () => {
    const pieces = buildCircleSkirt("circle", { waist: 700 }, spec, options);
    const broken: PatternPiece = {
      ...pieces[0],
      outline: pieces[0].outline.map((segment, index) =>
        index === 0 && segment.kind === "line"
          ? { ...segment, b: { x: segment.b.x + 5, y: segment.b.y } }
          : segment
      ),
    };
    const issues = checkClosed([broken]);
    expect(issues.some((issue) => issue.code === "OPEN_CONTOUR")).toBe(true);
  });

  it("ловит несовпадение суммы по талии", () => {
    const pieces = buildCircleSkirt("circle", { waist: 700 }, spec, options);
    const report = runQc(pieces, spec, 900, 980);
    expect(report.passed).toBe(false);
    expect(report.issues.some((issue) => issue.code === "WAIST_SUM")).toBe(true);
  });

  it("предупреждает об усадке ткани", () => {
    const pieces = buildCircleSkirt("circle", { waist: 700 }, spec, options);
    const report = runQc(pieces, {
      ...spec,
      fabric: { stretch: "none", shrinkagePercent: 5, widthMm: 1400 },
    });
    const issue = report.issues.find((item) => item.code === "SHRINK_WARN");
    expect(issue?.level).toBe("info");
    expect(issue?.human).toContain("Декатируйте");
  });

  it("не требует надсечек на сгибе", () => {
    const pieces = buildCircleSkirt("circle", { waist: 700 }, spec, options);
    const report = runQc(pieces, spec, 740, 980);
    expect(report.issues.some((issue) => issue.code === "NOTCHES")).toBe(false);
  });
});
