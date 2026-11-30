import { describe, expect, it } from "vitest";
import {
  applyScaleToMeasurements,
  gradeScaleById,
  gradeScales,
  nearestScaleSize,
  parseGradeScales,
  sizeFromMeasurement,
} from "./grading";

/**
 * Проверки шкал градации.
 *
 * Главное, что здесь проверяется: градация не выдумывает данные. Шкала
 * загружается и проверяется, неизвестная мерка в правиле — ошибка, а размер
 * по мерке считается обратной задачей, а не округлением.
 */

const scale = gradeScaleById("modern");

describe("шкалы градации", () => {
  it("книга шкал читается и содержит готовую шкалу", () => {
    const book = gradeScales();
    expect(book.scales.length).toBeGreaterThan(0);
    expect(scale).not.toBeNull();
    expect(scale?.sizes.length).toBeGreaterThan(1);
  });

  it("в книге помечены книжные шкалы, которые ждут сканов", () => {
    const book = gradeScales();
    const ids = book.pending.map((item) => item.id);
    expect(ids).toContain("zeisler-1917");
    expect(ids).toContain("pivnick-1949");
  });

  it("битая шкала даёт понятную ошибку, а не молчание", () => {
    expect(() => parseGradeScales({ scales: [{ id: "пусто" }], pending: [] })).toThrow(
      /Шкалы градации читаются с ошибкой/
    );
  });

  it("правило на неизвестную мерку отвергается", () => {
    const broken = {
      scales: [
        {
          id: "битая",
          label: "Битая",
          baseSize: 44,
          base: { waist: 760 },
          sizes: [
            { size: 44, label: "44" },
            { size: 46, label: "46" },
          ],
          rules: [{ target: "пояс-в-обхвате", perSizeMm: 40 }],
          source: { book: "нет", note: "нет" },
        },
      ],
      pending: [],
    };
    expect(() => parseGradeScales(broken)).toThrow(/неизвестную мерку/);
  });

  it("переход на размер меняет мерку по правилу", () => {
    if (!scale) throw new Error("Шкала не загрузилась");
    const measurements = { waist: 760, hip: 960 };
    const graded = applyScaleToMeasurements(scale, 44, 46, measurements);
    // Два номера размера больше базового: 20 мм на номер.
    expect(graded.waist).toBe(800);
    expect(graded.hip).toBe(1000);
    // Исходный набор не меняется: пересчёт возвращает новый.
    expect(measurements.waist).toBe(760);
  });

  it("переход в меньший размер уменьшает мерку", () => {
    if (!scale) throw new Error("Шкала не загрузилась");
    const graded = applyScaleToMeasurements(scale, 44, 42, { waist: 760 });
    expect(graded.waist).toBe(720);
  });

  it("размер по мерке считается обратной задачей", () => {
    if (!scale) throw new Error("Шкала не загрузилась");
    expect(sizeFromMeasurement(scale, { waist: 760 }, "waist")).toBe(44);
    expect(sizeFromMeasurement(scale, { waist: 800 }, "waist")).toBe(46);
    // Мерка между размерами даёт дробный размер, а не округлённый.
    expect(sizeFromMeasurement(scale, { waist: 780 }, "waist")).toBe(45);
    // Без мерки размера нет.
    expect(sizeFromMeasurement(scale, {}, "waist")).toBeNull();
  });

  it("ближайший размер округляется только когда это нужно", () => {
    if (!scale) throw new Error("Шкала не загрузилась");
    expect(nearestScaleSize(scale, 45)?.size).toBe(44);
    expect(nearestScaleSize(scale, 45.4)?.size).toBe(46);
  });
});
