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

  it("книжная шкала Pivnick взята из таблицы дамских размеров", () => {
    const book = gradeScaleById("pivnick-1949-ladies");
    if (!book) throw new Error("Книжная шкала Pivnick не загрузилась");
    // Таблица «Ladies' Sizes» (стр. 304): плоская ширина растёт ровно на дюйм
    // на размер в обоих столбцах (17¾→23¾ и 20→26), значит обхват груди —
    // на два дюйма. Это и есть требование промта «шаг по груди 2″».
    expect(book.baseSize).toBe(40);
    expect(book.sizes.map((size) => size.size)).toEqual([34, 36, 38, 40, 42, 44, 46]);
    expect(book.base.bust).toBe(1016);
    expect(book.rules.find((rule) => rule.target === "bust")?.perSizeMm).toBe(50.8);
    // Бёдра: в таблице оба столбца совпадают (20¾→26), обхват на 1¾ дюйма.
    expect(book.rules.find((rule) => rule.target === "hip")?.perSizeMm).toBe(44.45);
    // Длину шкала не трогает: переводить «Full Length» в длину спины нельзя.
    expect(book.rules.some((rule) => rule.target === "backLength")).toBe(false);
  });

  it("шаг по талии в книжной шкале не выдуман: столбцы таблицы расходятся", () => {
    const book = gradeScaleById("pivnick-1949-ladies");
    if (!book) throw new Error("Книжная шкала Pivnick не загрузилась");
    // В строке «Waist» таблицы шаг в столбце B — 17/24 дюйма на размер, в F —
    // 2/3 дюйма. Пока расхождение не снято сканом, талия не градуется:
    // правило §8.1 промта запрещает брать дроби, которые не сверены.
    expect(book.rules.some((rule) => rule.target === "waist")).toBe(false);
    const graded = applyScaleToMeasurements(book, 40, 42, { bust: 1016, waist: 760, hip: 960 });
    expect(graded.bust).toBeCloseTo(1016 + 2 * 50.8, 6);
    expect(graded.hip).toBeCloseTo(960 + 2 * 44.45, 6);
    // Талия остаётся как была: градация не трогает то, о чём не знает.
    expect(graded.waist).toBe(760);
  });

  it("обхват талии и бёдер в книжной шкале не выдуманы", () => {
    const book = gradeScaleById("pivnick-1949-ladies");
    if (!book) throw new Error("Книжная шкала Pivnick не загрузилась");
    // Таблица даёт плоскую ширину: без допущения о свободе обхват тела
    // из неё не получить. Шаг по бёдрам проверен, а база — нет.
    expect(book.base.waist).toBeUndefined();
    expect(book.base.hip).toBeUndefined();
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
