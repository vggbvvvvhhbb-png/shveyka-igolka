import { describe, expect, it } from "vitest";
import type { DesignSpec, PatternPiece } from "@shveyka/core/pattern/contracts";
import { pathIsClosed, segmentLength } from "../geometry/path";
import { runQc } from "../qc";
import { buildAdultDrawers, buildChildDrawers } from "./drawers-blair";

const IN = 25.4;

const spec: DesignSpec = {
  garment: "drawers-child",
  silhouette: "straight",
  waistFinish: "none",
  dartPlacement: "none",
  sleeve: "none",
  collar: "none",
  closure: "none",
  lengthMm: 600,
  easeProfile: "classic",
  seamAllowanceMm: 10,
};

const options = { modernEase: {}, seamAllowanceMm: 10 };

// Мерки с рисунков книги: у ребёнка обхват талии 20″ и длина 16″,
// у взрослых — обхват талии 24″ (Blair 1897, стр. 30 и 32).
const childMeasurements = { waist: 20 * IN, waistToKnee: 16 * IN };
const adultMeasurements = { waist: 24 * IN, waistToKnee: 24 * IN };

/** Точка контура по имени ребра. */
function pointOf(piece: PatternPiece, edge: string, which: "a" | "b") {
  const segment = piece.outline.find((item) => item.name === edge);
  if (!segment) throw new Error(`Нет ребра «${edge}»`);
  if (segment.kind === "arc") throw new Error(`Ребро «${edge}» — дуга`);
  return which === "a" ? segment.a : segment.b;
}

/** Длина ребра по имени. */
function lengthOf(piece: PatternPiece, edge: string): number {
  const segment = piece.outline.find((item) => item.name === edge);
  if (!segment) throw new Error(`Нет ребра «${edge}»`);
  return segmentLength(segment);
}

describe("панталоны детские (Blair 1897, стр. 14–15)", () => {
  const pieces = buildChildDrawers(childMeasurements, spec, options);
  const piece = pieces[0];

  it("строит одну деталь ноги по сгибу", () => {
    expect(pieces).toHaveLength(1);
    expect(piece.onFold).toBe(true);
    expect(piece.cutCount).toBe(1);
  });

  it("ширина низа — половина обхвата талии", () => {
    // «mark for the width of bottom one-half of band measure»
    expect(lengthOf(piece, "leg-hem")).toBeCloseTo(childMeasurements.waist / 2, 6);
  });

  it("линия сиденья на 5/8 длины, ширина сиденья — 3/4 длины", () => {
    // «measure downward from 1 five-eighths of the length to 3; from this point
    //  measure out three-fourths of the length»
    const seat = pointOf(piece, "leg-seam", "a");
    expect(seat.x).toBeCloseTo((3 / 4) * childMeasurements.waistToKnee, 6);
    expect(seat.y).toBeCloseTo((5 / 8) * childMeasurements.waistToKnee, 6);
  });

  it("ширина верха — 4/7 обхвата, верх на 2½″ выше талии", () => {
    // «measure out from 1 four-sevenths of band and mark, from this point
    //  measure up two and one-half inches to 6»
    const top = pointOf(piece, "waist-top", "b");
    expect(top.x).toBeCloseTo((4 / 7) * childMeasurements.waist, 6);
    expect(top.y).toBeCloseTo(-2.5 * IN, 6);
  });

  it("верхнее и боковое рёбра прямые, как в книге", () => {
    // «connect 6 with 4 at seat line by a straight line and connect 1 and 6 by
    //  a straight line»
    expect(piece.outline.find((item) => item.name === "waist-top")?.kind).toBe("line");
    expect(piece.outline.find((item) => item.name === "side")?.kind).toBe("line");
  });

  it("низ сиденья — вогнутая кривая внутрь детали", () => {
    // «connect this point with 2 by an inward curve»
    const segment = piece.outline.find((item) => item.name === "leg-seam");
    expect(segment?.kind).toBe("bezier");
    if (segment?.kind !== "bezier") return;
    // Середина кривой лежит левее хорды 4–2, то есть ближе к сгибу.
    const mid = {
      x: (segment.a.x + 3 * segment.c1.x + 3 * segment.c2.x + segment.b.x) / 8,
      y: (segment.a.y + 3 * segment.c1.y + 3 * segment.c2.y + segment.b.y) / 8,
    };
    const chordMid = {
      x: (segment.a.x + segment.b.x) / 2,
      y: (segment.a.y + segment.b.y) / 2,
    };
    expect(mid.x).toBeLessThan(chordMid.x);
  });

  it("долевая идёт вдоль низа: книга кладёт низ на кромку ткани", () => {
    const grain = piece.grain;
    expect(grain.from.y).toBeCloseTo(grain.to.y, 6);
  });

  it("контур замкнут, у швов есть надсечки", () => {
    expect(pathIsClosed(piece.outline)).toBe(true);
    for (const edge of piece.seamEdges ?? []) {
      expect(piece.notches.some((notch) => notch.edge === edge)).toBe(true);
    }
  });

  it("без мерки «от талии до колена» построение невозможно", () => {
    expect(() => buildChildDrawers({ waist: 500 }, spec, options)).toThrow(/колена/);
  });
});

describe("панталоны взрослые (Blair 1897, стр. 30–32)", () => {
  const pieces = buildAdultDrawers(adultMeasurements, spec, options);
  const front = pieces[0];
  const back = pieces[1];
  const band = pieces[2];

  it("строит перед, спинку и пояс", () => {
    expect(pieces).toHaveLength(3);
    expect(front.name).toContain("перед");
    expect(back.name).toContain("спинка");
    expect(band.name).toContain("Пояс");
  });

  it("линия сиденья на половине длины, ширина сиденья — 3/4 длины", () => {
    // «For the seat line, measure down from 1 one-half of the length to 3;
    //  from this point measure out three-quarters of the length»
    const seat = pointOf(front, "leg-inner", "a");
    expect(seat.x).toBeCloseTo((3 / 4) * adultMeasurements.waistToKnee, 6);
    expect(seat.y).toBeCloseTo(adultMeasurements.waistToKnee / 2, 6);
  });

  it("верх переда — 4/7 обхвата плюс 2½″ вверх", () => {
    const top = pointOf(front, "waist-front", "b");
    expect(top.x).toBeCloseTo((4 / 7) * adultMeasurements.waist, 6);
    expect(top.y).toBeCloseTo(-2.5 * IN, 6);
  });

  it("линия талии спинки на 3″ шире переда", () => {
    // «For back of drawers measure out from 5 three inches and mark 7»
    const frontTop = pointOf(front, "waist-front", "b");
    const backTop = pointOf(back, "waist-back", "b");
    expect(backTop.x - frontTop.x).toBeCloseTo(2 * IN, 6);
    expect(backTop.y).toBeCloseTo(-5 * IN, 6);
  });

  it("низ равен половине обхвата талии", () => {
    // «At bottom from fold of paper measure out one-half of band measure»
    expect(lengthOf(front, "leg-hem")).toBeCloseTo(adultMeasurements.waist / 2, 6);
  });

  it("шов между ногами у переда и спинки одной длины", () => {
    // Кривая 4–2 одна и та же: оба куска сшиваются по ней.
    expect(lengthOf(front, "leg-inner")).toBeCloseTo(lengthOf(back, "leg-inner"), 6);
  });

  it("пояс: три дюйма в ширину, длина — обхват талии плюс запас на застёжку", () => {
    // «make it three inches wide and the length of the waist measure, allowing
    //  one inch for lapping at each opening»
    expect(lengthOf(band, "band-fold")).toBeCloseTo(adultMeasurements.waist + 2 * IN, 6);
    expect(lengthOf(band, "band-side")).toBeCloseTo(3 * IN, 6);
  });

  it("бок спинки проходит через книжную точку 7 на линии талии", () => {
    // «For back of drawers measure out from 5 three inches and mark 7» —
    // точка 7 лежит на боку спинки, там, где он пересекает линию талии.
    const segment = back.outline.find((item) => item.name === "side-back");
    expect(segment?.kind).toBe("bezier");
    if (segment?.kind !== "bezier") return;
    const yAt = (t: number) => {
      const u = 1 - t;
      return (
        u * u * u * segment.a.y +
        3 * u * u * t * segment.c1.y +
        3 * u * t * t * segment.c2.y +
        t * t * t * segment.b.y
      );
    };
    const xAt = (t: number) => {
      const u = 1 - t;
      return (
        u * u * u * segment.a.x +
        3 * u * u * t * segment.c1.x +
        3 * u * t * t * segment.c2.x +
        t * t * t * segment.b.x
      );
    };
    // Параметр, при котором кривая пересекает линию талии.
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 60; i += 1) {
      const mid = (lo + hi) / 2;
      if (yAt(mid) < 0) lo = mid;
      else hi = mid;
    }
    const expected = (4 / 7) * adultMeasurements.waist + 3 * IN;
    expect(xAt((lo + hi) / 2)).toBeCloseTo(expected, 3);
  });

  it("контуры замкнуты", () => {
    for (const piece of pieces) {
      expect(pathIsClosed(piece.outline)).toBe(true);
    }
  });

  it("контролёр не находит ошибок", () => {
    const report = runQc(pieces, spec, adultMeasurements.waist, undefined, {
      measurements: adultMeasurements,
    });
    const errors = report.issues.filter((issue) => issue.level === "error");
    expect(errors.map((issue) => issue.code)).toEqual([]);
    expect(report.passed).toBe(true);
  });
});

describe("панталоны детские: контроль", () => {
  it("контролёр не находит ошибок", () => {
    const pieces = buildChildDrawers(childMeasurements, spec, options);
    const report = runQc(pieces, spec, childMeasurements.waist, undefined, {
      measurements: childMeasurements,
    });
    const errors = report.issues.filter((issue) => issue.level === "error");
    expect(errors.map((issue) => issue.code)).toEqual([]);
    expect(report.passed).toBe(true);
  });
});
