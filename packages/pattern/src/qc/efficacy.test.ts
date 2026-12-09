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
    // Прибор меряет DR и FPR, поэтому у него должен быть заведомо хороший
    // якорь: на нём гейт молчит, и пойманная мутация — заслуга контролёра.
    // Такой якорь ищем сами, а не берём первым по списку: состав якорей
    // меняется по мере расширения каталога, и зашитый на одно изделие тест
    // ломался бы на любой правке.
    const clean = ANCHORS.filter((anchor) => {
      const pieces = buildAnchor(anchor);
      return walkSeams(pieces).length === 0 && checkGrain(pieces).length === 0;
    });
    expect(clean.length, "нужен хотя бы один якорь без замечаний").toBeGreaterThan(0);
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
    // Прогон обязан охватить все якоря: молча пропущенный якорь — тихая
    // потеря покрытия, и заметить её больше негде.
    expect(report.anchors.length).toBe(ANCHORS.length);
    expect(report.skipped ?? []).toEqual([]);
    // Число якорей не должно падать ниже прежней методики (три якоря).
    // Расти оно может: новый якорь улучшает замер, и прибор не должен
    // наказывать за улучшение.
    expect(report.anchors.length).toBeGreaterThanOrEqual(3);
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
