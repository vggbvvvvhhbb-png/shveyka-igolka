/**
 * Сборка лекала из черновика.
 *
 * Черновик детали — это геометрия: контур, вытачки, надсечки, долевая.
 * Лекало — это то же самое плюс припуск, номер, материал и сколько резать.
 * Разделение нужно, чтобы геометрию можно было проверять и менять, не
 * трогая печать.
 */

import type { Material, PatternPiece, PieceClass } from "@shveyka/core/pattern/contracts";
import type { DraftPiece } from "./torso";

/** Что лекало знает о себе помимо геометрии. */
export type PieceMeta = {
  /** Номер детали на листе. */
  pieceNumber: number;
  /** Сколько деталей вырезать. */
  cutCount: number;
  /** Кроится по сгибу. */
  onFold?: boolean;
  /** Материал детали. */
  material?: Material;
  /** Подпись материала: «из подкладки». */
  materialLabel?: string;
  /** Откуда взят метод построения. */
  recipeRef?: { book: string; chapter: string; page: number } | null;
  /** Свой припуск на швы; если не задан — общий. */
  seamAllowanceMm?: number;
  /** Класс детали: полочка, подборт, подкладка. */
  pieceClass?: PieceClass;
};

/** Собирает лекало из черновика. */
export function toPatternPiece(
  draft: DraftPiece,
  meta: PieceMeta,
  seamAllowanceMm: number
): PatternPiece {
  return {
    id: draft.id,
    name: draft.name,
    outline: draft.outline,
    seamAllowance: {
      mm: meta.seamAllowanceMm ?? seamAllowanceMm,
      perEdge: draft.allowanceOverrides,
    },
    grain: draft.grain,
    grainReference: draft.grainReference,
    notches: draft.notches,
    darts: draft.darts,
    internalLines: draft.internalLines?.map((line) => ({
      from: line.from,
      to: line.to,
      kind: line.kind,
    })),
    seamEdges: draft.seamEdges,
    cutCount: meta.cutCount,
    onFold: meta.onFold ?? false,
    pieceNumber: meta.pieceNumber,
    recipeRef: meta.recipeRef ?? null,
    material: meta.material,
    materialLabel: meta.materialLabel,
    pieceClass: meta.pieceClass,
    lapelNotch: draft.lapelNotch,
  };
}
