/**
 * Гейт 18, вторая половина: «припуск шире возможностей детали».
 *
 * Проверка ловит случай, который после объединения припуска перестал ловиться:
 * узкий вырез, который припуск шире выреза, — вырез исчезает из линии
 * припуска, и кроить по такому чертежу нечем.
 */

import { describe, expect, it } from "vitest";
import type { PatternPiece, Segment } from "@shveyka/core/pattern/contracts";
import { checkAllowanceTooWide } from "./allowance";
import { buildPatternSet } from "../build";
import { pathArea } from "../geometry/path";
import { offsetPath } from "../geometry/offset";

/** Прямая сторона детали. */
function line(ax: number, ay: number, bx: number, by: number): Segment {
  return { kind: "line", a: { x: ax, y: ay }, b: { x: bx, y: by } };
}

/** Деталь с заданным контуром и припуском. */
function piece(outline: Segment[], allowanceMm: number): PatternPiece {
  return {
    id: "detail-1",
    name: "Деталь",
    outline,
    seamAllowance: { mm: allowanceMm },
    grain: { from: { x: 0, y: 0 }, to: { x: 10, y: 0 } },
    notches: [],
    darts: [],
    cutCount: 1,
    onFold: false,
    pieceNumber: 1,
    recipeRef: null,
  };
}

/**
 * Квадрат 100×100 с вырезом сверху.
 *
 * Вырез идёт от верхнего края вниз: `right` и `left` — его края, `depth` —
 * глубина. Вырез с плоским дном даёт две вогнутые вершины — углы его дна.
 */
function notched(right: number, depth: number, left: number): Segment[] {
  return [
    line(0, 0, 100, 0),
    line(100, 0, 100, 100),
    line(100, 100, right, 100),
    line(right, 100, right, 100 - depth),
    line(right, 100 - depth, left, 100 - depth),
    line(left, 100 - depth, left, 100),
    line(left, 100, 0, 100),
    line(0, 100, 0, 0),
  ];
}

/** Клин: вырез под углом, вершина внизу. */
function wedge(halfAngleDeg: number, depth: number): Segment[] {
  const alpha = (halfAngleDeg * Math.PI) / 180;
  const half = depth * Math.tan(alpha);
  return [
    line(0, 0, 100, 0),
    line(100, 0, 100, 100),
    line(100, 100, 50 + half, 100),
    line(50 + half, 100, 50, 100 - depth),
    line(50, 100 - depth, 50 - half, 100),
    line(50 - half, 100, 0, 100),
    line(0, 100, 0, 0),
  ];
}

describe("припуск шире возможностей детали", () => {
  it("узкий вырез: митер вогнутой вершины ушёл внутрь припуска", () => {
    // Вырез 20 мм, припуск 15 мм: полосы с двух сторон накрывают друг друга,
    // вырез в припуске исчезает, и кроить по такому чертежу нечем.
    const issues = checkAllowanceTooWide([piece(notched(60, 60, 40), 15)]);
    expect(issues).toHaveLength(2);
    expect(issues[0].code).toBe("ALLOWANCE_TOO_WIDE");
    expect(issues[0].level).toBe("error");
    expect(issues[0].human).toMatch(/вырез из линии припуска исчез/);
    expect(issues[0].pieces).toEqual(["detail-1"]);
  });

  it("вырез шире припуска: митер лежит на границе, замечания нет", () => {
    // Вырез 40 мм, припуск 15 мм: полосы не накрывают друг друга, и вырез
    // остаётся вырезом.
    expect(checkAllowanceTooWide([piece(notched(70, 60, 30), 15)])).toEqual([]);
  });

  it("острый вогнутый угол: митер не проходит по пределу, замечания нет", () => {
    // Клин 20°: митер длиннее предела, стык скругляется, и митер ничего не
    // говорит о ширине припуска.
    expect(checkAllowanceTooWide([piece(wedge(10, 60), 15)])).toEqual([]);
  });

  it("сгиб ломаной: вершина почти прямая, замечания нет", () => {
    // Тот же квадрат, но с крошечным выступом на верхнем краю: вершина
    // поворачивает на доли градуса, и такой митер — шум построения.
    const outline: Segment[] = [
      line(0, 0, 100, 0),
      line(100, 0, 100, 100),
      line(100, 100, 60, 100),
      line(60, 100, 50, 99.9),
      line(50, 99.9, 40, 100),
      line(40, 100, 0, 100),
      line(0, 100, 0, 0),
    ];
    expect(checkAllowanceTooWide([piece(outline, 15)])).toEqual([]);
  });

  it("деталь без припуска не проверяется", () => {
    expect(checkAllowanceTooWide([piece(notched(60, 60, 40), 0)])).toEqual([]);
  });

  it("ребро без припуска: судить не о чем", () => {
    // У юбки-солнца по сгибу припуска нет вовсе. Там, где сходятся два ребра
    // без припуска, «шире детали» не значит ничего: припуска не было — нечего
    // и сравнивать с деталью.
    const detail = piece(notched(60, 60, 40), 10);
    detail.seamAllowance = { mm: 10, perEdge: { notch: 0 } };
    detail.outline = detail.outline.map((segment, index) =>
      index >= 3 && index <= 5 ? { ...segment, name: "notch" } : segment
    );
    expect(checkAllowanceTooWide([detail])).toEqual([]);
  });

  it("вырез ровно в два припуска: прорези уже нет — замечание есть", () => {
    // Вырез 30 мм при припуске 15 мм: полосы с двух сторон смыкаются, и
    // прорезь между ними исчезает — вырезать её нечем.
    expect(checkAllowanceTooWide([piece(notched(70, 60, 40), 15)])).toHaveLength(2);
  });
});

describe("припуск шире возможностей детали: настоящие изделия", () => {
  const TORSO: Record<string, number> = {
    neckGirth: 360,
    bust: 900,
    waist: 700,
    hip: 980,
    backLength: 420,
    backWidth: 380,
    shoulderLength: 130,
    armholeDepth: 210,
    waistToKnee: 480,
  };
  const TROUSERS: Record<string, number> = {
    waist: 700,
    hip: 980,
    waistToKnee: 480,
    trouserFrontLength: 1020,
    trouserKneeLength: 620,
    trouserBottomWidth: 380,
    trouserCrotchDepth: 280,
  };

  it("жакет, рубашка и брюки: замечаний нет", () => {
    const garments = [
      {
        garment: "jacket",
        measurements: TORSO,
        spec: {
          garment: "jacket",
          silhouette: "straight",
          waistFinish: "band",
          dartPlacement: "none",
          sleeve: "none",
          collar: "none",
          closure: "none",
          lengthMm: 700,
          easeProfile: "classic",
          seamAllowanceMm: 10,
        },
      },
      {
        garment: "nightgown",
        measurements: TORSO,
        spec: {
          garment: "nightgown",
          silhouette: "aline",
          waistFinish: "band",
          dartPlacement: "none",
          sleeve: "none",
          collar: "none",
          closure: "none",
          lengthMm: 1250,
          easeProfile: "classic",
          seamAllowanceMm: 10,
        },
      },
      {
        garment: "trousers",
        measurements: TROUSERS,
        spec: {
          garment: "trousers",
          silhouette: "straight",
          waistFinish: "band",
          dartPlacement: "none",
          sleeve: "none",
          collar: "none",
          closure: "none",
          lengthMm: 1020,
          easeProfile: "classic",
          seamAllowanceMm: 10,
        },
      },
    ] as const;

    for (const entry of garments) {
      const set = buildPatternSet({ spec: entry.spec, measurements: entry.measurements });
      expect(checkAllowanceTooWide(set.pieces), entry.garment).toEqual([]);
    }
  });
});

describe("объединение припуска и митер", () => {
  it("узкий вырез действительно исчезает из линии припуска", () => {
    // Проверка, на которой стоит сигнал: после объединения выреза в линии
    // припуска нет, и площадь припуска равна прямоугольнику.
    const allowance = offsetPath(notched(60, 60, 40), 15);
    expect(pathArea(allowance)).toBeCloseTo(130 * 130, 6);
  });
});
