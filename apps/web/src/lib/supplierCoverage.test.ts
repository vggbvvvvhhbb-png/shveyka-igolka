// @vitest-environment node

import { readRegistry } from "@shveyka/core/registry/registry";
import { describe, expect, it } from "vitest";
import { supplierCoverage, supplierCoverages } from "./supplierCoverage";

/**
 * Покрытие графом швов по формам поставщика.
 *
 * Проверяется главное: числа приходят из реестра, а нулевое покрытие
 * означает «проверить нечем», а не «проверено».
 */

describe("покрытие графом швов", () => {
  it("берёт числа из реестра, а не из кода", () => {
    const registry = readRegistry<{
      garments: Record<string, { coverage: number; pieces: number; attached: number }>;
    }>("graph-coverage.json");
    const coverages = supplierCoverages();
    expect(Object.keys(coverages).length).toBe(Object.keys(registry.garments).length);

    for (const [key, entry] of Object.entries(registry.garments)) {
      const templateId = key.includes(":") ? key.split(":")[1] : key;
      const coverage = supplierCoverage(templateId);
      expect(coverage, `нет записи для ${templateId}`).not.toBeNull();
      expect(coverage?.coverage).toBe(entry.coverage);
      expect(coverage?.pieces).toBe(entry.pieces);
      expect(coverage?.attached).toBe(entry.attached);
    }
  });

  it("нулевое покрытие — это «проверить нечем», а не «проверено»", () => {
    const coverages = supplierCoverages();
    const empty = Object.values(coverages).filter((item) => item.coverage === 0);
    expect(empty.length).toBeGreaterThan(0);
    for (const item of empty) {
      expect(item.verdict).toBe("unverified");
      expect(item.attached).toBe(0);
    }
  });

  it("полное покрытие — единственный случай, когда проверку зовут проверкой", () => {
    const coverages = supplierCoverages();
    const full = Object.values(coverages).filter((item) => item.coverage >= 1);
    expect(full.length).toBeGreaterThan(0);
    for (const item of full) {
      expect(item.verdict).toBe("verified");
      expect(item.attached).toBe(item.pieces);
    }
  });

  it("частичное покрытие остаётся частичным", () => {
    const coverages = supplierCoverages();
    const partial = Object.values(coverages).filter(
      (item) => item.coverage > 0 && item.coverage < 1
    );
    for (const item of partial) {
      expect(item.verdict).toBe("partial");
    }
  });

  it("неизвестной формы реестр не выдумывает", () => {
    expect(supplierCoverage("такой-формы-нет")).toBeNull();
  });
});
