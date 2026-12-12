// @vitest-environment node

import { describe, expect, it } from "vitest";
import { GET, POST } from "./route";

/**
 * Маршрут студии на форме поставщика.
 *
 * Проверяется контракт: каталог основ приходит с сервера (списка мерок в
 * браузере нет), а сборка возвращает детали вместе с provenance.
 */

describe("маршрут студии на форме поставщика", () => {
  it("отдаёт основы с их формами мерок", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    const data = (await response.json()) as {
      bases: Array<{
        supplierId: string;
        templateId: string;
        attribution: string;
        fields: Array<{ key: string; label: string; unit: string }>;
        spec: { supplier?: { supplierId: string; templateId: string } };
      }>;
    };
    expect(data.bases.length).toBeGreaterThan(0);
    const base = data.bases[0];
    expect(base.supplierId).toBe("freesewing");
    expect(base.attribution).toContain("FreeSewing");
    expect(base.fields.length).toBeGreaterThan(0);
    for (const field of base.fields) {
      expect(field.label.length).toBeGreaterThan(0);
      expect(["mm", "degree"]).toContain(field.unit);
    }
    expect(base.spec?.supplier?.templateId).toBe(base.templateId);
  });

  it("отдаёт честный статус проверки вместе с основой", async () => {
    const data = (await (await GET()).json()) as {
      bases: Array<{
        templateId: string;
        coverage: {
          coverage: number;
          pieces: number;
          attached: number;
          verdict: string;
          note: string;
        } | null;
      }>;
    };
    expect(data.bases.length).toBeGreaterThan(0);
    for (const base of data.bases) {
      expect(base.coverage, `нет статуса для ${base.templateId}`).not.toBeNull();
      const coverage = base.coverage;
      if (!coverage) continue;
      if (coverage.coverage === 0) {
        // Пустой граф швов — это «проверить нечем», а не «проверено».
        expect(coverage.verdict).toBe("unverified");
        expect(coverage.attached).toBe(0);
      }
      if (coverage.coverage >= 1) {
        expect(coverage.verdict).toBe("verified");
      }
      expect(coverage.note.length).toBeGreaterThan(0);
    }
  });

  it("собирает выкройку и возвращает provenance", async () => {
    const catalog = (await (await GET()).json()) as {
      bases: Array<{ templateId: string; spec: Record<string, unknown> }>;
    };
    const base = catalog.bases.find((item) => item.templateId === "brian");
    expect(base).toBeDefined();

    const response = await POST(
      new Request("http://localhost/api/studio/supplier", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          spec: base?.spec,
          measurements: {
            biceps: 320,
            chest: 900,
            hpsToBust: 280,
            hpsToWaistBack: 440,
            neck: 360,
            shoulderToShoulder: 400,
            shoulderSlope: 25,
            waistToArmpit: 200,
            waistToHips: 200,
            shoulderToWrist: 560,
            wrist: 160,
          },
        }),
      })
    );
    expect(response.status).toBe(200);
    const data = (await response.json()) as {
      pieces: unknown[];
      provenance: { supplierId: string; attribution: string } | null;
      qc: { issues: Array<{ code: string }> };
    };
    expect(data.pieces.length).toBeGreaterThan(0);
    expect(data.provenance?.supplierId).toBe("freesewing");
    expect(data.provenance?.attribution).toContain("FreeSewing");
    expect(data.qc.issues.some((issue) => issue.code === "QC_SCOPE")).toBe(true);
  });

  it("без выбранной основы отвечает отказом, а не ошибкой", async () => {
    const response = await POST(
      new Request("http://localhost/api/studio/supplier", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ spec: { garment: "custom" }, measurements: {} }),
      })
    );
    expect(response.status).toBe(400);
  });
});
