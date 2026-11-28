import type { PatternPiece, Point, Segment } from "@shveyka/core/pattern/contracts";
import { pathBBox } from "./path";

/**
 * Отражение детали выкройки по вертикальной оси.
 *
 * Зачем: проектор переворачивает изображение. Если выкройка правая, на
 * проекторе она станет левой — и кроить придётся перевёртыши деталь. Поэтому
 * для проектора деталь отражают заранее.
 *
 * Отражение выполняется по вертикальной оси габаритов самой детали: габариты
 * не меняются, поэтому раскладка на полотне остаётся прежней, а меняется только
 * форма детали. Это и есть «зеркальная деталь» — левая вместо правой.
 */

/** Точка, отражённая относительно вертикальной оси `axisX`. */
function mirrorPoint(point: Point, axisX: number): Point {
  return { x: 2 * axisX - point.x, y: point.y };
}

/**
 * Сегмент, отражённый относительно вертикальной оси `axisX`.
 *
 * Дуга требует отдельного разбора: отражение переворачивает обход дуги, угол
 * `θ` переходит в `π − θ`, поэтому начало и конец меняются местами, а
 * развёртка берёт обратный знак. Сама дуга при этом остаётся дугой того же
 * радиуса — и длина её не меняется.
 */
export function mirrorSegment(segment: Segment, axisX: number): Segment {
  if (segment.kind === "line") {
    return {
      ...segment,
      a: mirrorPoint(segment.a, axisX),
      b: mirrorPoint(segment.b, axisX),
    };
  }
  if (segment.kind === "arc") {
    return {
      ...segment,
      center: mirrorPoint(segment.center, axisX),
      from: Math.PI - segment.from,
      to: Math.PI - segment.to,
    };
  }
  return {
    ...segment,
    a: mirrorPoint(segment.a, axisX),
    c1: mirrorPoint(segment.c1, axisX),
    c2: mirrorPoint(segment.c2, axisX),
    b: mirrorPoint(segment.b, axisX),
  };
}

/**
 * Деталь, отражённая по вертикальной оси её габаритов.
 *
 * Отражается всё, что несёт геометрию: контур, долевую, вытачки, линию сгиба
 * и линии разреза клёша. Надсечки не трогаются: у них нет координат, только
 * доля положения на ребре, а ребро после отражения остаётся тем же ребром.
 */
export function mirrorPiece(piece: PatternPiece): PatternPiece {
  const bounds = pathBBox(piece.outline);
  const axis = (bounds.minX + bounds.maxX) / 2;

  const mirrored: PatternPiece = {
    ...piece,
    outline: piece.outline.map((segment) => mirrorSegment(segment, axis)),
    grain: {
      from: mirrorPoint(piece.grain.from, axis),
      to: mirrorPoint(piece.grain.to, axis),
    },
    darts: piece.darts.map((dart) => ({
      apex: mirrorPoint(dart.apex, axis),
      legs: [mirrorPoint(dart.legs[0], axis), mirrorPoint(dart.legs[1], axis)],
      widthMm: dart.widthMm,
    })),
  };

  if (piece.foldLine) {
    mirrored.foldLine = {
      from: mirrorPoint(piece.foldLine.from, axis),
      to: mirrorPoint(piece.foldLine.to, axis),
    };
  }
  if (piece.slashLines) {
    mirrored.slashLines = piece.slashLines.map((line) => ({
      from: mirrorPoint(line.from, axis),
      to: mirrorPoint(line.to, axis),
    }));
  }

  return mirrored;
}
