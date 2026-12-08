import { describe, expect, it } from "vitest";
import type { AssemblyStep } from "./contracts";
import { assemblyStepsToProjectSteps } from "./steps";

/**
 * Перевод шагов сборки в шаги инструкции.
 *
 * Перевод не должен ничего терять: потерянная пометка «парность шва нечем
 * подтвердить» — это выкройка, которую человек сошьёт, поверив нам на слово.
 */

/** Шаг сборки: заготовка для перевода. */
function step(overrides: Partial<AssemblyStep> = {}): AssemblyStep {
  return {
    order: 1,
    title: "Соединить «Перед» и «Спинка» по ребру «бок»",
    description: "Совместите парные надсечки, сшейте детали.",
    pieceNumbers: [1, 2],
    status: "planned",
    ...overrides,
  };
}

describe("шаги сборки → шаги инструкции", () => {
  it("порядок, заголовок и описание переносятся как есть", () => {
    const steps = assemblyStepsToProjectSteps([step()]);
    expect(steps).toHaveLength(1);
    expect(steps[0].order).toBe(1);
    expect(steps[0].title).toBe("Соединить «Перед» и «Спинка» по ребру «бок»");
    expect(steps[0].description).toBe("Совместите парные надсечки, сшейте детали.");
  });

  it("пометка непроверяемого шага не теряется, а уезжает в совет", () => {
    const steps = assemblyStepsToProjectSteps([
      step({ status: "unverifiable", note: "Соответствие точек шва не объявлено." }),
    ]);
    expect(steps[0].tip).toBe("Соответствие точек шва не объявлено.");
  });

  it("у подтверждённого шага совета нет", () => {
    const steps = assemblyStepsToProjectSteps([step()]);
    expect(steps[0].tip).toBeUndefined();
  });

  it("пустой план даёт пустой список", () => {
    expect(assemblyStepsToProjectSteps([])).toEqual([]);
  });
});
