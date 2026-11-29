import { describe, expect, it } from "vitest";
import {
  DEFAULT_PATTERN_FORMAT,
  PATTERN_FORMAT_LABELS,
  PATTERN_FORMATS,
  isPatternFormat,
  parsePatternFormat,
} from "./format";

describe("формат печати", () => {
  it("знает все четыре формата", () => {
    expect(PATTERN_FORMATS).toEqual(["a4-puzzle", "a4-tiles", "a0", "projector"]);
  });

  it("у каждого формата есть подпись для интерфейса", () => {
    for (const format of PATTERN_FORMATS) {
      expect(PATTERN_FORMAT_LABELS[format]).toBeTruthy();
    }
  });

  it("разбирает известный формат", () => {
    expect(parsePatternFormat("a0")).toBe("a0");
    expect(parsePatternFormat("projector")).toBe("projector");
    expect(parsePatternFormat("a4-tiles")).toBe("a4-tiles");
    expect(parsePatternFormat("a4-puzzle")).toBe("a4-puzzle");
  });

  it("по умолчанию печатает пазловыми листами", () => {
    // Листы встык — основной путь: нахлёста нет, шов понятнее крестиков.
    expect(DEFAULT_PATTERN_FORMAT).toBe("a4-puzzle");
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
