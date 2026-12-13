// @vitest-environment node

import { readRegistry } from "@shveyka/core/registry/registry";
import { describe, expect, it } from "vitest";
import { coverageSnapshot, gatesSnapshot, visualSnapshot } from "./truth";

/**
 * Витрина правды: числа для страницы `/truth`.
 *
 * Проверяется главное: всё приходит из реестров, а гейт без замера честно
 * остаётся без чисел.
 */

describe("витрина правды", () => {
  it("гейты без замера остаются без чисел", () => {
    const gates = gatesSnapshot();
    const notMeasured = gates.gates.filter((gate) => gate.n === 0);
    expect(notMeasured.length).toBeGreaterThan(0);
    for (const gate of notMeasured) {
      expect(gate.dr).toBeNull();
      expect(gate.fpr).toBeNull();
      expect(gate.status).toBe("not-measured");
    }
    expect(gates.measuredCount).toBeLessThan(gates.totalCount);
  });

  it("измеренные гейты несут DR, FPR и число примеров", () => {
    const gates = gatesSnapshot();
    const measured = gates.gates.filter((gate) => gate.n > 0);
    expect(measured.length).toBeGreaterThan(0);
    for (const gate of measured) {
      expect(gate.dr).not.toBeNull();
      expect(gate.fpr).not.toBeNull();
      expect(gate.n).toBeGreaterThan(0);
    }
  });

  it("покрытие форм совпадает с реестром", () => {
    const registry = readRegistry<{
      garments: Record<string, { coverage: number; pieces: number; attached: number }>;
    }>("graph-coverage.json");
    const snapshot = coverageSnapshot();
    expect(snapshot.rows.length).toBe(Object.keys(registry.garments).length);
    for (const row of snapshot.rows) {
      const entry = registry.garments[row.key];
      expect(entry).toBeDefined();
      expect(row.coverage).toBe(entry.coverage);
      expect(row.pieces).toBe(entry.pieces);
      expect(row.attached).toBe(entry.attached);
    }
    // Форм без швов быть должно: иначе строка «проверить нечем» была бы
    // пустым обещанием.
    expect(snapshot.unverifiedCount).toBeGreaterThan(0);
  });

  it("классы дефектов без замера опубликованы с причиной", () => {
    // «Слепых пятен нет» читается как «мы всё проверяем». Если часть классов
    // дефектов не измерена вовсе, витрина обязана говорить и об этом — иначе
    // счётчик DR выглядит лучше, чем он есть.
    const registry = readRegistry<{
      method?: {
        mutations?: { id: string; measured?: boolean; note?: string }[];
      };
    }>("gate-efficacy.json");
    const unmeasuredInRegistry = (registry.method?.mutations ?? []).filter(
      (mutation) => mutation.measured === false
    );
    const snapshot = gatesSnapshot();

    expect(snapshot.unmeasuredMutations.length).toBe(unmeasuredInRegistry.length);
    expect(snapshot.unmeasuredMutations.length).toBeGreaterThan(0);
    for (const item of snapshot.unmeasuredMutations) {
      expect(item.note.length).toBeGreaterThan(0);
      expect(item.label.length).toBeGreaterThan(0);
    }
    const ids = snapshot.unmeasuredMutations.map((item) => item.id);
    for (const mutation of unmeasuredInRegistry) {
      expect(ids).toContain(mutation.id);
    }
  });

  it("визуальный контроль показан со своим статусом и порогом", () => {
    const visual = visualSnapshot();
    if (!visual.measured) {
      // Замера нет — это не «нулевой FPR», а отсутствие измерения: страница
      // обязана сказать об этом прямо, а не показать нули.
      expect(visual.status).toBe("not-measured");
      expect(visual.fpr).toBeNull();
      expect(visual.classes).toEqual([]);
      return;
    }
    expect(visual.model.length).toBeGreaterThan(0);
    expect(visual.fprThreshold).toBeGreaterThan(0);
    expect(visual.fpr).not.toBeNull();
    if (visual.excludedFromReleaseGate) {
      expect(visual.fpr as number).toBeGreaterThan(visual.fprThreshold as number);
    }
  });
});
