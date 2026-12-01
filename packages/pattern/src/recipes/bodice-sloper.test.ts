import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import type { DesignSpec, PatternPiece } from "@shveyka/core/pattern/contracts";
import { pathIsClosed, segmentLength } from "../geometry/path";
import { pathSelfIntersects } from "../geometry/offset";
import { buildPieceAllowance } from "../export/svg";
import { runQc } from "../qc";
import {
  buildBodiceSloper,
  checkSloper,
  sloperIssues,
  sloperMeasures,
  SloperMeasuresError,
  SLOPER_SEAM_TOLERANCE_MM,
} from "./bodice-sloper";
import { RECIPES } from "./index";

/**
 * Мерки для проверки: размер 40 по таблице приложения (Pivnick 1949, печатная
 * стр. 304), с одной оговоркой.
 *
 * Оговорка касается полной длины бока переда: в таблице она читается как
 * 16¾″, но остальные мерки размера (полная длина 19¼″, центральная длина
 * бока 8½″) требуют ≈18½″ — иначе линия талии переда провисает на 45 мм
 * ниже уровня шеи и вытачка по груди выходит втрое больше нужного. Число
 * таблицы — это, скорее всего, ошибка разбора дробей: в строке «Full Side
 * Length» доли «½» и «¼» в OCR неразличимы.
 *
 * `TODO verify: сверка со сканом печатной стр. 304` — расхождение нужно
 * подтвердить по оригиналу таблицы.
 */
const IN = 25.4;

const measurements: Record<string, number> = {
  pivnickFullWidth: 23 * IN,
  pivnickAboveBustWidth: 22.5 * IN,
  pivnickBustPointsDistance: 9 * IN,
  pivnickBustDepth: 12 * IN,
  pivnickFullLength: 19.25 * IN,
  pivnickCenterLength: 16.25 * IN,
  pivnickAcrossChest: 15 * IN,
  pivnickShoulderSlope: 19.5 * IN,
  pivnickShouldersWidth: 16 * IN,
  pivnickShoulderWidth: 5.5 * IN,
  pivnickFullSideLength: 18.5 * IN,
  pivnickCenterSideLength: 8.5 * IN,
  pivnickWaistFlat: 18.5 * IN,
  pivnickFullWidthBack: 20.75 * IN,
  pivnickAcrossBack: 16 * IN,
  pivnickFullLengthBack: 18.75 * IN,
  pivnickCenterLengthBack: 17.25 * IN,
  pivnickShoulderSlopeBack: 18.75 * IN,
  pivnickShouldersWidthBack: 16.5 * IN,
  pivnickShoulderWidthBack: 5.5 * IN,
  pivnickFullSideLengthBack: 17.5 * IN,
  pivnickCenterSideLengthBack: 8.5 * IN,
};

const spec: DesignSpec = {
  garment: "bodice-sloper",
  silhouette: "straight",
  waistFinish: "none",
  dartPlacement: "waist",
  sleeve: "none",
  collar: "none",
  closure: "none",
  lengthMm: 500,
  easeProfile: "fitted",
  seamAllowanceMm: 10,
};

const options = { modernEase: {}, seamAllowanceMm: 10 };

/** Строит основу лифа. */
function build(): PatternPiece[] {
  return buildBodiceSloper(measurements, spec, options);
}

/** Длина ребра детали по имени. */
function edgeLength(piece: PatternPiece, name: string): number {
  return piece.outline
    .filter((segment) => segment.name === name)
    .reduce((sum, segment) => sum + segmentLength(segment), 0);
}

describe("основа лифа по Пивник", () => {
  it("зарегистрирована в каталоге рецептов с версией", () => {
    const recipe = RECIPES["bodice-sloper"];
    expect(recipe).toBeDefined();
    expect(recipe.version).toBe("1.0.0");
    expect(recipe.source?.book).toBe("Pivnick 1949");
  });

  it("строит перед и спину", () => {
    const pieces = build();
    expect(pieces).toHaveLength(2);
    expect(pieces.map((piece) => piece.id)).toEqual(["bodice-front", "bodice-back"]);
    for (const piece of pieces) {
      expect(piece.onFold).toBe(true);
      expect(piece.cutCount).toBe(1);
      expect(piece.recipeRef?.book).toBe("Pivnick 1949");
    }
  });

  it("даёт замкнутые контуры без самопересечений", () => {
    for (const piece of build()) {
      expect(pathIsClosed(piece.outline)).toBe(true);
      expect(pathSelfIntersects(piece.outline)).toBe(false);
    }
  });

  it("сшивает перед и спину: плечо, бок, пройма и талия", () => {
    const pieces = build();
    const check = checkSloper(pieces, sloperMeasures(measurements));
    expect(sloperIssues(check)).toEqual([]);
    expect(check.shoulder.front).toBeCloseTo(check.shoulder.back, 0);
    expect(check.side.front).toBeCloseTo(check.side.back, 0);
    expect(check.armhole.front).toBeCloseTo(check.armhole.back, 0);
    expect(check.waist.front).toBeCloseTo(check.waist.expected, 0);
    expect(check.waist.back).toBeCloseTo(check.waist.expected, 0);
  });

  it("плечевой шов равен мерке длины плеча", () => {
    const [front, back] = build();
    expect(edgeLength(front, "shoulder")).toBeCloseTo(5.5 * IN, 0);
    // У спинки шов длиннее на ½″ — это вытачка, она забирает этот припуск.
    expect(edgeLength(back, "shoulder-dart")).toBeCloseTo(5.5 * IN + 0.5 * IN, 0);
  });

  it("боковой шов равен центральной длине бока", () => {
    for (const piece of build()) {
      expect(edgeLength(piece, "side")).toBeCloseTo(8.5 * IN, 0);
    }
  });

  it("линия талии после вытачки равна половине мерки талии", () => {
    const measures = sloperMeasures(measurements);
    const [front, back] = build();
    const frontDart = front.darts[0].widthMm;
    const backDart = back.darts[0].widthMm;
    expect(edgeLength(front, "waist") - frontDart).toBeCloseTo(measures.waist / 2, 0);
    expect(edgeLength(back, "waist-back") - backDart).toBeCloseTo(measures.waist / 2, 0);
  });

  it("вытачка переда идёт от высшей точки груди", () => {
    const [front] = build();
    expect(front.darts).toHaveLength(1);
    const dart = front.darts[0];
    expect(dart.widthMm).toBeGreaterThan(0);
    // Вершина вытачки — на линии полной ширины, на уровне высшей точки груди.
    expect(dart.apex.y).toBeCloseTo(0, 6);
    // Ноги вытачки лежат на линии талии, а она у переда составная: от центра
    // переда горизонтальная, к боку наклонная. Поэтому уровни ног разные.
    expect(dart.legs[0].y).toBeCloseTo(dart.legs[1].y, 0);
  });

  it("вытачка на плече спинки: ноги равны, вершина в 3 дюйма от шва", () => {
    const [, back] = build();
    const shoulderDart = back.darts[1];
    const legA = Math.hypot(
      shoulderDart.legs[0].x - shoulderDart.apex.x,
      shoulderDart.legs[0].y - shoulderDart.apex.y
    );
    const legB = Math.hypot(
      shoulderDart.legs[1].x - shoulderDart.apex.x,
      shoulderDart.legs[1].y - shoulderDart.apex.y
    );
    // Книга уравнивает ноги вытачки на плече (шаг 22) — иначе она сложится
    // криво.
    expect(legA).toBeCloseTo(legB, 0);
    expect(legA).toBeGreaterThan(3 * IN - 2);
    expect(legA).toBeLessThan(3 * IN + 2);
  });

  it("вытачка на талии спинки: ноги разной длины — так вычерчено по книге", () => {
    const [, back] = build();
    const waistDart = back.darts[0];
    expect(waistDart.asymmetric).toBe(true);
    const legA = Math.hypot(
      waistDart.legs[0].x - waistDart.apex.x,
      waistDart.legs[0].y - waistDart.apex.y
    );
    const legB = Math.hypot(
      waistDart.legs[1].x - waistDart.apex.x,
      waistDart.legs[1].y - waistDart.apex.y
    );
    expect(Math.abs(legA - legB)).toBeGreaterThan(SLOPER_SEAM_TOLERANCE_MM);
  });

  it("строит припуск на швы без наложений", () => {
    for (const piece of build()) {
      expect(() => buildPieceAllowance(piece)).not.toThrow();
    }
  });

  it("проходит общий контролёр выкройки", () => {
    const pieces = build();
    const report = runQc(pieces, spec, undefined, undefined, { measurements });
    const errors = report.issues.filter((issue) => issue.level === "error");
    expect(errors.map((issue) => issue.code)).toEqual([]);
  });

  it("требует мерки, без которых чертёж не имеет смысла", () => {
    const withoutWaist = { ...measurements };
    delete withoutWaist.pivnickWaistFlat;
    expect(() => buildBodiceSloper(withoutWaist, spec, options)).toThrow(SloperMeasuresError);
    expect(() => buildBodiceSloper(withoutWaist, spec, options)).toThrow(/pivnickWaistFlat/);
  });

  it("отказывает, когда мерки противоречат друг другу", () => {
    // Талия шире вычерченной линии талии: вытачка не нужна, а значит мерки
    // неверны.
    const wide = { ...measurements, pivnickWaistFlat: 24 * IN };
    expect(() => buildBodiceSloper(wide, spec, options)).toThrow(SloperMeasuresError);
  });

  it("берёт мерки спинки из отдельных ключей, а если их нет — из мерок переда", () => {
    const withBack = sloperMeasures(measurements);
    const frontOnly: Record<string, number> = { ...measurements };
    for (const key of [
      "pivnickFullLengthBack",
      "pivnickCenterLengthBack",
      "pivnickShoulderSlopeBack",
      "pivnickShouldersWidthBack",
      "pivnickShoulderWidthBack",
      "pivnickFullSideLengthBack",
      "pivnickCenterSideLengthBack",
    ]) {
      delete frontOnly[key];
    }
    const withoutBack = sloperMeasures(frontOnly);
    expect(withBack.back.fullLength).toBe(18.75 * IN);
    expect(withoutBack.back.fullLength).toBe(19.25 * IN);
    expect(withoutBack.back.fullLength).toBe(measurements.pivnickFullLength);
  });

  it("допуск швов — миллиметр, как в промте", () => {
    expect(SLOPER_SEAM_TOLERANCE_MM).toBe(1);
  });

  it("объявляет шаги работы с основой — инструкция в PDF не должна быть пустой", () => {
    const steps = RECIPES["bodice-sloper"].steps;
    expect(steps).toBeDefined();
    expect(steps?.length ?? 0).toBeGreaterThan(0);
    // Порядок шагов идёт подряд: инструкция печатается по нему.
    const orders = (steps ?? []).map((step) => step.order);
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
    expect(new Set(orders).size).toBe(orders.length);
  });

  it("лежит пересказом шагов рядом с рецептом", () => {
    // Файл `.md` рядом с рецептом — пересказ для поиска по книгам и для
    // будущей PDF-инструкции (карточка G1).
    const readme = readFileSync(new URL("./bodice-sloper.md", import.meta.url), "utf8");
    expect(readme).toContain("Pivnick");
    expect(readme).toContain("печатные стр.");
  });
});
