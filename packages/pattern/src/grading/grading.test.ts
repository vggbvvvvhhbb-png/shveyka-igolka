import { describe, expect, it } from "vitest";
import type { DesignSpec } from "@shveyka/core/pattern/contracts";
import { applyScaleToMeasurements, gradeScaleById } from "@shveyka/core/pattern/grading";
import { buildPatternSet } from "../build";
import { gradePattern, sizesByMeasurement } from "./grading";

/**
 * Проверки градации выкройки.
 *
 * Главное, что здесь проверяется: градация пересобирает выкройку, а не
 * растягивает готовый чертёж. Припуски и надсечки после градации остаются
 * прежними, а линия талии становится длиннее ровно на ширину размера.
 */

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

/** Мерки размера 44. */
const measurements = { waist: 760, hip: 960 };

/** Длина дуги талии детали, миллиметры. */
function waistArcMm(piece: { outline: { kind: string; r?: number; name?: string }[] }): number {
  const arc = piece.outline.find((item) => item.name === "waist");
  if (!arc || arc.kind !== "arc" || typeof arc.r !== "number") {
    throw new Error("У детали нет дуги талии.");
  }
  // Четверть окружности: дуга детали — 1/4 обхвата талии.
  return (arc.r * Math.PI) / 2;
}

describe("градация выкройки", () => {
  it("строит выкройку другого размера по шкале", () => {
    const scale = gradeScaleById("modern");
    if (!scale) throw new Error("Шкала не загрузилась");

    const base = buildPatternSet({ spec, measurements });
    const graded = gradePattern({ spec, measurements, scale, targetSize: 46 });

    // Деталь стала шире: талия выросла на два номера размера по 20 мм.
    const baseWaist = waistArcMm(base.pieces[0]);
    const gradedWaist = waistArcMm(graded.pieces[0]);
    expect(gradedWaist).toBeGreaterThan(baseWaist);
    expect(gradedWaist - baseWaist).toBeCloseTo(10, 0);
  });

  it("припуски и надсечки после градации прежние", () => {
    const scale = gradeScaleById("modern");
    if (!scale) throw new Error("Шкала не загрузилась");

    const base = buildPatternSet({ spec, measurements });
    const graded = gradePattern({ spec, measurements, scale, targetSize: 46 });

    expect(graded.pieces[0].seamAllowance.mm).toBe(base.pieces[0].seamAllowance.mm);
    expect(graded.pieces[0].notches.length).toBe(base.pieces[0].notches.length);
    // Длина изделия — решение человека, а не следствие размера.
    expect(graded.pieces[0].outline).toHaveLength(base.pieces[0].outline.length);
  });

  it("размер человека считается по каждой мерке отдельно", () => {
    const scale = gradeScaleById("modern");
    if (!scale) throw new Error("Шкала не загрузилась");

    const sizes = sizesByMeasurement(scale, { waist: 800, hip: 960 });
    expect(sizes.waist).toBe(46);
    expect(sizes.hip).toBe(44);
  });

  it("книжная шкала Pivnick градует грудь на два дюйма, а талию не трогает", () => {
    const scale = gradeScaleById("pivnick-1949-ladies");
    if (!scale) throw new Error("Книжная шкала Pivnick не загрузилась");

    const graded = applyScaleToMeasurements(scale, scale.baseSize, scale.baseSize + 2, {
      bust: 1016,
      waist: 760,
      hip: 960,
    });

    // Шаг по груди — два дюйма на размер (Pivnick 1949, приложение, стр. 304).
    expect(graded.bust).toBeCloseTo(1016 + 2 * 50.8, 6);
    // Шаг по бёдрам — 1¾ дюйма на размер.
    expect(graded.hip).toBeCloseTo(960 + 2 * 44.45, 6);
    // Талия: столбцы таблицы расходятся, поэтому шкала её не меняет.
    expect(graded.waist).toBe(760);
  });
});
