import { describe, expect, it } from "vitest";
import type { Point, Segment } from "@shveyka/core/pattern/contracts";
import { translateEdgeNames, type SupplierNamedPath } from "./edges";

/**
 * Перевод имён рёбер формы поставщика.
 *
 * Проверяется то, что важно физически: ребро получает имя, только если
 * совпадает с контуром; внутренняя линия остаётся внутренней; построительный
 * путь ребром не становится.
 */

/** Прямая сторона детали. */
function line(a: Point, b: Point): Segment {
  return { kind: "line", a, b };
}

/** Прямоугольный контур детали: четыре стороны. */
function rectangleOutline(): Segment[] {
  return [
    line({ x: 0, y: 0 }, { x: 100, y: 0 }),
    line({ x: 100, y: 0 }, { x: 100, y: 200 }),
    line({ x: 100, y: 200 }, { x: 0, y: 200 }),
    line({ x: 0, y: 200 }, { x: 0, y: 0 }),
  ];
}

/** Прямая сторона как именованный путь поставщика. */
function path(name: string, a: Point, b: Point): SupplierNamedPath {
  return { name, segments: [line(a, b)] };
}

describe("перевод имён рёбер поставщика", () => {
  it("называет сторону, совпавшую с контуром", () => {
    const outline = rectangleOutline();
    const translation = translateEdgeNames(outline, [
      path("frontArmhole", { x: 0, y: 0 }, { x: 100, y: 0 }),
    ]);
    expect(translation.named).toContain("frontArmhole");
    expect(translation.outline[0].name).toBe("armhole-front");
    // Остальные стороны безымянны: поставщик имени для них не дал.
    expect(translation.outline[1].name).toBeUndefined();
  });

  it("внутреннюю линию ребром не считает", () => {
    const outline = rectangleOutline();
    const translation = translateEdgeNames(outline, [
      path("waist", { x: 0, y: 100 }, { x: 100, y: 100 }),
    ]);
    expect(translation.named).toHaveLength(0);
    expect(translation.internal).toContain("waist");
    expect(outline.every((segment) => segment.name === undefined)).toBe(true);
  });

  it("построительный путь ребром не считает", () => {
    const outline = rectangleOutline();
    const translation = translateEdgeNames(
      outline,
      [path("pathToSplit", { x: 0, y: 0 }, { x: 100, y: 0 })],
      {
        ignore: ["pathToSplit"],
      }
    );
    expect(translation.named).toHaveLength(0);
    expect(translation.outline[0].name).toBeUndefined();
  });

  it("частичное перекрытие режет контур и называет покрытую часть", () => {
    const outline = rectangleOutline();
    const translation = translateEdgeNames(outline, [
      path("frontArmhole", { x: 0, y: 0 }, { x: 50, y: 0 }),
    ]);
    // Сторона разрезана: покрытая половина — ребро, вторая половина — нет.
    expect(translation.outline).toHaveLength(5);
    expect(translation.outline[0].name).toBe("armhole-front");
    expect(translation.outline[1].name).toBeUndefined();
    // Геометрия при разрезе не поехала: общая длина контура та же.
    const length = (segments: Segment[]): number =>
      segments.reduce((sum, segment) => {
        if (segment.kind !== "line") return sum;
        return sum + Math.hypot(segment.b.x - segment.a.x, segment.b.y - segment.a.y);
      }, 0);
    expect(length(translation.outline)).toBeCloseTo(length(outline), 6);
  });

  it("унаследованное имя не переводится второй раз", () => {
    const outline = rectangleOutline();
    const translation = translateEdgeNames(
      outline,
      [
        {
          name: "armhole-front",
          ourName: "armhole-front",
          segments: [line({ x: 0, y: 0 }, { x: 100, y: 0 })],
        },
      ],
      { onlyUnnamed: true }
    );
    expect(translation.outline[0].name).toBe("armhole-front");
  });

  it("при наследовании уже названное ребро не переименовывается", () => {
    const outline = rectangleOutline();
    const translation = translateEdgeNames(
      outline,
      [
        {
          name: "armhole-front",
          ourName: "armhole-front",
          segments: [line({ x: 0, y: 0 }, { x: 100, y: 0 })],
        },
        { name: "hemBase", ourName: "hem", segments: [line({ x: 0, y: 0 }, { x: 100, y: 0 })] },
      ],
      { onlyUnnamed: true }
    );
    expect(translation.outline[0].name).toBe("armhole-front");
  });

  it("перевод не меняет геометрию контура", () => {
    const outline = rectangleOutline();
    const before = outline.map((segment) =>
      segment.kind === "line" ? `${segment.a.x},${segment.a.y}-${segment.b.x},${segment.b.y}` : ""
    );
    const translation = translateEdgeNames(outline, [
      path("frontArmhole", { x: 0, y: 0 }, { x: 100, y: 0 }),
    ]);
    const after = translation.outline.map((segment) =>
      segment.kind === "line" ? `${segment.a.x},${segment.a.y}-${segment.b.x},${segment.b.y}` : ""
    );
    expect(after).toEqual(before);
  });
});
