/**
 * Инварианты новой базы построения.
 *
 * Новая база — это три якорных изделия (жакет, брюки, ночная рубашка),
 * построенные по меркам. Тесты здесь не «проверяют числа», а держат главное:
 * изделие должно сойтись и быть годным крою.
 *
 * Числа, которые проверяются здесь, взяты из самих построений: длины швов
 * сравниваются с длинами других швов, а не с заранее вписанными значениями.
 * Поэтому тест ломается ровно тогда, когда ломается изделие.
 */

import { describe, expect, it } from "vitest";
import type { DesignSpec, PatternPiece, Segment } from "@shveyka/core/pattern/contracts";
import { buildPatternSet } from "../build";
import { closestPointOnPath, pathIsClosed, segmentLength } from "../geometry/path";
import { pathSelfIntersects, pathTouchesItself } from "../geometry/offset";
import { baseEdgeName } from "../geometry/split";
import { buildPieceAllowance } from "../export/svg";
import { cutTotal } from "../qc";
import { bezierLength, bezierParameterAtShare, bezierPoints, distance } from "./curves";
import {
  BASE_TABLES_VERSION,
  SLEEVE_TABLE,
  SKIRT_TABLE,
  TORSO_TABLE,
  proportionEntries,
} from "./tables";

/** Мерки корпуса — те, что форма студии спрашивает для жакета и рубашки. */
const TORSO_MEASURES: Record<string, number> = {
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

/** Мерки брюк. */
const TROUSERS_MEASURES: Record<string, number> = {
  waist: 700,
  hip: 980,
  waistToKnee: 480,
  trouserFrontLength: 1020,
  trouserKneeLength: 620,
  trouserBottomWidth: 380,
  trouserCrotchDepth: 280,
};

function spec(garment: DesignSpec["garment"], lengthMm: number): DesignSpec {
  return {
    garment,
    silhouette: "straight",
    waistFinish: "band",
    dartPlacement: "none",
    sleeve: "none",
    collar: "none",
    closure: "none",
    lengthMm,
    easeProfile: "classic",
    seamAllowanceMm: 10,
  };
}

/** Деталь по имени. */
function pieceOf(pieces: PatternPiece[], name: string): PatternPiece {
  const found = pieces.find((piece) => piece.name.includes(name));
  if (!found) throw new Error(`Деталь «${name}» не найдена`);
  return found;
}

/** Сумма длин рёбер с указанным именем. */
function edgeLength(piece: PatternPiece, name: string): number {
  return piece.outline
    .filter((segment) => segment.name && baseEdgeName(segment.name) === name)
    .reduce((sum, segment) => sum + segmentLength(segment), 0);
}

/** Сумма длин рёбер, имя которых начинается с указанного. */
function edgeLengthStartingWith(piece: PatternPiece, prefix: string): number {
  return piece.outline
    .filter((segment) => segment.name && baseEdgeName(segment.name).startsWith(prefix))
    .reduce((sum, segment) => sum + segmentLength(segment), 0);
}

/** Припуск на швы детали. */
function allowanceOf(piece: PatternPiece) {
  return buildPieceAllowance(piece);
}

/** Касательная в конце кривой Безье — нужна, чтобы мерить угол выреза. */
function tangentAtEnd(segment: Extract<Segment, { kind: "bezier" }>): { x: number; y: number } {
  const dx = segment.b.x - segment.c2.x;
  const dy = segment.b.y - segment.c2.y;
  const length = Math.hypot(dx, dy) || 1;
  return { x: dx / length, y: dy / length };
}

/** Ширина детали по горизонтали, мм. */
function boundingWidth(piece: PatternPiece): number {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const segment of piece.outline) {
    for (const point of segmentPoints(segment)) {
      min = Math.min(min, point.x);
      max = Math.max(max, point.x);
    }
  }
  return max - min;
}

/** Точки сегмента: концы прямой, концы кривой. */
function segmentPoints(segment: PatternPiece["outline"][number]) {
  if (segment.kind === "line") return [segment.a, segment.b];
  if (segment.kind === "bezier") return [segment.a, segment.b];
  return [
    {
      x: segment.center.x + segment.r * Math.cos(segment.from),
      y: segment.center.y + segment.r * Math.sin(segment.from),
    },
    {
      x: segment.center.x + segment.r * Math.cos(segment.to),
      y: segment.center.y + segment.r * Math.sin(segment.to),
    },
  ];
}

const jacket = buildPatternSet({
  spec: spec("jacket", 700),
  measurements: TORSO_MEASURES,
});
const trousers = buildPatternSet({
  spec: spec("trousers", 1020),
  measurements: TROUSERS_MEASURES,
});
const nightgown = buildPatternSet({
  spec: spec("nightgown", 1250),
  measurements: TORSO_MEASURES,
});

describe("новая база: жакет", () => {
  it("комплект полный: полочка, спинка, рукав, воротник", () => {
    expect(jacket.pieces.map((piece) => piece.name)).toEqual([
      "Полочка жакета",
      "Спинка жакета",
      "Рукав",
      "Воротник",
    ]);
  });

  it("контуры всех деталей замкнуты", () => {
    for (const piece of jacket.pieces) {
      expect(pathIsClosed(piece.outline), piece.name).toBe(true);
    }
  });

  it("боковые швы полочки и спинки равны: изделие сойдётся", () => {
    const front = pieceOf(jacket.pieces, "Полочка");
    const back = pieceOf(jacket.pieces, "Спинка");
    expect(edgeLength(front, "side")).toBeCloseTo(edgeLength(back, "side"), 3);
  });

  it("сумма по талии равна обхвату талии с прибавкой", () => {
    // У жакета талия внутри детали, а не на контуре: считаем внутреннюю
    // линию талии, из которой вырезаны вытачки.
    let sum = 0;
    for (const piece of jacket.pieces) {
      const waist = (piece.internalLines ?? [])
        .filter((line) => line.kind === "талия")
        .reduce(
          (total, line) => total + Math.hypot(line.to.x - line.from.x, line.to.y - line.from.y),
          0
        );
      sum += waist * cutTotal(piece);
    }
    // Талия изделия: 700 мм плюс прибавка профиля «classic» (40 мм).
    expect(sum).toBeCloseTo(740, 3);
  });

  it("вытачка не попадает в сумму талии: рот вытачки в талию не входит", () => {
    const front = pieceOf(jacket.pieces, "Полочка");
    const dart = front.darts[0];
    // Внутренняя линия талии короче талии детали: рот вытачки из неё вырезан,
    // иначе лиф после сшивания вытачки оказался бы уже мерки.
    const waist = (front.internalLines ?? [])
      .filter((line) => line.kind === "талия")
      .reduce(
        (total, line) => total + Math.hypot(line.to.x - line.from.x, line.to.y - line.from.y),
        0
      );
    const side = front.outline.find((segment) => segment.name === "side");
    const waistWidth = side && side.kind === "line" ? side.b.x : 0;
    expect(dart.widthMm).toBeGreaterThan(0);
    expect(waist + dart.widthMm).toBeCloseTo(waistWidth, 1);
  });

  it("посадка оката в норме: окат длиннее проймы на посадку", () => {
    const front = pieceOf(jacket.pieces, "Полочка");
    const back = pieceOf(jacket.pieces, "Спинка");
    const sleeve = pieceOf(jacket.pieces, "Рукав");
    const armhole = edgeLength(front, "armhole-front") + edgeLength(back, "armhole-back");
    const cap = edgeLength(sleeve, "sleeveCap");
    expect(cap - armhole).toBeCloseTo(SLEEVE_TABLE.capEaseMm, 0);
  });

  it("ширина рукава у проймы равна обхвату руки", () => {
    const sleeve = pieceOf(jacket.pieces, "Рукав");
    // Ширина рукава вдоль нити равна обхвату руки: обхват груди 900 мм, доля
    // обхвата руки — 0,36. Прибавка к груди на ширину руки не влияет.
    const expected = 900 * SLEEVE_TABLE.bicepOfBust;
    expect(boundingWidth(sleeve)).toBeCloseTo(expected, 0);
  });

  it("воротник сшивается с горловиной изделия", () => {
    const front = pieceOf(jacket.pieces, "Полочка");
    const back = pieceOf(jacket.pieces, "Спинка");
    const collar = pieceOf(jacket.pieces, "Воротник");
    const neckline = edgeLength(front, "neck-front") + edgeLength(back, "neck-back");
    // Внутренний край воротника — та же горловина с двух сторон.
    expect(edgeLength(collar, "collar-neck")).toBeCloseTo(neckline * 2, 0);
  });

  it("горловина переда — кривая, а не диагональ", () => {
    const front = pieceOf(jacket.pieces, "Полочка");
    const neck = front.outline.filter((segment) => segment.name === "neck-front");
    expect(neck.length).toBeGreaterThan(0);
    // Прямая между двумя точками превращает вырез воротника в диагональ, и
    // воротник в плечах выглядит клиньями. Горловина — кривая.
    expect(neck.every((segment) => segment.kind === "bezier")).toBe(true);
    const collar = pieceOf(jacket.pieces, "Воротник");
    const collarNeck = collar.outline.filter((segment) => segment.name === "collar-neck");
    expect(collarNeck.every((segment) => segment.kind === "bezier")).toBe(true);
  });

  it("вырез горловины у бока шеи не зажат: в него помещается припуск", () => {
    const front = pieceOf(jacket.pieces, "Полочка");
    const back = pieceOf(jacket.pieces, "Спинка");
    const frontNeck = front.outline.find((segment) => segment.name === "neck-front");
    const backNeck = back.outline.find((segment) => segment.name === "neck-back");
    if (!frontNeck || frontNeck.kind !== "bezier") throw new Error("Нет горловины переда.");
    if (!backNeck || backNeck.kind !== "bezier") throw new Error("Нет горловины спинки.");
    // Угол выреза у бока шеи — между касательными двух горловин. Зажатый вырез
    // не вмещает припуск с двух сторон: полосы накладываются, и воротник в
    // плечах сходится в острый угол.
    const frontTangent = tangentAtEnd(frontNeck);
    const backTangent = tangentAtEnd(backNeck);
    const dot = frontTangent.x * backTangent.x + frontTangent.y * backTangent.y;
    const angle = (Math.acos(Math.min(1, Math.max(-1, dot))) * 180) / Math.PI;
    expect(angle).toBeGreaterThan(55);
    expect(angle).toBeLessThan(110);
  });

  it("припуск на швы нигде не пересекает сам себя", () => {
    for (const piece of jacket.pieces) {
      const allowance = allowanceOf(piece);
      expect(pathSelfIntersects(allowance), piece.name).toBe(false);
      expect(pathTouchesItself(allowance), piece.name).toBe(false);
    }
  });

  it("контроль проходит без ошибок", () => {
    const errors = jacket.qc.issues.filter((issue) => issue.level === "error");
    expect(errors.map((issue) => issue.human)).toEqual([]);
  });
});

describe("новая база: брюки", () => {
  it("комплект полный: перед, спинка, пояс", () => {
    expect(trousers.pieces.map((piece) => piece.name)).toEqual([
      "Передняя половинка брюк",
      "Задняя половинка брюк",
      "Пояс брюк",
    ]);
  });

  it("кривые сиденья переда и спинки одной длины: они сшиваются друг с другом", () => {
    const front = pieceOf(trousers.pieces, "Передняя");
    const back = pieceOf(trousers.pieces, "Задняя");
    expect(edgeLength(front, "crotch-front")).toBeCloseTo(edgeLength(back, "crotch-back"), 1);
  });

  it("есть подъём: от талии до начала кривой сиденья идёт отдельное ребро", () => {
    const front = pieceOf(trousers.pieces, "Передняя");
    expect(edgeLength(front, "cf-trousers")).toBeGreaterThan(100);
  });

  it("вытачки не попадают в сумму талии", () => {
    let sum = 0;
    for (const piece of trousers.pieces) {
      sum += edgeLengthStartingWith(piece, "waist") * cutTotal(piece);
    }
    expect(sum).toBeCloseTo(740, 3);
  });

  it("боковые и шаговые швы переда и спинки равны", () => {
    const front = pieceOf(trousers.pieces, "Передняя");
    const back = pieceOf(trousers.pieces, "Задняя");
    expect(edgeLength(front, "side-trousers")).toBeCloseTo(edgeLength(back, "side-trousers"), 3);
    expect(edgeLength(front, "inseam")).toBeCloseTo(edgeLength(back, "inseam"), 3);
  });

  it("припуск на швы нигде не пересекает сам себя", () => {
    for (const piece of trousers.pieces) {
      const allowance = allowanceOf(piece);
      expect(pathSelfIntersects(allowance), piece.name).toBe(false);
      expect(pathTouchesItself(allowance), piece.name).toBe(false);
    }
  });

  it("контроль проходит без ошибок", () => {
    const errors = trousers.qc.issues.filter((issue) => issue.level === "error");
    expect(errors.map((issue) => issue.human)).toEqual([]);
  });
});

describe("новая база: ночная рубашка", () => {
  it("комплект полный: лиф и две половины юбки", () => {
    expect(nightgown.pieces.map((piece) => piece.name)).toEqual([
      "Полочка рубашки",
      "Спинка рубашки",
      "Юбка (перед)",
      "Юбка (спинка)",
    ]);
  });

  it("лиф и юбка сшиваются: талия юбки = талия изделия плюс сборка", () => {
    const front = pieceOf(nightgown.pieces, "Полочка рубашки");
    const back = pieceOf(nightgown.pieces, "Спинка рубашки");
    const skirtFront = pieceOf(nightgown.pieces, "Юбка (перед)");
    const skirtBack = pieceOf(nightgown.pieces, "Юбка (спинка)");
    const bodiceWaist = edgeLength(front, "waist-front") + edgeLength(back, "waist-back");
    const skirtWaist =
      edgeLength(skirtFront, "gather-waist") + edgeLength(skirtBack, "gather-waist");
    // Талия юбки — это вся талия изделия (половины лифа кроятся по две) плюс
    // сборка: юбка собирается в талию, а не растягивается.
    expect(skirtWaist).toBeCloseTo(bodiceWaist * 2 + SKIRT_TABLE.gatherMm, 1);
  });

  it("сумма по талии лифа равна талии изделия: рот вытачки в неё не входит", () => {
    let sum = 0;
    for (const piece of nightgown.pieces) {
      sum += edgeLengthStartingWith(piece, "waist") * cutTotal(piece);
    }
    const front = pieceOf(nightgown.pieces, "Полочка рубашки");
    expect(front.darts[0].widthMm).toBeGreaterThan(0);
    expect(sum).toBeCloseTo(740, 1);
  });

  it("припуск на швы нигде не пересекает сам себя", () => {
    for (const piece of nightgown.pieces) {
      const allowance = allowanceOf(piece);
      expect(pathSelfIntersects(allowance), piece.name).toBe(false);
      expect(pathTouchesItself(allowance), piece.name).toBe(false);
    }
  });

  it("контроль проходит без ошибок", () => {
    const errors = nightgown.qc.issues.filter((issue) => issue.level === "error");
    expect(errors.map((issue) => issue.human)).toEqual([]);
  });
});

describe("таблицы новой базы", () => {
  it("версия таблиц записана: числа меняются — версия тоже", () => {
    expect(BASE_TABLES_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("у каждой пропорции есть статус сверки и понятное пояснение", () => {
    // Статус ставится на уровне типов: забыть его нельзя. Здесь проверяется
    // второе — что у каждой пропорции сказано, что именно не сверено.
    const entries = proportionEntries();
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) {
      expect(["sveren", "provisional"], entry.key).toContain(entry.status);
      expect(entry.note.length, entry.key).toBeGreaterThan(10);
    }
  });

  it("пропорции, которые в построении не участвуют, помечены", () => {
    // Число, которое лежит в таблице без дела, — ловушка: его правят, а
    // чертёж не меняется. Такие числа обязаны быть видны в статусе.
    const entries = proportionEntries();
    const unused = ["lapelWidthMm", "elbowTaperShare"];
    for (const key of unused) {
      const entry = entries.find((item) => item.key === key);
      expect(entry, key).toBeDefined();
      expect(entry?.note, key).toContain("не участвует");
    }
  });
});

describe("кривые: точка по длине дуги", () => {
  /**
   * Доля длины дуги, на которой стоит точка параметра `t`.
   *
   * Считается той же дискретизацией, что и `bezierParameterAtShare`, поэтому
   * проверка получается обратной: параметр, найденный по доле дуги, должен
   * снова дать эту долю.
   */
  function arcShareAt(segment: Segment, t: number, steps = 64): number {
    const points = bezierPoints(segment, steps);
    const total = bezierLength(segment, steps);
    if (total <= 0) return 0;
    const exact = Math.min(steps - 1, Math.max(0, t * steps));
    const index = Math.floor(exact);
    const within = exact - index;
    let sum = 0;
    for (let i = 1; i <= index; i += 1) {
      sum += distance(points[i - 1], points[i]);
    }
    sum += within * distance(points[index], points[index + 1]);
    return sum / total;
  }

  it("точка на заданной доле дуги стоит именно на этой доле", () => {
    const segment: Segment = {
      kind: "bezier",
      a: { x: 0, y: 0 },
      c1: { x: 40, y: 80 },
      c2: { x: 90, y: 90 },
      b: { x: 130, y: 20 },
      name: "test",
    };
    for (const share of [0.1, 0.25, 0.5, 0.75, 0.9]) {
      const t = bezierParameterAtShare(segment, share);
      expect(arcShareAt(segment, t), `доля ${share}`).toBeCloseTo(share, 3);
    }
  });

  it("доля дуги и доля хорды — это разные места", () => {
    // Если бы точку ставили по доле хорды, тест выше проходил бы и при
    // неверном построении. На этой кривой разница видна.
    const segment: Segment = {
      kind: "bezier",
      a: { x: 0, y: 0 },
      c1: { x: 40, y: 80 },
      c2: { x: 90, y: 90 },
      b: { x: 130, y: 20 },
      name: "test",
    };
    expect(arcShareAt(segment, 0.5)).not.toBeCloseTo(0.5, 2);
  });

  it("вырез воротника стоит на горловине и на нужной доле её дуги", () => {
    const front = pieceOf(jacket.pieces, "Полочка");
    const notch = front.lapelNotch;
    if (!notch) throw new Error("У полочки нет выреза воротника.");
    const neckline = front.outline.filter((segment) => segment.name === "neck-front");
    expect(neckline.length).toBeGreaterThan(0);
    // Точка лежит на кривой, а не на хорде.
    const closest = closestPointOnPath(neckline, notch.point);
    expect(closest.distance).toBeLessThanOrEqual(0.01);
    // И стоит на доле дуги, которая указана в таблице.
    expect(notch.share).toBeCloseTo(TORSO_TABLE.lapelNotchShare, 2);
  });
});
