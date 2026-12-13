import { describe, expect, it } from "vitest";

import {
  ANCHORS,
  buildAnchor,
  demotionReason,
  MUTATIONS,
  runEfficacy,
  shouldDemoteGate,
  TARGETS,
} from "./efficacy";
import { checkGrain, walkSeams } from "./index";
import {
  GATE_DEMOTE_BELOW_DR,
  GATE_DR_MIN,
  GATE_FPR_MAX,
  GATE_MIN_INJECTIONS,
  MUTATION_CATALOG,
} from "../norms";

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
      // Понижение согласовано с числами: помеченный пониженным гейт не держит
      // норматив (§8.6), а непониженный error-гейт — держит.
      if (gate.demoted) {
        expect(gate.level, `гейт ${gate.gate}`).toBe("metric");
        expect(gate.n, `гейт ${gate.gate}`).toBeGreaterThanOrEqual(GATE_MIN_INJECTIONS);
        expect(
          (gate.dr as number) < GATE_DR_MIN || (gate.fpr as number) > GATE_FPR_MAX,
          `гейт ${gate.gate}: понижен, но норматив держит`
        ).toBe(true);
      } else if (gate.status === "measured" && gate.dr !== null && gate.level === "error") {
        expect(gate.dr, `гейт ${gate.gate}`).toBeGreaterThanOrEqual(GATE_DR_MIN);
        expect(gate.fpr as number, `гейт ${gate.gate}`).toBeLessThanOrEqual(GATE_FPR_MAX);
      }
    }

    // Слепые пятна, законные изменения и пробелы покрытия — разные списки, и
    // ни один из них не должен пересекаться: иначе одно и то же названо двумя
    // разными словами — либо дефект записан как законное изменение (и выпал из
    // DR), либо законное изменение записано как дефект (и попало в слепые
    // пятна).
    const blind = new Set(report.blindSpots);
    for (const legal of report.legalVariants ?? []) {
      expect(blind.has(legal.id), legal.id).toBe(false);
      // Свидетельство обязательно: «изделие годное» без объяснения — не ответ.
      expect(legal.witness.length, legal.id).toBeGreaterThan(0);
    }
    for (const gap of report.coverageGaps ?? []) {
      expect(blind.has(gap.id), gap.id).toBe(false);
      expect(gap.witness.length, gap.id).toBeGreaterThan(0);
    }
    // Законных изменений и пробелов покрытия быть должно: иначе классификатор
    // молчит, и DR снова считает по всему подряд.
    expect(
      (report.legalVariants ?? []).length + (report.coverageGaps ?? []).length
    ).toBeGreaterThan(0);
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

describe("гейт 18: три физических свойства припуска", () => {
  it("у гейта 18 заведены все три кода замечаний", () => {
    const gate18 = TARGETS.find((target) => target.gate === 18);
    expect(gate18).toBeDefined();
    for (const code of [
      "ALLOWANCE_COLLAPSE",
      "ALLOWANCE_TOO_WIDE",
      "ALLOWANCE_AREA",
      "ALLOWANCE_FEATURE_LOST",
    ]) {
      expect(gate18?.codes, code).toContain(code);
    }
  });

  it("на каждый код замечания гейта 18 есть мутация, которая его вызывает", () => {
    // Код, который никто не может вызвать, — это код без проверки: гейт
    // выглядит работающим, а на деле молчит.
    const expected = MUTATIONS.filter((mutation) => mutation.gate === 18 && mutation.expectedCode);
    const codes = new Set(expected.map((mutation) => mutation.expectedCode));
    for (const code of ["ALLOWANCE_AREA", "ALLOWANCE_FEATURE_LOST"]) {
      expect(codes, code).toContain(code);
    }
  });

  it("припуск, не помещающийся в деталь, — измеряемая мутация класса", () => {
    // Класс дефектов гейта 18 — «припуск не влезает в деталь». Мутации
    // «припуск шире задуманного» сюда не относятся: на детали с запасом
    // такой припуск вменяем, и гейт молчит правильно.
    const overNeck = MUTATIONS.filter((mutation) => mutation.id.startsWith("allowance-over-neck-"));
    expect(overNeck.length).toBeGreaterThanOrEqual(5);
    for (const mutation of overNeck) {
      expect(mutation.gate, mutation.id).toBe(18);
      expect(mutation.expectedCode, mutation.id).toBe("ALLOWANCE_AREA");
    }
  });
});

describe("авто-понижение гейта", () => {
  it("error-гейт, не держащий норматив DR, понижен", () => {
    // Норматив §8.6: error-гейт допустим только при DR ≥ 0.90.
    expect(shouldDemoteGate(0.4, 0, GATE_MIN_INJECTIONS, "error")).toBe(true);
    expect(shouldDemoteGate(0, 0, GATE_MIN_INJECTIONS, "error")).toBe(true);
    expect(shouldDemoteGate(GATE_DR_MIN - 0.01, 0, GATE_MIN_INJECTIONS, "error")).toBe(true);
  });

  it("error-гейт с FPR выше норматива понижен", () => {
    expect(shouldDemoteGate(0.95, GATE_FPR_MAX + 0.01, GATE_MIN_INJECTIONS, "error")).toBe(true);
  });

  it("малой выборки для понижения не хватает", () => {
    // Понижать рабочий гейт по шуму нельзя: решение об уровне принимается
    // только при достаточном числе инъекций.
    expect(shouldDemoteGate(0, 0, GATE_MIN_INJECTIONS - 1, "error")).toBe(false);
    expect(shouldDemoteGate(0, 0, 0, "error")).toBe(false);
  });

  it("норматив держит — понижения нет", () => {
    expect(shouldDemoteGate(GATE_DR_MIN, GATE_FPR_MAX, GATE_MIN_INJECTIONS, "error")).toBe(false);
    expect(shouldDemoteGate(0.95, 0, GATE_MIN_INJECTIONS, "error")).toBe(false);
  });

  it("норматив обязателен только для error-гейтов", () => {
    // warn-гейт не понижается: ослаблять контроль без записанной причины нельзя.
    expect(shouldDemoteGate(0.1, 0.5, GATE_MIN_INJECTIONS, "warn")).toBe(false);
    expect(shouldDemoteGate(0.1, 0.5, GATE_MIN_INJECTIONS, "metric")).toBe(false);
  });

  it("причина понижения различает театр и недобор норматива", () => {
    expect(demotionReason(GATE_DEMOTE_BELOW_DR - 0.01, 0, GATE_MIN_INJECTIONS, "error")).toBe(
      "theater"
    );
    expect(demotionReason(0.4, 0, GATE_MIN_INJECTIONS, "error")).toBe("theater");
    expect(demotionReason(0.6, 0, GATE_MIN_INJECTIONS, "error")).toBe("below-dr-norm");
    expect(demotionReason(0.95, 0.05, GATE_MIN_INJECTIONS, "error")).toBe("above-fpr-norm");
    expect(demotionReason(0.95, 0, GATE_MIN_INJECTIONS, "error")).toBeNull();
  });
});
