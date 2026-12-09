/**
 * Новая база: воротник.
 *
 * Воротник строится от горловины, а не «полоса вокруг шеи»: его внутренний
 * край — это сама горловина, к которой он пришивается, и совпадает с ней до
 * миллиметра (те же отрезки, что и на полочке и спинке).
 *
 * Внешний край — отложенная часть. Её ширина у центра спинки постоянна, а к
 * кончику сходит.
 *
 * Главная сложность — плечо. Там горловина переда и горловина спинки
 * встречаются углом, и обычное смещение наружу на этом углу заворачивается
 * само в себя: две смещённые линии пересекаются, а на пересечении ломается
 * припуск на швы. Поэтому стык в плече скруглённый: внешний край идёт дугой
 * вокруг угла, проходит рядом с боком шеи и уходит к плечу — как на
 * настоящем воротнике.
 */

import type { Segment } from "@shveyka/core/pattern/contracts";
import { POINT_IDENTITY_TOLERANCE_MM } from "../norms";
import { bezierPoints, distance, line, reverseSegments, type P } from "./curves";
import type { DraftPiece } from "./torso";
import { COLLAR_TABLE } from "./tables";

/** Как строится воротник. */
export type CollarOptions = {
  /** Горловина переда: от выреза воротника к боку шеи. */
  frontNeckline: Segment[];
  /** Горловина спинки: от бока шеи к центру спинки. */
  backNeckline: Segment[];
  /** Ширина отложной части, мм. */
  fallMm?: number;
  /** Высота стойки, мм. */
  standMm?: number;
};

/**
 * Плавный переход от 0 к 1.
 *
 * Резкие сходы отложной части дают на воротнике изломы, а на изломе припуск
 * на швы ломается.
 */
function smoothStep(value: number): number {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

/** Пересечение двух прямых; `null`, если они параллельны. */
function intersectLines(a1: P, d1: P, a2: P, d2: P): P | null {
  const denominator = d1.x * d2.y - d1.y * d2.x;
  if (Math.abs(denominator) < 1e-9) return null;
  const t = ((a2.x - a1.x) * d2.y - (a2.y - a1.y) * d2.x) / denominator;
  return { x: a1.x + d1.x * t, y: a1.y + d1.y * t };
}

/**
 * Пересборка ломаной с равномерным шагом.
 *
 * Вершины сохраняются: угол в плече должен остаться углом, иначе смещение
 * поведёт себя не так, как на настоящей горловине.
 */
function resamplePolyline(points: P[], stepMm: number): P[] {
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
function segmentPoints(segment: Segment, stepMm: number): P[] {
  if (segment.kind === "line") return resamplePolyline([segment.a, segment.b], stepMm);
  if (segment.kind === "bezier") return resamplePolyline(bezierPoints(segment, 32), stepMm);
  throw new Error("Воротник строится по прямой или по кривой Безье.");
}

/** Зеркальное отражение сегмента относительно центра спинки. */
function mirrorSegment(segment: Segment): Segment {
  const mirror = (point: P): P => ({ x: -point.x, y: point.y });
  if (segment.kind === "line") {
    return { ...segment, a: mirror(segment.a), b: mirror(segment.b) };
  }
  if (segment.kind === "bezier") {
    return {
      ...segment,
      a: mirror(segment.a),
      c1: mirror(segment.c1),
      c2: mirror(segment.c2),
      b: mirror(segment.b),
    };
  }
  throw new Error("Воротник строится по прямой или по кривой Безье.");
}

/**
 * Смещение линии в сторону материала со скруглёнными стыками.
 *
 * Материал лежит справа от обхода горловины, поэтому смещение идёт вправо от
 * направления.
 *
 * Стык на выпуклом угле (горловина поворачивает влево) — дуга вокруг вершины
 * радиусом в ширину отложной части. Митер на таком угле давал бы «нос» длиной
 * в полторы ширины, а дуга проходит рядом с углом и ничего не заворачивает.
 *
 * Стык на вогнутом угле — пересечение смещённых прямых.
 */
function offsetToMaterialSide(path: P[], widths: number[]): P[] {
  const count = path.length;
  if (count < 2) return path.map((point) => ({ ...point }));

  const directions: P[] = [];
  for (let i = 0; i < count - 1; i += 1) {
    const dx = path[i + 1].x - path[i].x;
    const dy = path[i + 1].y - path[i].y;
    const length = Math.hypot(dx, dy) || 1;
    directions.push({ x: dx / length, y: dy / length });
  }
  // Нормаль в сторону материала — вправо от направления обхода.
  const normals = directions.map((direction) => ({
    x: direction.y,
    y: -direction.x,
  }));

  const result: P[] = [
    {
      x: path[0].x + normals[0].x * widths[0],
      y: path[0].y + normals[0].y * widths[0],
    },
  ];

  for (let i = 1; i < count - 1; i += 1) {
    const before = normals[i - 1];
    const after = normals[i];
    const turn = directions[i - 1].x * directions[i].y - directions[i - 1].y * directions[i].x;
    const width = widths[i];

    if (turn > 1e-9) {
      // Выпуклый стык: дуга вокруг вершины.
      const start = Math.atan2(before.y, before.x);
      let sweep = Math.atan2(after.y, after.x) - start;
      while (sweep > Math.PI) sweep -= Math.PI * 2;
      while (sweep <= -Math.PI) sweep += Math.PI * 2;
      // Почти прямой стык: хорда дуги короче допуска отождествления точек, и
      // две вершины дуги — это одна и та же точка. Без этого между ними
      // появлялось бы вырожденное ребро, на такой вершине линия припуска
      // схлопывается и пересекает сама себя. Поэтому на таком стыке берём
      // одну точку стыка, а не две.
      if (2 * width * Math.sin(Math.abs(sweep) / 2) < POINT_IDENTITY_TOLERANCE_MM) {
        const angle = start + sweep / 2;
        result.push({
          x: path[i].x + width * Math.cos(angle),
          y: path[i].y + width * Math.sin(angle),
        });
        continue;
      }
      const steps = Math.max(1, Math.ceil(Math.abs(sweep) / 0.2));
      for (let step = 0; step <= steps; step += 1) {
        const angle = start + (sweep * step) / steps;
        result.push({
          x: path[i].x + width * Math.cos(angle),
          y: path[i].y + width * Math.sin(angle),
        });
      }
      continue;
    }

    const foot = { x: path[i].x + after.x * width, y: path[i].y + after.y * width };
    if (turn < -1e-9) {
      // Вогнутый стык: пересечение смещённых прямых.
      const start = { x: path[i].x + before.x * width, y: path[i].y + before.y * width };
      const hit = intersectLines(start, directions[i - 1], foot, directions[i]);
      result.push(hit ?? foot);
      continue;
    }
    result.push(foot);
  }

  const last = count - 1;
  result.push({
    x: path[last].x + normals[count - 2].x * widths[last],
    y: path[last].y + normals[count - 2].y * widths[last],
  });
  return result;
}

/** Строит воротник. */
export function draftCollar(options: CollarOptions): DraftPiece {
  const t = COLLAR_TABLE;
  const fall = options.fallMm ?? t.fallMm;
  const stand = options.standMm ?? t.standMm;
  const width = fall + stand;

  const front = options.frontNeckline;
  const back = options.backNeckline;
  if (front.length === 0 || back.length === 0) {
    throw new Error("По горловине нельзя построить воротник: не хватает точек.");
  }

  // Контур горловины воротника: вырез переда → бок шеи → центр спинки →
  // зеркало. Это та же горловина, что и на полочке и спинке, только обойдённая
  // целиком и с зеркальной половиной.
  //
  // Зеркальная половина идёт в обратную сторону: иначе обход рвётся на
  // центре спинки.
  const innerSegments: Segment[] = [
    ...front,
    ...back,
    ...reverseSegments(back.map(mirrorSegment)),
    ...reverseSegments(front.map(mirrorSegment)),
  ];

  // Та же горловина, но точками: по ним считается отложенная часть.
  const path: P[] = [];
  for (const segment of innerSegments) {
    for (const point of segmentPoints(segment, t.necklineStepMm)) {
      const last = path[path.length - 1];
      if (last && distance(last, point) < 0.01) continue;
      path.push(point);
    }
  }
  if (path.length < 3) {
    throw new Error("По горловине нельзя построить воротник: не хватает точек.");
  }

  // Длина по горловине: по ней задаётся сход отложной части к кончику.
  const lengths: number[] = [0];
  for (let i = 1; i < path.length; i += 1) {
    lengths.push(lengths[i - 1] + distance(path[i - 1], path[i]));
  }
  const totalLength = lengths[path.length - 1] || 1;

  // Ширина отложной части: у центра спинки полная, к кончику сходит.
  const taperLength = Math.max(1, t.taperShare * (totalLength / 2));
  const widths = lengths.map((length) => {
    const edge = Math.min(length, totalLength - length);
    const taper = smoothStep(edge / taperLength);
    return width * (t.tipWidthShare + (1 - t.tipWidthShare) * taper);
  });

  const outer = offsetToMaterialSide(path, widths);

  // Кончик воротника: отложенная часть уходит вперёд, за конец горловины, и
  // там же срезается обратно к горловине. Так у воротника появляется
  // настоящий кончик, а не тупой срез.
  const tipShift = t.tipShiftMm;
  const firstDirection = directionBetween(path[0], path[1]);
  const lastDirection = directionBetween(path[path.length - 2], path[path.length - 1]);
  outer[0] = {
    x: outer[0].x - firstDirection.x * tipShift,
    y: outer[0].y - firstDirection.y * tipShift,
  };
  outer[outer.length - 1] = {
    x: outer[outer.length - 1].x + lastDirection.x * tipShift,
    y: outer[outer.length - 1].y + lastDirection.y * tipShift,
  };

  const outline: Segment[] = [];
  // Внутренний край — горловина: по ней воротник и пришивается.
  for (const segment of innerSegments) {
    outline.push({ ...segment, name: "collar-neck" });
  }
  // Срез кончика.
  outline.push(line(path[path.length - 1], outer[outer.length - 1], "collar-notch"));
  // Отложная часть — обратно.
  for (let i = outer.length - 1; i > 0; i -= 1) {
    outline.push(line(outer[i], outer[i - 1], "collar-fall"));
  }
  outline.push(line(outer[0], path[0], "collar-notch"));

  // Долевая воротника идёт по сгибу центра спинки: она перпендикулярна
  // горловине в центре спинки, где горловина горизонтальна.
  const centerIndex = midpointIndex(lengths, totalLength / 2);
  const grainFrom = path[centerIndex];
  const grainDirection = directionBetween(path[centerIndex - 1], path[centerIndex + 1]);
  // Материал справа от обхода горловины, значит отложенная часть — тоже
  // справа: нормаль вправо от направления.
  const grainTo = {
    x: grainFrom.x + grainDirection.y * widths[centerIndex],
    y: grainFrom.y - grainDirection.x * widths[centerIndex],
  };

  return {
    id: "collar",
    name: "Воротник",
    outline,
    darts: [],
    notches: [],
    grain: { from: grainFrom, to: grainTo },
    grainReference: { edge: "collar-neck", perpendicular: true },
    seamEdges: [],
  };
}

/** Единичный вектор от `from` к `to`. */
function directionBetween(from: P, to: P): P {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  return { x: dx / length, y: dy / length };
}

/** Индекс точки, ближайшей к заданной длине по линии. */
function midpointIndex(lengths: number[], target: number): number {
  let best = 0;
  let bestDelta = Number.POSITIVE_INFINITY;
  for (let i = 0; i < lengths.length; i += 1) {
    const delta = Math.abs(lengths[i] - target);
    if (delta < bestDelta) {
      bestDelta = delta;
      best = i;
    }
  }
  return best;
}
