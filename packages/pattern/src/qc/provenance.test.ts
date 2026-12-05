import { describe, expect, it } from "vitest";
import type { QcReport } from "@shveyka/core/pattern/contracts";
import { ownBaseProvenance } from "@shveyka/core/pattern/provenance";
import { checkProvenance, withProvenanceGate } from "./provenance";

/**
 * Гейт provenance (гейт 26).
 *
 * Проверяется ровно то, ради чего гейт существует: выкройка без provenance
 * выгрузку не проходит, а полный provenance проходит.
 */

/** Отчёт без замечаний. */
const CLEAN: QcReport = { issues: [], passed: true };

describe("гейт provenance", () => {
  it("без provenance выгрузка заблокирована", () => {
    const issues = checkProvenance(undefined);
    expect(issues).toHaveLength(1);
    expect(issues[0].level).toBe("error");
    expect(issues[0].code).toBe("PROVENANCE_MISSING");
  });

  it("неполный provenance — тоже отсутствие provenance", () => {
    const issues = checkProvenance({ supplierId: "freesewing" } as never);
    expect(issues).toHaveLength(1);
    expect(issues[0].code).toBe("PROVENANCE_MISSING");
  });

  it("полный provenance замечаний не даёт", () => {
    const provenance = ownBaseProvenance({
      programId: "circle-skirt",
      measurements: { waist: 700 },
    });
    expect(checkProvenance(provenance)).toEqual([]);
  });

  it("отчёт с гейтом помечает выгрузку как заблокированную", () => {
    const gated = withProvenanceGate(CLEAN, undefined);
    expect(gated.passed).toBe(false);
    expect(gated.issues.some((issue) => issue.code === "PROVENANCE_MISSING")).toBe(true);
  });

  it("исходный отчёт не меняется: гейт добавляет, а не переписывает", () => {
    const gated = withProvenanceGate(CLEAN, undefined);
    expect(CLEAN.issues).toHaveLength(0);
    expect(gated.issues).toHaveLength(1);
  });

  it("с полным provenance отчёт остаётся проходимым", () => {
    const provenance = ownBaseProvenance({
      programId: "circle-skirt",
      measurements: { waist: 700 },
    });
    const gated = withProvenanceGate(CLEAN, provenance);
    expect(gated.passed).toBe(true);
    expect(gated.issues).toHaveLength(0);
  });
});
