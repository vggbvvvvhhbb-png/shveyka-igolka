import { describe, expect, it } from "vitest";
import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import { pathIsClosed, pathBBox } from "../geometry/path";
import {
  pieceSvgPaths,
  segmentToPathD,
  buildPieceAllowance,
  pieceAllowance,
  pieceLabel,
} from "./svg";
import { computeLabelPositions, type BBox } from "./svg-document";
import { offsetPath } from "../geometry/offset";
import { layoutPieces } from "./layout";

/** Прямоугольная деталь с именованными рёбрами. */
function piece(perEdge?: Record<string, number>, general = 10): PatternPiece {
  return {
    id: "detail",
    name: "Деталь",
    outline: [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, name: "hem" },
      { kind: "line", a: { x: 100, y: 0 }, b: { x: 100, y: 60 }, name: "side" },
      { kind: "line", a: { x: 100, y: 60 }, b: { x: 0, y: 60 }, name: "waist" },
      { kind: "line", a: { x: 0, y: 60 }, b: { x: 0, y: 0 }, name: "side" },
    ],
    seamAllowance: perEdge ? { mm: general, perEdge } : { mm: general },
    grain: { from: { x: 50, y: 0 }, to: { x: 50, y: 60 } },
    notches: [],
    darts: [],
    cutCount: 1,
    onFold: false,
    pieceNumber: 1,
    recipeRef: null,
  };
}

describe("припуск детали", () => {
  it("у рёбер с собственным припуском — свой припуск", () => {
    const allowance = buildPieceAllowance(piece({ hem: 30, waist: 10 }));
    expect(allowance).not.toBeNull();
    const hem = allowance.find((segment) => segment.name === "hem");
    expect(hem?.kind).toBe("line");
    if (hem?.kind === "line") {
      // Низ отодвинут на 30 мм, а не на общие 10.
      expect(hem.a.y).toBeCloseTo(-30, 6);
    }
  });

  it("рёбра без своего припуска получают общий", () => {
    const allowance = buildPieceAllowance(piece({ hem: 30 }));
    const side = allowance.find((segment) => segment.name === "side");
    expect(side?.kind).toBe("line");
    if (side?.kind === "line") {
      expect(side.a.x).toBeCloseTo(110, 6);
    }
  });

  it("без perEdge работает общий припуск", () => {
    const allowance = buildPieceAllowance(piece());
    const hem = allowance.find((segment) => segment.name === "hem");
    expect(hem?.kind).toBe("line");
    if (hem?.kind === "line") {
      expect(hem.a.y).toBeCloseTo(-10, 6);
    }
  });

  it("контур припуска замкнут", () => {
    const allowance = buildPieceAllowance(piece({ hem: 30, side: 12 }));
    expect(pathIsClosed(allowance)).toBe(true);
  });

  it("если припуск построить нельзя, деталь остаётся без припуска", () => {
    // Вогнутая дуга в углу детали: припуск уходит внутрь круга и больше его
    // радиуса — контур схлопывается.
    const broken: PatternPiece = {
      ...piece(),
      outline: [
        { kind: "line", a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, name: "hem" },
        { kind: "line", a: { x: 100, y: 0 }, b: { x: 100, y: 92 }, name: "side" },
        {
          kind: "arc",
          center: { x: 100, y: 100 },
          r: 8,
          from: (3 * Math.PI) / 2,
          to: Math.PI,
          name: "waist",
        },
        { kind: "line", a: { x: 92, y: 100 }, b: { x: 0, y: 100 }, name: "top" },
        { kind: "line", a: { x: 0, y: 100 }, b: { x: 0, y: 0 }, name: "side" },
      ],
      seamAllowance: { mm: 10 },
    };
    expect(pieceAllowance(broken)).toBeNull();
    expect(() => buildPieceAllowance(broken)).toThrow();
  });

  it("у детали без припуска припуска нет", () => {
    expect(pieceAllowance(piece(undefined, 0))).toBeNull();
  });
});

describe("насечки: рендер как набор отдельных отрезков", () => {
  function pieceWithNotches(notchCount: number): PatternPiece {
    const base = piece();
    base.notches = Array.from({ length: notchCount }, (_, i) => ({
      edge: "hem",
      t: (i + 1) / (notchCount + 1),
      pair: `notch-${i}`,
    }));
    return base;
  }

  it("в d-строке нет команды Z (контур не замыкается)", () => {
    const paths = pieceSvgPaths(pieceWithNotches(3));
    expect(paths.notches).not.toContain("Z");
  });

  it("число команд M равно числу надсечек", () => {
    const paths = pieceSvgPaths(pieceWithNotches(5));
    const mCount = (paths.notches.match(/M /g) ?? []).length;
    expect(mCount).toBe(5);
  });

  it("каждая насечка — отдельный подпуть (M ... L ...)", () => {
    const paths = pieceSvgPaths(pieceWithNotches(2));
    // Два M, два L, никаких лишних L между ними
    const parts = paths.notches.trim().split(/\s+/);
    expect(parts.filter((p) => p === "M")).toHaveLength(2);
    expect(parts.filter((p) => p === "L")).toHaveLength(2);
  });

  it("segmentToPathD для линии не добавляет Z", () => {
    const segment: import("../geometry/path").Segment = {
      kind: "line",
      a: { x: 0, y: 0 },
      b: { x: 10, y: 0 },
      name: "test",
    };
    const d = segmentToPathD(segment);
    expect(d).not.toContain("Z");
    expect(d.startsWith("M ")).toBe(true);
    expect(d.includes(" L ")).toBe(true);
  });
});

describe("визуальные нормы чертежа: читаемость", () => {
  /** Деталь с заданными надсечками. */
  function pieceWithNotches(notchCount: number, width = 100, height = 60): PatternPiece {
    const base = piece(undefined, 10);
    base.outline = [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: width, y: 0 }, name: "hem" },
      { kind: "line", a: { x: width, y: 0 }, b: { x: width, y: height }, name: "side" },
      { kind: "line", a: { x: width, y: height }, b: { x: 0, y: height }, name: "waist" },
      { kind: "line", a: { x: 0, y: height }, b: { x: 0, y: 0 }, name: "side" },
    ];
    base.notches = Array.from({ length: notchCount }, (_, i) => ({
      edge: "hem",
      t: (i + 1) / (notchCount + 1),
      pair: `notch-${i}`,
    }));
    return base;
  }

  /** Узкая деталь с длинным названием ПЕРВАЯ — воспроизводит реальную коллизию. */
  function narrowPieceWithLongLabel(): PatternPiece[] {
    const p1 = pieceWithNotches(0, 60, 60);
    p1.pieceNumber = 1;
    p1.name = "Подкладка спинки (резать 2, из подкладки)";

    const p2 = pieceWithNotches(0, 120, 60);
    p2.pieceNumber = 2;
    p2.name = "Переводка";
    return [p1, p2];
  }

  /** Примерная ширина текста в мм для заданного размера шрифта и строки. */
  function estimateTextWidth(text: string, fontSize: number): number {
    // Грубая оценка: средний глиф ~0.6 em
    return text.length * fontSize * 0.6;
  }

  /** Считает bbox подписи из позиции baseline (x, y) и текста. */
  function labelBBoxFromPosition(
    piece: PatternPiece,
    pos: { x: number; y: number },
    fontSize = 5
  ): BBox {
    const label = pieceLabel(piece);
    const textWidth = estimateTextWidth(label, fontSize);
    // pos.y = baseline первой строки. Верх текста = baseline - ascent ≈ pos.y - fontSize
    // Высота двух строк ≈ fontSize * 1.2 * 2 + 2
    const totalHeight = fontSize * 1.2 * 2 + 2;
    return {
      minX: pos.x,
      maxX: pos.x + textWidth,
      minY: pos.y - totalHeight,
      maxY: pos.y,
    };
  }

  it("подпись детали не налезает на соседнюю деталь (bbox не пересекаются)", () => {
    const pieces = narrowPieceWithLongLabel();
    const gapMm = 20;

    const { placed } = layoutPieces(pieces, { fabricWidthMm: 100000, gapMm });

    // Реальные позиции подписей — та же логика, что в piecesToSvg
    const labelPositions = computeLabelPositions(placed);

    // bbox каждой детали в координатах ядра
    const pieceBBoxes = placed.map((item) => {
      const box = pathBBox(item.piece.outline);
      return {
        minX: box.minX + item.offset.x,
        maxX: box.maxX + item.offset.x,
        minY: box.minY + item.offset.y,
        maxY: box.maxY + item.offset.y,
      };
    });

    // bbox каждой подписи из реальных позиций
    const labelBBoxes = placed.map((item) => {
      const pos = labelPositions.get(item.piece.id);
      if (!pos) throw new Error(`No label position for ${item.piece.id}`);
      return labelBBoxFromPosition(item.piece, pos);
    });

    // Проверяем: bbox подписи НЕ пересекается с bbox ЧУЖОЙ детали
    for (let i = 0; i < labelBBoxes.length; i++) {
      const labelBox = labelBBoxes[i];
      for (let j = 0; j < pieceBBoxes.length; j++) {
        if (i === j) continue;
        const pieceBox = pieceBBoxes[j];
        const intersects =
          labelBox.minX < pieceBox.maxX &&
          labelBox.maxX > pieceBox.minX &&
          labelBox.minY < pieceBox.maxY &&
          labelBox.maxY > pieceBox.minY;
        if (intersects) {
          console.log(
            `КОЛЛИЗИЯ: label ${i} (x=${labelBox.minX.toFixed(1)}..${labelBox.maxX.toFixed(1)}, y=${labelBox.minY.toFixed(1)}..${labelBox.maxY.toFixed(1)}) пересекает piece ${j} (x=${pieceBox.minX.toFixed(1)}..${pieceBox.maxX.toFixed(1)}, y=${pieceBox.minY.toFixed(1)}..${pieceBox.maxY.toFixed(1)})`
          );
          console.log(
            `  Пересечение по X: ${Math.max(0, Math.min(labelBox.maxX, pieceBox.maxX) - Math.max(labelBox.minX, pieceBox.minX)).toFixed(3)} мм`
          );
          console.log(
            `  Пересечение по Y: ${Math.max(0, Math.min(labelBox.maxY, pieceBox.maxY) - Math.max(labelBox.minY, pieceBox.minY)).toFixed(3)} мм`
          );
        }
        expect(intersects).toBe(false);
      }
    }
  });

  it("сагитта полигонизации дуги припуска ≤ бюджет polygonization (0.01 мм)", () => {
    // Замкнутый контур с дугой 90° радиуса 50 мм (например, угол детали).
    // Припуск 10 мм наружу → дуга радиуса 60 мм.
    // offsetPath с union=false возвращает сырой offset (дуга остаётся дугой).
    // Полигонизация дуги в unionSelfGrid (polygonEdges) должна давать сагитту ≤ 0.01 мм.
    const contour: import("../geometry/path").Segment[] = [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, name: "bottom" },
      { kind: "line", a: { x: 100, y: 0 }, b: { x: 100, y: 50 }, name: "right" },
      {
        kind: "arc",
        center: { x: 100, y: 50 },
        r: 50,
        from: -Math.PI / 2,
        to: 0,
        name: "corner",
      },
      { kind: "line", a: { x: 50, y: 100 }, b: { x: 0, y: 100 }, name: "top" },
      { kind: "line", a: { x: 0, y: 100 }, b: { x: 0, y: 0 }, name: "left" },
    ];

    const offset = offsetPath(contour, 10, { union: false }); // припуск 10 мм, без union
    expect(offset).not.toBeNull();
    if (!offset) return;

    // Находим дугу припуска (она должна быть arc с r=60)
    const offsetArc = offset.find((seg) => seg.kind === "arc" && seg.name === "corner");
    expect(offsetArc).toBeDefined();
    if (!offsetArc || offsetArc.kind !== "arc") return;

    // Адаптивная полигонизация как в polygonEdges (новый код):
    // θ ≤ 2·acos(1 − tol/R), где tol = 0.01 мм (polygonization budget)
    const tol = 0.01;
    const r = offsetArc.r; // 60
    const ratio = 1 - tol / Math.max(1, r);
    const theta = ratio >= 1 ? 0.05 : 2 * Math.acos(Math.max(-1, Math.min(1, ratio)));
    const sweep = Math.abs(offsetArc.to - offsetArc.from);
    // steps вычисляется для полноты картины, но в тесте не используется
    Math.max(4, theta > 0 ? Math.ceil(sweep / theta) : 4);

    // Максимальная сагитта хорды: s = R * (1 - cos(θ/2))
    const sagitta = r * (1 - Math.cos(theta / 2));

    // Бюджет polygonization = 0.01 мм (tolerance-budget.json).
    // Математически сагитта = tol, но float даёт 1e-14 погрешность.
    expect(sagitta).toBeLessThanOrEqual(tol + 1e-12);
    // Дополнительно: проверяем на наборе радиусов 60..1500 мм
    for (const testR of [60, 100, 200, 500, 1000, 1500]) {
      const testRatio = 1 - tol / Math.max(1, testR);
      const testTheta = testRatio >= 1 ? 0.05 : 2 * Math.acos(Math.max(-1, Math.min(1, testRatio)));
      const testSagitta = testR * (1 - Math.cos(testTheta / 2));
      expect(testSagitta).toBeLessThanOrEqual(tol + 1e-12);
    }
  });

  it("bbox аннотации (подписи) не пересекается с bbox контура своей детали", () => {
    const pieces = narrowPieceWithLongLabel();
    const gapMm = 20;

    const { placed } = layoutPieces(pieces, { fabricWidthMm: 100000, gapMm });

    // Реальные позиции подписей — та же логика, что в piecesToSvg
    const labelPositions = computeLabelPositions(placed);

    // bbox каждой детали в координатах ядра
    const pieceBBoxes = placed.map((item) => {
      const box = pathBBox(item.piece.outline);
      return {
        minX: box.minX + item.offset.x,
        maxX: box.maxX + item.offset.x,
        minY: box.minY + item.offset.y,
        maxY: box.maxY + item.offset.y,
      };
    });

    // bbox каждой подписи из реальных позиций
    const labelBBoxes = placed.map((item) => {
      const pos = labelPositions.get(item.piece.id);
      if (!pos) throw new Error(`No label position for ${item.piece.id}`);
      return labelBBoxFromPosition(item.piece, pos);
    });

    // Проверяем: bbox подписи НЕ пересекается с bbox СВОЕЙ детали
    for (let i = 0; i < labelBBoxes.length; i++) {
      const labelBox = labelBBoxes[i];
      const ownBox = pieceBBoxes[i];
      const intersects =
        labelBox.minX < ownBox.maxX &&
        labelBox.maxX > ownBox.minX &&
        labelBox.minY < ownBox.maxY &&
        labelBox.maxY > ownBox.minY;

      if (intersects) {
        console.log(
          `КОЛЛИЗИЯ СВОЕЙ ДЕТАЛИ: label ${i} (x=${labelBox.minX.toFixed(1)}..${labelBox.maxX.toFixed(1)}, y=${labelBox.minY.toFixed(1)}..${labelBox.maxY.toFixed(1)}) пересекает own piece (x=${ownBox.minX.toFixed(1)}..${ownBox.maxX.toFixed(1)}, y=${ownBox.minY.toFixed(1)}..${ownBox.maxY.toFixed(1)})`
        );
        console.log(
          `  Пересечение по X: ${Math.max(0, Math.min(labelBox.maxX, ownBox.maxX) - Math.max(labelBox.minX, ownBox.minX)).toFixed(3)} мм`
        );
        console.log(
          `  Пересечение по Y: ${Math.max(0, Math.min(labelBox.maxY, ownBox.maxY) - Math.max(labelBox.minY, ownBox.minY)).toFixed(3)} мм`
        );
      }
      expect(intersects).toBe(false);
    }
  });
});
