import { describe, expect, it } from "vitest";
import type { DesignSpec } from "@shveyka/core/pattern/contracts";

import { buildSupplierPattern } from "./build";
import { REFERENCE_BODY } from "./fixtures/reference-body";
import registry from "../../../../registry/supplier-issuability.json";

/**
 * Формы поставщика, которые нельзя выдавать.
 *
 * Пометка живёт в реестре (`registry/supplier-issuability.json`). Здесь она
 * проверяется с двух сторон:
 *
 * 1. Помеченное изделие получает заявление с причиной — человек читает в
 *    отчёте, почему изделие не выдаётся, а не технический код без смысла.
 * 2. **Сторож.** Пока изделие блокируется своей ошибкой, пометка нужна. Если
 *    изделие стало собираться чисто, пометка устарела: тест падает, и её
 *    надо снять. Иначе пометка будет врать о состоянии изделия.
 */

/** Спецификация изделия на форме поставщика. */
function spec(templateId: string): DesignSpec {
  return {
    garment: "custom",
    customLabel: "Жакет (Jaeger)",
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

type Marked = {
  label: string;
  blocksOn: string;
  diesWhen: string;
};

const marked = registry.designs as Record<string, Marked>;

describe("формы, которые нельзя выдавать", () => {
  it(
    "помеченное изделие получает причину, а помеченное чистое — падает",
    { timeout: 60000 },
    async () => {
      const templates = Object.keys(marked);
      expect(templates.length).toBeGreaterThan(0);

      for (const templateId of templates) {
        const pattern = await buildSupplierPattern({
          spec: spec(templateId),
          measurements: REFERENCE_BODY,
        });

        const issue = pattern.qc.issues.find((item) => item.code === "NOT_ISSUABLE");
        expect(issue, `${templateId}: нет заявления о невыдаче`).toBeDefined();
        expect(issue?.level, templateId).toBe("error");
        expect(issue?.human ?? "").toContain(marked[templateId].label);

        // Сторож: пока изделие блокируется своей ошибкой, пометка нужна.
        const blocking = pattern.qc.issues.filter(
          (item) => item.code === marked[templateId].blocksOn
        );
        expect(
          blocking.length,
          `${templateId}: ${marked[templateId].blocksOn} больше нет — снимите пометку (${marked[templateId].diesWhen})`
        ).toBeGreaterThan(0);
      }
    }
  );

  it("непомеченные формы выдаются как обычно", async () => {
    const pattern = await buildSupplierPattern({
      spec: spec("brian"),
      measurements: REFERENCE_BODY,
    });
    expect(pattern.qc.issues.some((item) => item.code === "NOT_ISSUABLE")).toBe(false);
  });
});
