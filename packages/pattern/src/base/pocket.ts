/**
 * Новая база: карман.
 *
 * Накладной карман — прямоугольник со скруглёнными нижними углами, который
 * кроится из основной ткани поверх полочки. Скругление не украшение: в
 * остром углу ткань собирается складкой и рвётся первым.
 *
 * Клапан закрывает верх кармана и держит его от отворачивания. Клапан
 * шире кармана: иначе между ними видна щель, и карман «раскрывается» на
 * ходу.
 *
 * Положение кармана задаётся якорем: центр по горизонтали и верх по
 * вертикали. Якорь ставит сам жакет — по точке груди и ширине полочки, —
 * потому что карман должен сесть на грудь, а не в произвольное место.
 */

import type { Segment } from "@shveyka/core/pattern/contracts";
import { line, type P } from "./curves";
import { POCKET_TABLE } from "./tables";
import type { DraftPiece } from "./torso";

/** Якорь кармана на полочке. */
export type PocketAnchor = {
  /** Центр кармана по горизонтали, мм. */
  centerX: number;
  /** Верх кармана по вертикали, мм. */
  topY: number;
};

/**
 * Прямоугольник со скруглёнными нижними углами.
 *
 * Обход — по часовой стрелке, как у остальных деталей базы: так припуск
 * строится одинаково для всех деталей.
 */
function roundedRectangle(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radius: number
): Segment[] {
  const r = Math.max(0, Math.min(radius, (x1 - x0) / 2, y1 - y0));
  const segments: Segment[] = [];
  segments.push(line({ x: x0, y: y1 }, { x: x1, y: y1 }, "top"));
  if (r <= 0) {
    segments.push(line({ x: x1, y: y1 }, { x: x1, y: y0 }, "side"));
    segments.push(line({ x: x1, y: y0 }, { x: x0, y: y0 }, "bottom"));
    segments.push(line({ x: x0, y: y0 }, { x: x0, y: y1 }, "side"));
    return segments;
  }
  segments.push(line({ x: x1, y: y1 }, { x: x1, y: y0 + r }, "side"));
  segments.push({
    kind: "arc",
    center: { x: x1 - r, y: y0 + r },
    r,
    from: 0,
    to: -Math.PI / 2,
    name: "corner",
  });
  segments.push(line({ x: x1 - r, y: y0 }, { x: x0 + r, y: y0 }, "bottom"));
  segments.push({
    kind: "arc",
    center: { x: x0 + r, y: y0 + r },
    r,
    from: -Math.PI / 2,
    to: -Math.PI,
    name: "corner",
  });
  segments.push(line({ x: x0, y: y0 + r }, { x: x0, y: y1 }, "side"));
  return segments;
}

/** Долевая детали: вертикально, от верхнего края вниз. */
function verticalGrain(centerX: number, topY: number): { from: P; to: P } {
  return {
    from: { x: centerX, y: topY },
    to: { x: centerX, y: topY - 150 },
  };
}

/** Строит накладной карман. */
export function draftPatchPocket(anchor: PocketAnchor): DraftPiece {
  const t = POCKET_TABLE;
  const half = t.widthMm / 2;
  const x0 = anchor.centerX - half;
  const x1 = anchor.centerX + half;
  const bottom = anchor.topY - t.heightMm;

  const outline = roundedRectangle(x0, bottom, x1, anchor.topY, t.cornerRadiusMm).map(
    (segment) => ({
      ...segment,
      name:
        segment.name === "top"
          ? "pocket-top"
          : segment.name === "bottom"
            ? "pocket-bottom"
            : segment.name === "side"
              ? "pocket-side"
              : "pocket-corner",
    })
  );

  return {
    id: "pocket",
    name: "Накладной карман",
    outline,
    darts: [],
    notches: [],
    grain: verticalGrain(anchor.centerX, anchor.topY),
    grainReference: { edge: "pocket-top", perpendicular: true },
    seamEdges: [],
  };
}

/** Строит клапан кармана. */
export function draftPocketFlap(anchor: PocketAnchor): DraftPiece {
  const t = POCKET_TABLE;
  const half = (t.widthMm + 2 * t.flapOverlapMm) / 2;
  const x0 = anchor.centerX - half;
  const x1 = anchor.centerX + half;
  // Клапан перекрывает верх кармана и чуть выступает над ним.
  const top = anchor.topY + t.flapOverlapMm;
  const bottom = anchor.topY - (t.flapHeightMm - t.flapOverlapMm);

  const outline = roundedRectangle(x0, bottom, x1, top, t.cornerRadiusMm).map((segment) => ({
    ...segment,
    name:
      segment.name === "top"
        ? "flap-top"
        : segment.name === "bottom"
          ? "flap-bottom"
          : segment.name === "side"
            ? "flap-side"
            : "flap-corner",
  }));

  return {
    id: "pocket-flap",
    name: "Клапан кармана",
    outline,
    darts: [],
    notches: [],
    grain: verticalGrain(anchor.centerX, top),
    grainReference: { edge: "flap-top", perpendicular: true },
    seamEdges: [],
  };
}
