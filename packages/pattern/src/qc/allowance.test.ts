/**
 * Гейт 18: «припуск вменяем».
 *
 * Проверяются три физических свойства припуска:
 *
 * - митер вогнутой вершины (`ALLOWANCE_TOO_WIDE`) — вырез не должен исчезнуть
 *   из линии припуска;
 * - площадь полосы припуска (`ALLOWANCE_AREA`) — полоса на чертеже должна
 *   занимать ту же площадь, что и полоса заявленной ширины;
 * - сохранение конструктивных элементов (`ALLOWANCE_FEATURE_LOST`) — припуск
 *   не должен закрыть вытачку, надсечку или внутреннюю линию.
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

/**
 * Квадрат с вытачкой, вырезанной из верхнего края.
 *
 * Вытачка здесь настоящая: её вершина (50, 40) — вершина контура, а угол
 * между ногами — пустота в детали. Её полоса припуска может закрыть.
 */
function dartNotch(): Segment[] {
  return [
    line(0, 0, 100, 0),
    line(100, 0, 100, 100),
    line(100, 100, 55, 100),
    line(55, 100, 50, 40),
    line(50, 40, 45, 100),
    line(45, 100, 0, 100),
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
    const miter = issues.filter((issue) => issue.code === "ALLOWANCE_TOO_WIDE");
    expect(miter).toHaveLength(2);
    expect(miter[0].level).toBe("error");
    expect(miter[0].human).toMatch(/вырез из линии припуска исчез/);
    expect(miter[0].pieces).toEqual(["detail-1"]);
  });

  it("вырез шире припуска: митер лежит на границе, замечания нет", () => {
    // Вырез 40 мм, припуск 15 мм: полосы не накрывают друг друга, и вырез
    // остаётся вырезом.
    expect(checkAllowanceTooWide([piece(notched(70, 60, 30), 15)])).toEqual([]);
  });

  it("острый вогнутый угол: митер не проходит по пределу, но площадь полосы сходится", () => {
    // Клин 20°: митер длиннее предела, стык скругляется, и по митеру судить
    // нельзя. Но полоса припуска тут тоже смыкается (вырез 21 мм при припуске
    // 15 мм с каждой стороны), и площадь полосы это видно — в отличие от
    // митера, который на остром угле молчит.
    const issues = checkAllowanceTooWide([piece(wedge(10, 60), 15)]);
    expect(issues.filter((issue) => issue.code === "ALLOWANCE_TOO_WIDE")).toEqual([]);
    expect(issues.filter((issue) => issue.code === "ALLOWANCE_AREA").length).toBeGreaterThan(0);
  });

  it("узкий клин: полоса не смыкается, замечаний нет", () => {
    // Тот же клин, но припуск 5 мм: полосы не накрывают друг друга.
    expect(checkAllowanceTooWide([piece(wedge(10, 60), 5)])).toEqual([]);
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
    const issues = checkAllowanceTooWide([piece(notched(70, 60, 40), 15)]);
    expect(issues.filter((issue) => issue.code === "ALLOWANCE_TOO_WIDE")).toHaveLength(2);
  });
});

describe("площадь полосы припуска", () => {
  it("полоса смыкается сама с собой: объединение съело ткань", () => {
    // Вырез 20 мм при припуске 15 мм: полосы с двух сторон накрывают друг
    // друга, и напечатанная полоса занимает меньше, чем полоса заявленной
    // ширины. Ткани в обрезке будет меньше, чем на чертеже.
    //
    // Съеденное измеряется двумя правилами заливки одного и того же отложенного
    // пути: по ненулевому — объединение (что напечатано), по чётному — ткань,
    // покрытая один раз. Разница между ними и есть потерянная ткань.
    const issues = checkAllowanceTooWide([piece(notched(60, 60, 40), 15)]);
    const area = issues.filter((issue) => issue.code === "ALLOWANCE_AREA");
    expect(area.length).toBeGreaterThan(0);
    expect(area[0].level).toBe("error");
    expect(area[0].human).toMatch(/объединение полос припуска съело \d+ мм²/);
    expect(area[0].pieces).toEqual(["detail-1"]);
  });

  it("широкая полоса без смыкания: площадь сходится, замечания нет", () => {
    // Тот же квадрат, но без выреза: полоса ни с чем не смыкается, и её
    // площадь равна площади полосы заявленной ширины.
    const square: Segment[] = [
      line(0, 0, 100, 0),
      line(100, 0, 100, 100),
      line(100, 100, 0, 100),
      line(0, 100, 0, 0),
    ];
    expect(checkAllowanceTooWide([piece(square, 15)])).toEqual([]);
  });

  it("припуск ушёл внутрь детали: полоса не добавляет ткани", () => {
    // Отрицательный припуск — полоса строится внутрь детали. Напечатанная
    // деталь окажется больше вырезанной, и это уже другой крой.
    const square: Segment[] = [
      line(0, 0, 100, 0),
      line(100, 0, 100, 100),
      line(100, 100, 0, 100),
      line(0, 100, 0, 0),
    ];
    const issues = checkAllowanceTooWide([piece(square, -10)]);
    const area = issues.filter((issue) => issue.code === "ALLOWANCE_AREA");
    expect(area.length).toBeGreaterThan(0);
    expect(area[0].human).toMatch(/ушёл внутрь детали/);
  });
});

describe("припуск не съедает конструктивные элементы", () => {
  it("вытачка, вырезанная из контура: пустота вытачки закрыта припуском", () => {
    // Вытачка вырезана из верхнего края: её вершина (50, 40) — вершина
    // контура, а угол между ногами — пустота в детали. Припуск 15 мм
    // перекрывает пустоту, и вытачки на чертеже не видно.
    const withDart = piece(dartNotch(), 15);
    withDart.darts = [
      {
        apex: { x: 50, y: 40 },
        legs: [
          { x: 55, y: 100 },
          { x: 45, y: 100 },
        ],
        widthMm: 10,
      },
    ];
    const issues = checkAllowanceTooWide([withDart]);
    const lost = issues.filter((issue) => issue.code === "ALLOWANCE_FEATURE_LOST");
    expect(lost.length).toBeGreaterThan(0);
    expect(lost[0].level).toBe("error");
    expect(lost[0].human).toMatch(/закрыл вытачку/);
    expect(lost[0].pieces).toEqual(["detail-1"]);
  });

  it("узкий припуск: пустота вытачки осталась, замечания нет", () => {
    // Тот же контур, но припуск 2 мм: полоса не доходит до вершины вытачки,
    // и вытачка на чертеже осталась.
    const withDart = piece(dartNotch(), 2);
    withDart.darts = [
      {
        apex: { x: 50, y: 40 },
        legs: [
          { x: 55, y: 100 },
          { x: 45, y: 100 },
        ],
        widthMm: 10,
      },
    ];
    expect(checkAllowanceTooWide([withDart])).toEqual([]);
  });

  it("надсечка не помещается в полосу припуска: метка уходит за печать", () => {
    // Насечка рисуется поперёк края: половина её уходит в припуск. При
    // припуске 2 мм половина насечки (4 мм) оказывается за печатным краем.
    const square: Segment[] = [
      line(0, 0, 100, 0),
      line(100, 0, 100, 100),
      line(100, 100, 0, 100),
      line(0, 100, 0, 0),
    ];
    const withNotch = piece(square, 2);
    withNotch.outline = withNotch.outline.map((segment) => ({ ...segment, name: "side" }));
    withNotch.notches = [{ edge: "side", t: 0.5, pair: "бок" }];
    const issues = checkAllowanceTooWide([withNotch]);
    const lost = issues.filter((issue) => issue.code === "ALLOWANCE_FEATURE_LOST");
    expect(lost.length).toBeGreaterThan(0);
    expect(lost[0].human).toMatch(/не вмещает надсечку/);
  });

  it("широкая полоса: надсечка помещается, замечаний нет", () => {
    // Тот же контур с припуском 10 мм: насечка целиком лежит в полосе.
    const square: Segment[] = [
      line(0, 0, 100, 0),
      line(100, 0, 100, 100),
      line(100, 100, 0, 100),
      line(0, 100, 0, 0),
    ];
    const withNotch = piece(square, 10);
    withNotch.outline = withNotch.outline.map((segment) => ({ ...segment, name: "side" }));
    withNotch.notches = [{ edge: "side", t: 0.5, pair: "бок" }];
    expect(checkAllowanceTooWide([withNotch])).toEqual([]);
  });

  it("внутренняя линия ушла за печатный край: её не видно", () => {
    // Припуск ушёл внутрь детали: внутренняя линия у самого края оказалась
    // вне напечатанной полосы.
    const square: Segment[] = [
      line(0, 0, 100, 0),
      line(100, 0, 100, 100),
      line(100, 100, 0, 100),
      line(0, 100, 0, 0),
    ];
    const withLine = piece(square, -10);
    withLine.internalLines = [{ from: { x: 5, y: 50 }, to: { x: 95, y: 50 }, kind: "талия" }];
    const issues = checkAllowanceTooWide([withLine]);
    const lost = issues.filter((issue) => issue.code === "ALLOWANCE_FEATURE_LOST");
    expect(lost.length).toBeGreaterThan(0);
    expect(lost[0].human).toMatch(/внутренняя линия/);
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
