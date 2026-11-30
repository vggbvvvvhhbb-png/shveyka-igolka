import { describe, expect, it } from "vitest";
import type { DesignSpec, PatternPiece } from "@shveyka/core/pattern/contracts";
import { pathIsClosed, segmentLength } from "../geometry/path";
import { pathSelfIntersects, pathTouchesItself } from "../geometry/offset";
import { buildPieceAllowance } from "../export/svg";
import { runQc } from "../qc";
import {
  BOOK_HIP_DEPTH_MM,
  buildGoredSkirt,
  GORED_SKIRT_ALLOWANCE,
  GORED_SKIRT_EASE,
  goreCount,
  goredCircumferences,
  MINIMUM_SWEEP_MM,
} from "./gored-skirt";

/** Спецификация шестиклинной юбки с поясом. */
const spec: DesignSpec = {
  garment: "custom",
  silhouette: "gored-6",
  waistFinish: "band",
  dartPlacement: "none",
  sleeve: "none",
  collar: "none",
  closure: "none",
  lengthMm: 700,
  easeProfile: "classic",
  seamAllowanceMm: 10,
};

/** Прибавки профиля «classic» и общий припуск. */
const options = {
  modernEase: { waistMm: GORED_SKIRT_EASE.classic.waistMm, hipMm: GORED_SKIRT_EASE.classic.hipMm },
  seamAllowanceMm: 10,
};

/** Мерки без прибавок: так числа книги сравниваются с числами чертежа. */
const bookOptions = { modernEase: { waistMm: 0, hipMm: 0 }, seamAllowanceMm: 10 };

/** Клинья юбки: детали без пояса. */
function gores(pieces: PatternPiece[]): PatternPiece[] {
  return pieces.filter((piece) => piece.id.startsWith("gore-"));
}

/** Длина ребра детали по имени. */
function edgeLength(piece: PatternPiece, name: string): number {
  const segment = piece.outline.find((item) => item.name === name);
  if (!segment) throw new Error(`У детали «${piece.name}» нет ребра «${name}».`);
  return segmentLength(segment);
}

/** Длина всех рёбер детали с указанным базовым именем. */
function edgeLengthByBase(piece: PatternPiece, base: string): number {
  return piece.outline
    .filter((item) => item.name && item.name.split("#")[0] === base)
    .reduce((sum, item) => sum + segmentLength(item), 0);
}

/** Точка бедра с левой стороны клина: конец верхней части бокового шва. */
function hipPoint(piece: PatternPiece, side: "left" | "right"): { x: number; y: number } {
  const upper = piece.outline.find((item) => item.name === `side-${side}`);
  if (!upper || upper.kind !== "line") {
    throw new Error(`У детали «${piece.name}» нет верхней части шва «side-${side}».`);
  }
  return side === "left" ? upper.b : upper.a;
}

/** Ширина клина по линии бедра: расстояние между точками бедра. */
function hipWidth(piece: PatternPiece): number {
  const left = hipPoint(piece, "left");
  const right = hipPoint(piece, "right");
  return Math.hypot(right.x - left.x, right.y - left.y);
}

/** Модель Zeisler (1917, стр. 52): талия 26″, бёдра 40″. */
const zeisler = { waist: 26 * 25.4, hip: 40 * 25.4 };

describe("клиньевая юбка: обхваты", () => {
  it("сумма ширин клиньев по верху равна талии с прибавкой", () => {
    const pieces = buildGoredSkirt({ waist: 700, hip: 960 }, spec, options);
    const sum = gores(pieces).reduce((acc, piece) => acc + edgeLength(piece, "waist"), 0);
    expect(sum).toBeCloseTo(700 + options.modernEase.waistMm, 6);
  });

  it("сумма ширин клиньев по низу равна обхвату низа", () => {
    const pieces = buildGoredSkirt({ waist: 700, hip: 960 }, spec, options);
    const circle = goredCircumferences({ waist: 700, hip: 960 }, spec, options);
    const sum = gores(pieces).reduce((acc, piece) => acc + edgeLength(piece, "hem"), 0);
    expect(sum).toBeCloseTo(circle.hemMm, 6);
  });

  it("обхват низа не меньше бёдер плюс 6 дюймов (Pivnick 1949, стр. 32)", () => {
    const circle = goredCircumferences({ waist: 700, hip: 960 }, spec, options);
    expect(circle.hemMm).toBeGreaterThanOrEqual(circle.hipMm + MINIMUM_SWEEP_MM - 1e-9);
    expect(MINIMUM_SWEEP_MM).toBeCloseTo(152.4, 6);
  });

  it("без мерки бёдер обхват бёдер равен талии и правило размаха не действует", () => {
    const circle = goredCircumferences({ waist: 700 }, spec, options);
    expect(circle.hipMm).toBeCloseTo(circle.waistMm, 6);
    expect(circle.hemMm).toBeCloseTo(circle.waistMm, 6);
  });

  it("расклешение от талии добавляется к обхвату талии", () => {
    const flared = { ...spec, flare: { from: "waist" as const, mm: 400 } };
    const circle = goredCircumferences({ waist: 700, hip: 700 }, flared, options);
    // Расклешение 400 мм больше минимального размаха, поэтому оно и решает.
    expect(circle.hemMm).toBeCloseTo(circle.waistMm + 400, 6);
  });
});

describe("клиньевая юбка: модель Zeisler", () => {
  it("ширина клиня по верху попадает в книжный диапазон 4–5 дюймов", () => {
    const pieces = buildGoredSkirt(zeisler, spec, bookOptions);
    const topWidth = edgeLength(pieces[0], "waist");
    const inches = topWidth / 25.4;
    expect(inches).toBeGreaterThan(4);
    expect(inches).toBeLessThan(5);
  });

  it("сумма ширин клиньев по верху равна талии модели", () => {
    const pieces = buildGoredSkirt(zeisler, spec, bookOptions);
    const sum = gores(pieces).reduce((acc, piece) => acc + edgeLength(piece, "waist"), 0);
    expect(sum).toBeCloseTo(zeisler.waist, 6);
  });

  it("арифметика книги сходится: половина талии 13″ = 9″ + 4″", () => {
    // Zeisler 1917, стр. 58: «Adding the front and side waist line
    // measurements we get 9 inches. This plus the back gore gathered to four
    // inches, gives 13 inches for half of the waist measurement».
    const halfWaist = zeisler.waist / 2;
    expect(halfWaist / 25.4).toBeCloseTo(13, 6);
    expect(9 + 4).toBeCloseTo(halfWaist / 25.4, 6);
    // Половина талии модели равна половине построенной юбки.
    const pieces = buildGoredSkirt(zeisler, spec, bookOptions);
    const sum = gores(pieces).reduce((acc, piece) => acc + edgeLength(piece, "waist"), 0);
    expect(sum / 2).toBeCloseTo(halfWaist, 6);
  });

  it("шесть клиньев по модели Zeisler дают нужный объём низа", () => {
    const pieces = buildGoredSkirt(zeisler, spec, bookOptions);
    expect(gores(pieces)).toHaveLength(6);
    const circle = goredCircumferences(zeisler, spec, bookOptions);
    const sum = gores(pieces).reduce((acc, piece) => acc + edgeLength(piece, "hem"), 0);
    expect(sum).toBeCloseTo(circle.hemMm, 6);
  });
});

describe("клиньевая юбка: стыковка швов", () => {
  it("периметр по линии бедра сходится в обхват бёдер", () => {
    const pieces = buildGoredSkirt({ waist: 700, hip: 960 }, spec, options);
    const circle = goredCircumferences({ waist: 700, hip: 960 }, spec, options);
    const sum = gores(pieces).reduce((acc, piece) => acc + hipWidth(piece), 0);
    expect(sum).toBeCloseTo(circle.hipMm, 6);
  });

  it("периметр по низу сходится в обхват низа", () => {
    const pieces = buildGoredSkirt({ waist: 700, hip: 960 }, spec, options);
    const circle = goredCircumferences({ waist: 700, hip: 960 }, spec, options);
    const sum = gores(pieces).reduce((acc, piece) => acc + edgeLength(piece, "hem"), 0);
    expect(sum).toBeCloseTo(circle.hemMm, 6);
  });

  it("длина всех боковых швов одинакова: клинья симметричны", () => {
    const pieces = buildGoredSkirt({ waist: 700, hip: 960 }, spec, options);
    const lengths = gores(pieces).map((piece) => edgeLengthByBase(piece, "side-left"));
    for (const length of lengths) {
      expect(length).toBeCloseTo(lengths[0], 6);
    }
    // Правый шов равен левому.
    for (const piece of gores(pieces)) {
      expect(edgeLengthByBase(piece, "side-right")).toBeCloseTo(
        edgeLengthByBase(piece, "side-left"),
        6
      );
    }
  });

  it("точка бедра лежит на глубине 7 дюймов (Pivnick 1949, стр. 90)", () => {
    const pieces = buildGoredSkirt({ waist: 700, hip: 960 }, spec, options);
    const point = hipPoint(pieces[0], "left");
    expect(Math.abs(point.y)).toBeCloseTo(BOOK_HIP_DEPTH_MM, 6);
    expect(BOOK_HIP_DEPTH_MM).toBeCloseTo(177.8, 6);
  });

  it("мерка глубины бедра переопределяет книжные 7 дюймов", () => {
    const pieces = buildGoredSkirt({ waist: 700, hip: 960, hipDepth: 200 }, spec, options);
    const point = hipPoint(pieces[0], "left");
    expect(Math.abs(point.y)).toBeCloseTo(200, 6);
  });

  it("юбка короче глубины бедра: шов прямой, перелома нет", () => {
    const shortSpec = { ...spec, lengthMm: 150 };
    const pieces = buildGoredSkirt({ waist: 700, hip: 960 }, shortSpec, options);
    const sideSegments = pieces[0].outline.filter((item) => item.name?.startsWith("side-"));
    expect(sideSegments).toHaveLength(2);
    expect(pieces[0].outline.some((item) => item.name?.includes("#2"))).toBe(false);
  });

  it("если бёдра уже талии, клинья не пережимаются: точка бедра не уходит внутрь", () => {
    // Ширина клиня по линии бедра не может быть меньше ширины по талии: иначе
    // шов входит внутрь детали и юбка не налезает на бёдра.
    const pieces = buildGoredSkirt({ waist: 960, hip: 700 }, spec, options);
    const piece = pieces[0];
    const circle = goredCircumferences({ waist: 960, hip: 700 }, spec, options);
    const topWidth = edgeLength(piece, "waist");
    expect(hipWidth(piece)).toBeCloseTo(topWidth, 6);
    expect(hipWidth(piece)).toBeGreaterThanOrEqual(circle.hipMm / 6 - 1e-9);
    // Шов при этом остаётся простым: клинья не самопересекаются.
    expect(pathSelfIntersects(piece.outline)).toBe(false);
  });
});

describe("клиньевая юбка: деталь", () => {
  it("контур клина замкнут и не самопересекается", () => {
    const pieces = buildGoredSkirt({ waist: 700, hip: 960 }, spec, options);
    for (const piece of gores(pieces)) {
      expect(pathIsClosed(piece.outline)).toBe(true);
      expect(pathSelfIntersects(piece.outline)).toBe(false);
      expect(pathTouchesItself(piece.outline)).toBe(false);
    }
  });

  it("у клина есть припуски: по талии и бокам 10 мм, по низу 30 мм", () => {
    const pieces = buildGoredSkirt({ waist: 700, hip: 960 }, spec, options);
    const perEdge = pieces[0].seamAllowance.perEdge ?? {};
    expect(perEdge.waist).toBe(GORED_SKIRT_ALLOWANCE.waist);
    expect(perEdge["side-left"]).toBe(GORED_SKIRT_ALLOWANCE.side);
    expect(perEdge["side-right"]).toBe(GORED_SKIRT_ALLOWANCE.side);
    expect(perEdge.hem).toBe(GORED_SKIRT_ALLOWANCE.hem);
  });

  it("контур припуска замкнут и не схлопнут", () => {
    const pieces = buildGoredSkirt({ waist: 700, hip: 960 }, spec, options);
    for (const piece of gores(pieces)) {
      const allowance = buildPieceAllowance(piece);
      expect(pathIsClosed(allowance)).toBe(true);
      expect(pathSelfIntersects(allowance)).toBe(false);
      expect(pathTouchesItself(allowance)).toBe(false);
    }
  });

  it("надсечки стоят парами у талии и у низа на каждом шве", () => {
    const pieces = buildGoredSkirt({ waist: 700, hip: 960 }, spec, options);
    for (const piece of gores(pieces)) {
      const pairs = piece.notches.map((notch) => notch.pair).sort();
      expect(pairs).toEqual(["hem", "hem", "waist", "waist"]);
      // Надсечка стоит только на шве.
      const seams = piece.seamEdges ?? [];
      for (const notch of piece.notches) {
        expect(seams).toContain(notch.edge.split("#")[0]);
      }
    }
  });

  it("долевая идёт вдоль клина: от середины талии к середине низа", () => {
    const pieces = buildGoredSkirt({ waist: 700, hip: 960 }, spec, options);
    const grain = pieces[0].grain;
    expect(grain.from.x).toBeCloseTo(0, 6);
    expect(grain.from.y).toBeCloseTo(0, 6);
    expect(grain.to.x).toBeCloseTo(0, 6);
    expect(grain.to.y).toBeCloseTo(-spec.lengthMm, 6);
  });

  it("вытачек нет: их припуск ушёл в швы клиньев", () => {
    const pieces = buildGoredSkirt({ waist: 700, hip: 960 }, spec, options);
    expect(pieces[0].darts).toHaveLength(0);
  });

  it("рецепт ссылается на книгу и страницу", () => {
    const pieces = buildGoredSkirt({ waist: 700, hip: 960 }, spec, options);
    expect(pieces[0].recipeRef).toEqual({ book: "Pivnick 1949", chapter: "IX", page: 90 });
  });

  it("число клиньев задаёт силуэт, а сгиба у клина нет", () => {
    const four = buildGoredSkirt(
      { waist: 700, hip: 960 },
      { ...spec, silhouette: "gored-4" },
      options
    );
    const twelve = buildGoredSkirt(
      { waist: 700, hip: 960 },
      { ...spec, silhouette: "gored-12" },
      options
    );
    expect(gores(four)).toHaveLength(4);
    expect(gores(twelve)).toHaveLength(12);
    expect(four[0].onFold).toBe(false);
    expect(twelve[0].onFold).toBe(false);
    expect(four[0].cutCount).toBe(1);
  });

  it("без силуэта клиневого берётся шесть клиньев", () => {
    expect(goreCount("gored-4")).toBe(4);
    expect(goreCount("gored-6")).toBe(6);
    expect(goreCount("gored-12")).toBe(12);
    expect(goreCount("straight")).toBe(6);
  });
});

describe("клиньевая юбка: пояс", () => {
  it("пояс добавляется отдельной деталью со сгибом по длинной кромке", () => {
    const pieces = buildGoredSkirt({ waist: 700, hip: 960 }, spec, options);
    const band = pieces[pieces.length - 1];
    expect(band.name).toBe("Пояс");
    expect(band.onFold).toBe(true);
    expect(band.foldLine).toBeDefined();
    const fold = band.outline.find((segment) => segment.name === "band-fold");
    expect(fold?.kind).toBe("line");
    if (fold?.kind === "line") {
      expect(band.foldLine!.from.x).toBeCloseTo(fold.a.x, 6);
      expect(band.foldLine!.to.x).toBeCloseTo(fold.b.x, 6);
    }
  });

  it("без пояса клиньевой юбки остаются только клинья", () => {
    const pieces = buildGoredSkirt(
      { waist: 700, hip: 960 },
      { ...spec, waistFinish: "none" },
      options
    );
    expect(pieces).toHaveLength(6);
  });
});

describe("сборка выкройки", () => {
  it("без талии построение невозможно", () => {
    expect(() => buildGoredSkirt({}, spec, options)).toThrow(/талии/);
  });

  it("проходит контроль без ошибок", () => {
    const pieces = buildGoredSkirt({ waist: 700, hip: 960 }, spec, options);
    // Ожидаемая талия — с прибавкой профиля: именно её должна дать выкройка.
    const expectedWaist = 700 + GORED_SKIRT_EASE.classic.waistMm;
    const report = runQc(pieces, spec, expectedWaist, 960 + GORED_SKIRT_EASE.classic.hipMm, {
      measurements: { waist: 700, hip: 960 },
    });
    expect(report.issues.filter((issue) => issue.level === "error")).toHaveLength(0);
  });
});
