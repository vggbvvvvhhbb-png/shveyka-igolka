/**
 * Золотой набор припуска: с чем сравнивается новая булева стадия.
 *
 * ## Зачем
 *
 * Булева стадия переписана на Clipper2 (`geometry/boolean.ts`). Переписывание
 * меняет геометрию припуска: стадия считает объединение по полигонизированному
 * пути, поэтому линия припуска может лечь на десятые доли миллиметра иначе,
 * чем раньше. Это допустимо — погрешность стадии polygonization (0,01 мм) в
 * бюджете геометрической цепочки уже учтена, — но «допустимо» должно быть
 * **измерено**, а не заявлено.
 *
 * Золотой набор — это припуск на деталях нашей базы, снятый старой стадией
 * (собственная арифметика, до Clipper2). Тест сравнивает текущий припуск с
 * золотым и требует, чтобы расхождение осталось в бюджете цепочки.
 *
 * ## Как пользоваться
 *
 * ```bash
 * # снять эталон заново (только когда смена стадии согласована):
 * pnpm --filter @shveyka/pattern exec tsx scripts/allowance-golden.ts --write
 * # проверить текущий припуск против эталона:
 * pnpm --filter @shveyka/pattern exec tsx scripts/allowance-golden.ts
 * ```
 *
 * Эталон лежит в `packages/pattern/fixtures/allowance-golden.json`. Он
 * привязан к нынешним таблицам базы: если таблицы поменялись, сначала
 * причина изменения, потом пересъёмка эталона.
 */

import type { DesignSpec, PatternPiece, Segment } from "@shveyka/core/pattern/contracts";

import { buildPatternSet } from "../build";
import { buildPieceAllowance } from "../export/svg";
import { closestPointOnPath, segmentLength, segmentPointAt } from "./path";
import { DEFAULT_SEAM_ALLOWANCE_MM } from "../norms";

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

/** Спецификация изделия для эталонного набора. */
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
    seamAllowanceMm: DEFAULT_SEAM_ALLOWANCE_MM,
  };
}

/**
 * Детали эталонного набора.
 *
 * Три якорных изделия нашей базы: жакет (кривые, лацкан, карман), брюки
 * (асимметричная вытачка, разный припуск по рёбрам) и ночная рубашка
 * (длинные полотнища). Набор маленький, но бьёт по всем видам стыков припуска.
 */
export function goldenPieces(): { id: string; piece: PatternPiece }[] {
  const jacket = buildPatternSet({ spec: spec("jacket", 700), measurements: TORSO_MEASURES });
  const trousers = buildPatternSet({
    spec: spec("trousers", 1020),
    measurements: TROUSERS_MEASURES,
  });
  const nightgown = buildPatternSet({
    spec: spec("nightgown", 1250),
    measurements: TORSO_MEASURES,
  });

  const pieces: { id: string; piece: PatternPiece }[] = [];
  for (const [prefix, set] of [
    ["жакет", jacket],
    ["брюки", trousers],
    ["рубашка", nightgown],
  ] as const) {
    for (const piece of set.pieces) {
      pieces.push({ id: `${prefix}/${piece.name}`, piece });
    }
  }
  return pieces;
}

/** Припуск деталей эталонного набора — то, что сравнивается с эталоном. */
export function goldenAllowances(): { id: string; allowance: Segment[] }[] {
  return goldenPieces().map(({ id, piece }) => ({ id, allowance: buildPieceAllowance(piece) }));
}

/** Шаг выборки точек контура, мм. */
const SAMPLE_STEP_MM = 1;

/**
 * Максимальное расхождение двух контуров, мм.
 *
 * Меряется в обе стороны: каждая точка одного контура ищет ближайшую точку
 * другого. Односторонняя мера простила бы контур, который «вырос» с одной
 * стороны.
 */
export function contourDeviation(first: Segment[], second: Segment[]): number {
  let worst = 0;
  for (const sample of sampleContour(first)) {
    const distance = closestPointOnPath(second, sample).distance;
    if (distance > worst) worst = distance;
  }
  for (const sample of sampleContour(second)) {
    const distance = closestPointOnPath(first, sample).distance;
    if (distance > worst) worst = distance;
  }
  return worst;
}

/** Точки контура: вершины рёбер плюс равномерная выборка вдоль них. */
function sampleContour(segments: Segment[]): { x: number; y: number }[] {
  const points: { x: number; y: number }[] = [];
  for (const segment of segments) {
    const length = segmentLength(segment);
    const steps = Math.max(1, Math.ceil(length / SAMPLE_STEP_MM));
    for (let step = 0; step < steps; step += 1) {
      points.push(segmentPointAt(segment, step / steps));
    }
  }
  return points;
}

/**
 * Ребро припуска в виде, пригодном для эталона: компактный массив.
 *
 * Формат: `[вид, координаты…, имя]`, где вид — `l` (прямая), `a` (дуга),
 * `b` (Безье). Объект на ребро весил бы вчетверо больше: эталон — это 22 тысячи
 * рёбер, и в git такой файл должен оставаться читаемым и обозримым.
 */
export function segmentToGolden(segment: Segment): unknown[] {
  const round = (value: number) => Math.round(value * 10_000) / 10_000;
  if (segment.kind === "line") {
    return [
      "l",
      round(segment.a.x),
      round(segment.a.y),
      round(segment.b.x),
      round(segment.b.y),
      segment.name ?? null,
    ];
  }
  if (segment.kind === "arc") {
    return [
      "a",
      round(segment.center.x),
      round(segment.center.y),
      round(segment.r),
      round(segment.from),
      round(segment.to),
      segment.name ?? null,
    ];
  }
  return [
    "b",
    round(segment.a.x),
    round(segment.a.y),
    round(segment.c1.x),
    round(segment.c1.y),
    round(segment.c2.x),
    round(segment.c2.y),
    round(segment.b.x),
    round(segment.b.y),
    segment.name ?? null,
  ];
}

/** Ребро из эталона обратно в ребро контура. */
export function segmentFromGolden(raw: unknown[]): Segment {
  const [kind, ...rest] = raw;
  const name = typeof rest[rest.length - 1] === "string" ? (rest.pop() as string) : undefined;
  const numbers = rest.map((value) => Number(value));
  if (kind === "l") {
    const [ax, ay, bx, by] = numbers;
    return { kind: "line", a: { x: ax, y: ay }, b: { x: bx, y: by }, name };
  }
  if (kind === "a") {
    const [cx, cy, r, from, to] = numbers;
    return { kind: "arc", center: { x: cx, y: cy }, r, from, to, name };
  }
  const [ax, ay, c1x, c1y, c2x, c2y, bx, by] = numbers;
  return {
    kind: "bezier",
    a: { x: ax, y: ay },
    c1: { x: c1x, y: c1y },
    c2: { x: c2x, y: c2y },
    b: { x: bx, y: by },
    name,
  };
}
