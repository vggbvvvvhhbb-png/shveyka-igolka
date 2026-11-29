import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import {
  arcIsCCW,
  arcSweep,
  pathBBox,
  pathSignedArea,
  segmentLength,
  segmentPointAt,
  segmentTangentAt,
  type Point,
  type Segment,
} from "../geometry/path";

/**
 * Размерные подписи на чертеже.
 *
 * Чертёж без размеров — это картинка. Человек, который шьёт, должен видеть
 * на листе: сколько деталь шириной, сколько ребро в длину и какой радиус у
 * дуги. Поэтому подписи считает код по той же геометрии, по которой строится
 * выкройка, и рисуются на том же листе, что и сама деталь.
 *
 * Подписи трёх видов:
 *
 * - габариты детали: ширина и высота целиком;
 * - длины рёбер: длина каждого ребра контура;
 * - дуги: радиус и развёртка в градусах.
 *
 * Модуль не зависит от PDF: он отдаёт готовые данные, а рисуют их и PDF, и
 * канвас в браузере. Иначе одна и та же подпись выходила бы разной в двух
 * местах.
 */

/** Вид размерной подписи. */
export type DimensionKind = "width" | "height" | "edge" | "radius";

/** Одна размерная подпись. */
export type Dimension = {
  kind: DimensionKind;
  /** Подпись для человека: «612 мм», «R 120», «R 120 · 90°». */
  text: string;
  /** Где стоит подпись. */
  at: Point;
  /**
   * Поворот подписи, градусы.
   *
   * Считается в системе ядра, где ось Y вверх: 0 — горизонтально, положительный
   * угол — против часовой стрелки.
   */
  rotate: number;
  /** Линия размера. */
  line?: { from: Point; to: Point };
  /** Выносные линии: от детали к линии размера. */
  extensions?: Array<{ from: Point; to: Point }>;
  /** Значение в миллиметрах. */
  valueMm?: number;
  /** Развёртка дуги в градусах. */
  degrees?: number;
};

/**
 * Отступ подписи от ребра, миллиметры.
 *
 * Восемь миллиметров — чтобы подпись не наезжала на линию реза и её было
 * видно на фото листа.
 */
export const DIMENSION_OFFSET_MM = 8;

/**
 * Отступ линий габаритов от детали, миллиметры.
 *
 * Габариты ставятся дальше рёбер: они длиннее и должны читаться первыми.
 */
export const DIMENSION_GAP_MM = 16;

/**
 * Минимальная длина ребра, которую подписывают.
 *
 * Короткие рёбра подписывать бессмысленно: подпись в два сантиметра не
 * помещается на ребро и только мешает. Длинные — те, по которым потом
 * проверяют раскрой.
 */
export const DIMENSION_MIN_EDGE_MM = 40;

/** Единичный вектор влево от направления (ось Y вверх). */
function leftNormal(direction: Point): Point {
  return { x: -direction.y, y: direction.x };
}

/** Единичный вектор вправо от направления (ось Y вверх). */
function rightNormal(direction: Point): Point {
  return { x: direction.y, y: -direction.x };
}

/** Округление длины до целого миллиметра. */
function roundMm(value: number): number {
  return Math.round(value);
}

/** Округление угла до десятых долей градуса. */
function roundDeg(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Направление «наружу детали» в точке ребра.
 *
 * Наружу — та сторона, где ткани нет. Если контур обведён так, что
 * внутренность слева, это правая сторона направления движения; если наоборот
 * — левая. У дуг смотрим на центр: если центр внутри детали (выпуклый край),
 * наружу — от центра; если снаружи (вогнутый край, например линия талии
 * круглой юбки) — к центру, в пустоту внутри дуги.
 */
function outwardNormal(segment: Segment, t: number, interiorOnLeft: boolean): Point {
  if (segment.kind === "arc") {
    const point = segmentPointAt(segment, t);
    const convex = interiorOnLeft === arcIsCCW(segment);
    const fromCenter = {
      x: point.x - segment.center.x,
      y: point.y - segment.center.y,
    };
    const length = Math.hypot(fromCenter.x, fromCenter.y) || 1;
    const unit = { x: fromCenter.x / length, y: fromCenter.y / length };
    return convex ? unit : { x: -unit.x, y: -unit.y };
  }

  const tangent = segmentTangentAt(segment, t);
  return interiorOnLeft ? rightNormal(tangent) : leftNormal(tangent);
}

/**
 * Угол направления ребра в градусах.
 *
 * Считается так, чтобы подпись читалась слева направо: если ребро идёт
 * вниз, подпись переворачивается на 180 градусов.
 */
function edgeAngle(tangent: Point): number {
  let angle = (Math.atan2(tangent.y, tangent.x) * 180) / Math.PI;
  if (angle > 90) angle -= 180;
  if (angle <= -90) angle += 180;
  return angle;
}

/**
 * Размерные подписи детали.
 *
 * Порядок: сначала габариты (их читают первыми), потом рёбра, потом дуги.
 */
export function pieceDimensions(piece: PatternPiece): Dimension[] {
  const box = pathBBox(piece.outline);
  const interiorOnLeft = pathSignedArea(piece.outline) > 0;
  const dimensions: Dimension[] = [];

  // Габариты: ширина под деталью, высота — слева.
  const widthY = box.minY - DIMENSION_GAP_MM;
  dimensions.push({
    kind: "width",
    text: `${roundMm(box.width)} мм`,
    at: { x: (box.minX + box.maxX) / 2, y: widthY - 4 },
    rotate: 0,
    line: { from: { x: box.minX, y: widthY }, to: { x: box.maxX, y: widthY } },
    extensions: [
      { from: { x: box.minX, y: box.minY }, to: { x: box.minX, y: widthY - 2 } },
      { from: { x: box.maxX, y: box.minY }, to: { x: box.maxX, y: widthY - 2 } },
    ],
    valueMm: box.width,
  });

  const heightX = box.minX - DIMENSION_GAP_MM;
  dimensions.push({
    kind: "height",
    text: `${roundMm(box.height)} мм`,
    at: { x: heightX - 4, y: (box.minY + box.maxY) / 2 },
    rotate: 90,
    line: { from: { x: heightX, y: box.minY }, to: { x: heightX, y: box.maxY } },
    extensions: [
      { from: { x: box.minX, y: box.minY }, to: { x: heightX - 2, y: box.minY } },
      { from: { x: box.minX, y: box.maxY }, to: { x: heightX - 2, y: box.maxY } },
    ],
    valueMm: box.height,
  });

  for (const segment of piece.outline) {
    const length = segmentLength(segment);
    if (length < DIMENSION_MIN_EDGE_MM) continue;

    if (segment.kind === "arc") {
      const normal = outwardNormal(segment, 0.5, interiorOnLeft);
      const point = segmentPointAt(segment, 0.5);
      const degrees = roundDeg((Math.abs(arcSweep(segment)) * 180) / Math.PI);
      dimensions.push({
        kind: "radius",
        text: `R${roundMm(segment.r)} · ${degrees}°`,
        at: {
          x: point.x + normal.x * DIMENSION_OFFSET_MM,
          y: point.y + normal.y * DIMENSION_OFFSET_MM,
        },
        rotate: 0,
        valueMm: segment.r,
        degrees,
      });
      continue;
    }

    const tangent = segmentTangentAt(segment, 0.5);
    const normal = outwardNormal(segment, 0.5, interiorOnLeft);
    const point = segmentPointAt(segment, 0.5);
    dimensions.push({
      kind: "edge",
      text: `${roundMm(length)} мм`,
      at: {
        x: point.x + normal.x * DIMENSION_OFFSET_MM,
        y: point.y + normal.y * DIMENSION_OFFSET_MM,
      },
      rotate: edgeAngle(tangent),
      valueMm: length,
    });
  }

  return dimensions;
}

/** Подпись с числом в формате SVG. */
function fmt(value: number): string {
  return (Math.round(value * 100) / 100).toString();
}

/** Экранирование текста для XML. */
function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Линии размеров одной строкой пути.
 *
 * Линии идут по координатам ядра (Y вверх), поэтому их можно класть прямо в
 * перевёрнутую группу чертежа — они перевернутся вместе с ней и останутся на
 * своих местах.
 */
export function dimensionLinesPath(dimensions: Dimension[]): string {
  const parts: string[] = [];
  for (const dimension of dimensions) {
    if (dimension.line) {
      parts.push(
        `M ${fmt(dimension.line.from.x)} ${fmt(dimension.line.from.y)} ` +
          `L ${fmt(dimension.line.to.x)} ${fmt(dimension.line.to.y)}`
      );
    }
    for (const extension of dimension.extensions ?? []) {
      parts.push(
        `M ${fmt(extension.from.x)} ${fmt(extension.from.y)} ` +
          `L ${fmt(extension.to.x)} ${fmt(extension.to.y)}`
      );
    }
  }
  return parts.join(" ");
}

/**
 * Преобразование для подписи.
 *
 * Подпись лежит в перевёрнутой группе чертежа, поэтому её надо перевернуть
 * обратно — иначе буквы окажутся зеркальными. Угол при этом меняет знак:
 * ось Y на экране смотрит вниз.
 */
export function dimensionLabelTransform(dimension: Dimension): string {
  return `translate(${fmt(dimension.at.x)} ${fmt(dimension.at.y)}) scale(1 -1) rotate(${fmt(
    -dimension.rotate
  )})`;
}

/**
 * Размерные подписи в SVG.
 *
 * Линии рисуются в системе ядра (Y вверх) — их можно класть прямо в
 * перевёрнутую группу чертежа. Текст переворачивается обратно: внутри
 * перевёрнутой группы буквы иначе окажутся зеркальными.
 */
export function dimensionsToSvg(dimensions: Dimension[]): string {
  if (dimensions.length === 0) return "";

  const labels = dimensions
    .map(
      (dimension) =>
        `<g transform="${dimensionLabelTransform(dimension)}">` +
        `<text text-anchor="middle" dominant-baseline="middle">${escapeXml(dimension.text)}</text>` +
        `</g>`
    )
    .join("");

  return [
    `<g class="dimension-lines" fill="none" stroke="currentColor" stroke-width="0.2">`,
    `<path d="${dimensionLinesPath(dimensions)}" />`,
    `</g>`,
    `<g class="dimension-labels" fill="currentColor" font-size="3.5" font-family="sans-serif">`,
    labels,
    `</g>`,
  ].join("\n");
}
