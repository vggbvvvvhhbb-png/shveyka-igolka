import { describe, expect, it } from "vitest";
import { MEASUREMENT_KEYS } from "./measurements";
import { ARCHETYPES, BLUEPRINTS, type ArchetypeId, type Blueprint } from "./archetypes";
import { measurementFormFor } from "./measurement-form";

/**
 * Каталог-тест: проверяет, что все схемы-основы (blueprints) консистентны.
 *
 * 1. Каждый параметр в части схемы объявлен в соответствующем архетипе.
 * 2. Каждая привязка к мерке (kind: "measurement") ссылается на известную мерку.
 * 3. Все мерки, требуемые схемой, собираются формой мерок для соответствующего изделия.
 *
 * Тест должен падать на текущем состоянии, так как:
 * - схема "shirt" требует backLength, armGirth, underarmLength, neckGirth,
 *   но форма "custom" (изделие по замыслу) собирает только waist, hip, bust, waistToKnee.
 */

describe("каталог схем-основ (blueprints)", () => {
  // Вспомогательная: собирает все ключи мерок, используемые в схеме
  function requiredMeasurements(blueprint: Blueprint): Set<string> {
    const keys = new Set<string>();
    for (const part of blueprint.parts) {
      for (const binding of Object.values(part.params)) {
        if (binding.kind === "measurement") {
          keys.add(binding.of);
        }
      }
    }
    return keys;
  }

  // Вспомогательная: получает форму мерок для схемы
  function formForBlueprint(blueprint: Blueprint) {
    // У брюк свой ключ, у остальных — custom
    if (blueprint.id === "trousers") {
      return measurementFormFor("trousers");
    }
    return measurementFormFor(null); // custom
  }

  it("у каждой схемы все параметры частей объявлены в архетипах", () => {
    for (const blueprint of Object.values(BLUEPRINTS)) {
      for (const part of blueprint.parts) {
        const archetype = ARCHETYPES[part.archetype as ArchetypeId];
        expect(archetype).toBeDefined();
        if (!archetype) continue;

        const archetypeParamNames = new Set(archetype.params.map((p) => p.name));
        for (const paramName of Object.keys(part.params)) {
          expect(archetypeParamNames).toContain(paramName);
        }
      }
    }
  });

  it("все привязки к меркам ссылаются на известные мерки", () => {
    const knownMeasurements = new Set(MEASUREMENT_KEYS);
    for (const blueprint of Object.values(BLUEPRINTS)) {
      for (const part of blueprint.parts) {
        for (const binding of Object.values(part.params)) {
          if (binding.kind === "measurement") {
            expect(knownMeasurements).toContain(binding.of);
          }
        }
      }
    }
  });

  it("все требуемые схемой мерки собираются формой мерок", () => {
    for (const blueprint of Object.values(BLUEPRINTS)) {
      const required = requiredMeasurements(blueprint);
      const form = formForBlueprint(blueprint);
      const formKeys = new Set(form.fields.map((f) => f.key));

      for (const key of required) {
        expect(formKeys).toContain(key);
      }
    }
  });

  it("форма мерок для custom-изделия покрывает хотя бы базовые мерки", () => {
    const form = measurementFormFor(null);
    const formKeys = new Set(form.fields.map((f) => f.key));

    // Базовые мерки, которые должны быть в любой форме
    expect(formKeys).toContain("waist");
    expect(formKeys).toContain("hip");
    expect(formKeys).toContain("bust");
    expect(formKeys).toContain("waistToKnee");
  });
});
