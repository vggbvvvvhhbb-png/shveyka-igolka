import { describe, expect, it } from "vitest";

import { ANCHORS, buildAnchor, MUTATIONS, runEfficacy } from "./efficacy";
import { checkGrain, walkSeams } from "./index";
import { MUTATION_CATALOG } from "../norms";

/**
 * Сторож самого прогона gate-efficacy.
 *
 * Проверка, которая всегда зелёная, ничего не значит: нужно убедиться, что
 * измеряющий прибор **может** упасть по заявленной причине. Поэтому здесь
 * два теста: чистый якорь проходит без замечаний, а подложенный дефект
 * ловится тем гейтом, который за это отвечает.
 */
describe("прогон gate-efficacy", () => {
  it("якоря строятся и дают детали", () => {
    for (const anchor of ANCHORS) {
      const pieces = buildAnchor(anchor);
      expect(pieces.length, anchor.id).toBeGreaterThan(0);
    }
  });

  it("чистый якорь не даёт замечаний о швах и долевой", () => {
    const anchor = ANCHORS[0];
    const pieces = buildAnchor(anchor);
    expect(walkSeams(pieces)).toEqual([]);
    expect(checkGrain(pieces)).toEqual([]);
  });

  it("повёрнутая долевая ловится проверкой долевой", () => {
    const anchor = ANCHORS[0];
    const pieces = buildAnchor(anchor);
    const turned = pieces.map((piece) => {
      const dx = piece.grain.to.x - piece.grain.from.x;
      const dy = piece.grain.to.y - piece.grain.from.y;
      const rad = (MUTATION_CATALOG.grainRotateDeg * Math.PI) / 180;
      return {
        ...piece,
        grain: {
          from: piece.grain.from,
          to: {
            x: piece.grain.from.x + dx * Math.cos(rad) - dy * Math.sin(rad),
            y: piece.grain.from.y + dx * Math.sin(rad) + dy * Math.cos(rad),
          },
        },
      };
    });
    expect(checkGrain(turned).length).toBeGreaterThan(0);
  });

  it("по измеренным гейтам есть числа DR и FPR, по неизмеренным — честная пустота", () => {
    const report = runEfficacy();
    expect(report.anchors.length).toBe(3);
    expect(report.mutations.length).toBeGreaterThanOrEqual(10);
    for (const gate of report.gates) {
      if (gate.status === "not-measured") {
        // Не измеряется — это факт о системе качества, а не пропуск данных:
        // пустые числа здесь честнее выдуманного нуля.
        expect(gate.dr).toBeNull();
        expect(gate.n).toBe(0);
        continue;
      }
      expect(gate.n).toBeGreaterThan(0);
      expect(gate.dr).toBeGreaterThanOrEqual(0);
      expect(gate.dr).toBeLessThanOrEqual(1);
      expect(gate.fpr).toBeGreaterThanOrEqual(0);
      expect(gate.fpr).toBeLessThanOrEqual(1);
    }
  });

  it("мутации из каталога §8.6 заведены все", () => {
    const ids = MUTATIONS.map((mutation) => mutation.id);
    for (const expected of [
      "notch-shift-5mm",
      "grain-rotate-30",
      "seam-shorten-3mm",
      "remove-piece",
      "double-allowance",
      "mirror-piece",
      "curve-to-chord",
      "dart-shift-5mm",
      "swap-upper-under",
      "scale-1.02",
    ]) {
      expect(ids, expected).toContain(expected);
    }
  });
});
