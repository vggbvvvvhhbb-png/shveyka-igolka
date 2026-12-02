import { describe, expect, it } from "vitest";
import {
  TROUSERS_ALLOWANCE,
  TROUSERS_EASE,
  buildTrousers,
  draftTrouserBack,
  draftTrouserFront,
  trouserBackCrotchLength,
  trouserBackInseamLength,
  trouserBackWaistLength,
  trouserFrontCrotchLength,
  trouserFrontInseamLength,
  trousersMeasures,
} from "./trousers-pivnick";
import type { DesignSpec, RecipeOptions } from "@shveyka/core/pattern/contracts";
import { runQc } from "../qc/index";

/**
 * Типовой мужской размер 50: обхват талии 82 см, бёдер 100 см.
 *
 * Мерки взяты из фикстуры §6 промпта сессии T.
 */
const MEASUREMENTS = {
  waist: 820,
  hip: 1000,
  trouserFrontLength: 1050,
  trouserKneeLength: 600,
  trouserBottomWidth: 480,
  trouserCrotchDepth: 280,
} as Record<string, number>;

const OPTIONS: RecipeOptions = {
  modernEase: TROUSERS_EASE.classic,
  seamAllowanceMm: 15,
};

const SPEC = {
  garment: "trousers",
  silhouette: "straight",
  waistFinish: "band",
  dartPlacement: "waist",
  sleeve: "none",
  collar: "none",
  closure: "buttons",
  lengthMm: 1050,
  easeProfile: "classic",
} as unknown as DesignSpec;

/** Длина ребра детали по всем сегментам с таким именем. */
function edgeLength(piece: { outline: { name?: string }[] }, edge: string): number {
  let sum = 0;
  for (const segment of piece.outline) {
    if (segment.name === edge) {
      const s = segment as { a: { x: number; y: number }; b: { x: number; y: number } };
      sum += Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
    }
  }
  return sum;
}

describe("брюки по Пивник, глава XX", () => {
  it("собирает мерки из обхватов и длин", () => {
    const m = trousersMeasures(MEASUREMENTS, OPTIONS);
    expect(m).not.toBeNull();
    expect(m!.waist).toBe(860);
    expect(m!.hip).toBe(1060);
    // Длина бока на дюйм больше длины переда, центр спинки — на полтора.
    expect(m!.sideLength).toBeCloseTo(1050 + 25.4, 6);
    expect(m!.backLength).toBeCloseTo(1050 + 38.1, 6);
  });

  it("не хватает мерок — честный отказ, а не половина кроя", () => {
    const m = trousersMeasures({ waist: 820, hip: 1000 }, OPTIONS);
    expect(m).toBeNull();
  });

  it("выводит длину переда из шага, если её не дали", () => {
    const withoutFront = { ...MEASUREMENTS };
    delete withoutFront.trouserFrontLength;
    const m = trousersMeasures({ ...withoutFront, trouserInseamLength: 770 }, OPTIONS);
    expect(m).not.toBeNull();
    expect(m!.frontLength).toBe(770 + 280);
  });

  it("строит перед по книге: длина переда и ширина низа", () => {
    const m = trousersMeasures(MEASUREMENTS, OPTIONS)!;
    const front = draftTrouserFront(m);
    // Долевая переда идёт от талии до низа, низ перпендикулярен долевой.
    expect(front.M.y).toBeCloseTo(0, 6);
    expect(front.L.y).toBeCloseTo(m.frontLength, 6);
    expect(front.M.x).toBeCloseTo(front.L.x, 6);
    // Точка L — на расстоянии E–K от центра переда (шаг 17).
    expect(front.L.x).toBeCloseTo((3 * m.hip) / 32 - 6.35, 6);
    // Точка J — на четверть отрезка E–F за подъёмом (шаг 15).
    expect(front.J.x).toBeCloseTo(-12.7 - m.hip / 16, 6);
  });

  it("строит спинку по книге: линия талии и вытачки", () => {
    const m = trousersMeasures(MEASUREMENTS, OPTIONS)!;
    const front = draftTrouserFront(m);
    const back = draftTrouserBack(front, m);
    // Точка 1 — на полтора дюйма выше линии талии переда (шаг 30).
    expect(back.p1.y).toBeCloseTo(-38.1, 6);
    // Точка 3 — четверть обхвата талии от точки 2 (шаг 32).
    expect(back.p3.x - back.p2.x).toBeCloseTo(m.waist / 4, 6);
    // Спинка шише переда на полдюйма с каждой стороны (шаги 33–37).
    expect(back.p4.x - front.O.x).toBeCloseTo(12.7, 6);
    expect(front.Q.x - back.p7.x).toBeCloseTo(12.7, 6);
    // Вытачки забирают разницу линии талии спинки (шаг 47).
    expect(back.difference).toBeGreaterThan(0);
  });

  it("выравнивает шаговый шов спинки с шаговым швом переда (шаг 55)", () => {
    const m = trousersMeasures(MEASUREMENTS, OPTIONS)!;
    const front = draftTrouserFront(m);
    const back = draftTrouserBack(front, m);
    const frontInseam = trouserFrontInseamLength(front);
    const backInseam = trouserBackInseamLength(back);
    expect(Math.abs(frontInseam - backInseam)).toBeLessThanOrEqual(1);
  });

  it("сводит талию спинки к четверти обхвата талии после вытачек", () => {
    const m = trousersMeasures(MEASUREMENTS, OPTIONS)!;
    const front = draftTrouserFront(m);
    const back = draftTrouserBack(front, m);
    // Готовая талия спинки — это талия черновой линии 3–13, из которой вытачки
    // забрали разницу с четвертью обхвата талии (шаги 46–54).
    expect(Math.abs(trouserBackWaistLength(back) - m.waist / 4)).toBeLessThanOrEqual(1);
  });

  it("разделяет лекала по материалам", () => {
    const pieces = buildTrousers(MEASUREMENTS, SPEC, OPTIONS);
    const byMaterial = new Map<string, number>();
    for (const piece of pieces) {
      const material = piece.material ?? "main";
      byMaterial.set(material, (byMaterial.get(material) ?? 0) + 1);
    }
    expect(byMaterial.get("main")).toBe(4);
    expect(byMaterial.get("lining")).toBe(4);
    expect(byMaterial.get("interfacing")).toBe(1);
    // Подпись материала видна человеку.
    expect(pieces.every((piece) => Boolean(piece.materialLabel))).toBe(true);
  });

  it("задаёт припуски по рёбрам и эталон долевой по низу", () => {
    const pieces = buildTrousers(MEASUREMENTS, SPEC, OPTIONS);
    const front = pieces.find((piece) => piece.id === "trousers-front")!;
    expect(front.seamAllowance.perEdge?.["hem-front"]).toBe(TROUSERS_ALLOWANCE.hem);
    expect(front.grainReference).toEqual({ edge: "hem-front", perpendicular: true });
    // Складка на талии — одна, шириной в полтора дюйма.
    expect(front.pleats?.count).toBe(1);
    expect(edgeLength(front, "pleat")).toBeCloseTo(38, 0);
  });

  it("записывает источник метода для книжных деталей и честно молчит о своих", () => {
    const pieces = buildTrousers(MEASUREMENTS, SPEC, OPTIONS);
    const front = pieces.find((piece) => piece.id === "trousers-front")!;
    const back = pieces.find((piece) => piece.id === "trousers-back")!;
    const band = pieces.find((piece) => piece.id === "trousers-waistband")!;
    expect(front.recipeRef).toEqual({ book: "Pivnick 1949", chapter: "XX", page: 263 });
    expect(back.recipeRef?.book).toBe("Pivnick 1949");
    // Пояс, гульфик, карман и подкладка в книге отсутствуют.
    expect(band.recipeRef).toBeNull();
  });

  it("рисует кривые сиденья переда и спинки разной длины — это видно в числах", () => {
    const m = trousersMeasures(MEASUREMENTS, OPTIONS)!;
    const front = draftTrouserFront(m);
    const back = draftTrouserBack(front, m);
    // Расхождение кривых сиденья — реальное расхождение в книге Пивник,
    // задокументированное в docs/solutions/53. Здесь оно фиксируется числами,
    // чтобы изменение построения было заметно.
    const frontCrotch = trouserFrontCrotchLength(front);
    const backCrotch = trouserBackCrotchLength(back);
    expect(frontCrotch).toBeGreaterThan(0);
    expect(backCrotch).toBeGreaterThan(frontCrotch);
  });
});

describe("брюки: контроль", () => {
  it("контролёр не находит ошибок и не блокирует выгрузку", () => {
    const pieces = buildTrousers(MEASUREMENTS, SPEC, OPTIONS);
    const report = runQc(pieces, SPEC, 860, 1000, { measurements: MEASUREMENTS });
    const errors = report.issues.filter((issue) => issue.level === "error");
    expect(errors.map((issue) => issue.code)).toEqual([]);
    expect(report.passed).toBe(true);
  });

  it("расхождение кривых сиденья показывается честно, с числами", () => {
    const pieces = buildTrousers(MEASUREMENTS, SPEC, OPTIONS);
    const report = runQc(pieces, SPEC, 860, 1000, { measurements: MEASUREMENTS });
    const crotch = report.issues.find((issue) => issue.code === "TROUSERS_CROTCH");
    expect(crotch).toBeDefined();
    expect(crotch?.level).toBe("warn");
    expect(crotch?.human).toContain("docs/solutions/53");
  });
});
