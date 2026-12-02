import type { PatternPiece, Segment } from "./contracts";

/**
 * Сравнение деталей между сборками.
 *
 * Нужно, чтобы после перестроя показать человеку, какие детали изменились:
 * «изменились передняя половинка и пояс» — понятнее, чем «детали 3 и 7».
 * Сравнение идёт по геометрии контура: та же деталь с той же формой — не
 * изменилась, даже если сборка пересчитана целиком.
 */

/** Округление до десятых долей миллиметра: сетка чертежа сама шумная. */
function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Подпись одного отрезка контура. */
function segmentSignature(segment: Segment): string {
  if (segment.kind === "line") {
    return `l${round1(segment.a.x)},${round1(segment.a.y)}-${round1(segment.b.x)},${round1(segment.b.y)}`;
  }
  if (segment.kind === "bezier") {
    return (
      `b${round1(segment.a.x)},${round1(segment.a.y)},` +
      `${round1(segment.c1.x)},${round1(segment.c1.y)},` +
      `${round1(segment.c2.x)},${round1(segment.c2.y)},` +
      `${round1(segment.b.x)},${round1(segment.b.y)}`
    );
  }
  return (
    `a${round1(segment.center.x)},${round1(segment.center.y)},` +
    `${round1(segment.r)},${round1(segment.from)},${round1(segment.to)}`
  );
}

/** Подпись детали: вся её геометрия. */
export function pieceSignature(piece: PatternPiece): string {
  return piece.outline.map(segmentSignature).join("|");
}

/**
 * Какие детали изменились между двумя сборками.
 *
 * Новая деталь (её не было раньше) тоже считается изменившейся: человек
 * должен увидеть, что появилось.
 */
export function changedPieceIds(before: PatternPiece[], after: PatternPiece[]): string[] {
  const beforeMap = new Map(before.map((piece) => [piece.id, pieceSignature(piece)]));
  return after
    .filter((piece) => beforeMap.get(piece.id) !== pieceSignature(piece))
    .map((piece) => piece.id);
}
