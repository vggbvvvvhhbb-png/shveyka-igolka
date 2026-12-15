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
import {
  closestPointOnPath,
  flattenPath,
  pathArea,
  pathBBox,
  pathIsClosed,
  pathLength,
  segmentEnd,
  segmentLength,
  segmentPointAt,
  segmentStart,
} from "../geometry/path";
import { pathSelfIntersects, pathTouchesItself } from "../geometry/offset";
import { baseEdgeName } from "../geometry/split";
import { buildPieceAllowance } from "../export/svg";
import { cutTotal } from "../qc";
import { bezierLength, bezierParameterAtShare, bezierPoints, distance, line } from "./curves";
import { draftFacing } from "./facing";
import { offsetChainToRight } from "./chain";
import {
  BASE_TABLES_VERSION,
  FACING_TABLE,
  POCKET_TABLE,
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

/**
 * Точка внутри детали.
 *
 * Луч из точки вбок пересекает контур нечётное число раз — значит, точка
 * внутри. Нужна, чтобы проверить, что карман лежит на полочке, а подборот —
 * внутри детали, а не снаружи.
 */
function pointInsidePiece(piece: PatternPiece, point: { x: number; y: number }): boolean {
  const polygon = flattenPath(piece.outline, 0.1);
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[i];
    const b = polygon[j];
    if (a.y > point.y === b.y > point.y) continue;
    const x = ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x;
    if (point.x < x) inside = !inside;
  }
  return inside;
}

/** Угловые точки детали: вершины её контура. */
function cornerPoints(piece: PatternPiece): { x: number; y: number }[] {
  return piece.outline.map((segment) => segmentStart(segment));
}

/** Есть ли точка на контуре детали. */
function outlineHasPoint(piece: PatternPiece, point: { x: number; y: number }): boolean {
  return piece.outline.some((segment) => {
    const start = segmentStart(segment);
    const end = segmentEnd(segment);
    return (
      Math.hypot(start.x - point.x, start.y - point.y) < 0.01 ||
      Math.hypot(end.x - point.x, end.y - point.y) < 0.01
    );
  });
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
  spec: {
    ...spec("jacket", 700),
    garmentClass: "fitted-jacket",
    dartPlacement: "waist",
    sleeve: "set-in-1",
    collar: "band",
    closure: "center-front",
  },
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
  it("комплект полный: полочка, спинка, рукав, воротник, подборты, карман, подкладка", () => {
    expect(jacket.pieces.map((piece) => piece.name)).toEqual([
      "Полочка жакета",
      "Спинка жакета",
      "Рукав",
      "Воротник",
      "Подборт переда",
      "Подборт горловины спинки",
      "Накладной карман",
      "Клапан кармана",
      "Подкладка переда",
      "Подкладка спинки",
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

  it("припуск не больше, чем может быть у детали", () => {
    // Граница суммы Минковского: площадь детали плюс полоса припуска вдоль
    // всего периметра плюс круглая шапка на углах. Стык-митер вместо дуги
    // добавляет ещё понемногу, поэтому допуск — процент.
    //
    // Проверка ловит главную ошибку объединения: контур, собранный не по
    // границе покрытой области, уезжает через всю деталь и площадь припуска
    // становится неправдоподобно большой.
    for (const piece of jacket.pieces) {
      const allowance = allowanceOf(piece);
      const perEdge = Object.values(piece.seamAllowance.perEdge ?? {});
      const distance = Math.max(piece.seamAllowance.mm, ...perEdge, 0);
      if (distance <= 0) continue;
      const bound =
        pathArea(piece.outline) +
        pathLength(piece.outline) * distance +
        Math.PI * distance * distance;
      expect(pathArea(allowance), piece.name).toBeLessThan(bound * 1.01);
    }
  });

  it("контроль проходит без ошибок", () => {
    const errors = jacket.qc.issues.filter((issue) => issue.level === "error");
    expect(errors.map((issue) => issue.human)).toEqual([]);
  });
});

describe("новая база: комплект жакета", () => {
  it("у каждой детали объявлен класс, и ключи не повторяются", () => {
    const keys = jacket.pieces.map((piece) => piece.pieceClass?.key ?? "");
    expect(keys.every((key) => key.length > 0)).toBe(true);
    expect(new Set(keys).size).toBe(jacket.pieces.length);
  });

  it("подкладка кроится из своей ткани, остальное — из основной", () => {
    const materialOf = (name: string) => pieceOf(jacket.pieces, name).material ?? "main";
    expect(materialOf("Подборт переда")).toBe("main");
    expect(materialOf("Накладной карман")).toBe("main");
    expect(materialOf("Подкладка переда")).toBe("lining");
    expect(materialOf("Подкладка спинки")).toBe("lining");
  });

  it("смещение цепочки вправо держит расстояние от края", () => {
    const path = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ];
    const inner = offsetChainToRight(path, 40);
    // Край идёт вправо: вправо от направления — вниз.
    expect(inner[0].y).toBeCloseTo(-40, 6);
    expect(inner[2].x).toBeCloseTo(140, 6);
    // Угол: митер держит расстояние до обеих прямых.
    expect(Math.hypot(inner[1].x - 100, inner[1].y - 0)).toBeCloseTo(40 * Math.SQRT2, 6);
  });

  it("подборт держит заданную ширину вдоль края", () => {
    const draft = draftFacing({
      id: "facing-test",
      name: "Подборт (проверка)",
      edge: [line({ x: 0, y: 0 }, { x: 100, y: 0 }, "edge")],
      widthMm: 40,
    });
    const box = pathBBox(draft.outline);
    expect(box.height).toBeCloseTo(40, 6);
    expect(box.width).toBeCloseTo(100, 6);
  });

  it("подборт переда лежит внутри полочки, а не снаружи", () => {
    const front = pieceOf(jacket.pieces, "Полочка");
    const facing = pieceOf(jacket.pieces, "Подборт переда");
    // Свободный край подборта — внутри детали: иначе подборт кроился бы
    // поверх пустого места.
    const hem = facing.outline.filter((segment) => segment.name === "facing-front-hem");
    expect(hem.length).toBeGreaterThan(0);
    for (const segment of hem) {
      const middle = segmentPointAt(segment, 0.5);
      expect(pointInsidePiece(front, middle)).toBe(true);
    }
    // Ширина подборта — из таблицы: срез у переднего края равен ширине
    // полосы, потому что передний край детали прямой.
    const cap = facing.outline[facing.outline.length - 1];
    expect(segmentLength(cap)).toBeCloseTo(FACING_TABLE.frontWidthMm, 3);
  });

  it("подборт не пересекает сам себя: полоса не кладётся крест-накрест", () => {
    // На остром углу митер длиннее полосы, и смещённая линия проходит мимо
    // вершины. Если заусенец не убрать, полоса пересекает сама себя — и на
    // печати подборот ляжет крест-накрест.
    for (const name of ["Подборт переда", "Подборт горловины спинки"]) {
      const piece = pieceOf(jacket.pieces, name);
      expect(pathSelfIntersects(piece.outline), piece.name).toBe(false);
      expect(pathTouchesItself(piece.outline), piece.name).toBe(false);
    }
  });

  it("подборты сходятся на плечевом шве", () => {
    const front = pieceOf(jacket.pieces, "Полочка");
    const back = pieceOf(jacket.pieces, "Спинка");
    const frontFacing = pieceOf(jacket.pieces, "Подборт переда");
    const backFacing = pieceOf(jacket.pieces, "Подборт горловины спинки");
    const frontShoulder = front.outline.find((segment) => segment.name === "shoulder-front");
    const backShoulder = back.outline.find((segment) => segment.name === "shoulder-back");
    if (!frontShoulder || !backShoulder) throw new Error("Нет плечевого шва.");
    // Конец подборта — конец плеча: там подборты сшиваются между собой.
    expect(outlineHasPoint(frontFacing, segmentEnd(frontShoulder))).toBe(true);
    expect(outlineHasPoint(backFacing, segmentEnd(backShoulder))).toBe(true);
  });

  it("подкладка повторяет горловину и передний край изделия", () => {
    const front = pieceOf(jacket.pieces, "Полочка");
    const lining = pieceOf(jacket.pieces, "Подкладка переда");
    // По горловине и переднему краю подкладка пришивается к изделию — значит,
    // эти рёбра должны совпадать до миллиметра.
    expect(edgeLength(lining, "lining-neck-front")).toBeCloseTo(edgeLength(front, "neck-front"), 3);
    expect(edgeLength(lining, "lining-cf-front")).toBeCloseTo(edgeLength(front, "cf-front"), 3);
  });

  it("пройма подкладки меньше проймы изделия: подкладка не тянет рукав", () => {
    const front = pieceOf(jacket.pieces, "Полочка");
    const lining = pieceOf(jacket.pieces, "Подкладка переда");
    const shell = edgeLength(front, "armhole-front");
    const inner = edgeLength(lining, "lining-armhole-front");
    expect(inner).toBeLessThan(shell);
    expect(shell - inner).toBeGreaterThan(3);
  });

  it("карман стоит на полочке и не выходит за её контур", () => {
    const front = pieceOf(jacket.pieces, "Полочка");
    const pocket = pieceOf(jacket.pieces, "Накладной карман");
    expect(cornerPoints(pocket).length).toBeGreaterThan(0);
    for (const point of cornerPoints(pocket)) {
      expect(pointInsidePiece(front, point), `точка ${point.x}, ${point.y}`).toBe(true);
    }
  });

  it("клапан шире кармана и перекрывает его сверху", () => {
    const pocket = pieceOf(jacket.pieces, "Накладной карман");
    const flap = pieceOf(jacket.pieces, "Клапан кармана");
    const pocketBox = pathBBox(pocket.outline);
    const flapBox = pathBBox(flap.outline);
    expect(flapBox.width).toBeGreaterThan(pocketBox.width);
    // Клапан нависает над карманом и заходит на него.
    expect(flapBox.maxY).toBeGreaterThan(pocketBox.maxY);
    expect(flapBox.minY).toBeLessThan(pocketBox.maxY);
  });

  it("нижние углы кармана скруглены: острый угол рвётся первым", () => {
    const pocket = pieceOf(jacket.pieces, "Накладной карман");
    const corners = pocket.outline.filter((segment) => segment.name === "pocket-corner");
    expect(corners).toHaveLength(2);
    expect(corners.every((segment) => segment.kind === "arc")).toBe(true);
  });

  it("ширина и высота кармана взяты из таблицы", () => {
    const pocket = pieceOf(jacket.pieces, "Накладной карман");
    const box = pathBBox(pocket.outline);
    expect(box.width).toBeCloseTo(POCKET_TABLE.widthMm, 3);
    expect(box.height).toBeCloseTo(POCKET_TABLE.heightMm, 3);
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
