import { describe, expect, it, beforeAll } from "vitest";
import { REFERENCE_BODY } from "./fixtures/reference-body";
import { buildSupplierPattern } from "./build";
import { validateSeamTable, filterValidTables } from "./seam-validator";
import { seamTableFor } from "./seam-table";
import type { DesignSpec, PatternPiece } from "@shveyka/core/pattern/contracts";

/**
 * Тесты валидатора seam-таблиц.
 *
 * Проверяет:
 * 1. Валидные таблицы (Brian, Sven, Cornelius) проходят.
 * 2. Sarah/Opal — невалидны (ребра не найдены в контуре).
 * 3. filterValidTables корректно разделяет валидные/невалидные.
 */

function spec(templateId: string): DesignSpec {
  return {
    garment: "custom",
    customLabel: "Test",
    silhouette: "straight",
    waistFinish: "none",
    dartPlacement: "none",
    sleeve: "set-in-1",
    collar: "none",
    closure: "none",
    lengthMm: 600,
    easeProfile: "classic",
    supplier: { supplierId: "freesewing", templateId },
  };
}

describe("seam-validator", () => {
  let sarahPieces: PatternPiece[];
  let opalPieces: PatternPiece[];
  let brianPieces: PatternPiece[];

  beforeAll(async () => {
    // Sarah
    const sarahPattern = await buildSupplierPattern({
      spec: {
        garment: "custom",
        customLabel: "Sarah",
        silhouette: "straight",
        waistFinish: "none",
        dartPlacement: "none",
        sleeve: "none",
        collar: "none",
        closure: "none",
        lengthMm: 600,
        easeProfile: "classic",
        seamAllowanceMm: 10,
        supplier: { supplierId: "freesewing", templateId: "sarah" },
      },
      measurements: REFERENCE_BODY,
      id: "sarah",
    });
    sarahPieces = sarahPattern.pieces;

    // Opal
    const opalPattern = await buildSupplierPattern({
      spec: {
        garment: "custom",
        customLabel: "Opal",
        silhouette: "straight",
        waistFinish: "none",
        dartPlacement: "none",
        sleeve: "none",
        collar: "none",
        closure: "none",
        lengthMm: 600,
        easeProfile: "classic",
        seamAllowanceMm: 10,
        supplier: { supplierId: "freesewing", templateId: "opal" },
      },
      measurements: REFERENCE_BODY,
      id: "opal",
    });
    opalPieces = opalPattern.pieces;

    // Brian (валидный)
    const brianPattern = await buildSupplierPattern({
      spec: spec("brian"),
      measurements: REFERENCE_BODY,
      id: "brian",
    });
    brianPieces = brianPattern.pieces;
  });

  it("Sarah: таблица невалидна — ребра не найдены в контуре", () => {
    const table = seamTableFor("sarah");
    expect(table).toBeDefined();

    const result = validateSeamTable(seamTableFor("sarah")!, sarahPieces);
    expect(result.valid).toBe(false);
    expect(result.issues.some((i) => i.code === "EDGE_NOT_FOUND")).toBe(true);
    expect(result.coverage).toBeLessThan(1);
  });

  it("Opal: таблица невалидна — ребра не найдены в контуре", () => {
    const table = seamTableFor("opal");
    expect(table).toBeDefined();

    const result = validateSeamTable(seamTableFor("opal")!, opalPieces);
    expect(result.valid).toBe(false);
    expect(result.issues.some((i) => i.code === "EDGE_NOT_FOUND")).toBe(true);
    expect(result.coverage).toBeLessThan(1);
  });

  it("Brian: таблица валидна — все ребра найдены", () => {
    const table = seamTableFor("brian");
    expect(table).toBeDefined();

    console.log(
      "Brian piece IDs:",
      brianPieces.map((p: PatternPiece) => p.id)
    );
    console.log("Seam table edges:", Object.keys(seamTableFor("brian")!.edges));

    const result = validateSeamTable(seamTableFor("brian")!, brianPieces);
    console.log("Brian validation result:", JSON.stringify(result, null, 2));
    expect(result.valid).toBe(true);
    expect(result.coverage).toBeGreaterThan(0.8);
  });

  it("filterValidTables: разделяет валидные и невалидные", () => {
    const tables = {
      brian: seamTableFor("brian")!,
      sarah: seamTableFor("sarah")!,
      opal: seamTableFor("opal")!,
    };

    const allPieces = [...brianPieces, ...sarahPieces, ...opalPieces];
    const { valid, invalid } = filterValidTables(allPieces, tables);

    expect(Object.keys(valid)).toContain("brian");
    expect(Object.keys(invalid)).toContain("sarah");
    expect(Object.keys(invalid)).toContain("opal");
    expect(valid.brian).toBeDefined();
    expect(invalid.sarah).toBeDefined();
    expect(invalid.opal).toBeDefined();
  });
});
