import { describe, expect, it } from "vitest";
import {
  buildSlmDocument,
  mapMeasurements,
  openSloperKeyFor,
  serializeSlm,
  UnknownMeasurementError,
} from "./measurements";

/**
 * Тест передачи мерок в OpenSloper.
 *
 * Проверяем главное: движок получает наши мерки под своими именами, а мерки без
 * точного соответствия не переносятся молча.
 */

describe("мерки для OpenSloper", () => {
  it("переводит наши ключи в их каталожные", () => {
    expect(openSloperKeyFor("waist")).toBe("waist_circumference");
    expect(openSloperKeyFor("hip")).toBe("hip_circumference");
    expect(openSloperKeyFor("bust")).toBe("bust_circumference");
    expect(openSloperKeyFor("waistToKnee")).toBe("waist_to_knee");
  });

  it("не знает чужих мерок и говорит об этом прямо", () => {
    expect(() => openSloperKeyFor("высота")).toThrow(UnknownMeasurementError);
    expect(() => openSloperKeyFor("высота")).toThrow(/высота/);
  });

  it("переносит только совпадающие по смыслу мерки", () => {
    const mapped = mapMeasurements({
      waist: 700,
      hip: 980,
      bust: 900,
      height: 1650,
      backWidth: 300,
      armGirth: 320,
    });

    const keys = mapped.measurements.map((item) => item.key);
    expect(keys).toContain("waist_circumference");
    expect(keys).toContain("waist");
    expect(keys).toContain("hip_circumference");
    expect(keys).toContain("bust_circumference");
    expect(keys).toContain("height");

    // Ширина спины и обхват руки не переносятся: у них нет ровного
    // соответствия, и подставлять «похожее» — значит врать движку.
    expect(keys).not.toContain("across_back");
    expect(keys).not.toContain("upper_arm_circumference");

    const skipped = mapped.skipped.map((item) => item.key);
    expect(skipped).toContain("backWidth");
    expect(skipped).toContain("armGirth");
  });

  it("пропускает мерки, которых нет", () => {
    const mapped = mapMeasurements({ waist: 700 });
    expect(mapped.measurements.map((item) => item.key)).toEqual(["waist_circumference", "waist"]);
    expect(mapped.skipped).toEqual([]);
  });

  it("позволяет переопределить имена мерок", () => {
    const mapped = mapMeasurements({ waist: 700 }, { waist: ["waist"] });
    expect(mapped.measurements).toEqual([{ key: "waist", value: 700 }]);
  });

  it("пишет файл .slm в формате OpenSloper", () => {
    const document = buildSlmDocument({
      name: "Проверка",
      measurements: [{ key: "waist_circumference", value: 700 }],
    });

    expect(document.format).toBe("measurements");
    expect(document.version).toBe(1);
    expect(document.units).toBe("mm");
    expect(document.name).toBe("Проверка");

    const text = serializeSlm(document);
    expect(text.endsWith("\n")).toBe(true);
    const parsed = JSON.parse(text) as {
      format: string;
      version: number;
      units: string;
      measurements: { key: string; value: number }[];
    };
    expect(parsed.format).toBe("measurements");
    expect(parsed.units).toBe("mm");
    expect(parsed.measurements).toEqual([{ key: "waist_circumference", value: 700 }]);
  });

  it("не собирает файл без мерок", () => {
    expect(() => buildSlmDocument({ name: "Проверка", measurements: [] })).toThrow();
  });
});
