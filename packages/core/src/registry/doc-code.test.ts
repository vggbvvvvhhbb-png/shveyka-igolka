import { describe, expect, it } from "vitest";

import {
  checkDocCodeDivergence,
  countNumbered,
  normalizeLevel,
  parseBearingGates,
  parseGateCatalog,
} from "./doc-code";

/**
 * Расхождение прозы и кода (§13.2, дефект A8).
 *
 * Проверка, которая не может провалиться, ничего не проверяет, поэтому
 * отдельно проверяется, что разбор каталога ловит расхождение на
 * искусственном примере, а не только на живой конституции.
 */

/** Образец таблицы §8.1: две строки гейтов и разделитель. */
const FIXTURE = [
  "### 8.1 Гейты качества (единый каталог; нумерация сквозная)",
  "",
  "| #   | Гейт        | Норма          | Уровень      |",
  "| --- | ----------- | -------------- | ------------ |",
  "| 1   | Парные швы  | ≤ 2 мм         | error        |",
  "| 14  | Долевая     | угол по классу | warn → error |",
  "| 15  | Слепой A/B  | McNemar        | north star   |",
  "",
  "### 8.2 Тесты-сторожа",
  "",
  "1. Первый",
  "2. Второй",
].join("\n");

/** Образец списка несущих гейтов из §8.1. */
const BEARING_FIXTURE = [
  "### 8.1 Гейты качества",
  "",
  "**Несущие** (машинный agent-DoD): 1–6, 12–13, 21, 23–24, 31 (`manifest.loadBearingGates`).",
].join("\n");

describe("расхождение прозы и кода", () => {
  it("каталог гейтов читается из таблицы §8.1", () => {
    const gates = parseGateCatalog(FIXTURE);
    expect(gates.map((gate) => gate.id)).toEqual([1, 14, 15]);
    expect(gates[0].title).toBe("Парные швы");
    expect(gates[0].row).toContain("≤ 2 мм");
  });

  it("уровень из прозы приводится к виду манифеста", () => {
    expect(normalizeLevel("error")).toBe("error");
    expect(normalizeLevel("warn → error")).toBe("warn");
    expect(normalizeLevel("metric → warn")).toBe("metric");
    expect(normalizeLevel("north star")).toBe("north-star");
    expect(normalizeLevel("гейт релиза")).toBe("release-gate");
    expect(normalizeLevel("agent-DoD")).toBe("agent-dod");
  });

  it("нумерованный список раздела считается", () => {
    expect(countNumbered(FIXTURE, "### 8.2")).toBe(2);
    expect(countNumbered(FIXTURE, "### 8.1")).toBe(0);
  });

  it("список несущих гейтов разбирается из диапазонов", () => {
    expect(parseBearingGates(BEARING_FIXTURE)).toEqual([1, 2, 3, 4, 5, 6, 12, 13, 21, 23, 24, 31]);
  });

  it("каталог гейтов конституции совпадает с манифестом", () => {
    expect(checkDocCodeDivergence()).toEqual([]);
  });
});
