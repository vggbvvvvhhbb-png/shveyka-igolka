import { describe, expect, it } from "vitest";
import {
  buildFallbackBlock,
  suggestNearest,
  SOFT_REFUSAL_RULE,
  CLASS_SUBSTITUTION_RULE,
  type PoolEntry,
} from "./fallback";

describe("suggestNearest", () => {
  const pool: PoolEntry[] = [
    { kind: "fabric", slug: "denim", name: "Джинсовая ткань", aliases: ["деним"] },
    { kind: "fabric", slug: "linen", name: "Лён" },
    { kind: "seam", slug: "plain", name: "Стачной шов" },
  ];

  it("находит ближайшее по основе слова", () => {
    expect(suggestNearest("как шить джинсу", pool).map((e) => e.slug)).toEqual(["denim"]);
  });

  it("пустой вопрос и незнакомые слова не дают подсказок", () => {
    expect(suggestNearest("", pool)).toEqual([]);
    expect(suggestNearest("космос", pool)).toEqual([]);
  });

  it("подсказок не больше лимита", () => {
    expect(suggestNearest("джинса лён шов", pool, 2)).toHaveLength(2);
  });
});

describe("buildFallbackBlock", () => {
  it("пустой блок без вариантов", () => {
    expect(buildFallbackBlock([])).toBe("");
  });

  it("в блоке есть название и slug записи", () => {
    const block = buildFallbackBlock([{ kind: "fabric", slug: "denim", name: "Джинсовая ткань" }]);
    expect(block).toContain("Джинсовая ткань");
    expect(block).toContain("slug: denim");
  });
});

describe("класс изделия не подменяется", () => {
  const pool: PoolEntry[] = [
    {
      kind: "project",
      slug: "skirt-elastic-waist",
      name: "Юбка на резинке",
      garmentClass: "elastic-skirt",
    },
    { kind: "fabric", slug: "poplin-cotton", name: "Хлопок поплин" },
  ];

  it("на вопрос про юбку-карандаш не предлагает юбку на резинке", () => {
    const nearest = suggestNearest("юбка карандаш", pool);
    expect(nearest.map((e) => e.slug)).not.toContain("skirt-elastic-waist");
  });

  it("на вопрос про юбку на резинке предлагает именно её", () => {
    const nearest = suggestNearest("юбка на резинке", pool);
    expect(nearest.map((e) => e.slug)).toContain("skirt-elastic-waist");
  });

  it("блок прямо говорит, что такого изделия в базе нет", () => {
    const block = buildFallbackBlock(suggestNearest("юбка карандаш", pool), {
      requestedClass: "pencil-skirt",
    });
    expect(block).toContain("Юбка-карандаш");
    expect(block).toContain("В базе такого изделия нет");
    expect(block).not.toContain("Юбка на резинке");
  });

  it("материалы и швы предлагать можно: они не заменяют изделие", () => {
    const withFabric: PoolEntry[] = [
      { kind: "fabric", slug: "poplin-cotton", name: "Хлопок поплин" },
    ];
    const nearest = suggestNearest("юбка карандаш поплин", withFabric);
    expect(nearest.map((e) => e.slug)).toContain("poplin-cotton");
  });

  it("запись, сама называющая нужное изделие, остаётся", () => {
    const withPillowcase: PoolEntry[] = [
      {
        kind: "project",
        slug: "bedding-set-full",
        name: "Постельный комплект (пододеяльник, простыня, 2 наволочки)",
        garmentClass: "bedding",
      },
    ];
    expect(suggestNearest("наволочка", withPillowcase).map((e) => e.slug)).toContain(
      "bedding-set-full"
    );
  });
});

describe("CLASS_SUBSTITUTION_RULE", () => {
  it("правило запрещает выдавать изделие другого класса за замену", () => {
    expect(CLASS_SUBSTITUTION_RULE).toContain("другого класса");
  });
});

describe("SOFT_REFUSAL_RULE", () => {
  it("правило просит уточнить, а не просто отказать", () => {
    expect(SOFT_REFUSAL_RULE).toContain("уточняющий вопрос");
    expect(SOFT_REFUSAL_RULE).not.toContain("В каталоге Швейки этого нет");
  });
});
