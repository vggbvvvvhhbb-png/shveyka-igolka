import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

import type { Segment } from "@shveyka/core/pattern/contracts";

import toleranceBudgetJson from "../../../../registry/tolerance-budget.json";
import {
  contourDeviation,
  goldenAllowances,
  segmentFromGolden,
  segmentToGolden,
} from "./allowance-golden";

/**
 * Сторож припуска: новая булева стадия не должна уводить геометрию.
 *
 * Эталон снят старой стадией (собственная арифметика, до Clipper2) и лежит в
 * `packages/pattern/fixtures/allowance-golden.json`. Смена стадии обязана
 * оставить припуск в бюджете геометрической цепочки — иначе чертеж поехал.
 *
 * Второй тест важнее первого: без него проверка может врать. Сдвиг эталона на
 * 0,1 мм должен быть виден измерителем — иначе «расхождение 0,0000» ничего не
 * значит.
 */

/** Бюджет расхождения: общий допуск геометрической цепочки, мм. */
const BUDGET_MM = toleranceBudgetJson.totalMm;

type GoldenFile = {
  version: string;
  source: string;
  budgetMm: number;
  pieces: { id: string; segments: unknown[][] }[];
};

const golden = JSON.parse(
  readFileSync(new URL("../../fixtures/allowance-golden.json", import.meta.url), "utf8")
) as GoldenFile;

/** Сдвинуть контур на вектор (dx, dy): проверка, что измеритель вообще видит. */
function shiftSegments(segments: Segment[], dx: number, dy: number): Segment[] {
  return segments.map((segment) => {
    if (segment.kind === "line") {
      return {
        ...segment,
        a: { x: segment.a.x + dx, y: segment.a.y + dy },
        b: { x: segment.b.x + dx, y: segment.b.y + dy },
      };
    }
    if (segment.kind === "arc") {
      return {
        ...segment,
        center: { x: segment.center.x + dx, y: segment.center.y + dy },
      };
    }
    return {
      ...segment,
      a: { x: segment.a.x + dx, y: segment.a.y + dy },
      c1: { x: segment.c1.x + dx, y: segment.c1.y + dy },
      c2: { x: segment.c2.x + dx, y: segment.c2.y + dy },
      b: { x: segment.b.x + dx, y: segment.b.y + dy },
    };
  });
}

describe("золотой набор припуска", () => {
  it("эталон покрывает детали трёх изделий", () => {
    expect(golden.pieces.length).toBeGreaterThanOrEqual(10);
    for (const prefix of ["жакет/", "брюки/", "рубашка/"]) {
      expect(
        golden.pieces.some((piece) => piece.id.startsWith(prefix)),
        prefix
      ).toBe(true);
    }
  });

  it("сумма стадий допуска не больше общего бюджета цепочки", () => {
    // Бюджет по стадиям — из реестра, и сумма долей должна помещаться в общий
    // допуск: иначе цепочка заранее обещает больше, чем может выдать.
    const stages = toleranceBudgetJson.stages as Record<string, number>;
    const sum = Object.values(stages).reduce((total, value) => total + value, 0);
    expect(sum).toBeLessThanOrEqual(toleranceBudgetJson.totalMm);
    // Заявленная в реестре сумма не должна расходиться с фактической.
    expect(Math.abs(sum - toleranceBudgetJson.sumMm)).toBeLessThan(1e-9);
  });

  it("текущий припуск отличается от эталона не больше, чем на бюджет цепочки", () => {
    const current = new Map(goldenAllowances().map((entry) => [entry.id, entry.allowance]));
    for (const piece of golden.pieces) {
      const allowance = current.get(piece.id);
      expect(allowance, `деталь ${piece.id} есть в текущей сборке`).toBeDefined();
      if (!allowance) continue;
      const reference = piece.segments.map((segment) => segmentFromGolden(segment));
      const deviation = contourDeviation(reference, allowance);
      expect(deviation, `деталь ${piece.id}`).toBeLessThanOrEqual(BUDGET_MM);
    }
  });

  it("измеритель видит сдвиг 0,1 мм — проверка не может врать", () => {
    // Эталон целиком сдвинут: расхождение обязано вырасти примерно до 0,1 мм.
    // Если измеритель показывает ноль, он не измеряет ничего.
    const first = golden.pieces[0];
    const reference = first.segments.map((segment) => segmentFromGolden(segment));
    const shifted = shiftSegments(reference, 0.1, 0);
    const deviation = contourDeviation(reference, shifted);
    expect(deviation).toBeGreaterThan(0.09);
    expect(deviation).toBeLessThan(0.11);
  });

  it("эталон записан в том же виде, в котором его читает сверка", () => {
    // Сегмент, переведённый в эталон и обратно, должен совпасть с исходным:
    // иначе расхождение мерялось бы не с тем, что записано.
    const current = new Map(goldenAllowances().map((entry) => [entry.id, entry.allowance]));
    const allowance = current.get(golden.pieces[0].id);
    expect(allowance).toBeDefined();
    if (!allowance) return;
    const roundTrip = allowance.map((segment) => segmentFromGolden(segmentToGolden(segment)));
    expect(roundTrip.length).toBe(allowance.length);
    expect(contourDeviation(roundTrip, allowance)).toBeLessThanOrEqual(0.001);
  });
});
