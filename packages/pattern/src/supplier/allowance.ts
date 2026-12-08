import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import { buildPieceAllowance } from "../export/svg";
import { pathSelfIntersects, pathTouchesItself } from "../geometry/offset";
import { checkAllowanceTooWide } from "../qc/allowance";

/**
 * Припуск, вменяемый в деталь.
 *
 * Узкая деталь не вмещает общий припуск: на стойке воротника жакета линия
 * припуска при 10 мм пересекает сама себя, и кроить по такому чертежу
 * нельзя. Запрещать выгрузку из-за этого — значит отдать человеку файл,
 * который нельзя вырезать.
 *
 * Припуск наш (FS-1, FS-14): владелец припуска один, и ширина припуска на
 * разных деталях не обязана совпадать. На теле это обычное дело: на узкой
 * детали припуск уменьшают, и шов от этого не меняется — меняется только
 * ширина обрезки.
 *
 * Поэтому решение здесь физическое, а не запретительное: берём наибольший
 * припуск, который помещается в деталь, и говорим об этом прямо.
 */

/** Минимальный припуск, с которым деталь ещё имеет смысл кроить, мм. */
export const MIN_FITTING_ALLOWANCE_MM = 3;

/**
 * Лесенка припусков: от запрошенного к меньшему, шаг 1 мм.
 *
 * Шаг в миллиметр — потому что припуск измеряют в миллиметрах, и «6 мм»
 * человек понимает, а «5,73 мм» — нет.
 */
export function allowanceLadder(requestedMm: number): number[] {
  const ladder: number[] = [];
  const start = Math.floor(requestedMm);
  for (let value = start; value >= MIN_FITTING_ALLOWANCE_MM; value -= 1) {
    ladder.push(value);
  }
  return ladder;
}

/**
 * Помещается ли такой припуск в деталь.
 *
 * Проверяется ровно то, что пойдёт в чертёж: припуск строится тем же кодом,
 * что и в PDF. Три условия:
 *
 * — припуск строится (контур не вырожден);
 * — линия припуска не пересекает сама себя (гейт 18);
 * — вогнутые вершины остаются вне припуска: вырез не исчез (гейт 18).
 *
 * Касание линии припуска самой себе тоже мешает вменению: на узкой детали
 * (стойка воротника) это значит, что полоса припуска смыкается, и вменять
 * такой припуск нельзя. Проверено измерением 05.12.2026 (решение 73): при
 * 10 мм стойка не вмещает припуск, при 6 мм — вмещает.
 */
export function allowanceFits(piece: PatternPiece, mm: number): boolean {
  const candidate: PatternPiece = {
    ...piece,
    seamAllowance: { ...piece.seamAllowance, mm },
  };
  let allowance;
  try {
    allowance = buildPieceAllowance(candidate);
  } catch {
    return false;
  }
  if (pathSelfIntersects(allowance) || pathTouchesItself(allowance)) return false;
  return checkAllowanceTooWide([candidate]).length === 0;
}

/** Результат вменяемости припуска. */
export type FittedAllowance = {
  /** Деталь с вменённым припуском. */
  piece: PatternPiece;
  /** Припуск, который вменён, мм. */
  mm: number;
  /** Был ли припуск уменьшен. */
  reduced: boolean;
  /** Был ли припуск уменьшен так, что меньше уже нельзя. */
  atFloor: boolean;
};

/**
 * Вменяет припуск в деталь: берёт наибольший, который помещается.
 *
 * Если ни один не помещается — припуск остаётся запрошенным, и решает уже
 * контролёр: молча уменьшать припуск до нуля нельзя, это другая выкройка.
 */
export function fitAllowance(piece: PatternPiece, requestedMm: number): FittedAllowance {
  const ladder = allowanceLadder(requestedMm);
  for (const mm of ladder) {
    if (allowanceFits(piece, mm)) {
      return {
        piece: { ...piece, seamAllowance: { ...piece.seamAllowance, mm } },
        mm,
        reduced: mm < requestedMm,
        atFloor: mm === MIN_FITTING_ALLOWANCE_MM,
      };
    }
  }
  return {
    piece,
    mm: requestedMm,
    reduced: false,
    atFloor: false,
  };
}
