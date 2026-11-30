import { describe, expect, it } from "vitest";
import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import { flattenPath } from "../geometry/path";
import { buildDxf, dxfBounds, DXF_CHORD_TOLERANCE_MM, sampleOutline } from "./dxf";

/** Прямоугольная деталь 100×200 мм. */
function rectangle(options: { allowanceMm?: number; pieceNumber?: number } = {}): PatternPiece {
  const allowanceMm = options.allowanceMm ?? 0;
  return {
    id: `detail-${options.pieceNumber ?? 1}`,
    name: "Перед",
    outline: [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, name: "hem" },
      { kind: "line", a: { x: 100, y: 0 }, b: { x: 100, y: 200 }, name: "side" },
      { kind: "line", a: { x: 100, y: 200 }, b: { x: 0, y: 200 }, name: "waist" },
      { kind: "line", a: { x: 0, y: 200 }, b: { x: 0, y: 0 }, name: "side" },
    ],
    seamAllowance: { mm: allowanceMm },
    grain: { from: { x: 50, y: 10 }, to: { x: 50, y: 190 } },
    notches: [],
    darts: [],
    cutCount: 1,
    onFold: false,
    pieceNumber: options.pieceNumber ?? 1,
    recipeRef: null,
  };
}

/** Пара «код-значение» файла DXF. */
type DxfPair = { code: number; value: string };

/** Читает файл в пары «код-значение». */
function readPairs(dxf: string): DxfPair[] {
  const lines = dxf.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  const pairs: DxfPair[] = [];
  for (let index = 0; index < lines.length; index += 2) {
    pairs.push({ code: Number(lines[index]), value: lines[index + 1] });
  }
  return pairs;
}

/** Значение переменной или слоя из HEADER/TABLES. */
function readByCode(pairs: DxfPair[], code: number): string[] {
  return pairs.filter((pair) => pair.code === code).map((pair) => pair.value);
}

/** Ломаная из файла. */
type DxfPolyline = { layer: string; closed: boolean; vertices: Array<{ x: number; y: number }> };

/**
 * Разбирает ломаные из файла.
 *
 * Отдельный разбор нужен потому, что вершины R12 — это вложенные сущности
 * VERTEX внутри POLYLINE: их не видно, если читать файл как плоский список.
 */
function readPolylines(pairs: DxfPair[]): DxfPolyline[] {
  const polylines: DxfPolyline[] = [];
  let current: DxfPolyline | null = null;
  let vertex: { x: number; y: number } | null = null;
  let state: "none" | "polyline" | "vertex" = "none";

  for (const pair of pairs) {
    if (pair.code === 0) {
      if (state === "vertex" && vertex && current) current.vertices.push(vertex);
      vertex = null;
      if (pair.value === "POLYLINE") {
        current = { layer: "", closed: false, vertices: [] };
        state = "polyline";
      } else if (pair.value === "VERTEX" && current) {
        vertex = { x: 0, y: 0 };
        state = "vertex";
      } else if (pair.value === "SEQEND") {
        if (current) polylines.push(current);
        current = null;
        state = "none";
      } else {
        current = null;
        state = "none";
      }
      continue;
    }
    if (state === "polyline" && current) {
      if (pair.code === 8) current.layer = pair.value;
      if (pair.code === 70) current.closed = Number(pair.value) === 1;
    }
    if (state === "vertex" && vertex) {
      if (pair.code === 10) vertex.x = Number(pair.value);
      if (pair.code === 20) vertex.y = Number(pair.value);
    }
  }
  return polylines;
}

/** Отрезки из файла: слой, начало и конец. */
type DxfLine = {
  layer: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
};

/** Читает отрезки из файла. */
function readLines(pairs: DxfPair[]): DxfLine[] {
  const lines: DxfLine[] = [];
  let current: DxfLine | null = null;
  for (const pair of pairs) {
    if (pair.code === 0) {
      if (pair.value === "LINE") {
        current = { layer: "", from: { x: 0, y: 0 }, to: { x: 0, y: 0 } };
        lines.push(current);
      } else {
        current = null;
      }
      continue;
    }
    if (!current) continue;
    if (pair.code === 8) current.layer = pair.value;
    if (pair.code === 10) current.from.x = Number(pair.value);
    if (pair.code === 20) current.from.y = Number(pair.value);
    if (pair.code === 11) current.to.x = Number(pair.value);
    if (pair.code === 21) current.to.y = Number(pair.value);
  }
  return lines;
}

/** Имена слоёв из таблицы слоёв. */
function readLayerNames(pairs: DxfPair[]): string[] {
  const names: string[] = [];
  let inLayer = false;
  for (const pair of pairs) {
    if (pair.code === 0) {
      inLayer = pair.value === "LAYER";
      continue;
    }
    if (inLayer && pair.code === 2) names.push(pair.value);
  }
  return names;
}

/** Габариты ломаной по вершинам. */
function bboxOf(vertices: Array<{ x: number; y: number }>): {
  width: number;
  height: number;
} {
  const xs = vertices.map((vertex) => vertex.x);
  const ys = vertices.map((vertex) => vertex.y);
  return {
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
  };
}

describe("DXF выкройки", () => {
  it("файл начинается с секции HEADER и заканчивается EOF", () => {
    const dxf = buildDxf([rectangle()]);
    expect(dxf.startsWith("0\nSECTION\n2\nHEADER\n")).toBe(true);
    expect(dxf.endsWith("0\nENDSEC\n0\nEOF\n")).toBe(true);
  });

  it("разделы идут в порядке HEADER, TABLES, ENTITIES, EOF", () => {
    const dxf = buildDxf([rectangle()]);
    const header = dxf.indexOf("2\nHEADER");
    const tables = dxf.indexOf("2\nTABLES");
    const entities = dxf.indexOf("2\nENTITIES");
    const eof = dxf.lastIndexOf("0\nEOF");
    expect(header).toBeGreaterThan(-1);
    expect(header).toBeLessThan(tables);
    expect(tables).toBeLessThan(entities);
    expect(entities).toBeLessThan(eof);
  });

  it("в HEADER объявлены версия AC1009 и миллиметры", () => {
    const dxf = buildDxf([rectangle()]);
    const pairs = readPairs(dxf);
    expect(readByCode(pairs, 1)).toContain("AC1009");
    // $INSUNITS = 4 — миллиметры.
    const insUnits = pairs.findIndex((pair) => pair.code === 9 && pair.value === "$INSUNITS");
    expect(insUnits).toBeGreaterThan(-1);
    expect(pairs[insUnits + 1]).toEqual({ code: 70, value: "4" });
  });

  it("в дюймах единицы другие, а координаты переведены", () => {
    const dxf = buildDxf([rectangle()], { units: "inch" });
    const pairs = readPairs(dxf);
    const insUnits = pairs.findIndex((pair) => pair.code === 9 && pair.value === "$INSUNITS");
    expect(pairs[insUnits + 1]).toEqual({ code: 70, value: "1" });
    const polylines = readPolylines(pairs);
    const box = bboxOf(polylines[0].vertices);
    // 100 мм = 3,937 дюйма, 200 мм = 7,874 дюйма.
    expect(box.width).toBeCloseTo(100 / 25.4, 3);
    expect(box.height).toBeCloseTo(200 / 25.4, 3);
  });

  it("каждая POLYLINE замкнута, а число вершин совпадает с разбиением контура", () => {
    const piece = rectangle({ allowanceMm: 10 });
    const dxf = buildDxf([piece]);
    const polylines = readPolylines(readPairs(dxf));
    expect(polylines.length).toBe(2);

    const outline = polylines.find((polyline) => polyline.layer === "PIECE_1");
    expect(outline).toBeDefined();
    if (!outline) return;
    expect(outline.closed).toBe(true);
    // Первая вершина повторяется последней: контур действительно замкнут.
    expect(outline.vertices[0]).toEqual(outline.vertices[outline.vertices.length - 1]);
    expect(outline.vertices.length).toBe(sampleOutline(piece.outline).length);
  });

  it("кривая разбивается ломаной по допуску, а не «как получится»", () => {
    // Полукруг: вершин столько же, сколько даёт правило разбиения.
    const piece: PatternPiece = {
      ...rectangle(),
      outline: [
        { kind: "arc", center: { x: 0, y: 0 }, r: 50, from: 0, to: Math.PI },
        { kind: "line", a: { x: -50, y: 0 }, b: { x: 50, y: 0 } },
      ],
    };
    const dxf = buildDxf([piece]);
    const polylines = readPolylines(readPairs(dxf));
    const outline = polylines[0];
    const expected = flattenPath(piece.outline, DXF_CHORD_TOLERANCE_MM).length;
    expect(outline.vertices.length).toBe(expected);
    // Радиус 50 мм и допуск 0,05 мм дают десятки вершин, а не две.
    expect(outline.vertices.length).toBeGreaterThan(10);
  });

  it("прямоугольная деталь 100×200 мм даёт габариты ровно 100×200 мм", () => {
    const dxf = buildDxf([rectangle()]);
    const polylines = readPolylines(readPairs(dxf));
    expect(polylines.length).toBe(1);
    const box = bboxOf(polylines[0].vertices);
    expect(box.width).toBe(100);
    expect(box.height).toBe(200);
  });

  it("слой припуска есть у детали с припуском и нет у детали без него", () => {
    const withAllowance = readLayerNames(readPairs(buildDxf([rectangle({ allowanceMm: 10 })])));
    expect(withAllowance).toContain("ALLOWANCE_PIECE_1");
    expect(withAllowance).toContain("PIECE_1");
    expect(withAllowance).toContain("MARKING_PIECE_1");

    const withoutAllowance = readLayerNames(readPairs(buildDxf([rectangle()])));
    expect(withoutAllowance).not.toContain("ALLOWANCE_PIECE_1");
    expect(withoutAllowance.some((name) => name.startsWith("ALLOWANCE"))).toBe(false);
  });

  it("у детали с припуском две ломаные: шов и припуск", () => {
    const polylines = readPolylines(readPairs(buildDxf([rectangle({ allowanceMm: 10 })])));
    const allowance = polylines.find((polyline) => polyline.layer === "ALLOWANCE_PIECE_1");
    expect(allowance).toBeDefined();
    // Припуск 10 мм добавляет по 10 мм с каждой стороны.
    const box = bboxOf(allowance ? allowance.vertices : []);
    expect(box.width).toBe(120);
    expect(box.height).toBe(220);
  });

  it("долевая выгружена отрезком LINE", () => {
    const piece = rectangle();
    const lines = readLines(readPairs(buildDxf([piece])));
    const grain = lines.find(
      (line) =>
        line.from.x === piece.grain.from.x &&
        line.from.y === piece.grain.from.y &&
        line.to.x === piece.grain.to.x &&
        line.to.y === piece.grain.to.y
    );
    expect(grain).toBeDefined();
    expect(grain?.layer).toBe("MARKING_PIECE_1");
    // Стрелка долевой — два пера: вместе с линией их три отрезка.
    expect(lines.length).toBe(3);
  });

  it("линия сгиба выгружена отрезком, когда она есть", () => {
    const piece: PatternPiece = {
      ...rectangle(),
      foldLine: { from: { x: 0, y: 0 }, to: { x: 0, y: 200 } },
    };
    const lines = readLines(readPairs(buildDxf([piece])));
    const fold = lines.find(
      (line) =>
        line.from.x === piece.foldLine?.from.x &&
        line.from.y === piece.foldLine?.from.y &&
        line.to.x === piece.foldLine?.to.x &&
        line.to.y === piece.foldLine?.to.y
    );
    expect(fold).toBeDefined();

    const withoutFold = readLines(readPairs(buildDxf([rectangle()])));
    expect(withoutFold.length).toBe(3);
  });

  it("надпись детали есть в файле", () => {
    const pairs = readPairs(buildDxf([rectangle()]));
    const texts = readByCode(pairs, 1);
    expect(texts.some((value) => value.includes("Перед"))).toBe(true);
    expect(texts.some((value) => value.startsWith("1 —"))).toBe(true);
  });

  it("габариты выкройки считаются по линии шва", () => {
    expect(dxfBounds([rectangle()])).toEqual({ minX: 0, minY: 0, maxX: 100, maxY: 200 });
  });

  it("габариты нескольких деталей — общая рамка", () => {
    const first = rectangle({ pieceNumber: 1 });
    const second: PatternPiece = {
      ...rectangle({ pieceNumber: 2 }),
      outline: [
        { kind: "line", a: { x: 200, y: -50 }, b: { x: 300, y: -50 } },
        { kind: "line", a: { x: 300, y: -50 }, b: { x: 300, y: 50 } },
        { kind: "line", a: { x: 300, y: 50 }, b: { x: 200, y: 50 } },
        { kind: "line", a: { x: 200, y: 50 }, b: { x: 200, y: -50 } },
      ],
    };
    expect(dxfBounds([first, second])).toEqual({ minX: 0, minY: -50, maxX: 300, maxY: 200 });
  });

  it("в HEADER границы совпадают с габаритами выкройки", () => {
    const dxf = buildDxf([rectangle()]);
    const pairs = readPairs(dxf);
    const extMin = pairs.findIndex((pair) => pair.code === 9 && pair.value === "$EXTMIN");
    const extMax = pairs.findIndex((pair) => pair.code === 9 && pair.value === "$EXTMAX");
    // После кода 9 идут пары 10 (X), 20 (Y) и 30 (Z).
    expect(Number(pairs[extMin + 1].value)).toBe(0);
    expect(Number(pairs[extMin + 2].value)).toBe(0);
    expect(Number(pairs[extMax + 1].value)).toBe(100);
    expect(Number(pairs[extMax + 2].value)).toBe(200);
  });
});
