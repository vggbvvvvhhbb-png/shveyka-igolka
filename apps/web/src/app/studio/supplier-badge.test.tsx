import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ownBaseProvenance } from "@shveyka/core/pattern/provenance";
import { ProvenanceBadge } from "./supplier-badge";

/**
 * Бейдж происхождения выкройки (§3.3).
 *
 * Проверяется, что человек видит главное — строку «на чём построено» — и что
 * статус происхождения не молчит.
 */

describe("бейдж происхождения", () => {
  it("показывает строку атрибуции", () => {
    const provenance = ownBaseProvenance({
      programId: "circle-skirt",
      measurements: { waist: 700 },
    });
    render(<ProvenanceBadge provenance={provenance} />);
    expect(screen.getByText(provenance.attribution)).toBeInTheDocument();
  });

  it("показывает поставщика и версию", () => {
    const provenance = ownBaseProvenance({
      programId: "circle-skirt",
      measurements: { waist: 700 },
    });
    render(<ProvenanceBadge provenance={provenance} />);
    expect(screen.getByText(/own-base/)).toBeInTheDocument();
    // Версия встречается и в строке атрибуции, и в строке «Поставщик»:
    // важно, что она названа рядом с поставщиком.
    expect(screen.getAllByText(/kernel-v0/).length).toBeGreaterThan(0);
  });

  it("показывает статус происхождения словами, а не кодом", () => {
    const provenance = ownBaseProvenance({
      programId: "circle-skirt",
      measurements: { waist: 700 },
    });
    render(<ProvenanceBadge provenance={provenance} />);
    expect(screen.getByText(/форма взята из корпуса поставщика/)).toBeInTheDocument();
  });
});
