import { describe, expect, it } from "vitest";

import { FREESEWING_TRAP_IDS, readTrapMap, trapCoverage, type TrapMap } from "./traps";
import { CONTRACT_CASES } from "./contract-kit";

/**
 * Проверка карты ловушек поставщика.
 *
 * Карта — реестр, а не отчёт. Поэтому она проверяется наравне с кодом:
 * ловушка без сторожа — незакрытая ловушка, а сторож, файла которого нет,
 * сторожем не является (§4.1, §16.3).
 */

describe("Карта ловушек поставщика", () => {
  it("закрывает все ловушки FreeSewing из прозы", () => {
    const map = readTrapMap();
    const coverage = trapCoverage(map, FREESEWING_TRAP_IDS);
    expect(coverage.missing).toEqual([]);
    expect(map.traps.length).toBe(FREESEWING_TRAP_IDS.length);
  });

  it("не оставляет ловушку без сторожа", () => {
    const map = readTrapMap();
    for (const trap of map.traps) {
      expect(trap.guard.length).toBeGreaterThan(0);
      expect(trap.guardLocation.length).toBeGreaterThan(0);
      expect(trap.evidence.length).toBeGreaterThan(0);
      // Отложенная ловушка обязана называть причину: «отложим позже» — это
      // не причина, а способ забыть.
      if (trap.status === "deferred") {
        expect(trap.deferredReason ?? "").not.toBe("");
      }
    }
  });

  it("хранит сторожа в файлах, которые есть в репозитории", () => {
    const map = readTrapMap();
    const coverage = trapCoverage(map, FREESEWING_TRAP_IDS);
    expect(coverage.missingGuards).toEqual([]);
  });

  it("ссылается только на существующие проверки набора", () => {
    const map = readTrapMap();
    const known = new Set(CONTRACT_CASES.map((contractCase) => contractCase.id));
    for (const trap of map.traps) {
      for (const ref of trap.ctRefs) {
        expect(known.has(ref)).toBe(true);
      }
    }
  });

  it("не выдаёт частично закрытую ловушку за закрытую", () => {
    const map = readTrapMap();
    const partial = map.traps.filter((trap) => trap.status === "partial");
    // Частично закрытые ловушки должны быть видны в отчёте, а не спрятаны:
    // иначе «18 из 18 закрыты» означало бы «18 из 18 частично закрыты».
    for (const trap of partial) {
      expect(trap.evidence.length).toBeGreaterThan(0);
    }
    // Частично закрытая ловушка обязана говорить, чего именно не хватает.
    expect(partial.length).toBeGreaterThan(0);
  });

  it("различает ловушки по идентификатору", () => {
    const map: TrapMap = readTrapMap();
    const ids = map.traps.map((trap) => trap.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
