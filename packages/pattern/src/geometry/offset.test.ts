import { describe, expect, it } from "vitest";
import type { DesignSpec } from "@shveyka/core/pattern/contracts";
import { arcSegment, lineSegment, pathArea, pathIsClosed, pathLength, type Segment } from "./path";
import { offsetPath, offsetPathPerEdge, pathSelfIntersects, pathTouchesItself } from "./offset";
import { buildCircleSkirt } from "../recipes/circle-skirt";

/** Квадрат со стороной size. */
function square(size: number): Segment[] {
  return [
    lineSegment({ x: 0, y: 0 }, { x: size, y: 0 }),
    lineSegment({ x: size, y: 0 }, { x: size, y: size }),
    lineSegment({ x: size, y: size }, { x: 0, y: size }),
    lineSegment({ x: 0, y: size }, { x: 0, y: 0 }),
  ];
}

/** Квадрат с именами рёбер: низ, бок, верх, бок. */
function namedSquare(size: number): Segment[] {
  return [
    { kind: "line", a: { x: 0, y: 0 }, b: { x: size, y: 0 }, name: "hem" },
    { kind: "line", a: { x: size, y: 0 }, b: { x: size, y: size }, name: "side" },
    { kind: "line", a: { x: size, y: size }, b: { x: 0, y: size }, name: "top" },
    { kind: "line", a: { x: 0, y: size }, b: { x: 0, y: 0 }, name: "side" },
  ];
}

/** Круг из дуг. */
function circle(radius: number): Segment[] {
  const steps = 8;
  const segments: Segment[] = [];
  for (let i = 0; i < steps; i += 1) {
    const from = (i / steps) * Math.PI * 2;
    const to = ((i + 1) / steps) * Math.PI * 2;
    segments.push(arcSegment({ x: 0, y: 0 }, radius, from, to));
  }
  return segments;
}

describe("offset: припуск наружу", () => {
  it("у квадрата периметр растёт ровно на восемь припусков", () => {
    const before = pathLength(square(100));
    const after = pathLength(offsetPath(square(100), 10));
    expect(after - before).toBeCloseTo(80, 6);
  });

  it("у круга периметр растёт примерно на 2π·d", () => {
    const d = 10;
    const before = pathLength(circle(100));
    const after = pathLength(offsetPath(circle(100), d));
    expect(after - before).toBeCloseTo(2 * Math.PI * d, 0);
  });

  it("смещённый круг остаётся простым, без самопересечений", () => {
    const offset = offsetPath(circle(100), 10);
    const area = pathArea(offset);
    expect(area).toBeGreaterThan(0);
    // Площадь круга радиуса 110: π·110².
    expect(area).toBeCloseTo(Math.PI * 110 * 110, -2);
  });

  it("у квадрата после смещения остаётся площадь большего квадрата", () => {
    const offset = offsetPath(square(100), 10);
    expect(pathArea(offset)).toBeCloseTo(120 * 120, 6);
  });
});

describe("offset на детали юбки", () => {
  const spec: DesignSpec = {
    garment: "circle-skirt",
    silhouette: "circle",
    waistFinish: "none",
    dartPlacement: "none",
    sleeve: "none",
    collar: "none",
    closure: "none",
    lengthMm: 600,
    easeProfile: "classic",
    seamAllowanceMm: 10,
  };

  it("припуск на талии уходит внутрь круга, а на низу — наружу", () => {
    const pieces = buildCircleSkirt("circle", { waist: 700 }, spec, {
      modernEase: { waistMm: 40 },
      seamAllowanceMm: 10,
    });
    const outline = pieces[0].outline;
    const waist = outline.find((segment) => segment.name === "waist");
    const hem = outline.find((segment) => segment.name === "hem");
    const allowance = offsetPath(outline, 10);

    const allowanceWaist = allowance.find((segment) => segment.name === "waist");
    const allowanceHem = allowance.find((segment) => segment.name === "hem");

    expect(waist?.kind).toBe("arc");
    expect(hem?.kind).toBe("arc");
    // Радиус считается на сетке: точность — единица сетки (0,0001 мм).
    if (waist?.kind === "arc" && allowanceWaist?.kind === "arc") {
      expect(Math.abs(allowanceWaist.r - (waist.r - 10))).toBeLessThan(0.001);
    }
    if (hem?.kind === "arc" && allowanceHem?.kind === "arc") {
      expect(Math.abs(allowanceHem.r - (hem.r + 10))).toBeLessThan(0.001);
    }
  });

  it("припуск не ломает замкнутость контура", () => {
    const pieces = buildCircleSkirt("circle", { waist: 700 }, spec, {
      modernEase: { waistMm: 40 },
      seamAllowanceMm: 10,
    });
    const allowance = offsetPath(pieces[0].outline, 10);
    const first = allowance[0];
    const last = allowance[allowance.length - 1];
    if (first.kind === "line" && last.kind === "line") {
      const gap = Math.hypot(last.b.x - first.a.x, last.b.y - first.a.y);
      expect(gap).toBeLessThan(0.02);
    }
  });
});

describe("offset: припуск по разным рёбрам", () => {
  it("с одинаковыми припусками даёт ровно тот же контур, что и общий припуск", () => {
    // Общий код построения: разойтись поведение не должно.
    expect(offsetPathPerEdge(namedSquare(100), () => 10)).toEqual(offsetPath(namedSquare(100), 10));
  });

  it("у каждого ребра свой припуск", () => {
    const allowance = offsetPathPerEdge(namedSquare(100), (name) => (name === "hem" ? 30 : 10));
    const hem = allowance.find((segment) => segment.name === "hem");
    const top = allowance.find((segment) => segment.name === "top");
    expect(hem?.kind).toBe("line");
    expect(top?.kind).toBe("line");
    if (hem?.kind === "line" && top?.kind === "line") {
      // Низ отодвинут на 30 мм, верх — на 10 мм.
      expect(hem.a.y).toBeCloseTo(-30, 6);
      expect(top.a.y).toBeCloseTo(110, 6);
    }
  });

  it("ребро без своего припуска получает общий", () => {
    // Общий припуск подставляет вызывающий код — проверяем, что расстояние
    // спрашивается по имени ребра, а не по порядковому номеру.
    const distances: (string | undefined)[] = [];
    offsetPathPerEdge(namedSquare(100), (name) => {
      distances.push(name);
      return name === "hem" ? 30 : 10;
    });
    expect(distances).toEqual(["hem", "side", "top", "side"]);
  });

  it("на стыке рёбер с разными припусками контур остаётся замкнутым", () => {
    const allowance = offsetPathPerEdge(namedSquare(100), (name) => (name === "hem" ? 30 : 10));
    expect(pathIsClosed(allowance)).toBe(true);
    // Углов не остаётся: стык митером или срезом, но не дыра.
    const area = pathArea(allowance);
    expect(area).toBeGreaterThan(0);
  });

  it("стык рёбер с разными припусками не даёт длинного носа", () => {
    const allowance = offsetPathPerEdge(namedSquare(100), (name) => (name === "hem" ? 30 : 10));
    // Угол между низом (30 мм) и боком (10 мм): митер не должен отходить от
    // угла дальше, чем на двойной припуск.
    const hem = allowance.find((segment) => segment.name === "hem");
    const side = allowance.find((segment) => segment.name === "side" && segment.kind === "line");
    expect(hem?.kind).toBe("line");
    expect(side?.kind).toBe("line");
    if (hem?.kind === "line" && side?.kind === "line") {
      const corner = { x: 100, y: 0 };
      const joint = { x: hem.b.x, y: hem.b.y };
      const miter = Math.hypot(joint.x - corner.x, joint.y - corner.y);
      expect(miter).toBeLessThanOrEqual(2 * 30);
      expect(miter).toBeGreaterThan(0);
    }
  });

  it("припуск нулевой не двигает ребро", () => {
    const allowance = offsetPathPerEdge(namedSquare(100), (name) => (name === "hem" ? 0 : 10));
    const hem = allowance.find((segment) => segment.name === "hem");
    expect(hem?.kind).toBe("line");
    if (hem?.kind === "line") {
      expect(hem.a.y).toBeCloseTo(0, 6);
      expect(hem.b.y).toBeCloseTo(0, 6);
    }
  });
});

describe("offset: петли в припуске", () => {
  /**
   * Узкий вырез: две полосы припуска с его сторон накладываются друг на
   * друга — так ведёт себя горловина у воротника, когда вырез зажат.
   */
  function narrowWedge(): Segment[] {
    return [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: 40, y: 0 }, name: "a" },
      { kind: "line", a: { x: 40, y: 0 }, b: { x: 20, y: 30 }, name: "b" },
      { kind: "line", a: { x: 20, y: 30 }, b: { x: 0, y: 0 }, name: "c" },
    ];
  }

  it("припуск узкого угла не пересекает сам себя", () => {
    const allowance = offsetPath(narrowWedge(), 12);
    expect(pathSelfIntersects(allowance)).toBe(false);
    expect(pathTouchesItself(allowance)).toBe(false);
  });

  it("после объединения контур остаётся замкнутым", () => {
    const allowance = offsetPath(narrowWedge(), 12);
    expect(pathIsClosed(allowance)).toBe(true);
    expect(pathArea(allowance)).toBeGreaterThan(0);
  });

  it("объединение отбрасывает петлю, а не срезает угол", () => {
    // Прямой угол без петель: объединение не должно ничего менять.
    const square = offsetPath(
      [
        { kind: "line", a: { x: 0, y: 0 }, b: { x: 100, y: 0 } },
        { kind: "line", a: { x: 100, y: 0 }, b: { x: 100, y: 100 } },
        { kind: "line", a: { x: 100, y: 100 }, b: { x: 0, y: 100 } },
        { kind: "line", a: { x: 0, y: 100 }, b: { x: 0, y: 0 } },
      ],
      10
    );
    expect(pathArea(square)).toBeCloseTo(120 * 120, 6);
  });
});

describe("offset: стыки на сетке", () => {
  /**
   * Прямоугольник со скруглёнными нижними углами.
   *
   * Так устроен накладной карман: дуга входит в прямую по касанию, и на этом
   * стыке припуск сходится без зазора.
   */
  function roundedRectangle(width: number, height: number, radius: number): Segment[] {
    const x0 = 0;
    const x1 = width;
    const y0 = 0;
    const y1 = height;
    return [
      { kind: "line", a: { x: x0, y: y1 }, b: { x: x1, y: y1 }, name: "top" },
      { kind: "line", a: { x: x1, y: y1 }, b: { x: x1, y: y0 + radius }, name: "side" },
      {
        kind: "arc",
        center: { x: x1 - radius, y: y0 + radius },
        r: radius,
        from: 0,
        to: -Math.PI / 2,
        name: "corner",
      },
      { kind: "line", a: { x: x1 - radius, y: y0 }, b: { x: x0 + radius, y: y0 }, name: "bottom" },
      {
        kind: "arc",
        center: { x: x0 + radius, y: y0 + radius },
        r: radius,
        from: -Math.PI / 2,
        to: -Math.PI,
        name: "corner",
      },
      { kind: "line", a: { x: x0, y: y0 + radius }, b: { x: x0, y: y1 }, name: "side" },
    ];
  }

  /** Есть ли в контуре ребро без геометрии: нулевая прямая или дуга без размаха. */
  function hasEmptyEdge(segments: Segment[]): boolean {
    return segments.some((segment) => {
      if (segment.kind === "line") {
        return segment.a.x === segment.b.x && segment.a.y === segment.b.y;
      }
      if (segment.kind === "arc") {
        return segment.to - segment.from === 0;
      }
      return false;
    });
  }

  it("касание дуги с прямой не оставляет пустых рёбер", () => {
    // Стык дуги с прямой — касание. Если его принять за угол, в припуске
    // появляется дуга без размаха: она ничего не добавляет, но ломает
    // соседство рёбер, и проверка видит наложение там, где его нет.
    const allowance = offsetPath(roundedRectangle(140, 170, 25), 10);
    expect(hasEmptyEdge(allowance)).toBe(false);
    // Шесть рёбер: четыре прямых и две дуги — столько же, сколько в детали.
    expect(allowance.length).toBe(6);
    expect(pathSelfIntersects(allowance)).toBe(false);
    expect(pathTouchesItself(allowance)).toBe(false);
    expect(pathIsClosed(allowance)).toBe(true);
  });

  it("радиус скруглённого угла вырастает ровно на припуск", () => {
    const allowance = offsetPath(roundedRectangle(140, 170, 25), 10);
    const corners = allowance.filter(
      (segment): segment is Extract<Segment, { kind: "arc" }> => segment.kind === "arc"
    );
    expect(corners.length).toBe(2);
    for (const corner of corners) {
      expect(corner.r).toBeCloseTo(35, 3);
    }
  });

  it("полоса припуска у прямых рёбер равна припуску", () => {
    const allowance = offsetPath(roundedRectangle(140, 170, 25), 10);
    const bottom = allowance.find((segment) => segment.name === "bottom");
    expect(bottom?.kind).toBe("line");
    if (bottom?.kind === "line") {
      // Низ детали на y = 0, припуск наружу — на y = −10.
      expect(bottom.a.y).toBeCloseTo(-10, 3);
      expect(bottom.b.y).toBeCloseTo(-10, 3);
    }
  });

  it("стык без поворота не оставляет звена между рёбрами", () => {
    // Два почти-коллинеарных ребра: концы после смещения расходятся на доли
    // миллиметра. Между ними не должно остаться звена — иначе настоящие рёбра
    // перестают быть соседями.
    const allowance = offsetPath(roundedRectangle(140, 170, 25), 10);
    const shortest = allowance
      .filter((segment): segment is Extract<Segment, { kind: "line" }> => segment.kind === "line")
      .map((segment) => Math.hypot(segment.b.x - segment.a.x, segment.b.y - segment.a.y))
      .sort((first, second) => first - second)[0];
    // Самое короткое ребро — сторона детали, а не звено в миллиметры.
    expect(shortest).toBeGreaterThan(1);
  });

  it("острый угол скругляется дугой, а не полным кругом", () => {
    // Угол 20°: скругление идёт по внешнему углу 160°, радиус — припуск.
    const half = (20 / 2) * (Math.PI / 180);
    const right = { x: 100 * Math.sin(half), y: 100 * Math.cos(half) };
    const left = { x: -100 * Math.sin(half), y: 100 * Math.cos(half) };
    const triangle: Segment[] = [
      lineSegment({ x: 0, y: 0 }, right),
      lineSegment(right, left),
      lineSegment(left, { x: 0, y: 0 }),
    ];
    const allowance = offsetPath(triangle, 10);
    const arcs = allowance.filter(
      (segment): segment is Extract<Segment, { kind: "arc" }> => segment.kind === "arc"
    );
    expect(arcs.length).toBe(1);
    const arc = arcs[0];
    expect(arc.r).toBeCloseTo(10, 3);
    // Размах дуги — внешний угол, а не полный круг.
    const sweep = Math.abs((arc.to - arc.from) * (180 / Math.PI));
    expect(sweep).toBeGreaterThan(150);
    expect(sweep).toBeLessThan(170);
    // Центр скругления — исходная вершина угла.
    expect(Math.hypot(arc.center.x, arc.center.y)).toBeLessThan(0.01);
  });
});

describe("offset: объединение полос припуска", () => {
  /**
   * Прямоугольник с узким вырезом, открытым вверх.
   *
   * Вырез уже полос припуска: полосы с двух сторон перекрываются, и линия
   * припуска накладывается сама на себя.
   */
  function notched(width: number, depth: number, slot: number): Segment[] {
    const left = (100 - slot) / 2;
    const right = left + slot;
    return [
      lineSegment({ x: 0, y: 0 }, { x: 100, y: 0 }),
      lineSegment({ x: 100, y: 0 }, { x: 100, y: 100 }),
      lineSegment({ x: 100, y: 100 }, { x: right, y: 100 }),
      lineSegment({ x: right, y: 100 }, { x: right, y: 100 - depth }),
      lineSegment({ x: right, y: 100 - depth }, { x: left, y: 100 - depth }),
      lineSegment({ x: left, y: 100 - depth }, { x: left, y: 100 }),
      lineSegment({ x: left, y: 100 }, { x: 0, y: 100 }),
      lineSegment({ x: 0, y: 100 }, { x: 0, y: 0 }),
    ];
  }

  it("узкий вырез: полосы перекрываются, и объединение сводит наложение", () => {
    // Вырез 20 мм, припуск 15 мм: полосы перекрываются на 10 мм. Настоящая
    // булева операция Union заменяет провал в вырез внешней границей
    // объединения: покрытая область — прямоугольник, и выреза в припуске
    // нет.
    const raw = offsetPath(notched(100, 60, 20), 15, { union: false });
    // Наложение есть: отложенный путь идёт сам по себе.
    expect(pathTouchesItself(raw)).toBe(true);

    const allowance = offsetPath(notched(100, 60, 20), 15);
    expect(pathSelfIntersects(allowance)).toBe(false);
    expect(pathTouchesItself(allowance)).toBe(false);
    expect(pathIsClosed(allowance)).toBe(true);
    // Припуск 15 мм вокруг квадрата 100×100 — прямоугольник 130×130.
    expect(pathArea(allowance)).toBeCloseTo(130 * 130, 6);
  });

  it("вырез шире припуска: объединение справляется", () => {
    // Вырез 40 мм, припуск 15 мм: полосы не перекрываются, и линия припуска
    // остаётся простой.
    const allowance = offsetPath(notched(100, 60, 40), 15);
    expect(pathSelfIntersects(allowance)).toBe(false);
    expect(pathTouchesItself(allowance)).toBe(false);
    // Вырез в припуске остаётся: покрытая область меньше прямоугольника.
    expect(pathArea(allowance)).toBeLessThan(130 * 130);
  });
});

describe("offset: длинная сторона и её продолжение", () => {
  /**
   * Узкая длинная полоса с округлённым концом.
   *
   * Форма взята из реальной детали: пояс велосипедных брюк поставщика. Её
   * боковая сторона — длинная прямая, а за ней идёт кривая, которая при
   * построении припуска разворачивается в два десятка коллинеарных кусков.
   */
  function band(): Segment[] {
    return [
      lineSegment({ x: 0, y: 0 }, { x: 0, y: 275.8 }),
      lineSegment({ x: 0, y: 275.8 }, { x: 46.7, y: 275.8 }),
      lineSegment({ x: 46.7, y: 275.8 }, { x: 46.7, y: 0 }),
      {
        kind: "bezier",
        a: { x: 46.7, y: 0 },
        c1: { x: 46.7, y: -10 },
        c2: { x: 46.7, y: -20 },
        b: { x: 46.7, y: -35 },
      },
      lineSegment({ x: 46.7, y: -35 }, { x: 23.3, y: -58.3 }),
      lineSegment({ x: 23.3, y: -58.3 }, { x: 0, y: -35 }),
      {
        kind: "bezier",
        a: { x: 0, y: -35 },
        c1: { x: 0, y: -20 },
        c2: { x: 0, y: -10 },
        b: { x: 0, y: 0 },
      },
    ];
  }

  it("коллинеарные куски одной стороны не считаются наложением", () => {
    // Проверка наложения не должна объявлять наложением соседние куски
    // одной прямой: длинное ребро, продолженное за конец, накрывало бы
    // куски кривой, развёрнутой в ломаную.
    const allowance = offsetPath(band(), 10);
    expect(pathSelfIntersects(allowance)).toBe(false);
    expect(pathTouchesItself(allowance)).toBe(false);
    expect(pathIsClosed(allowance)).toBe(true);
  });

  it("то же верно для малых припусков", () => {
    // Припуск меняет длину кусков ломаной, и ошибка выдавала себя не
    // монотонно: у части припусков наложение «находилось», у части — нет.
    for (const mm of [1, 3, 6, 8, 12]) {
      const allowance = offsetPath(band(), mm);
      expect(pathTouchesItself(allowance)).toBe(false);
    }
  });
});
