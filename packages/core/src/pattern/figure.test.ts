import { describe, expect, it } from "vitest";
import {
  BACK_LENGTH_HEIGHT_RATIO,
  BACK_LENGTH_ROUNDING_MM,
  deriveFigureValues,
  figureIssues,
  figureMeasurements,
  figureProfile,
  fullToHalfCircumference,
  HALF_CIRCUMFERENCE_FACTOR,
  halfToFullCircumference,
  SAMPLE_FIGURE,
  SAMPLE_FIGURE_HALF,
  toFullCircumference,
  UPPER_HIP_DEPTH_MM,
} from "./figure";

describe("калькулятор фигуры", () => {
  it("переводит полный обхват в полуобхват и обратно", () => {
    expect(fullToHalfCircumference(760)).toBe(380);
    expect(halfToFullCircumference(380)).toBe(760);
    expect(HALF_CIRCUMFERENCE_FACTOR).toBe(0.5);
  });

  it("переводит обхват без округления", () => {
    expect(fullToHalfCircumference(101)).toBe(50.5);
    expect(halfToFullCircumference(50.5)).toBe(101);
  });

  it("приводит обхват к полному по указанию вида", () => {
    expect(toFullCircumference(760, "full")).toBe(760);
    expect(toFullCircumference(380, "half")).toBe(760);
  });

  it("переводит мерки из сантиметров в миллиметры и полные обхваты", () => {
    const values = figureProfile(SAMPLE_FIGURE);
    expect(values.waistFull).toBe(760);
    expect(values.hipFull).toBe(1020);
    expect(values.bustFull).toBe(880);
    expect(values.height).toBe(1550);
    expect(values.weight).toBe(65);
  });

  it("переводит мерки из миллиметров", () => {
    const values = figureProfile({
      height: 1550,
      bust: 880,
      waist: 760,
      hip: 1020,
      circumference: "full",
      units: "mm",
    });
    expect(values.waistFull).toBe(760);
    expect(values.hipFull).toBe(1020);
    expect(values.bustFull).toBe(880);
    expect(values.height).toBe(1550);
  });

  it("переводит мерки из дюймов", () => {
    const values = figureProfile({ ...SAMPLE_FIGURE, units: "inch" });
    expect(values.waistFull).toBeCloseTo(76 * 25.4, 6);
    expect(values.height).toBeCloseTo(155 * 25.4, 6);
  });

  it("даёт одинаковый профиль по полному и полуобхватному записям", () => {
    expect(figureProfile(SAMPLE_FIGURE_HALF)).toEqual(figureProfile(SAMPLE_FIGURE));
  });

  it("не выдумывает мерки, которых не дали", () => {
    const values = figureProfile({ circumference: "full", units: "cm" });
    expect(values).toEqual({});
  });

  it("выводит производные мерки: глубину бедра и длину спины", () => {
    const derived = deriveFigureValues(figureProfile(SAMPLE_FIGURE));
    expect(derived.hipDepth).toBe(200);
    expect(derived.backLengthToWaist).toBe(465);
    expect(derived.upperHipDepth).toBe(UPPER_HIP_DEPTH_MM);
  });

  it("держит табличную глубину бедра, когда бёдра не шире талии", () => {
    const derived = deriveFigureValues({ waistFull: 760, hipFull: 980, height: 1550 });
    expect(derived.hipDepth).toBe(180);
  });

  it("округляет длину спины по 5 мм и считает её от роста", () => {
    const derived = deriveFigureValues({ height: 1600 });
    expect(derived.backLengthToWaist).toBe(
      Math.round((1600 * BACK_LENGTH_HEIGHT_RATIO) / BACK_LENGTH_ROUNDING_MM) *
        BACK_LENGTH_ROUNDING_MM
    );
    expect(derived.backLengthToWaist % BACK_LENGTH_ROUNDING_MM).toBe(0);
  });

  it("не перезаписывает измеренные мерки", () => {
    const derived = deriveFigureValues({
      waistFull: 760,
      hipFull: 1020,
      height: 1550,
      hipDepth: 220,
      backLengthToWaist: 430,
      upperHipDepth: 95,
    });
    expect(derived.hipDepth).toBeUndefined();
    expect(derived.backLengthToWaist).toBeUndefined();
    expect(derived.upperHipDepth).toBeUndefined();
  });

  it("не даёт замечаний на правдоподобные мерки", () => {
    expect(figureIssues({ waistFull: 700, height: 1550 })).toEqual([]);
  });

  it("даёт замечание на заведомо невозможные значения", () => {
    const issues = figureIssues({ bustFull: 600, waistFull: 800 });
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.some((issue) => issue.level === "error" && issue.key === "waistFull")).toBe(true);
  });

  it("даёт замечание на мерку вне обычных пределов", () => {
    const issues = figureIssues({ hipFull: 1800 });
    expect(issues.some((issue) => issue.level === "warn" && issue.key === "hipFull")).toBe(true);
  });

  it("отдаёт мерки для рецептов", () => {
    expect(figureMeasurements(figureProfile(SAMPLE_FIGURE))).toEqual({
      height: 1550,
      bust: 880,
      waist: 760,
      hip: 1020,
    });
  });
});
