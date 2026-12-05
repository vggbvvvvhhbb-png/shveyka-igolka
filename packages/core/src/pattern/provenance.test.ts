import { describe, expect, it } from "vitest";
import {
  canonicalSettingsDigest,
  ownBaseAttribution,
  ownBaseProvenance,
  ProvenanceSchema,
} from "./provenance";

/**
 * Provenance выкройки (§3.3).
 *
 * Проверяется три вещи: дайджест входа не зависит от порядка ключей, своя
 * база честно называет себя своей, а неполный provenance не проходит схему.
 */

describe("provenance выкройки", () => {
  it("дайджест входа не зависит от порядка ключей", () => {
    const first = canonicalSettingsDigest({
      programId: "jaeger",
      measurements: { chest: 900, waist: 780 },
      options: { chestEase: 0.2 },
    });
    const second = canonicalSettingsDigest({
      programId: "jaeger",
      measurements: { waist: 780, chest: 900 },
      options: { chestEase: 0.2 },
    });
    expect(first).toBe(second);
  });

  it("разные мерки дают разные дайджесты", () => {
    const first = canonicalSettingsDigest({
      programId: "jaeger",
      measurements: { chest: 900 },
      options: {},
    });
    const second = canonicalSettingsDigest({
      programId: "jaeger",
      measurements: { chest: 901 },
      options: {},
    });
    expect(first).not.toBe(second);
  });

  it("своя база называет себя своей и пин версией ядра", () => {
    const provenance = ownBaseProvenance({
      programId: "circle-skirt",
      measurements: { waist: 700 },
    });
    expect(provenance.supplierId).toBe("own-base");
    expect(provenance.supplierVersion).toBe("kernel-v0");
    expect(provenance.baseProgramId).toBe("circle-skirt");
    expect(provenance.attribution).toContain("собственная база");
    expect(ProvenanceSchema.safeParse(provenance).success).toBe(true);
  });

  it("своя база даёт разный дайджест для разных мерок", () => {
    const first = ownBaseProvenance({ programId: "circle-skirt", measurements: { waist: 700 } });
    const second = ownBaseProvenance({ programId: "circle-skirt", measurements: { waist: 720 } });
    expect(first.settingsDigest).not.toBe(second.settingsDigest);
  });

  it("неполный provenance схеме не соответствует", () => {
    expect(ProvenanceSchema.safeParse(undefined).success).toBe(false);
    expect(ProvenanceSchema.safeParse({ supplierId: "freesewing" }).success).toBe(false);
  });

  it("строка атрибуции своей базы называет мерки человека", () => {
    expect(ownBaseAttribution()).toContain("мерки ваши");
  });
});
