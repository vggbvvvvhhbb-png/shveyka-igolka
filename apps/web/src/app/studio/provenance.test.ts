import { describe, expect, it } from "vitest";
import type { Trace } from "@shveyka/core";
import { opensMethodology, provenanceFromEvents } from "./provenance";

/**
 * Источники построения в трассе.
 *
 * Проверяем главное: событие несёт сами источники, а не их количество, и по
 * клику на такое событие открывается панель методики.
 */

/** Событие с веб-страницами. */
const withSources: Trace = {
  t: "tool",
  agent: "constructor",
  name: "pattern/plan",
  args: {
    intent: "брюки",
    sources: [{ title: "Мужские брюки", url: "https://example.com/trousers", snippet: "…" }],
  },
};

/** Событие с книжными выдержками. */
const withCitations: Trace = {
  t: "tool",
  agent: "teacher",
  name: "books/search",
  args: {
    queries: ["trousers pattern"],
    found: 1,
    citations: [{ title: "Pivnick 1949", chapter: "XX", page: 262, text: "…" }],
  },
};

describe("источники построения", () => {
  it("достаёт веб-страницы из трассы", () => {
    const provenance = provenanceFromEvents([withSources]);
    expect(provenance.sources).toHaveLength(1);
    expect(provenance.sources[0].url).toBe("https://example.com/trousers");
  });

  it("достаёт книжные выдержки с печатными страницами", () => {
    const provenance = provenanceFromEvents([withCitations]);
    expect(provenance.citations).toHaveLength(1);
    expect(provenance.citations[0].page).toBe(262);
  });

  it("не выдумывает источники, если их нет", () => {
    const provenance = provenanceFromEvents([
      { t: "tool", agent: "teacher", name: "books/search", args: { found: 0 } },
    ]);
    expect(provenance.sources).toHaveLength(0);
    expect(provenance.citations).toHaveLength(0);
  });

  it("по клику на событие с источниками открывается методика", () => {
    expect(opensMethodology(withSources)).toBe(true);
    expect(opensMethodology(withCitations)).toBe(true);
    expect(opensMethodology({ t: "tool", agent: "x", name: "y", args: {} })).toBe(false);
    expect(opensMethodology(undefined)).toBe(false);
  });
});
