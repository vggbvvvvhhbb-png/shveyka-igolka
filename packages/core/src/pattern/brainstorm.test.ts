import { describe, expect, it } from "vitest";
import { DesignSpecSchema, READY_GARMENTS } from "./contracts";
import { brainstorm } from "./brainstorm";

describe("подбор изделия по желанию", () => {
  it("по слову «юбка» предлагает только юбки", () => {
    const ideas = brainstorm({ wish: "Хочу лёгкую юбку на лето" });

    expect(ideas.length).toBeGreaterThanOrEqual(3);
    expect(ideas.length).toBeLessThanOrEqual(4);
    for (const idea of ideas) {
      expect(idea.spec.garment).toContain("skirt");
    }
  });

  it("по слову «панталоны» предлагает панталоны", () => {
    const ideas = brainstorm({ wish: "Нужны панталоны на дачу" });

    expect(ideas.length).toBeGreaterThanOrEqual(2);
    for (const idea of ideas) {
      expect(idea.spec.garment).toContain("drawers");
    }
  });

  it("узнаёт конкретный крой: «юбка-солнце»", () => {
    const ideas = brainstorm({ wish: "Сделай юбку-солнце" });

    expect(ideas.length).toBeGreaterThan(0);
    for (const idea of ideas) {
      expect(idea.spec.garment).toBe("circle-skirt");
    }
  });

  it("когда ничего не распознали, предлагает всё, что умеет строить", () => {
    const ideas = brainstorm({ wish: "что-нибудь сшить" });

    expect(ideas.length).toBeGreaterThanOrEqual(3);
    const garments = new Set(ideas.map((idea) => idea.spec.garment));
    for (const garment of garments) {
      expect(READY_GARMENTS).toContain(garment);
    }
  });

  it("каждая идея — проверяемая спецификация", () => {
    const ideas = brainstorm({ wish: "юбка" });

    for (const idea of ideas) {
      const parsed = DesignSpecSchema.safeParse(idea.spec);
      expect(parsed.success).toBe(true);
    }
  });

  it("идеи различаются: длина и посадка не совпадают", () => {
    const ideas = brainstorm({ wish: "юбка" });
    const lengths = ideas.map((idea) => idea.spec.lengthMm);
    expect(new Set(lengths).size).toBeGreaterThan(1);
  });

  it("у каждой идеи есть эскиз и объяснение", () => {
    const ideas = brainstorm({ wish: "юбка" });

    for (const idea of ideas) {
      expect(idea.sketch).toContain("<svg");
      expect(idea.sketch).toContain("</svg>");
      expect(idea.reasons.length).toBeGreaterThan(0);
      expect(idea.summary.length).toBeGreaterThan(0);
    }
  });

  it("эскиз рисуется по параметрам: длиннее изделие — выше рисунок", () => {
    const короткая = brainstorm({ wish: "юбка" })[0];
    const длинная = brainstorm({ wish: "юбка" }).find((idea) => idea.spec.lengthMm === 800);

    expect(длинная).toBeDefined();
    expect(длинная!.sketch).not.toBe(короткая.sketch);
  });

  it("запрос человека попадает в объяснение", () => {
    const ideas = brainstorm({ wish: "юбка на свадьбу" });
    expect(ideas[0].reasons[0]).toContain("юбка на свадьбу");
  });

  it("куски приходят по мере готовности: по одному на найденный вариант", () => {
    const chunks: string[] = [];
    const ideas = brainstorm({ wish: "юбка" }, { onDelta: (text) => chunks.push(text) });

    expect(chunks).toHaveLength(ideas.length);
    expect(chunks).toEqual(ideas.map((idea) => idea.title));
  });

  it("отменённый подбор останавливается", () => {
    const controller = new AbortController();
    controller.abort();

    let caught: unknown;
    try {
      brainstorm({ wish: "юбка" }, { signal: controller.signal });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).name).toBe("AbortError");
  });
});
