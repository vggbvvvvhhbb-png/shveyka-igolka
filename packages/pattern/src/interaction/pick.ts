import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import { segmentLength, type Point, type Segment } from "../geometry/path";
import { baseEdgeName } from "../geometry/split";

/**
 * Захват ребра курсором и поиск пары сшиваемых швов.
 *
 * Канвасу нужно уметь две вещи:
 *
 * - показать, какое ребро под курсором, и подсветить его пару — то самое
 *   «стачиваемые швы», из-за которых человек ищет выкройку;
 * - измерить расстояние между двумя точками («рулетка»).
 *
 * Обе задачи — геометрия, поэтому живут здесь, в ядре, а не в компоненте
 * браузера: их можно проверить тестом и переиспользовать в PDF и в боте.
 */

/**
 * Допуск захвата ребра курсором, миллиметры.
 *
 * Пять миллиметров — как в промте: столько достаточно, чтобы попасть в шов
 * на глаз, и мало, чтобы не схватить соседнее ребро.
 */
export const PICK_TOLERANCE_MM = 5;

/** Что нашёл курсор на ребре. */
export type EdgePick = {
  /** Имя ребра — как в контуре детали (`segment.name`). */
  edgeName: string;
  /** Индекс сегмента в контуре детали. */
  segmentIndex: number;
  /** Ближайшая к курсору точка ребра, в координатах детали. */
  point: Point;
  /** Расстояние от курсора до ребра, миллиметры. */
  distanceMm: number;
  /** Положение точки на ребре: 0 — начало, 1 — конец. */
  t: number;
  /** Длина ребра, миллиметры. */
  lengthMm: number;
};

/** Ребро с указанием детали. */
export type PlacedPick = EdgePick & {
  /** Деталь, которой принадлежит ребро. */
  pieceId: string;
};

/**
 * Деталь на полотне — ровно то, что нужно для поиска ребра.
 *
 * Габариты детали не требуются: курсор ловит ребро по геометрии, а не по
 * рамке, поэтому достаточно самой детали и её смещения.
 */
export type PickablePiece = {
  /** Деталь. */
  piece: PatternPiece;
  /** Смещение детали относительно полотна, миллиметры. */
  offset: Point;
};

/** Доля в отрезке, ограниченная единицей. */
function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/**
 * Ближайшая точка на сегменте.
 *
 * Для прямой это честная проекция, для дуги — проекция на окружность с
 * ограничением по дуге, для кривой — выборка: точная производная кубической
 * Безье слишком дорога для подсветки, а шага в 1/64 от длины хватает.
 */
export function nearestPointOnSegment(
  segment: Segment,
  target: Point
): { point: Point; t: number; distance: number } {
  if (segment.kind === "line") {
    const dx = segment.b.x - segment.a.x;
    const dy = segment.b.y - segment.a.y;
    const lengthSquared = dx * dx + dy * dy;
    const raw =
      lengthSquared === 0
        ? 0
        : ((target.x - segment.a.x) * dx + (target.y - segment.a.y) * dy) / lengthSquared;
    const t = clamp01(raw);
    const point = { x: segment.a.x + dx * t, y: segment.a.y + dy * t };
    return { point, t, distance: Math.hypot(point.x - target.x, point.y - target.y) };
  }

  if (segment.kind === "arc") {
    const sweep = segment.to - segment.from;
    const total = Math.abs(sweep);
    const angle = Math.atan2(target.y - segment.center.y, target.x - segment.center.x);
    const full = Math.PI * 2;
    // Расстояние от начала дуги против часовой стрелки.
    const counterClockwise = (((angle - segment.from) % full) + full) % full;
    // По часовой стрелке дуга идёт в другую сторону — значит и путь другой.
    const along = sweep >= 0 ? counterClockwise : (full - counterClockwise) % full;
    const t = total === 0 ? 0 : clamp01(along / total);
    const pointAngle = segment.from + sweep * t;
    const point = {
      x: segment.center.x + segment.r * Math.cos(pointAngle),
      y: segment.center.y + segment.r * Math.sin(pointAngle),
    };
    return { point, t, distance: Math.hypot(point.x - target.x, point.y - target.y) };
  }

  let best = { point: segment.a, t: 0, distance: Number.POSITIVE_INFINITY };
  const steps = 64;
  for (let index = 0; index <= steps; index += 1) {
    const t = index / steps;
    const point = segmentPointAtLocal(segment, t);
    const distance = Math.hypot(point.x - target.x, point.y - target.y);
    if (distance < best.distance) best = { point, t, distance };
  }
  return best;
}

/** Точка кривой Безье на доле `t`. */
function segmentPointAtLocal(segment: Extract<Segment, { kind: "bezier" }>, t: number): Point {
  const u = 1 - t;
  const w0 = u * u * u;
  const w1 = 3 * u * u * t;
  const w2 = 3 * u * t * t;
  const w3 = t * t * t;
  return {
    x: w0 * segment.a.x + w1 * segment.c1.x + w2 * segment.c2.x + w3 * segment.b.x,
    y: w0 * segment.a.y + w1 * segment.c1.y + w2 * segment.c2.y + w3 * segment.b.y,
  };
}

/**
 * Ребро под курсором.
 *
 * Ищется самое близкое ребро, но не дальше допуска: если под курсором
 * ничего нет, результата нет — «прилипнуть» к дальнему шву нельзя.
 */
export function pickEdge(
  segments: Segment[],
  target: Point,
  toleranceMm: number = PICK_TOLERANCE_MM
): EdgePick | null {
  let best: EdgePick | null = null;
  segments.forEach((segment, index) => {
    const near = nearestPointOnSegment(segment, target);
    if (near.distance > toleranceMm) return;
    if (best && near.distance >= best.distanceMm) return;
    best = {
      edgeName: segment.name ?? "",
      segmentIndex: index,
      point: near.point,
      distanceMm: near.distance,
      t: near.t,
      lengthMm: segmentLength(segment),
    };
  });
  return best;
}

/**
 * Ребро под курсором среди разложенных деталей.
 *
 * Курсор задаётся в координатах полотна; у каждой детали своё смещение, поэтому
 * точка пересчитывается в координаты детали перед поиском.
 */
export function pickPlacedEdge(
  items: PickablePiece[],
  target: Point,
  toleranceMm: number = PICK_TOLERANCE_MM
): PlacedPick | null {
  let best: PlacedPick | null = null;
  for (const item of items) {
    const local = {
      x: target.x - item.offset.x,
      y: target.y - item.offset.y,
    };
    const pick = pickEdge(item.piece.outline, local, toleranceMm);
    if (!pick) continue;
    if (best && pick.distanceMm >= best.distanceMm) continue;
    best = { ...pick, pieceId: item.piece.id };
  }
  return best;
}

/** Ссылка на ребро детали. */
export type SeamRef = {
  /** Деталь. */
  pieceId: string;
  /** Имя ребра. */
  edgeName: string;
};

/**
 * Ребро детали по имени.
 *
 * Имена сравниваются по основанию: разрезанное ребро «waist#2» — это то же
 * ребро «waist», только поделённое.
 */
export function findEdge(piece: PatternPiece, edgeName: string): Segment | null {
  const wanted = baseEdgeName(edgeName);
  const found = piece.outline.find((segment) => baseEdgeName(segment.name ?? "") === wanted);
  return found ?? null;
}

/**
 * Ребро, которое сшивается с указанным.
 *
 * Пары швов хранятся в надсечках: у шва «бок переда» есть надсечка с именем
 * пары, и у сшиваемого шва «бок спинки» — надсечка с тем же именем. Поэтому
 * пару можно найти, не заводия отдельной таблицы швов.
 */
export function seamPartner(
  pieces: PatternPiece[],
  hit: { pieceId: string; edgeName: string }
): SeamRef | null {
  const source = pieces.find((piece) => piece.id === hit.pieceId);
  if (!source) return null;

  const pairs = new Set(
    source.notches
      .filter((notch) => baseEdgeName(notch.edge) === baseEdgeName(hit.edgeName))
      .map((notch) => notch.pair)
  );
  if (pairs.size === 0) return null;

  for (const piece of pieces) {
    if (piece.id === hit.pieceId) continue;
    for (const notch of piece.notches) {
      if (pairs.has(notch.pair)) {
        return { pieceId: piece.id, edgeName: notch.edge };
      }
    }
  }
  return null;
}
