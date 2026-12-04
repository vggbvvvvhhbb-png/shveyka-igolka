import { describe, expect, it } from "vitest";

import { measureDocTokens, splitSections } from "./doc-tokens";
import { budgets } from "./registry";

/**
 * Гейт размера прозы (§13.4).
 *
 * Проверка не «сколько токенов» (это число меняется), а «не выросла ли
 * проза»: лимит из реестра и факт измерения. Baseline измерен в итерации 0,
 * и лимит равен baseline — дальше проза может только сокращаться.
 */
const settings = budgets().settings.docTokens as {
  files: string[];
  tokenizer: string;
  countsTables: boolean;
  maxTotal: number | null;
  maxPerSection: number;
  baseline: { total: number; perSection: Record<string, number> } | null;
};

describe("размер прозы", () => {
  it("baseline измерен и записан в реестр", () => {
    expect(settings.baseline).not.toBeNull();
    expect(typeof settings.baseline?.total).toBe("number");
    expect(settings.maxTotal).not.toBeNull();
  });

  it("прокси считает разделы по заголовкам", () => {
    const sections = splitSections("вступление\n\n## §0. Цель\n\nтекст\n\n## §1. Диагноз\n\nтекст");
    expect(sections.map((section) => section.title)).toEqual(["## §0. Цель", "## §1. Диагноз"]);
  });

  it("общий размер прозы не превышает бюджет", () => {
    const report = measureDocTokens(settings.files, {
      tokenizer: settings.tokenizer,
      countsTables: settings.countsTables,
    });
    expect(report.tokenizer).toBe("cl100k_base");
    expect(settings.maxTotal).not.toBeNull();
    expect(report.total).toBeLessThanOrEqual(settings.maxTotal as number);
  });

  it("ни один раздел не превышает лимит", () => {
    const report = measureDocTokens(settings.files, {
      tokenizer: settings.tokenizer,
      countsTables: settings.countsTables,
    });
    for (const [key, tokens] of Object.entries(report.perSection)) {
      expect(tokens, key).toBeLessThanOrEqual(settings.maxPerSection);
    }
  });
});
