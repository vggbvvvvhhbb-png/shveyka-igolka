import { describe, expect, it } from "vitest";
import type { FitObservation } from "./contracts";
import { fitReport } from "./report";

/** Запись журнала для проверки свода. */
function observation(overrides: Partial<FitObservation>): FitObservation {
  return {
    id: "obs-1",
    designId: "freesewing:jaeger",
    stage: "fit",
    verdict: "ok",
    note: "",
    measured: {},
    delta: {},
    photoRef: null,
    actor: "user",
    createdAt: "2026-12-05T10:00:00.000Z",
    ...overrides,
  };
}

describe("свод по журналу макета", () => {
  it("считает прошедшие, проблемные и блокирующие записи", () => {
    const report = fitReport("freesewing:jaeger", [
      observation({ id: "1", verdict: "ok" }),
      observation({ id: "2", verdict: "issue", stage: "fit" }),
      observation({ id: "3", verdict: "blocked", stage: "print" }),
    ]);

    expect(report.observations).toBe(3);
    expect(report.passed).toBe(1);
    expect(report.issues).toBe(1);
    expect(report.blocked).toBe(1);
    expect(report.issuesByStage).toEqual({ fit: 1, print: 1 });
  });

  it("не считает записи другого дизайна", () => {
    const report = fitReport("freesewing:jaeger", [
      observation({ id: "1", verdict: "issue" }),
      observation({ id: "2", designId: "freesewing:sven", verdict: "issue" }),
    ]);

    expect(report.observations).toBe(1);
    expect(report.issues).toBe(1);
  });
});
