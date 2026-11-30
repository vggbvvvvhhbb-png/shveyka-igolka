import { describe, expect, it } from "vitest";
import type { DesignSpec } from "@shveyka/core/pattern/contracts";
import { gradeScaleById } from "@shveyka/core/pattern/grading";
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
});
