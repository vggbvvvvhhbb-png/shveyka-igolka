/**
 * Новая база: подборт.
 *
 * Подборт — полоса вдоль края детали. Он закрывает изделие изнутри и держит
 * форму края: без подборта срез полочки рассыпается, а горловина не
 * держит форму.
 *
 * Полоса строится смещением цепочки края внутрь детали. Смещение идёт
 * митером, поэтому угол остаётся углом: подборт у горловины спинки сходит
 * в точку, а не в дугу. У воротника для этого же места нужна дуга — там
 * угол плеча острый, и митер дал бы шип (см. `collar.ts`).
 *
 * Наружный край полосы — шов (подборт пришивается к краю детали), внутренний
 * — подгибка, которую потом заутюживают внутрь.
 */

import type { Segment } from "@shveyka/core/pattern/contracts";
import { chainPoints, offsetChainToRight } from "./chain";
import { line, type P } from "./curves";
import { FACING_TABLE } from "./tables";
import type { DraftPiece } from "./torso";

/** Как строится подборт. */
export type FacingOptions = {
  /** Идентификатор детали. */
  id: string;
  /** Название для человека: «Подборт переда». */
  name: string;
  /** Край детали, вдоль которого строится подборт. */
  edge: Segment[];
  /** Ширина подборта, мм. */
  widthMm: number;
  /** Имя шва: по нему видно, где подборт пришивается. */
  seamName?: string;
  /** Имя подгибки: внутреннего края полосы. */
  hemName?: string;
};

/**
 * Строит подборт вдоль края.
 *
 * Обход края должен идти в том же направлении, что и контур детали: тогда
 * смещение вправо от обхода уходит внутрь детали, а не наружу.
 */
export function draftFacing(options: FacingOptions): DraftPiece {
  const seamName = options.seamName ?? "facing-seam";
  const hemName = options.hemName ?? "facing-hem";
  const width = options.widthMm;

  if (options.edge.length === 0) {
    throw new Error(`Подборт «${options.name}» не построен: не указан край детали.`);
  }

  const points = chainPoints(options.edge, FACING_TABLE.stepMm);
  if (points.length < 2) {
    throw new Error(`Подборт «${options.name}» не построен: край слишком короткий.`);
  }

  const inner = offsetChainToRight(points, width);
  if (inner.length < 2) {
    throw new Error(`Подборт «${options.name}» не построен: смещение дало пустую линию.`);
  }

  const outline: Segment[] = [];
  // Наружный край — шов: по нему подборт пришивается к детали.
  for (const segment of options.edge) {
    outline.push({ ...segment, name: seamName });
  }
  // Срез на конце полосы: подборт заканчивается там, где заканчивается
  // цепочка края.
  const end = points[points.length - 1];
  outline.push(line(end, inner[inner.length - 1], hemName));
  // Внутренний край — подгибка: идёт обратно.
  for (let i = inner.length - 1; i > 0; i -= 1) {
    outline.push(line(inner[i], inner[i - 1], hemName));
  }
  outline.push(line(inner[0], points[0], hemName));

  // Долевая подборта идёт вдоль края детали: ткань кроится по нити так же,
  // как основная деталь, иначе подборт растянется и вытянет край.
  const start: P = points[0];
  const next: P = points[1];
  const length = Math.hypot(next.x - start.x, next.y - start.y) || 1;
  const direction = { x: (next.x - start.x) / length, y: (next.y - start.y) / length };

  return {
    id: options.id,
    name: options.name,
    outline,
    darts: [],
    notches: [],
    grain: {
      from: start,
      to: { x: start.x + direction.x * 200, y: start.y + direction.y * 200 },
    },
    grainReference: { edge: seamName, perpendicular: false },
    seamEdges: [],
  };
}
