import { describe, expect, it } from "vitest";
import type { Segment } from "@shveyka/core/pattern/contracts";
import { dropSpurs } from "./spur";

/**
 * Вылет туда-обратно в контуре формы поставщика.
 *
 * FreeSewing склеивает контур детали путями, и склейка умеет возвращаться в
 * начало склеиваемого пути. У Cornelius так получается летка переда: контур
 * идёт `pW → flyTop`, а потом `flyTop → pW → flyTop`. Площади у такого
 * вылета нет, но в длину ребра он попадает целиком — и ребро, объявленное
 * рядом с леткой, меряется на 41,5 мм длиннее, чем на самом деле.
 */

const line = (ax: number, ay: number, bx: number, by: number, name?: string): Segment => ({
  kind: "line",
  a: { x: ax, y: ay },
  b: { x: bx, y: by },
  ...(name ? { name } : {}),
});

describe("Вылеты туда-обратно", () => {
  it("убирает отрезок, который сразу возвращается обратно", () => {
    const segments: Segment[] = [
      line(0, 0, 100, 0),
      line(100, 0, 150, 0),
      line(150, 0, 100, 0),
      line(100, 0, 0, 0),
    ];
    const result = dropSpurs(segments);
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual(segments[0]);
    expect(result[1]).toEqual(segments[3]);
  });

  it("оставляет контур без вылета как есть", () => {
    const segments: Segment[] = [line(0, 0, 100, 0), line(100, 0, 100, 100)];
    expect(dropSpurs(segments)).toEqual(segments);
  });

  it("не убирает настоящий выступ: он идёт по другой линии", () => {
    // Язычок: вышел из точки и вернулся в другую — площадь есть, вылета нет.
    const segments: Segment[] = [
      line(0, 0, 100, 0),
      line(100, 0, 100, 40),
      line(100, 40, 40, 40),
      line(40, 40, 0, 0),
    ];
    expect(dropSpurs(segments)).toEqual(segments);
  });

  it("не убирает почти совпавшую линию: расхождение больше допуска", () => {
    const segments: Segment[] = [line(0, 0, 100, 0), line(100, 0, 100.5, 0), line(100.5, 0, 0, 0)];
    expect(dropSpurs(segments)).toEqual(segments);
  });

  it("не трогает кривые: вылет на них не бывает", () => {
    const curve: Segment = {
      kind: "bezier",
      a: { x: 0, y: 0 },
      c1: { x: 50, y: 50 },
      c2: { x: 100, y: 50 },
      b: { x: 100, y: 0 },
    };
    const segments: Segment[] = [curve, line(100, 0, 0, 0)];
    expect(dropSpurs(segments)).toEqual(segments);
  });

  it("убирает вылет в середине контура, не теряя порядок остальных отрезков", () => {
    const segments: Segment[] = [
      line(0, 0, 10, 0, "a"),
      line(10, 0, 20, 0, "b"),
      line(20, 0, 10, 0, "c"),
      line(10, 0, 30, 0, "d"),
      line(30, 0, 40, 0, "e"),
    ];
    const result = dropSpurs(segments);
    // Вылет — это пара «b» и «c»: выход и обратный ход по одной линии.
    expect(result.map((segment) => segment.name)).toEqual(["a", "d", "e"]);
  });
});
