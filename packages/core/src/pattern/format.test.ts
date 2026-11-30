import { describe, expect, it } from "vitest";
import {
  DEFAULT_PATTERN_FORMAT,
  PATTERN_FORMAT_LABELS,
  PATTERN_FORMATS,
  isPatternFormat,
  parsePatternFormat,
} from "./format";

describe("формат печати", () => {
  it("знает все форматы печати", () => {
    expect(PATTERN_FORMATS).toEqual(["a4-butt", "a4-bleed", "a0", "projector"]);
  });

  it("у каждого формата есть подпись для интерфейса", () => {
    for (const format of PATTERN_FORMATS) {
      expect(PATTERN_FORMAT_LABELS[format]).toBeTruthy();
    }
  });

  it("разбирает известный формат", () => {
    expect(parsePatternFormat("a0")).toBe("a0");
    expect(parsePatternFormat("projector")).toBe("projector");
    expect(parsePatternFormat("a4-butt")).toBe("a4-butt");
    expect(parsePatternFormat("a4-bleed")).toBe("a4-bleed");
  });

  it("по умолчанию печатает листами встык", () => {
    // Листы встык — основной путь: нахлёста нет, шов понятнее крестиков.
    expect(DEFAULT_PATTERN_FORMAT).toBe("a4-butt");
  });

  it("старый режим с нахлёстом уходит на листы встык", () => {
    // Режима с нахлёстом и крестиками больше нет. Старые клиенты, которые
    // просят его по имени, получают то же, что и все: листы встык.
    expect(parsePatternFormat("a4-tiles")).toBe(DEFAULT_PATTERN_FORMAT);
  });

  it("неизвестное значение даёт формат по умолчанию", () => {
    // Значение приходит из сети: мусор не должен ломать выгрузку.
    expect(parsePatternFormat(undefined)).toBe(DEFAULT_PATTERN_FORMAT);
    expect(parsePatternFormat(null)).toBe(DEFAULT_PATTERN_FORMAT);
    expect(parsePatternFormat("dxf")).toBe(DEFAULT_PATTERN_FORMAT);
    expect(parsePatternFormat(42)).toBe(DEFAULT_PATTERN_FORMAT);
    expect(parsePatternFormat({ format: "a0" })).toBe(DEFAULT_PATTERN_FORMAT);
  });

  it("проверка формата отличает мусор от значения", () => {
    expect(isPatternFormat("projector")).toBe(true);
    expect(isPatternFormat("dxf")).toBe(false);
    expect(isPatternFormat(undefined)).toBe(false);
  });
});
