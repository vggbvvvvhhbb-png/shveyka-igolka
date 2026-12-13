import { describe, expect, it } from "vitest";
import {
  detectGarmentKey,
  measurementFlags,
  measurementFormFor,
  TROUSERS_GARMENT_KEY,
} from "./measurement-form";

describe("форма мерок по изделию", () => {
  it("по замыслу спрашивает общую четвёрку мерок", () => {
    const form = measurementFormFor(null);
    expect(form.fields.map((field) => field.key)).toEqual([
      "waist",
      "hip",
      "bust",
      "waistToKnee",
      "backLength",
      "armGirth",
      "underarmLength",
      "neckGirth",
    ]);
  });

  it("для брюк спрашивает мерки брюк и не спрашивает обхват груди", () => {
    const form = measurementFormFor(TROUSERS_GARMENT_KEY);
    const keys = form.fields.map((field) => field.key);
    expect(keys).toContain("trouserFrontLength");
    expect(keys).toContain("trouserCrotchDepth");
    expect(keys).toContain("trouserBottomWidth");
    expect(keys).not.toContain("bust");
    expect(form.unused).toContain("bust");
  });

  it("у обязательных мерок брюк есть подсказка «как мерить»", () => {
    const form = measurementFormFor(TROUSERS_GARMENT_KEY);
    const crotch = form.fields.find((field) => field.key === "trouserCrotchDepth");
    expect(crotch?.hint).toBeTruthy();
    expect(crotch?.required).toBe(true);
  });

  it("изделие узнаётся по слову в замысле", () => {
    expect(detectGarmentKey("Брюки классические мужские, костюмная ткань")).toBe(
      TROUSERS_GARMENT_KEY
    );
    expect(detectGarmentKey("юбка чуть ниже колена")).toBeNull();
  });
});

describe("мягкие флаги", () => {
  it("почти одинаковые талия и бёдра — флаг, а не отказ", () => {
    const flags = measurementFlags({ waist: 1000, hip: 1010 }, TROUSERS_GARMENT_KEY);
    expect(flags.some((flag) => flag.includes("почти равна"))).toBe(true);
  });

  it("короткая длина до колена — флаг", () => {
    const flags = measurementFlags({ waistToKnee: 400 }, null);
    expect(flags.some((flag) => flag.includes("Проверьте длину"))).toBe(true);
  });

  it("обхват груди в брючном наборе — флаг «можно убрать»", () => {
    const flags = measurementFlags({ bust: 980 }, TROUSERS_GARMENT_KEY);
    expect(flags.some((flag) => flag.includes("можно убрать"))).toBe(true);
  });

  it("на обычных мерках флагов нет", () => {
    expect(measurementFlags({ waist: 700, hip: 980 }, null)).toEqual([]);
  });
});
