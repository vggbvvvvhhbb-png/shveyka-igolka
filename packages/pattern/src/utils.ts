/**
 * Клиентобезопасные утилиты: не тянут node:path, @shveyka/core/supplier и пр.
 */
import type { PatternPiece } from "@shveyka/core/pattern/contracts";

/**
 * Сколько готовых деталей получится из куска.
 *
 * Деталь, вырезанная по сгибу, даёт сразу две; «резать 2» — это ещё две.
 * Для подсчёта талии это важно: у юбки-солнца напечатана одна деталь, а
 * готовых секторов — четыре.
 */
export function cutTotal(piece: PatternPiece): number {
  return piece.cutCount * (piece.onFold ? 2 : 1);
}
