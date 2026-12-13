import { describe, expect, it } from "vitest";

import { buildPassport, type GateSnapshot } from "./passport";

/** Гейт для теста: всё заполняется, чтобы менялось только то, что проверяем. */
function gate(over: Partial<GateSnapshot> & { id: number; name: string }): GateSnapshot {
  return {
    level: "error",
    bearing: true,
    dr: null,
    fpr: null,
    n: 0,
    status: "not-measured",
    ...over,
  };
}

/** Норматив §8.6. */
const norm = { drMin: 0.9, fprMax: 0.02 };

describe("паспорт проверок", () => {
  it("гейт без замера не попадает в проверенные", () => {
    const passport = buildPassport([gate({ id: 1, name: "замкнутость" })], norm);
    expect(passport.verified).toHaveLength(0);
    expect(passport.unmeasured).toHaveLength(1);
    expect(passport.falsification[0]).toContain("замера нет");
  });

  it("гейт с малым DR уходит в слабые, а не в проверенные", () => {
    const passport = buildPassport(
      [gate({ id: 1, name: "парные швы", dr: 0.62, fpr: 0.13, n: 834, status: "measured" })],
      norm
    );
    expect(passport.verified).toHaveLength(0);
    expect(passport.weak).toHaveLength(1);
    expect(passport.falsification[0]).toContain("ниже нормы");
  });

  it("предварительный замер не считается проверкой", () => {
    // Малой выборки (n < 139) для вывода не хватает: DR может быть единицей,
    // а решение принимать рано.
    const passport = buildPassport(
      [gate({ id: 2, name: "посадка оката", dr: 1, fpr: 0, n: 66, status: "provisional" })],
      norm
    );
    expect(passport.verified).toHaveLength(0);
    expect(passport.weak).toHaveLength(1);
  });

  it("измеренный гейт, держащий норматив, попадает в проверенные", () => {
    const passport = buildPassport(
      [gate({ id: 6, name: "замкнутость", dr: 1, fpr: 0, n: 918, status: "measured" })],
      norm
    );
    expect(passport.verified).toHaveLength(1);
    expect(passport.summary).toContain("замкнутость");
  });

  it("высокий FPR отправляет гейт в слабые", () => {
    const passport = buildPassport(
      [gate({ id: 1, name: "парные швы", dr: 0.95, fpr: 0.13, n: 834, status: "measured" })],
      norm
    );
    expect(passport.verified).toHaveLength(0);
    expect(passport.weak).toHaveLength(1);
    expect(passport.falsification[0]).toContain("выше нормы");
  });

  it("несущий гейт без замера попадает в план опровержения", () => {
    const passport = buildPassport([gate({ id: 12, name: "печать" })], norm);
    expect(passport.falsification).toHaveLength(1);
    expect(passport.falsification[0]).toContain("печать");
  });

  it("пустой паспорт не выдаёт себя за проверку", () => {
    const passport = buildPassport([], norm);
    expect(passport.summary).toContain("не измерены");
    expect(passport.verified).toHaveLength(0);
  });
});
