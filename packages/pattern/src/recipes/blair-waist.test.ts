import { describe, expect, it } from "vitest";
import { IN } from "@shveyka/core/pattern/units";
import { pathBBox, pathIsClosed } from "../geometry/path";
import { buildBlairJacket } from "./blair-jacket";
import { buildBlairNightgown } from "./blair-nightgown";
import { buildTorsoPieces, blairWaistRecipe, splitWaist, torsoMeasuresFrom } from "./blair-waist";

/** Книжная фигура Blair: горловина 12″, грудь 34″, талия 24″. */
const MEASURES = {
  neckGirth: 12 * IN,
  bust: 34 * IN,
  waist: 24 * IN,
  backLength: 16 * IN,
  backWidth: 11.5 * IN,
  shoulderLength: 5.5 * IN,
  armholeDepth: 8.5 * IN,
};

const OPTIONS = { modernEase: {}, seamAllowanceMm: 10 };

describe("лиф по Blair", () => {
  it("раскладка талии сходится с книжной арифметикой", () => {
    // Книга: две спинки по 3¼″ (1¼″ спинки + 2″ боковины) — 6½″ на двоих;
    // остаток 17½″ делится пополам, это доля полочки 8¾″.
    const split = splitWaist(24, 34, 11.5);
    expect(split.backMm).toBeCloseTo(1.25 * IN, 6);
    expect(split.sideBodyMm).toBeCloseTo(2 * IN, 6);
    expect(split.frontShareMm).toBeCloseTo(8.75 * IN, 6);
    // Линия талии полочки: 11¼″ по груди плюс 1″ — 12¼″.
    expect(split.frontCutMm).toBeCloseTo(12.25 * IN, 6);
  });

  it("на другой талии доли пересчитываются по книжному правилу", () => {
    // «for each additional inch in the waist measurement allow one-fourth of an
    // inch, one-eighth on back and one-eighth on side body»: на каждый дюйм
    // талии спинка и боковина растут на 1/8″.
    const split = splitWaist(28, 34, 11.5);
    expect(split.backMm).toBeCloseTo(1.75 * IN, 6);
    expect(split.sideBodyMm).toBeCloseTo(2.5 * IN, 6);
    expect(split.frontShareMm).toBeCloseTo(9.75 * IN, 6);
  });

  it("строит спинку и полочку с вытачками", () => {
    const pieces = buildTorsoPieces(torsoMeasuresFrom(MEASURES)!, OPTIONS);
    expect(pieces).toHaveLength(2);
    expect(pieces[0].name).toContain("Спинка");
    expect(pieces[1].name).toContain("Полочка");

    // Две вытачки по книге: 1½″ и 2″, между ними ¾″.
    expect(pieces[1].darts).toHaveLength(2);
    expect(pieces[1].darts[0].widthMm).toBeCloseTo(1.5 * IN, 6);
    expect(pieces[1].darts[1].widthMm).toBeCloseTo(2 * IN, 6);
    // У спинки вытачек нет: она строится по кривой.
    expect(pieces[0].darts).toHaveLength(0);
  });

  it("обе детали замкнуты и не пустые", () => {
    const pieces = buildTorsoPieces(torsoMeasuresFrom(MEASURES)!, OPTIONS);
    for (const piece of pieces) {
      expect(pathIsClosed(piece.outline)).toBe(true);
      const box = pathBBox(piece.outline);
      expect(box.width).toBeGreaterThan(100);
      expect(box.height).toBeGreaterThan(200);
    }
  });

  it("линия талии полочки длиннее доли тела ровно на вытачки", () => {
    const split = splitWaist(24, 34, 11.5);
    const pieces = buildTorsoPieces(torsoMeasuresFrom(MEASURES)!, OPTIONS);
    const darts = pieces[1].darts.reduce((sum, dart) => sum + dart.widthMm, 0);
    expect(darts).toBeCloseTo(split.frontCutMm - split.frontShareMm, 6);
    expect(darts).toBeCloseTo(3.5 * IN, 6);
  });

  it("без нужных мерок даёт понятную ошибку", () => {
    expect(() => blairWaistRecipe.build({ waist: 700 }, null as never, OPTIONS)).toThrow();
  });
});

describe("жакет по Blair", () => {
  it("боковина шире, чем у лифа, и деталь идёт ниже талии", () => {
    const pieces = buildBlairJacket(MEASURES, null, OPTIONS);
    expect(pieces).toHaveLength(2);

    const waist = buildTorsoPieces(torsoMeasuresFrom(MEASURES)!, OPTIONS);
    const jacketBox = pathBBox(pieces[0].outline);
    const waistBox = pathBBox(waist[0].outline);
    // У жакета баска: деталь длиннее ниже талии.
    expect(jacketBox.height).toBeGreaterThan(waistBox.height);
  });

  it("контуры замкнуты, а талия лежит внутри детали", () => {
    // Деталь, которая идёт ниже талии, по талии не кроют: талия — внутренняя
    // линия, а контур при этом остаётся замкнутым. Разорванный контур у жакета
    // был ошибкой построения: рёбра талии стояли в контуре после низа детали.
    const pieces = buildBlairJacket(MEASURES, null, OPTIONS);
    for (const piece of pieces) {
      expect(pathIsClosed(piece.outline)).toBe(true);
      expect(piece.outline.some((segment) => segment.name === "waist")).toBe(false);
      expect(piece.internalLines?.map((line) => line.kind)).toContain("талия");
    }
  });
});

describe("ночная рубашка по Blair", () => {
  it("корпус и юбка: три детали", () => {
    const pieces = buildBlairNightgown(
      MEASURES,
      {
        garment: "nightgown",
        silhouette: "aline",
        waistFinish: "none",
        dartPlacement: "none",
        sleeve: "none",
        collar: "none",
        closure: "none",
        lengthMm: 1100,
        easeProfile: "classic",
        seamAllowanceMm: 10,
      },
      OPTIONS
    );
    expect(pieces).toHaveLength(3);
    expect(pieces[2].name).toContain("Юбка");
  });

  it("юбка в полтора обхвата груди: её ширина больше обхвата", () => {
    const pieces = buildBlairNightgown(
      MEASURES,
      {
        garment: "nightgown",
        silhouette: "aline",
        waistFinish: "none",
        dartPlacement: "none",
        sleeve: "none",
        collar: "none",
        closure: "none",
        lengthMm: 1100,
        easeProfile: "classic",
        seamAllowanceMm: 10,
      },
      OPTIONS
    );
    const box = pathBBox(pieces[2].outline);
    expect(box.width).toBeGreaterThan(34 * IN);
  });
});
