/**
 * Гейты геометрии и статусов пропорций.
 *
 * Проверки из V4.3 (гейты 17–21): кривая вместо прямой, незажатый вырез у
 * бока шеи, вырез воротника на кривой, статус сверки каждой пропорции.
 *
 * Тесты строят заведомо негодные детали и смотрят, что контролёр их ловит:
 * гейт, который молчит на сломанной геометрии, хуже отсутствующего гейта —
 * он создаёт ложное спокойствие.
 */

import { describe, expect, it } from "vitest";
import type { PatternPiece, Segment } from "@shveyka/core/pattern/contracts";
import { buildPatternSet } from "../build";
import { closestPointOnPath } from "../geometry/path";
import { checkCurves, checkLapelNotch, checkNeckAngle } from "./geometry";
import { checkProportionStatuses } from "./proportions";

const MEASURES: Record<string, number> = {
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
  measurements: MEASURES,
});

/** Деталь по имени. */
function pieceOf(name: string): PatternPiece {
  const found = jacket.pieces.find((piece) => piece.name.includes(name));
  if (!found) throw new Error(`Деталь «${name}» не найдена`);
  return found;
}

/**
 * Горловина с заданным наклоном касательной у бока шеи.
 *
 * Бок шеи — правый конец (x = 100): в базе центр переда и центра спинки стоят
 * в нуле, а бок шеи — правее.
 */
function neckSegment(name: string, tangentDeg: number): Segment {
  const rad = (tangentDeg * Math.PI) / 180;
  const handle = 20;
  return {
    kind: "bezier",
    a: { x: 0, y: 0 },
    c1: { x: 50, y: 0 },
    c2: { x: 100 - Math.cos(rad) * handle, y: -Math.sin(rad) * handle },
    b: { x: 100, y: 0 },
    name,
  };
}

/** Минимальная деталь с одним ребром — для проверок, которым нужен контур. */
function pieceWith(id: string, segments: Segment[]): PatternPiece {
  return {
    id,
    name: id,
    outline: segments,
    seamAllowance: { mm: 0 },
    grain: { from: { x: 0, y: 0 }, to: { x: 0, y: 10 } },
    notches: [],
    darts: [],
    cutCount: 1,
    onFold: false,
    pieceNumber: 1,
    recipeRef: null,
  };
}

describe("гейт: кривая вместо прямой", () => {
  it("на живой выкройке замечаний нет", () => {
    expect(checkCurves(jacket.pieces)).toHaveLength(0);
  });

  it("ловит горловину, построенную прямой", () => {
    const front = pieceOf("Полочка");
    const broken: PatternPiece = {
      ...front,
      outline: front.outline.map((segment) =>
        segment.name === "neck-front" && segment.kind === "bezier"
          ? { kind: "line" as const, a: segment.a, b: segment.b, name: segment.name }
          : segment
      ),
    };
    const issues = checkCurves([broken]);
    expect(issues.some((issue) => issue.code === "NECKLINE_CURVE")).toBe(true);
    expect(issues[0].level).toBe("error");
  });

  it("ловит окат рукава, построенный прямой", () => {
    const sleeve = pieceOf("Рукав");
    const broken: PatternPiece = {
      ...sleeve,
      outline: sleeve.outline.map((segment) =>
        segment.name === "sleeveCap" && segment.kind === "bezier"
          ? { kind: "line" as const, a: segment.a, b: segment.b, name: segment.name }
          : segment
      ),
    };
    const issues = checkCurves([broken]);
    expect(issues.some((issue) => issue.code === "CURVE_REQUIRED")).toBe(true);
  });
});

describe("гейт: вырез у бока шеи не зажат", () => {
  it("на живой выкройке замечаний нет", () => {
    expect(checkNeckAngle(jacket.pieces)).toHaveLength(0);
  });

  it("ловит зажатый вырез: касательные горловин сходятся острым углом", () => {
    const front = pieceWith("front", [neckSegment("neck-front", -20)]);
    const back = pieceWith("back", [neckSegment("neck-back", 20)]);
    const issues = checkNeckAngle([front, back]);
    expect(issues).toHaveLength(1);
    expect(issues[0].code).toBe("NECK_ANGLE");
    expect(issues[0].level).toBe("error");
    expect(issues[0].pieces).toEqual(["front", "back"]);
  });

  it("пропускает вырез в норме", () => {
    const front = pieceWith("front", [neckSegment("neck-front", -30)]);
    const back = pieceWith("back", [neckSegment("neck-back", 30)]);
    expect(checkNeckAngle([front, back])).toHaveLength(0);
  });
});

describe("гейт: вырез воротника на кривой", () => {
  it("на живой выкройке замечаний нет", () => {
    expect(checkLapelNotch(jacket.pieces)).toHaveLength(0);
  });

  it("ловит вырез, сошедший с горловины", () => {
    const front = pieceOf("Полочка");
    const broken: PatternPiece = {
      ...front,
      lapelNotch: { point: { x: 5, y: 5 }, share: front.lapelNotch?.share ?? 0.5 },
    };
    const issues = checkLapelNotch([broken]);
    expect(issues.some((issue) => issue.code === "LAPEL_NOTCH")).toBe(true);
    expect(issues[0].level).toBe("error");
  });

  it("ловит вырез, поставленный не на ту долю дуги", () => {
    const front = pieceOf("Полочка");
    const broken: PatternPiece = {
      ...front,
      lapelNotch: { point: front.lapelNotch?.point ?? { x: 0, y: 0 }, share: 0.2 },
    };
    const issues = checkLapelNotch([broken]);
    expect(issues.some((issue) => issue.code === "LAPEL_NOTCH")).toBe(true);
    expect(issues[0].human).toContain("дуги горловины");
  });

  it("вырез живой выкройки лежит на горловине", () => {
    const front = pieceOf("Полочка");
    const notch = front.lapelNotch;
    if (!notch) throw new Error("У полочки нет выреза воротника.");
    const neckline = front.outline.filter((segment) => segment.name === "neck-front");
    const closest = closestPointOnPath(neckline, notch.point);
    expect(closest.distance).toBeLessThanOrEqual(0.01);
  });
});

describe("гейт: статус сверки пропорций", () => {
  it("у изделия своей базы пропорции не сверены — это предупреждение, а не ошибка", () => {
    const issues = checkProportionStatuses("jacket");
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.every((issue) => issue.level === "warn")).toBe(true);
    expect(issues.every((issue) => issue.code === "PROPORTION_UNVERIFIED")).toBe(true);
  });

  it("в режиме выпуска то же самое становится ошибкой", () => {
    const issues = checkProportionStatuses("jacket", { release: true });
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.every((issue) => issue.level === "error")).toBe(true);
  });

  it("книжному крою статусы пропорций не относятся", () => {
    expect(checkProportionStatuses("circle-skirt")).toHaveLength(0);
    expect(checkProportionStatuses("jacket-blair")).toHaveLength(0);
  });
});
