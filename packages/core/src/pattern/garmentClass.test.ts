import { describe, expect, it } from "vitest";
import { buildFallbackBlock, suggestNearest, type PoolEntry } from "../ai/fallback";
import {
  GARMENT_CLASSES,
  GARMENT_CLASS_IDS,
  detectGarmentClass,
  garmentClassOfCatalogType,
  hasCatalogGarment,
  isClassCompatible,
  normalizeClassText,
  type GarmentClassId,
} from "./garmentClass";

describe("normalizeClassText", () => {
  it("приводит регистр, «ё» и дефисы к общему виду", () => {
    expect(normalizeClassText("Юбка-Карандаш")).toBe("юбка карандаш");
    expect(normalizeClassText("Ёлка")).toBe("елка");
    expect(normalizeClassText("  Платье   А-силуэта ")).toBe("платье а силуэта");
  });
});

describe("detectGarmentClass", () => {
  it("узнаёт юбку-карандаш", () => {
    expect(detectGarmentClass("Хочу юбку-карандаш")).toBe("pencil-skirt");
    expect(detectGarmentClass("юбка карандаш")).toBe("pencil-skirt");
  });

  it("не путает юбку-карандаш с юбкой на резинке", () => {
    // Разные изделия: «на резинке» — это про крой, а не про форму.
    expect(detectGarmentClass("Юбка на резинке")).toBe("elastic-skirt");
    expect(detectGarmentClass("Юбка-карандаш на резинке")).toBe("pencil-skirt");
  });

  it("узнаёт остальные названные классы", () => {
    expect(detectGarmentClass("Платье А-силуэта")).toBe("a-line-dress");
    expect(detectGarmentClass("сшить платье а силуэт")).toBe("a-line-dress");
    expect(detectGarmentClass("Юбка клиньевая")).toBe("gored-skirt");
    expect(detectGarmentClass("Жакет приталенный")).toBe("fitted-jacket");
  });

  it("не выдумывает класс, когда изделие не названо", () => {
    expect(detectGarmentClass("юбка")).toBeNull();
    expect(detectGarmentClass("платье")).toBeNull();
    expect(detectGarmentClass("что сшить из льна")).toBeNull();
    expect(detectGarmentClass("")).toBeNull();
  });

  it("классы изделий каталога тоже узнаются", () => {
    expect(detectGarmentClass("наволочка классическая")).toBe("pillowcase");
    expect(detectGarmentClass("блузка с втачным рукавом")).toBe("blouse");
    expect(detectGarmentClass("шторы на шторной ленте")).toBe("curtains");
  });
});

describe("связь с каталогом", () => {
  it("по типу изделия находит класс", () => {
    expect(garmentClassOfCatalogType("skirt_elastic")).toBe("elastic-skirt");
    expect(garmentClassOfCatalogType("dress_straight")).toBe("straight-dress");
    expect(garmentClassOfCatalogType("pillowcase")).toBe("pillowcase");
    expect(garmentClassOfCatalogType("неизвестный")).toBeNull();
  });

  it("у названных классов без записи в базе честно нет каталожной записи", () => {
    const withoutEntry: GarmentClassId[] = [
      "pencil-skirt",
      "gored-skirt",
      "a-line-dress",
      "fitted-jacket",
    ];
    for (const id of withoutEntry) {
      expect(hasCatalogGarment(id)).toBe(false);
    }
    expect(hasCatalogGarment("elastic-skirt")).toBe(true);
  });

  it("в словаре нет подсказки, которая значит два разных изделия", () => {
    // Одна подсказка на два класса означала бы, что замысел разбирается
    // случайно: порядок словаря решил бы, чью юбку человек получит.
    const owner = new Map<string, string>();
    for (const id of GARMENT_CLASS_IDS) {
      for (const hint of GARMENT_CLASSES[id].hints) {
        const key = normalizeClassText(hint);
        expect(owner.get(key) ?? id).toBe(id);
        owner.set(key, id);
      }
    }
  });
});

/**
 * Замысла из отзыва 08.12.2026.
 *
 * Ирина шила по выкройкам из этого проекта и сказала «по этому нельзя
 * сшить». Каждый её замысел должен узнаваться по классу, а запись соседнего
 * класса не должна предлагаться вместо запрошенного: подмена класса — это
 * ровно та поломка, из-за которой платье получалось «не то».
 */
describe("замысла Ирины: класс узнаётся и не подменяется", () => {
  /** Замысел и класс, который человек на самом деле назвал. */
  const cases: { intent: string; expected: GarmentClassId }[] = [
    { intent: "Постройте выкройки юбки-карандаш", expected: "pencil-skirt" },
    { intent: "Постройте выкройки платья А силуэта", expected: "a-line-dress" },
    { intent: "Покажи выкройки жакета из базы", expected: "fitted-jacket" },
    { intent: "Юбка клиньевая из базы", expected: "gored-skirt" },
    { intent: "Постройте платье-рубашка", expected: "shirt-dress" },
  ];

  /** Записи соседних классов: именно их выдавали вместо запрошенного. */
  const neighbors: PoolEntry[] = [
    {
      kind: "project",
      slug: "skirt-elastic-waist",
      name: "Юбка на резинке",
      garmentClass: "elastic-skirt",
    },
    {
      kind: "project",
      slug: "straight-dress-basic",
      name: "Простое прямое платье",
      garmentClass: "straight-dress",
    },
    {
      kind: "project",
      slug: "blouse-with-sleeves-cuffs",
      name: "Блузка с рукавом и манжетами",
      garmentClass: "blouse",
    },
  ];

  it("каждый замысел узнаётся по своему классу", () => {
    for (const { intent, expected } of cases) {
      expect(detectGarmentClass(intent), intent).toBe(expected);
    }
  });

  it("запись соседнего класса не подходит ни к одному замыслу", () => {
    for (const { intent, expected } of cases) {
      for (const neighbor of neighbors) {
        expect(
          isClassCompatible(expected, { name: neighbor.name, garmentClass: neighbor.garmentClass }),
          `${intent} / ${neighbor.name}`
        ).toBe(false);
      }
    }
  });

  it("мягкий отказ говорит, что изделия нет, и не подставляет чужое", () => {
    for (const { intent, expected } of cases) {
      const suggestions = suggestNearest(intent, neighbors);
      expect(
        suggestions.map((entry) => entry.name),
        intent
      ).toEqual([]);

      const block = buildFallbackBlock(suggestions, { requestedClass: expected });
      expect(block, intent).toContain("В базе такого изделия нет");
      expect(block, intent).toContain("Изделие другого класса за замену не выдавай");
      for (const neighbor of neighbors) {
        expect(block, intent).not.toContain(neighbor.name);
      }
    }
  });

  it("у платья-рубашки нет записи в базе: «Простое прямое платье» — другое изделие", () => {
    // Платье-рубашка застёгивается вперёд и имеет воротник; «Простое прямое
    // платье» — на потайной молнии. Это два изделия, и одно не заменяет другое.
    expect(hasCatalogGarment("shirt-dress")).toBe(false);
    expect(
      isClassCompatible("shirt-dress", {
        name: "Простое прямое платье",
        garmentClass: "straight-dress",
      })
    ).toBe(false);
    expect(
      isClassCompatible("straight-dress", {
        name: "Платье-рубашка на пуговицах",
        garmentClass: "shirt-dress",
      })
    ).toBe(false);
  });
});
