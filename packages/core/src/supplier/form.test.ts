import { describe, expect, it } from "vitest";
import {
  buildSupplierMeasurementForm,
  missingSupplierMeasurements,
  type SupplierFormLabel,
} from "./form";

/**
 * Контракт формы мерок поставщика.
 *
 * Форма — это вопросы к человеку. Поэтому проверяется не «схема валидна», а
 * то, что вопросы осмысленны: у каждой мерки есть подпись, порядок удобен для
 * снятия мерок, а производные мерки не спрашиваются вовсе.
 */

/** Словарь из двух мерок для проверок. */
const LABELS: Record<string, SupplierFormLabel> = {
  chest: { label: "Обхват груди", hint: "По самым выступающим точкам", direction: "circumference" },
  shoulderSlope: { label: "Наклон плеча", unit: "degree", direction: "angle" },
  waist: { label: "Обхват талии" },
  seatFront: { label: "Перед сиденья", unit: "mm", direction: "arc" },
};

function form(overrides: Partial<Parameters<typeof buildSupplierMeasurementForm>[0]> = {}) {
  return buildSupplierMeasurementForm({
    supplierId: "freesewing",
    templateId: "jaeger",
    templateLabel: "Жакет (Jaeger)",
    garmentLabel: "Жакет (Jaeger)",
    garmentClass: "jacket",
    required: ["chest", "waist"],
    optional: ["shoulderSlope"],
    derived: ["seatFront"],
    labels: LABELS,
    attribution: "Основа: тест, MIT, мерки ваши",
    ...overrides,
  });
}

describe("форма мерок поставщика", () => {
  it("спрашивает обязательные мерки первыми, необязательные — после них", () => {
    const built = form();
    expect(built.fields.map((field) => field.key)).toEqual(["chest", "waist", "shoulderSlope"]);
    expect(built.fields[0].required).toBe(true);
    expect(built.fields[2].required).toBe(false);
  });

  it("производные мерки не спрашивает: их выводит поставщик (FS-6)", () => {
    const built = form();
    expect(built.fields.some((field) => field.key === "seatFront")).toBe(false);
    expect(built.derived).toContain("seatFront");
  });

  it("берет единицу и смысл мерки из словаря поставщика", () => {
    const built = form();
    const slope = built.fields.find((field) => field.key === "shoulderSlope");
    expect(slope?.unit).toBe("degree");
    expect(slope?.direction).toBe("angle");
    const chest = built.fields.find((field) => field.key === "chest");
    expect(chest?.direction).toBe("circumference");
  });

  it("по умолчанию мерка — миллиметры и длина", () => {
    const built = form();
    const waist = built.fields.find((field) => field.key === "waist");
    expect(waist?.unit).toBe("mm");
    expect(waist?.direction).toBe("length");
  });

  it("мерку без подписи не спрашивает: вопрос без подписи непостижим", () => {
    expect(() => form({ required: ["chest", "unknown"] })).toThrow(/подписи/);
  });

  it("источник списка мерок — измеренная матрица", () => {
    expect(form().source).toBe("capability-matrix");
  });

  it("находит недостающие обязательные мерки", () => {
    const built = form();
    expect(missingSupplierMeasurements(built, { chest: 900 })).toEqual(["waist"]);
    expect(missingSupplierMeasurements(built, { chest: 900, waist: 780 })).toEqual([]);
    expect(missingSupplierMeasurements(built, { chest: Number.NaN, waist: 780 })).toEqual([
      "chest",
    ]);
  });

  it("необязательные мерки не считаются недостающими", () => {
    const built = form();
    expect(missingSupplierMeasurements(built, { chest: 900, waist: 780 })).toEqual([]);
  });
});
