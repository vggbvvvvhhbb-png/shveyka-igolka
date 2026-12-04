/**
 * Работа с цепочками точек: передискретизация и смещение.
 *
 * Цепочка — открытый путь: у неё есть начало и конец. От цепочки строится
 * полоса заданной ширины: подборот вдоль края детали, отложная часть
 * воротника вдоль горловины.
 *
 * Направление смещения задаётся явно — «вправо от обхода». В наших чертежах
 * обход детали идёт по часовой стрелке, и материал остаётся справа от
 * направления, поэтому смещение вправо — это смещение внутрь детали.
 */

import type { Segment } from "@shveyka/core/pattern/contracts";
import { bezierPoints, distance, type P } from "./curves";

/**
 * Пересборка ломаной с равномерным шагом.
 *
 * Вершины сохраняются: угол в плече должен остаться углом, иначе смещение
 * поведёт себя не так, как на настоящей горловине.
 */
export function resamplePolyline(points: P[], stepMm: number): P[] {
  if (points.length < 2) return [...points];
  const result: P[] = [points[0]];
  for (let i = 1; i < points.length; i += 1) {
    const from = points[i - 1];
    const to = points[i];
    const length = distance(from, to);
    const steps = Math.max(1, Math.round(length / stepMm));
    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      result.push({
        x: from.x + (to.x - from.x) * t,
        y: from.y + (to.y - from.y) * t,
      });
    }
  }
  return result;
}

/** Точки сегмента с равномерным шагом: прямая, кривая Безье. */
export function segmentPoints(segment: Segment, stepMm: number): P[] {
  if (segment.kind === "line") return resamplePolyline([segment.a, segment.b], stepMm);
  if (segment.kind === "bezier") return resamplePolyline(bezierPoints(segment, 32), stepMm);
  throw new Error("Цепочка строится по прямой или по кривой Безье.");
}

/**
 * Точки цепочки сегментов.
 *
 * Соседние куски не дублируются: иначе в точке стыка появляется ноль-length
 * ребро, а на нём смещение считается неверно.
 */
export function chainPoints(segments: Segment[], stepMm: number): P[] {
  const points: P[] = [];
  for (const segment of segments) {
    for (const point of segmentPoints(segment, stepMm)) {
      const last = points[points.length - 1];
      if (last && distance(last, point) < 0.01) continue;
      points.push(point);
    }
  }
  return points;
}

/** Единичный вектор вправо от направления (ось Y вверх). */
function rightNormal(direction: P): P {
  return { x: direction.y, y: -direction.x };
}

/** Единичный вектор направления. */
function unitVector(from: P, to: P): P {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  return { x: dx / length, y: dy / length };
}

/**
 * Порог угла, градусы.
 *
 * Поворот меньше порога — гладкое место, а не угол. Иначе каждая вершина
 * кривой горловины сочла бы себя углом, и подрезка полосы шла бы не там.
 */
const CORNER_ANGLE_DEG = 8;

/** Угол между двумя направлениями, градусы. */
function turnAngleDeg(first: P, second: P): number {
  const dot = Math.max(-1, Math.min(1, first.x * second.x + first.y * second.y));
  return (Math.acos(dot) * 180) / Math.PI;
}

/**
 * Смещение цепочки вправо от обхода на заданное расстояние.
 *
 * Смещается не каждая точка отдельно, а каждое звено: у звена есть
 * смещённая прямая, а вершина — это пересечение двух смещённых прямых
 * (митер). Так стыки получаются настоящими: если точку просто сдвинуть
 * перпендикулярно её звену, то на углу полоса сложится сама с собой.
 *
 * Митер — это угол полосы, но не вся её длина. Если цепочка после угла
 * уходит в сторону (кривая горловины уходит вниз, а полоса идёт вверх),
 * то смещённая линия за углом заходит на входящую прямую с другой стороны:
 * полоса заворачивается назад и пересекает сама себя. Такой угол
 * подрезается: полоса идёт до того места, где смещённая цепочка
 * пересекает входящую прямую, и с неё продолжается.
 *
 * Предел митера — во сколько раз припуск. При превышении ставится срез
 * (две точки вместо острой): длинный нос на подборте выглядит как ошибка
 * построения.
 *
 * Воротник смещается по-другому — там на остром плечевом углу нужна дуга
 * (см. `collar.ts`): митер дал бы шип в пол-воротника.
 */
export function offsetChainToRight(path: P[], widthMm: number, miterLimit = 4): P[] {
  if (path.length < 2) return path.map((point) => ({ ...point }));

  // Смещённые звенья: каждое звено сдвинуто вправо на расстояние.
  const links: { a: P; b: P; dir: P }[] = [];
  for (let i = 0; i < path.length - 1; i += 1) {
    const dir = unitVector(path[i], path[i + 1]);
    const normal = rightNormal(dir);
    links.push({
      a: { x: path[i].x + normal.x * widthMm, y: path[i].y + normal.y * widthMm },
      b: { x: path[i + 1].x + normal.x * widthMm, y: path[i + 1].y + normal.y * widthMm },
      dir,
    });
  }

  // Сырая ломаная: на каждом угле — митер. Дополнительно запоминаем
  // углы цепочки: у выпуклых (поворот вправо) полосу подрезаем.
  const raw: P[] = [links[0].a];
  const corners: { rawIndex: number; pathIndex: number; convex: boolean }[] = [];
  for (let i = 1; i < links.length; i += 1) {
    const previous = links[i - 1];
    const current = links[i];
    const hit = intersectLines(previous.a, previous.dir, current.a, current.dir);
    if (!hit) {
      // Звенья параллельны: гладкий участок, вершина — посередине.
      raw.push({
        x: (previous.b.x + current.a.x) / 2,
        y: (previous.b.y + current.a.y) / 2,
      });
      continue;
    }
    const miterLength = Math.hypot(hit.x - path[i].x, hit.y - path[i].y);
    if (miterLength > miterLimit * widthMm) {
      // Срез угла: двумя точками вместо острой. Срез идёт поперёк угла,
      // и подрезки после него не нужно.
      raw.push(previous.b);
      raw.push(current.a);
      continue;
    }
    // Гладкое место (поворот меньше порога) углом не считается: иначе
    // каждая вершина кривой горловины сочла бы себя углом.
    const angle = turnAngleDeg(previous.dir, current.dir);
    // Поворот вправо — угол выпуклый: материал с внутренней стороны.
    const turn = previous.dir.x * current.dir.y - previous.dir.y * current.dir.x;
    if (angle >= CORNER_ANGLE_DEG) {
      corners.push({ rawIndex: raw.length, pathIndex: i, convex: turn < 0 });
    }
    raw.push(hit);
  }
  raw.push(links[links.length - 1].b);

  // Подрезка выпуклых углов: полоса идёт до пересечения смещённой цепочки
  // с входящей прямой, дальше угол срезается.
  const vertices: P[] = [];
  let cursor = 0;
  for (let c = 0; c < corners.length; c += 1) {
    const corner = corners[c];
    const limit = c + 1 < corners.length ? corners[c + 1].rawIndex : raw.length;
    for (let k = cursor; k < corner.rawIndex; k += 1) vertices.push(raw[k]);
    if (!corner.convex) {
      // Вогнутый угол: полоса идёт по митеру.
      vertices.push(raw[corner.rawIndex]);
      cursor = corner.rawIndex + 1;
      continue;
    }
    const crossing = findCrossing(raw, corner, limit, links[corner.pathIndex - 1]);
    if (!crossing) {
      // Смещённая цепочка за углом назад не заходит: полоса идёт по митеру.
      vertices.push(raw[corner.rawIndex]);
      cursor = corner.rawIndex + 1;
      continue;
    }
    vertices.push(crossing.point);
    cursor = crossing.nextIndex;
  }
  for (let k = cursor; k < raw.length; k += 1) vertices.push(raw[k]);

  return removeSpikes(vertices, widthMm * 0.1);
}

/**
 * Где смещённая цепочка после выпуклого угла пересекает входящую прямую.
 *
 * Ищется первое пересечение со стороны угла: до него полоса ещё держится
 * на своей стороне входящей прямой, после — заходит на другую сторону и
 * заворачивается назад.
 */
function findCrossing(
  raw: P[],
  corner: { rawIndex: number },
  limit: number,
  incoming: { a: P; dir: P }
): { point: P; nextIndex: number } | null {
  // Первое звено после угла — это сам митер, он лежит на входящей прямой;
  // пересекаться с ней ему негде.
  for (let k = corner.rawIndex + 1; k < limit - 1; k += 1) {
    const hit = intersectSegmentLine(raw[k], raw[k + 1], incoming.a, incoming.dir);
    if (!hit) continue;
    return { point: hit, nextIndex: k + 1 };
  }
  return null;
}

/** Пересечение отрезка с прямой; `null`, если пересечения нет. */
function intersectSegmentLine(a: P, b: P, linePoint: P, lineDir: P): P | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const denominator = dx * lineDir.y - dy * lineDir.x;
  if (Math.abs(denominator) < 1e-12) return null;
  const t = ((linePoint.x - a.x) * lineDir.y - (linePoint.y - a.y) * lineDir.x) / denominator;
  if (t < -1e-6 || t > 1 + 1e-6) return null;
  return { x: a.x + dx * t, y: a.y + dy * t };
}

/**
 * Убрать заусенцы: вершину, которая вылезла за отрезок между соседями.
 *
 * На остром углу митер длиннее самой полосы, и смещённая линия проходит мимо
 * вершины: получается заусенец — маленький зигзаг, на котором полоса
 * пересекает сама себя. Такую вершину убирают: полоса идёт по линии дальше.
 *
 * Вершина считается заусенцем, если она почти лежит на прямой между
 * соседями (в пределах допуска) и при этом вылезла за их отрезок. На гладком
 * участке вершина между соседями лежит, поэтому заусенцем не считается.
 */
function removeSpikes(points: P[], toleranceMm: number): P[] {
  if (points.length < 3) return points;
  const result: P[] = [];
  for (let i = 0; i < points.length; i += 1) {
    const current = points[i];
    while (result.length >= 2) {
      const previous = result[result.length - 2];
      const last = result[result.length - 1];
      if (!isSpike(last, previous, current, toleranceMm)) break;
      result.pop();
    }
    result.push(current);
  }
  return result;
}

/** Вершина-заусенец: лежит на продолжении отрезка соседей, а не между ними. */
function isSpike(middle: P, previous: P, next: P, toleranceMm: number): boolean {
  const dx = next.x - previous.x;
  const dy = next.y - previous.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared < 1e-12) return false;
  const parameter = ((middle.x - previous.x) * dx + (middle.y - previous.y) * dy) / lengthSquared;
  if (parameter >= 0 && parameter <= 1) return false;
  const distance =
    Math.abs((middle.x - previous.x) * dy - (middle.y - previous.y) * dx) / Math.hypot(dx, dy);
  return distance <= toleranceMm;
}

/** Пересечение двух прямых; `null`, если они параллельны. */
function intersectLines(a: P, dirA: P, b: P, dirB: P): P | null {
  const denominator = dirA.x * dirB.y - dirA.y * dirB.x;
  if (Math.abs(denominator) < 1e-12) return null;
  const t = ((b.x - a.x) * dirB.y - (b.y - a.y) * dirB.x) / denominator;
  return { x: a.x + dirA.x * t, y: a.y + dirA.y * t };
}
