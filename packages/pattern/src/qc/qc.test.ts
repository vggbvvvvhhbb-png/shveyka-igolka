import { describe, expect, it } from "vitest";
import type { DesignSpec, PatternPiece, Point } from "@shveyka/core/pattern/contracts";
import { buildCircleSkirt, CIRCLE_SKIRT_EASE } from "../recipes/circle-skirt";
import { buildPieceAllowance } from "../export/svg";
import { pathSelfIntersects, pathTouchesItself } from "../geometry/offset";
import {
  checkAllowance,
  checkClosed,
  checkDartLegs,
  checkGrain,
  checkHemMin,
  checkPleatMath,
  checkSizeLimit,
  checkSleeveEase,
  runQc,
  walkSeams,
} from "./index";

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

const options = {
  modernEase: { waistMm: CIRCLE_SKIRT_EASE.classic.waistMm },
  seamAllowanceMm: 10,
};

/**
 * Пара деталей с общим швом: как перед и спинка лифа.
 *
 * Настоящий проверяющий сценарий для `walkSeams`: две детали, которые
 * сшиваются по боковому шву. Шов объявлен в `seamEdges` — парность
 * проверяется по объявлению, а не по совпадению имён рёбер.
 */
function bodicePair(sideLength: number): [PatternPiece, PatternPiece] {
  const make = (id: string): PatternPiece => ({
    id,
    name: id === "front" ? "Перед" : "Спинка",
    outline: [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: 200, y: 0 }, name: "waist" },
      { kind: "line", a: { x: 200, y: 0 }, b: { x: 200, y: sideLength }, name: "side" },
      { kind: "line", a: { x: 200, y: sideLength }, b: { x: 0, y: sideLength }, name: "top" },
      { kind: "line", a: { x: 0, y: sideLength }, b: { x: 0, y: 0 }, name: "side" },
    ],
    seamAllowance: { mm: 10 },
    grain: { from: { x: 100, y: 0 }, to: { x: 100, y: sideLength } },
    notches: [{ edge: "side", t: 0.5, pair: "side" }],
    darts: [],
    seamEdges: ["side"],
    cutCount: 1,
    onFold: false,
    pieceNumber: 1,
    recipeRef: null,
  });
  return [make("front"), make("back")];
}

describe("контролёр", () => {
  it("ровная выкройка проходит проверку без ошибок", () => {
    const pieces = buildCircleSkirt("circle", { waist: 700 }, spec, options);
    const report = runQc(pieces, spec, 740, 980);
    expect(report.passed).toBe(true);
    expect(report.issues.filter((issue) => issue.level === "error")).toHaveLength(0);
  });

  it("ловит разные длины стачиваемых швов", () => {
    const [front, back] = bodicePair(400);
    expect(walkSeams([front, back])).toHaveLength(0);

    const broken = {
      ...back,
      outline: back.outline.map((segment) =>
        segment.kind === "line" && segment.name === "side" && segment.a.x === 200
          ? { ...segment, b: { x: segment.b.x, y: segment.b.y + 12 } }
          : segment
      ),
    };
    const issues = walkSeams([front, broken]);
    expect(issues.some((issue) => issue.code === "SEAM_MISMATCH")).toBe(true);
  });

  it("одноимённые рёбра без объявленного шва не сравниваются", () => {
    // Совпадение имён — не приговор: два края с одинаковым именем могут
    // принадлежать разным швам. Сравнивать их длины — значит сравнивать
    // несравнимое, и каждая восьмая хорошая выкройка получала ошибку шва
    // там, где шва нет.
    const [front, back] = bodicePair(400);
    const wider = {
      ...back,
      outline: back.outline.map((segment) =>
        segment.kind === "line" && segment.name === "waist"
          ? { ...segment, b: { x: segment.b.x + 120, y: segment.b.y } }
          : segment
      ),
    };
    expect(walkSeams([front, wider])).toHaveLength(0);
  });

  it("ловит незамкнутый контур", () => {
    const pieces = buildCircleSkirt("circle", { waist: 700 }, spec, options);
    const broken: PatternPiece = {
      ...pieces[0],
      outline: pieces[0].outline.map((segment, index) =>
        index === 0 && segment.kind === "line"
          ? { ...segment, b: { x: segment.b.x + 5, y: segment.b.y } }
          : segment
      ),
    };
    const issues = checkClosed([broken]);
    expect(issues.some((issue) => issue.code === "OPEN_CONTOUR")).toBe(true);
  });

  it("ловит несовпадение суммы по талии", () => {
    const pieces = buildCircleSkirt("circle", { waist: 700 }, spec, options);
    const report = runQc(pieces, spec, 900, 980);
    expect(report.passed).toBe(false);
    expect(report.issues.some((issue) => issue.code === "WAIST_SUM")).toBe(true);
  });

  it("предупреждает об усадке ткани", () => {
    const pieces = buildCircleSkirt("circle", { waist: 700 }, spec, options);
    const report = runQc(pieces, {
      ...spec,
      fabric: { stretch: "none", shrinkagePercent: 5, widthMm: 1400 },
    });
    const issue = report.issues.find((item) => item.code === "SHRINK_WARN");
    expect(issue?.level).toBe("info");
    expect(issue?.human).toContain("Декатируйте");
  });

  it("не требует надсечек на сгибе", () => {
    const pieces = buildCircleSkirt("circle", { waist: 700 }, spec, options);
    const report = runQc(pieces, spec, 740, 980);
    expect(report.issues.some((issue) => issue.code === "NOTCHES")).toBe(false);
  });
});

describe("контролёр: линия припуска", () => {
  it("на нормальной юбке припуск не вызывает замечаний", () => {
    const pieces = buildCircleSkirt("circle", { waist: 700 }, spec, options);
    expect(checkAllowance(pieces)).toHaveLength(0);
  });

  it("ловит припуск, который схлопывает дугу", () => {
    // Талия 70 мм: радиус дуги талии 17,5 мм. Припуск в 25 мм больше
    // радиуса — линия припуска не строится вовсе.
    const pieces = buildCircleSkirt("circle", { waist: 70 }, spec, options);
    const broken: PatternPiece = {
      ...pieces[0],
      seamAllowance: {
        mm: 25,
        perEdge: { ...(pieces[0].seamAllowance.perEdge ?? {}), waist: 25 },
      },
    };
    const issues = checkAllowance([broken]);
    expect(issues.some((issue) => issue.code === "ALLOWANCE_COLLAPSE")).toBe(true);
    expect(issues[0].level).toBe("error");
    expect(issues[0].pieces).toEqual([broken.id]);
    expect(issues[0].human).toContain("схлоп");
  });

  it("узкая прорезь: объединение сводит наложение полос припуска", () => {
    // Узкая прорезь: припуск шире зазора, и полосы припуска накрывают друг
    // друга. Булева стадия объединения сводит наложение — линия припуска
    // больше не сходит сама с собой, и контролёр замечания не выдаёт.
    //
    // Теряется при этом сигнал «припуск шире возможностей детали»: прорезь
    // в линии припуска исчезает, а этот гейт об этом не знает. Ловит такое
    // гейт угла выреза (см. решение 67, раздел «Что осталось»).
    const narrow: PatternPiece = {
      id: "narrow",
      name: "Деталь с прорезью",
      outline: [
        { kind: "line", a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, name: "hem" },
        { kind: "line", a: { x: 100, y: 0 }, b: { x: 100, y: 100 }, name: "side" },
        { kind: "line", a: { x: 100, y: 100 }, b: { x: 51, y: 100 }, name: "top" },
        { kind: "line", a: { x: 51, y: 100 }, b: { x: 51, y: 40 }, name: "slot" },
        { kind: "line", a: { x: 51, y: 40 }, b: { x: 49, y: 40 }, name: "slot" },
        { kind: "line", a: { x: 49, y: 40 }, b: { x: 49, y: 100 }, name: "slot" },
        { kind: "line", a: { x: 49, y: 100 }, b: { x: 0, y: 100 }, name: "top" },
        { kind: "line", a: { x: 0, y: 100 }, b: { x: 0, y: 0 }, name: "side" },
      ],
      seamAllowance: { mm: 10 },
      grain: { from: { x: 50, y: 0 }, to: { x: 50, y: 100 } },
      notches: [],
      darts: [],
      cutCount: 1,
      onFold: false,
      pieceNumber: 1,
      recipeRef: null,
    };
    const issues = checkAllowance([narrow]);
    expect(issues.some((issue) => issue.code === "ALLOWANCE_COLLAPSE")).toBe(false);
    // Линия припуска, которая пойдёт в чертёж, — простой контур.
    const allowance = buildPieceAllowance(narrow);
    expect(pathSelfIntersects(allowance)).toBe(false);
    expect(pathTouchesItself(allowance)).toBe(false);
  });

  it("у детали без припуска замечаний нет", () => {
    const without: PatternPiece = {
      ...buildCircleSkirt("circle", { waist: 700 }, spec, options)[0],
      seamAllowance: { mm: 0 },
    };
    expect(checkAllowance([without])).toHaveLength(0);
  });
});

/**
 * Пара деталей с общим швом: как перед и спинка лифа.
 */
function sleevePair(capLength: number, armholeLength: number): [PatternPiece, PatternPiece] {
  const make = (id: string, edgeName: string, length: number): PatternPiece => ({
    id,
    name: id === "sleeve" ? "Рукав" : "Перед",
    outline: [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: length, y: 0 }, name: edgeName },
      { kind: "line", a: { x: length, y: 0 }, b: { x: length, y: 100 }, name: "side" },
      { kind: "line", a: { x: length, y: 100 }, b: { x: 0, y: 100 }, name: "top" },
      { kind: "line", a: { x: 0, y: 100 }, b: { x: 0, y: 0 }, name: "side" },
    ],
    seamAllowance: { mm: 10 },
    grain: { from: { x: length / 2, y: 0 }, to: { x: length / 2, y: 100 } },
    notches: [],
    darts: [],
    cutCount: 1,
    onFold: false,
    pieceNumber: 1,
    recipeRef: null,
  });
  return [make("sleeve", "sleeveCap", capLength), make("front", "armhole", armholeLength)];
}

/**
 * Прямоугольная деталь с ребром «waist» и заданной долевой стрелкой.
 *
 * Ребро талии лежит горизонтально, поэтому перпендикуляр к нему — вертикаль:
 * так проверку долевой можно писать без расчёта углов.
 */
function pieceWithGrain(grain: { from: Point; to: Point }): PatternPiece {
  return {
    id: "front",
    name: "Перед",
    outline: [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: 200, y: 0 }, name: "waist" },
      { kind: "line", a: { x: 200, y: 0 }, b: { x: 200, y: 300 }, name: "side" },
      { kind: "line", a: { x: 200, y: 300 }, b: { x: 0, y: 300 }, name: "hem" },
      { kind: "line", a: { x: 0, y: 300 }, b: { x: 0, y: 0 }, name: "side" },
    ],
    seamAllowance: { mm: 10 },
    grain,
    notches: [],
    darts: [],
    cutCount: 1,
    onFold: false,
    pieceNumber: 1,
    recipeRef: null,
  };
}

/**
 * Деталь с наклонённой талией и вертикальной долевой.
 *
 * Нужна, чтобы отклонение считалось по талии, а не по «ближайшей точке
 * контура»: при наклоне 10° правильный ответ — 10°, а не 80°.
 */
function tiltedWaistPiece(degrees: number): PatternPiece {
  const radians = (degrees * Math.PI) / 180;
  const dx = Math.cos(radians) * 200;
  const dy = Math.sin(radians) * 200;
  return {
    ...pieceWithGrain({ from: { x: 0, y: 0 }, to: { x: 0, y: 300 } }),
    outline: [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: dx, y: dy }, name: "waist" },
      { kind: "line", a: { x: dx, y: dy }, b: { x: dx, y: dy + 300 }, name: "side" },
      { kind: "line", a: { x: dx, y: dy + 300 }, b: { x: 0, y: 300 }, name: "hem" },
      { kind: "line", a: { x: 0, y: 300 }, b: { x: 0, y: 0 }, name: "side" },
    ],
  };
}

/** Деталь, у которой на контуре нет ребра «талия». */
function pieceWithoutWaist(): PatternPiece {
  return {
    ...pieceWithGrain({ from: { x: 100, y: 0 }, to: { x: 100, y: 300 } }),
    outline: [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: 200, y: 0 }, name: "top" },
      { kind: "line", a: { x: 200, y: 0 }, b: { x: 200, y: 300 }, name: "side" },
      { kind: "line", a: { x: 200, y: 300 }, b: { x: 0, y: 300 }, name: "hem" },
      { kind: "line", a: { x: 0, y: 300 }, b: { x: 0, y: 0 }, name: "side" },
    ],
  };
}

/**
 * Прямая юбка заданной ширины низа.
 *
 * Нужен размах низа: правило Pivnick — бёдра плюс 6 дюймов, иначе нужна шлица.
 */
function straightSkirt(hemMm: number): PatternPiece {
  return {
    id: "straight-skirt",
    name: "Прямая юбка",
    outline: [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: 500, y: 0 }, name: "waist" },
      { kind: "line", a: { x: 500, y: 0 }, b: { x: 250 + hemMm / 2, y: 600 }, name: "side" },
      {
        kind: "line",
        a: { x: 250 + hemMm / 2, y: 600 },
        b: { x: 250 - hemMm / 2, y: 600 },
        name: "hem",
      },
      { kind: "line", a: { x: 250 - hemMm / 2, y: 600 }, b: { x: 0, y: 0 }, name: "side" },
    ],
    seamAllowance: { mm: 10 },
    grain: { from: { x: 250, y: 0 }, to: { x: 250, y: 600 } },
    notches: [],
    darts: [],
    cutCount: 1,
    onFold: false,
    pieceNumber: 1,
    recipeRef: null,
  };
}

describe("контролёр: правила книг", () => {
  it("ловит неравные ноги вытачки", () => {
    const pieces = buildCircleSkirt("circle", { waist: 700 }, spec, options);
    const withDart: PatternPiece = {
      ...pieces[0],
      darts: [
        {
          apex: { x: 100, y: 100 },
          legs: [
            { x: 100, y: 60 },
            { x: 130, y: 100 },
          ],
          widthMm: 30,
        },
      ],
    };
    const issues = checkDartLegs([withDart]);
    expect(issues.some((issue) => issue.code === "DART_LEGS")).toBe(true);
  });

  it("принимает равные ноги вытачки", () => {
    const pieces = buildCircleSkirt("circle", { waist: 700 }, spec, options);
    const withDart: PatternPiece = {
      ...pieces[0],
      darts: [
        {
          apex: { x: 100, y: 100 },
          legs: [
            { x: 100, y: 60 },
            { x: 140, y: 100 },
          ],
          widthMm: 40,
        },
      ],
    };
    expect(checkDartLegs([withDart])).toHaveLength(0);
  });

  it("проверяет посадку оката", () => {
    // Окат 500 мм, пройма 460 мм: посадка 40 мм — в книжных пределах.
    const [sleeve, front] = sleevePair(500, 460);
    expect(checkSleeveEase([sleeve, front], spec)).toHaveLength(0);

    // Окат 470 мм, пройма 460 мм: посадки нет.
    const [tight, front2] = sleevePair(470, 460);
    const issues = checkSleeveEase([tight, front2], spec);
    expect(issues.some((issue) => issue.code === "SLEEVE_EASE")).toBe(true);
    expect(issues[0].human).toContain("32");
  });

  it("требует меньшей посадки для жёсткой ткани", () => {
    const [sleeve, front] = sleevePair(475, 460);
    const soft = checkSleeveEase([sleeve, front], spec);
    const rigid = checkSleeveEase([sleeve, front], {
      ...spec,
      fabric: { stretch: "none", shrinkagePercent: 0, widthMm: 1400 },
    });
    // 15 мм посадки: мягкой ткани мало, жёсткой — ещё меньше.
    expect(soft.length).toBeGreaterThan(0);
    expect(rigid.length).toBeGreaterThan(0);
  });

  it("ловит перебор посадки оката", () => {
    const [sleeve, front] = sleevePair(560, 460);
    const issues = checkSleeveEase([sleeve, front], spec);
    expect(issues[0].human).toContain("запас");
  });

  it("проверяет метраж плиссировки", () => {
    const pieces = buildCircleSkirt("circle", { waist: 700 }, spec, options);
    const withPleats: PatternPiece = {
      ...pieces[0],
      pleats: { edge: "waist", count: 10, widthMm: 20 },
    };
    // Дуга талии детали — 185 мм, а по складкам должно быть 200 мм.
    const issues = checkPleatMath([withPleats]);
    expect(issues.some((issue) => issue.code === "PLEAT_MATH")).toBe(true);
    expect(issues[0].human).toContain("600");
  });

  it("принимает плиссировку, сошедшуюся по счёту", () => {
    const pieces = buildCircleSkirt("circle", { waist: 700 }, spec, options);
    const pleatWidth = 18.5;
    const withPleats: PatternPiece = {
      ...pieces[0],
      pleats: { edge: "waist", count: 10, widthMm: pleatWidth },
    };
    expect(checkPleatMath([withPleats])).toHaveLength(0);
  });

  it("ловит мерку за пределами размерных ограничений рецепта", () => {
    const issues = checkSizeLimit(
      { hip: 1200 },
      { max: { hip: 1118 }, human: "Бёдра больше 44 дюймов — крой не сядет." }
    );
    expect(issues).toHaveLength(1);
    expect(issues[0].level).toBe("error");
    expect(issues[0].human).toContain("1118");
  });

  it("не ругается на мерки внутри диапазона", () => {
    expect(checkSizeLimit({ hip: 1000 }, { max: { hip: 1118 } })).toHaveLength(0);
  });

  it("принимает долевую перпендикуляром к талии", () => {
    const issues = checkGrain([pieceWithGrain({ from: { x: 100, y: 0 }, to: { x: 100, y: 300 } })]);
    expect(issues).toHaveLength(0);
  });

  it("ловит долевую, положенную поперёк талии, и называет настоящий угол", () => {
    // Поперёк талии — это крой, который убивает изделие: ткань растянется.
    // Раньше проверка сообщала об этой поломке 3,5°, потому что считала угол
    // не по талии; теперь угол настоящий и замечание — ошибка.
    const issues = checkGrain([pieceWithGrain({ from: { x: 100, y: 0 }, to: { x: 200, y: 0 } })]);
    expect(issues.some((issue) => issue.code === "GRAIN")).toBe(true);
    expect(issues[0].level).toBe("error");
    expect(issues[0].human).toContain("90.0");
    expect(issues[0].human).toContain("Кроить нельзя");
  });

  it("под 45° — предупреждение, после 45° — ошибка", () => {
    // Долевая отклоняется от перпендикуляра к талии на угол: горизонтальный
    // сдвиг при вертикальном ходе стрелки.
    const tilt = (degrees: number) => ({
      from: { x: 100, y: 0 },
      to: { x: 100 + Math.tan((degrees * Math.PI) / 180) * 100, y: 100 },
    });
    expect(checkGrain([pieceWithGrain(tilt(45))])[0].level).toBe("warn");
    expect(checkGrain([pieceWithGrain(tilt(46))])[0].level).toBe("error");
  });
  it("считает долевую, начатую в середине детали", () => {
    // Долевая может начинаться где угодно: сравнение идёт с талией,
    // а не с началом стрелки. Раньше такое построение ломалось.
    const issues = checkGrain([
      pieceWithGrain({ from: { x: 100, y: 150 }, to: { x: 100, y: 290 } }),
    ]);
    expect(issues).toHaveLength(0);
  });

  it("считает отклонение от наклонной талии", () => {
    const issues = checkGrain([tiltedWaistPiece(10)]);
    expect(issues[0].level).toBe("warn");
    expect(issues[0].human).toContain("10.0");
  });

  it("предупреждает, если у детали нет ребра талии", () => {
    const issues = checkGrain([pieceWithoutWaist()]);
    expect(issues).toHaveLength(1);
    expect(issues[0].level).toBe("warn");
    expect(issues[0].human).toContain("нет ребра");
  });

  it("ловит деталь без долевой стрелки", () => {
    const issues = checkGrain([pieceWithGrain({ from: { x: 100, y: 0 }, to: { x: 100, y: 5 } })]);
    expect(issues.some((issue) => issue.code === "GRAIN")).toBe(true);
    expect(issues[0].level).toBe("error");
  });

  it("предупреждает о слишком узком низе юбки", () => {
    // Бёдра 980 мм: по Pivnick нужно 980 + 152 = 1132 мм размаха низа.
    const issues = checkHemMin([straightSkirt(600)], 980, "straight");
    expect(issues.some((issue) => issue.code === "HEM_MIN")).toBe(true);
    expect(issues[0].level).toBe("warn");
    expect(issues[0].human).toContain("1132");
  });

  it("принимает низ шире бёдер плюс 6 дюймов", () => {
    expect(checkHemMin([straightSkirt(1200)], 980, "straight")).toHaveLength(0);
  });

  it("считает размах низа по всему изделию, а не по одной детали", () => {
    // Клиньевая юбка: низ собран из шести клиньев по 200 мм. По каждому
    // клинью отдельно правило ругалось бы, а по изделию размах достаточный.
    const gores = Array.from({ length: 6 }, (_, index) => ({
      ...straightSkirt(200),
      id: `gore-${index + 1}`,
    }));
    expect(checkHemMin(gores, 980, "gored-6")).toHaveLength(0);
  });

  it("круглую юбку по размаху низа не проверяет", () => {
    // У круглой юбки размах заведомо больше: правило для прямых фасонов.
    expect(checkHemMin([straightSkirt(600)], 980, "circle")).toHaveLength(0);
  });
});
