import { describe, expect, it } from "vitest";

import {
  FREESEWING_DERIVED_MEASURE_MAP,
  FREESEWING_DERIVED_MEASUREMENTS,
  FREESEWING_MEASURE_MAP,
  mapMeasurementsToFreesewing,
} from "./measure-map";

/**
 * Проверка карты мерок.
 *
 * Карта мерок — это перевод, а не таблица строк. Поэтому у каждой записи
 * обязаны быть единица, направление, роль и способ перевода: без них
 * перевод мерок — это переименование, а смешение угла с дугой даёт выкройку,
 * которая проходит проверки и не сшивается (FS-6, FS-7).
 */

describe("Карта мерок поставщика", () => {
  it("у каждой записи есть единица, направление, роль и способ перевода", () => {
    for (const [ourKey, entry] of Object.entries(FREESEWING_MEASURE_MAP)) {
      expect(entry.unit, ourKey).toBe("mm");
      expect(entry.direction, ourKey).not.toBe("");
      expect(entry.role, ourKey).toBe("base");
      expect(["direct", "renamed", "derived"], ourKey).toContain(entry.derivation);
    }
  });

  it("отмечает производные мерки и не инъецирует их", () => {
    // Производные мерки выводит поставщик: их нельзя передавать (FS-6).
    expect(FREESEWING_DERIVED_MEASUREMENTS.length).toBeGreaterThan(0);
    for (const key of FREESEWING_DERIVED_MEASUREMENTS) {
      const spec = FREESEWING_DERIVED_MEASURE_MAP[key];
      expect(spec, key).toBeDefined();
      expect(spec.unit, key).toBe("mm");
      expect(spec.direction, key).toBe("arc");
      expect(spec.formula.length, key).toBeGreaterThan(0);
      expect(spec.inputs.length, key).toBeGreaterThan(0);
    }
    const mapping = mapMeasurementsToFreesewing({ seatFrontArc: 480 });
    expect(mapping.mapped.seatFrontArc).toBeUndefined();
    expect(mapping.derived).toContain("seatFrontArc");
  });

  it("переводит нашу мерку в словарь поставщика и помечает потерю точности", () => {
    const mapping = mapMeasurementsToFreesewing(
      { bust: 900, underarmLength: 200 },
      {
        measureMapChest: 0,
        measureMapWaistToArmpit: 20,
      }
    );
    expect(mapping.mapped.chest).toBe(900);
    expect(mapping.mapped.bust).toBe(900);
    expect(mapping.mapped.waistToArmpit).toBe(200);
    const loss = mapping.lossy.find((item) => item.to === "chest");
    expect(loss).toBeDefined();
    expect(loss?.toleranceMm).toBe(0);
  });

  it("не даёт переводу перебить мерку, заданную прямо в словаре поставщика", () => {
    const mapping = mapMeasurementsToFreesewing({ bust: 900, chest: 940 });
    // Прямое значение поставщика важнее нашего перевода: иначе перевод молча
    // заменил бы его и ошибка уехала бы незамеченной.
    expect(mapping.mapped.chest).toBe(940);
    expect(mapping.mapped.bust).toBe(940);
    // Перевода не было — значит, и потери точности не было.
    expect(mapping.lossy.some((item) => item.to === "chest")).toBe(false);
  });
});
