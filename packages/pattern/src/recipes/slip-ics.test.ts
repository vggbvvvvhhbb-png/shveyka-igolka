import { describe, expect, it } from "vitest";
import type { DesignSpec, PatternPiece } from "@shveyka/core/pattern/contracts";
import { pathIsClosed, segmentLength } from "../geometry/path";
import { pathSelfIntersects, pathTouchesItself } from "../geometry/offset";
import { buildPieceAllowance } from "../export/svg";
import { runQc } from "../qc";
import {
  buildIcsSlip,
  SLIP_DART_DEPTH_MM,
  SLIP_DART_FULLNESS_MM,
  SLIP_DART_SLANT_MM,
  SLIP_EASE,
  SLIP_HEM_DEPTH_MM,
  SLIP_MAX_HIP_MM,
  SLIP_SEAM_ALLOWANCE_MM,
  slipDimensions,
  slipFabricRequirement,
  slipRecipe,
} from "./slip-ics";

const INCH = 25.4;

/** Спецификация комбинации. */
const spec: DesignSpec = {
  garment: "slip",
  silhouette: "straight",
  waistFinish: "none",
  // Вытачка у комбинации собирается, а не заутюживается (ICS 1926, стр. 5).
  dartPlacement: "gathered",
  sleeve: "none",
  collar: "none",
  closure: "none",
  lengthMm: 1000,
  easeProfile: "classic",
  seamAllowanceMm: 10,
};

/**
 * Мерки студии по умолчанию: грудь 86 см, бёдра 98 см, расстояние от
 * подмышки до линии вытачки 36 см (книжная «under-arm measurement»).
 */
const MEASUREMENTS = { bust: 860, hip: 980, underarmToDart: 360 };

/** Прибавки профиля «classic». */
const options = {
  modernEase: {
    bustMm: SLIP_EASE.classic.bustMm,
    hipMm: SLIP_EASE.classic.hipMm,
  },
  seamAllowanceMm: 10,
};

/** Мерки без прибавок: так числа книги сравниваются с числами чертежа. */
const bookOptions = { modernEase: { bustMm: 0, hipMm: 0 }, seamAllowanceMm: 10 };

/** Детали комбинации. */
function parts(pieces: PatternPiece[]): PatternPiece[] {
  return pieces.filter((piece) => piece.id.startsWith("slip-"));
}

/** Длина ребра детали по имени. */
function edgeLength(piece: PatternPiece, name: string): number {
  const segment = piece.outline.find((item) => item.name === name);
  if (!segment) throw new Error(`У детали «${piece.name}» нет ребра «${name}».`);
  return segmentLength(segment);
}

/** Точка ребра: конец по направлению обхода. */
function edgePoint(piece: PatternPiece, name: string): { x: number; y: number } {
  const segment = piece.outline.find((item) => item.name === name);
  if (!segment || segment.kind !== "line") {
    throw new Error(`У детали «${piece.name}» нет прямого ребра «${name}».`);
  }
  return segment.b;
}

describe("комбинация: размеры по книге", () => {
  it("ширина верха равна четверти обхвата груди (ICS 1926, стр. 4)", () => {
    const dimensions = slipDimensions(MEASUREMENTS, spec, bookOptions);
    expect(dimensions.topWidthMm).toBeCloseTo(MEASUREMENTS.bust / 4, 6);
  });

  it("вершина вытачки стоит на четверти обхвата бёдер", () => {
    const dimensions = slipDimensions(MEASUREMENTS, spec, bookOptions);
    expect(dimensions.dartApexMm).toBeCloseTo(MEASUREMENTS.hip / 4, 6);
  });

  it("вытачка стоит на книжной подмышечной мерке плюс дюйм", () => {
    const dimensions = slipDimensions(MEASUREMENTS, spec, bookOptions);
    expect(dimensions.dartLevelMm).toBeCloseTo(MEASUREMENTS.underarmToDart + INCH, 6);
  });

  it("книжная подмышечная мерка — не боковая длина до талии", () => {
    // От подмышки до вытачки: вытачка стоит на линии бёдер (ICS 1926, стр. 4).
    // Боковая длина до талии — другая величина, и подставить её нельзя.
    expect(slipRecipe.requiredMeasurements).toContain("underarmToDart");
    expect(slipRecipe.requiredMeasurements).not.toContain("underarmLength");
    expect(() =>
      slipDimensions({ bust: 860, hip: 980, underarmLength: 360 }, spec, bookOptions)
    ).toThrow(/подмышки/);
  });

  it("вытачка: 5 дюймов в глубину и 4–5 дюймов сборки", () => {
    const dimensions = slipDimensions(MEASUREMENTS, spec, bookOptions);
    expect(dimensions.dartDepthMm).toBeCloseTo(5 * INCH, 6);
    expect(dimensions.dartMouthMm).toBeGreaterThanOrEqual(4 * INCH);
    expect(dimensions.dartMouthMm).toBeLessThanOrEqual(5 * INCH);
    expect(SLIP_DART_DEPTH_MM).toBeCloseTo(127, 6);
    expect(SLIP_DART_FULLNESS_MM).toBeCloseTo(114.3, 6);
  });

  it("современная прибавка профиля идёт в обхват, а не в ширину детали", () => {
    const withEase = slipDimensions(MEASUREMENTS, spec, options);
    const withoutEase = slipDimensions(MEASUREMENTS, spec, bookOptions);
    expect(withEase.topWidthMm - withoutEase.topWidthMm).toBeCloseTo(
      options.modernEase.bustMm / 4,
      6
    );
    expect(withEase.dartApexMm - withoutEase.dartApexMm).toBeCloseTo(
      options.modernEase.hipMm / 4,
      6
    );
  });

  it("без нужных мерок даёт понятную ошибку", () => {
    expect(() => buildIcsSlip({ bust: 860 }, spec, options)).toThrow(/бёдер|подмышечн/);
  });
});

describe("комбинация: деталь", () => {
  it("контуры замкнуты и не самопересекаются", () => {
    const pieces = parts(buildIcsSlip(MEASUREMENTS, spec, options));
    expect(pieces).toHaveLength(3);
    for (const piece of pieces) {
      expect(pathIsClosed(piece.outline)).toBe(true);
      expect(pathSelfIntersects(piece.outline)).toBe(false);
      expect(pathTouchesItself(piece.outline)).toBe(false);
    }
  });

  it("контур припуска замкнут и не схлопнут", () => {
    const pieces = parts(buildIcsSlip(MEASUREMENTS, spec, options));
    for (const piece of pieces) {
      const allowance = buildPieceAllowance(piece);
      expect(pathIsClosed(allowance)).toBe(true);
      expect(pathSelfIntersects(allowance)).toBe(false);
      expect(pathTouchesItself(allowance)).toBe(false);
    }
  });

  it("перед и спинка — детали по сгибу: сгиб это центр изделия", () => {
    const [front, back] = parts(buildIcsSlip(MEASUREMENTS, spec, options));
    expect(front.id).toBe("slip-front");
    expect(back.id).toBe("slip-back");
    for (const piece of [front, back]) {
      expect(piece.onFold).toBe(true);
      expect(piece.cutCount).toBe(1);
      expect(piece.foldLine).toBeDefined();
      // Линия сгиба идёт по краю детали — это и есть центр переда или спинки.
      const fold = piece.outline.find((segment) => segment.name === "fold");
      expect(fold).toBeDefined();
      if (fold?.kind === "line") {
        expect(fold.a.x).toBeCloseTo(0, 6);
        expect(fold.b.x).toBeCloseTo(0, 6);
      }
    }
  });

  it("боковой шов у вытачки разный: спереди вытачка наклонена (стр. 5)", () => {
    const [front, back] = parts(buildIcsSlip(MEASUREMENTS, spec, options));
    const frontDart = front.darts[0];
    const backDart = back.darts[0];
    expect(frontDart.apex).toEqual(backDart.apex);
    // Ноги у спинки прямые, у переда — наклонены на дюйм.
    const backLeg = backDart.legs[1];
    const frontLeg = frontDart.legs[1];
    expect(backLeg.y).toBeCloseTo(frontDart.apex.y, 6);
    expect(frontLeg.y).toBeCloseTo(frontDart.apex.y + SLIP_DART_SLANT_MM, 6);
    expect(SLIP_DART_SLANT_MM).toBeCloseTo(INCH, 6);
  });

  it("вытачка помечена как сборка: разные ноги — по книге", () => {
    const [front] = parts(buildIcsSlip(MEASUREMENTS, spec, options));
    expect(front.darts).toHaveLength(1);
    expect(front.darts[0].gathered).toBe(true);
    expect(front.darts[0].widthMm).toBeCloseTo(SLIP_DART_FULLNESS_MM, 6);
  });

  it("вершина вытачки лежит на боковом шве, а рот вытачки — на нём же", () => {
    const [front] = parts(buildIcsSlip(MEASUREMENTS, spec, options));
    const apex = front.darts[0].apex;
    // Боковой шов выше вытачки кончается ровно в её вершине.
    const sideEnd = edgePoint(front, "side-upper");
    expect(apex.x).toBeCloseTo(sideEnd.x, 6);
    expect(apex.y).toBeCloseTo(sideEnd.y, 6);
    // Рот вытачки — второй конец этого шва: он дальше от центра.
    const mouth = front.darts[0].legs[0];
    expect(mouth.x).toBeGreaterThan(apex.x);
    expect(mouth.y).toBeCloseTo(apex.y, 6);
  });

  it("припуски: бок ½ дюйма на французский шов, верх 1 дюйм на чехол", () => {
    const [front] = parts(buildIcsSlip(MEASUREMENTS, spec, options));
    const perEdge = front.seamAllowance.perEdge ?? {};
    expect(perEdge["side-upper"]).toBe(SLIP_SEAM_ALLOWANCE_MM);
    expect(perEdge["side-lower"]).toBe(SLIP_SEAM_ALLOWANCE_MM);
    expect(perEdge.top).toBe(INCH);
    expect(perEdge.fold).toBe(0);
    expect(perEdge.hem).toBe(SLIP_HEM_DEPTH_MM);
    expect(SLIP_SEAM_ALLOWANCE_MM).toBeCloseTo(12.7, 6);
  });

  it("надсечки стоят парами у бокового шва", () => {
    const pieces = parts(buildIcsSlip(MEASUREMENTS, spec, options));
    for (const piece of pieces.slice(0, 2)) {
      const pairs = piece.notches.map((notch) => notch.pair).sort();
      expect(pairs).toEqual(["hem", "underarm"]);
      const seams = piece.seamEdges ?? [];
      for (const notch of piece.notches) {
        expect(seams).toContain(notch.edge);
      }
    }
  });

  it("долевая идёт вдоль длины, по нити основы", () => {
    const [front] = parts(buildIcsSlip(MEASUREMENTS, spec, options));
    const grain = front.grain;
    expect(grain.from.x).toBeCloseTo(grain.to.x, 6);
    expect(grain.to.y - grain.from.y).toBeCloseTo(spec.lengthMm + SLIP_HEM_DEPTH_MM, 6);
  });

  it("рецепт ссылается на книгу и страницу", () => {
    const [front] = parts(buildIcsSlip(MEASUREMENTS, spec, options));
    expect(front.recipeRef).toEqual({ book: "ICS 1926", chapter: "Two-Piece Slip", page: 3 });
  });
});

describe("комбинация: стыковка швов", () => {
  it("боковые швы переда и спинки совпадают по длине", () => {
    const [front, back] = parts(buildIcsSlip(MEASUREMENTS, spec, options));
    for (const edge of ["side-upper", "side-lower", "dart-mouth", "top", "hem"]) {
      expect(edgeLength(front, edge)).toBeCloseTo(edgeLength(back, edge), 6);
    }
  });

  it("рот вытачки на боковом шве равен ширине сборки", () => {
    const [front] = parts(buildIcsSlip(MEASUREMENTS, spec, options));
    expect(edgeLength(front, "dart-mouth")).toBeCloseTo(SLIP_DART_FULLNESS_MM, 6);
  });

  it("обхват груди изделия равен мерке с прибавкой", () => {
    const [front, back] = parts(buildIcsSlip(MEASUREMENTS, spec, options));
    // Перед и спинка — по сгибу: каждая даёт две половины.
    const top = edgeLength(front, "top");
    expect(top * 4).toBeCloseTo(MEASUREMENTS.bust + options.modernEase.bustMm, 6);
    expect(edgeLength(back, "top")).toBeCloseTo(top, 6);
  });

  it("обхват бёдер изделия равен мерке с прибавкой: сборка съедена вытачкой", () => {
    const dimensions = slipDimensions(MEASUREMENTS, spec, options);
    const apex = dimensions.dartApexMm;
    // Готовая комбинация: четыре четверти обхвата бёдер плюс припуск на шов.
    expect(apex * 4).toBeCloseTo(MEASUREMENTS.hip + options.modernEase.hipMm, 6);
  });
});

describe("комбинация: ткань", () => {
  it("полотно нужно вдвое шире детали: перед и спинка на одном сгибе", () => {
    const requirement = slipFabricRequirement(MEASUREMENTS, spec, options);
    const dimensions = slipDimensions(MEASUREMENTS, spec, options);
    expect(requirement.widthMm).toBeGreaterThan(dimensions.sideWidthMm * 2);
    expect(requirement.widthMm).toBeLessThanOrEqual((dimensions.sideWidthMm + 40) * 2);
  });

  it("по длине материала надо вдвое больше длины детали с подгибкой", () => {
    const requirement = slipFabricRequirement(MEASUREMENTS, spec, options);
    expect(requirement.lengthMm).toBeCloseTo((spec.lengthMm + SLIP_HEM_DEPTH_MM + INCH) * 2, 6);
  });
});

describe("комбинация: контроль", () => {
  it("проходит контроль без ошибок", () => {
    const pieces = parts(buildIcsSlip(MEASUREMENTS, spec, options));
    const report = runQc(pieces, spec, undefined, MEASUREMENTS.hip + options.modernEase.hipMm, {
      measurements: MEASUREMENTS,
    });
    expect(report.issues.filter((issue) => issue.level === "error")).toHaveLength(0);
  });

  it("ноги собираемой вытачки не попадают под проверку равенства ног", () => {
    const pieces = parts(buildIcsSlip(MEASUREMENTS, spec, options));
    const report = runQc(pieces, spec, undefined, MEASUREMENTS.hip, {
      measurements: MEASUREMENTS,
    });
    expect(report.issues.some((issue) => issue.code === "DART_LEGS")).toBe(false);
  });

  it("бёдра больше 44 дюймов — честный отказ, а не «примерно подойдёт»", () => {
    const big = { ...MEASUREMENTS, hip: SLIP_MAX_HIP_MM + 10 };
    const pieces = parts(buildIcsSlip(big, spec, options));
    const report = runQc(pieces, spec, undefined, big.hip, {
      measurements: big,
      sizeLimits: slipRecipe.sizeLimits,
    });
    const limit = report.issues.find((issue) => issue.code === "SIZE_LIMIT");
    expect(limit).toBeDefined();
    expect(limit?.level).toBe("error");
  });
});
