import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import { arcSweep, segmentStart, type Point, type Segment } from "../geometry/path";
import { offsetPath, offsetPathPerEdge } from "../geometry/offset";
import { baseEdgeName } from "../geometry/split";

/**
 * Отрисовка выкройки в SVG.
 *
 * Координаты — миллиметры, ось Y вверх (как в ядре). Слой, который отвечает за
 * «переворот» экрана, добавляется при сборке документа: так один и тот же код
 * годен и для файла, и для канваса в браузере.
 */

/** Точка в формате SVG. */
function fmt(value: number): string {
  return (Math.round(value * 100) / 100).toString();
}

/**
 * Контур в виде строки `d` для SVG.
 *
 * Дуги рисуются командой `A`: у нас они хранятся как центр, радиус и углы,
 * поэтому угол пересчитывается в конечные точки.
 */
export function segmentsToPathD(segments: Segment[]): string {
  if (segments.length === 0) return "";
  const parts: string[] = [];
  const first = segments[0];
  const start = segmentStart(first);
  parts.push(`M ${fmt(start.x)} ${fmt(start.y)}`);
  for (const segment of segments) {
    switch (segment.kind) {
      case "line":
        parts.push(`L ${fmt(segment.b.x)} ${fmt(segment.b.y)}`);
        break;
      case "bezier":
        parts.push(
          `C ${fmt(segment.c1.x)} ${fmt(segment.c1.y)} ${fmt(segment.c2.x)} ${fmt(segment.c2.y)} ${fmt(segment.b.x)} ${fmt(segment.b.y)}`
        );
        break;
      case "arc": {
        const sweep = arcSweep(segment);
        const end = {
          x: segment.center.x + segment.r * Math.cos(segment.from + sweep),
          y: segment.center.y + segment.r * Math.sin(segment.from + sweep),
        };
        const largeArc = Math.abs(sweep) > Math.PI ? 1 : 0;
        // В SVG ось Y смотрит вниз, поэтому знак направления обратный.
        const sweepFlag = sweep >= 0 ? 1 : 0;
        parts.push(
          `A ${fmt(segment.r)} ${fmt(segment.r)} 0 ${largeArc} ${sweepFlag} ${fmt(end.x)} ${fmt(end.y)}`
        );
        break;
      }
    }
  }
  parts.push("Z");
  return parts.join(" ");
}

/**
 * Один сегмент в виде строки `d` для SVG.
 *
 * В отличие от `segmentsToPathD` контур не замыкается: так можно нарисовать
 * одно ребро отдельно — например, чтобы подсветить шов, который сшивается с
 * другим швом другой детали.
 */
export function segmentToPathD(segment: Segment): string {
  switch (segment.kind) {
    case "line":
      return `M ${fmt(segment.a.x)} ${fmt(segment.a.y)} L ${fmt(segment.b.x)} ${fmt(segment.b.y)}`;
    case "bezier":
      return (
        `M ${fmt(segment.a.x)} ${fmt(segment.a.y)} ` +
        `C ${fmt(segment.c1.x)} ${fmt(segment.c1.y)} ${fmt(segment.c2.x)} ${fmt(segment.c2.y)} ` +
        `${fmt(segment.b.x)} ${fmt(segment.b.y)}`
      );
    case "arc": {
      const sweep = arcSweep(segment);
      const end = {
        x: segment.center.x + segment.r * Math.cos(segment.from + sweep),
        y: segment.center.y + segment.r * Math.sin(segment.from + sweep),
      };
      const largeArc = Math.abs(sweep) > Math.PI ? 1 : 0;
      const sweepFlag = sweep >= 0 ? 1 : 0;
      return (
        `M ${fmt(segment.center.x + segment.r * Math.cos(segment.from))} ` +
        `${fmt(segment.center.y + segment.r * Math.sin(segment.from))} ` +
        `A ${fmt(segment.r)} ${fmt(segment.r)} 0 ${largeArc} ${sweepFlag} ` +
        `${fmt(end.x)} ${fmt(end.y)}`
      );
    }
  }
}

/** Пути одной детали: контур, припуск, надсечки, долевая, сгиб. */
export type PieceSvgPaths = {
  /** Линия сшивания. */
  outline: string;
  /** Припуск на швы (смещение контура наружу). */
  allowance: string | null;
  /** Надсечки: короткие насечки поперёк ребра. */
  notches: string;
  /** Долевая: стрелка. */
  grain: string;
  /** Линия сгиба. */
  fold: string;
  /** Вытачки: ноги и вершина. */
  darts: string;
};

/**
 * Припуск детали.
 *
 * Считается смещением контура: полоса «нарисованная от руки» на скруглённых
 * углах всегда получается меньше заявленного.
 *
 * Если у рёбер есть свои припуски (`perEdge`), они применяются к своим рёбрам,
 * а общий припуск достаётся тем рёбрам, у которых своего нет. У юбки-солнца
 * так: по талии 10 мм, по низу 30 мм, по сгибу припуска нет.
 */
export function pieceAllowance(piece: PatternPiece): Segment[] | null {
  if (!hasAllowance(piece)) return null;
  try {
    return buildPieceAllowance(piece);
  } catch {
    // Если контур вырожденный, припуск не строим: лучше деталь без припуска,
    // чем неверная геометрия.
    return null;
  }
}

/**
 * Припуск детали с честной ошибкой.
 *
 * Контролёру нужно знать, ПОЧЕМУ припуск не построился: деталь без припуска
 * выглядит как готовая, а на самом деле кроить её нечем.
 */
export function buildPieceAllowance(piece: PatternPiece): Segment[] {
  const general = piece.seamAllowance.mm;
  const perEdge = piece.seamAllowance.perEdge ?? {};
  if (!hasAllowance(piece)) {
    throw new Error("У детали не задан припуск на швы.");
  }
  if (Object.keys(perEdge).length === 0) {
    return offsetPath(piece.outline, general);
  }
  return offsetPathPerEdge(piece.outline, (name) => {
    if (!name) return general;
    if (perEdge[name] !== undefined) return perEdge[name];
    // Разрезанное ребро: «waist#2» — это то же ребро, что «waist».
    const base = baseEdgeName(name);
    return perEdge[base] ?? general;
  });
}

/** Задан ли у детали припуск хоть по какому-то ребру. */
export function hasAllowance(piece: PatternPiece): boolean {
  if (piece.seamAllowance.mm) return true;
  const perEdge = piece.seamAllowance.perEdge ?? {};
  return Object.values(perEdge).some((value) => value > 0);
}

/** Надсечка на ребре: короткая черта поперёк ребра. */
export function notchSegments(piece: PatternPiece, notchLengthMm = 8): Segment[] {
  const result: Segment[] = [];
  for (const notch of piece.notches) {
    const segment = piece.outline.find((item) => item.name === notch.edge);
    if (!segment) continue;
    const point = pointOnSegment(segment, notch.t);
    const tangent = tangentOnSegment(segment, notch.t);
    const normal = { x: -tangent.y, y: tangent.x };
    result.push({
      kind: "line",
      a: {
        x: point.x - normal.x * (notchLengthMm / 2),
        y: point.y - normal.y * (notchLengthMm / 2),
      },
      b: {
        x: point.x + normal.x * (notchLengthMm / 2),
        y: point.y + normal.y * (notchLengthMm / 2),
      },
    });
  }
  return result;
}

/** Точка на сегменте. */
function pointOnSegment(segment: Segment, t: number): Point {
  switch (segment.kind) {
    case "line":
      return {
        x: segment.a.x + (segment.b.x - segment.a.x) * t,
        y: segment.a.y + (segment.b.y - segment.a.y) * t,
      };
    case "arc": {
      const sweep = arcSweep(segment);
      const angle = segment.from + sweep * t;
      return {
        x: segment.center.x + segment.r * Math.cos(angle),
        y: segment.center.y + segment.r * Math.sin(angle),
      };
    }
    case "bezier": {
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
  }
}

/** Касательная к сегменту. */
function tangentOnSegment(segment: Segment, t: number): Point {
  if (segment.kind === "line") {
    const dx = segment.b.x - segment.a.x;
    const dy = segment.b.y - segment.a.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: dx / len, y: dy / len };
  }
  if (segment.kind === "arc") {
    const sweep = arcSweep(segment);
    const angle = segment.from + sweep * t;
    const sign = sweep >= 0 ? 1 : -1;
    return { x: -sign * Math.sin(angle), y: sign * Math.cos(angle) };
  }
  const u = 1 - t;
  const dx =
    3 * u * u * (segment.c1.x - segment.a.x) +
    6 * u * t * (segment.c2.x - segment.c1.x) +
    3 * t * t * (segment.b.x - segment.c2.x);
  const dy =
    3 * u * u * (segment.c1.y - segment.a.y) +
    6 * u * t * (segment.c2.y - segment.c1.y) +
    3 * t * t * (segment.b.y - segment.c2.y);
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

/** Долевая: стрелка от точки к точке. */
export function grainArrow(piece: PatternPiece, headMm = 14): string {
  const { from, to } = piece.grain;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const head = Math.min(headMm, len / 2);
  const base = { x: to.x - ux * head, y: to.y - uy * head };
  const perp = { x: -uy, y: ux };
  const half = head * 0.45;
  return [
    `M ${fmt(from.x)} ${fmt(from.y)}`,
    `L ${fmt(to.x)} ${fmt(to.y)}`,
    `M ${fmt(base.x + perp.x * half)} ${fmt(base.y + perp.y * half)}`,
    `L ${fmt(to.x)} ${fmt(to.y)}`,
    `L ${fmt(base.x - perp.x * half)} ${fmt(base.y - perp.y * half)}`,
  ].join(" ");
}

/** Линия сгиба. */
export function foldLine(piece: PatternPiece): string {
  if (!piece.foldLine) return "";
  const { from, to } = piece.foldLine;
  return `M ${fmt(from.x)} ${fmt(from.y)} L ${fmt(to.x)} ${fmt(to.y)}`;
}

/**
 * Вытачки: ноги и кружок на вершине.
 *
 * Без этого вытачка есть только в данных, а на печати её нет: швея не видит,
 * где резать и где вершина. Ноги рисуются тонкой линией, вершина — кружком,
 * как на всех книжных выкройках.
 */
export function dartPath(piece: PatternPiece, apexRadiusMm = 2.5): string {
  const parts: string[] = [];
  for (const dart of piece.darts) {
    for (const leg of dart.legs) {
      parts.push(`M ${fmt(dart.apex.x)} ${fmt(dart.apex.y)} L ${fmt(leg.x)} ${fmt(leg.y)}`);
    }
    // Кружок на вершине: две полуокружности.
    const { x, y } = dart.apex;
    const r = apexRadiusMm;
    parts.push(
      `M ${fmt(x - r)} ${fmt(y)} A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(x + r)} ${fmt(y)} ` +
        `A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(x - r)} ${fmt(y)}`
    );
  }
  return parts.join(" ");
}

/** Все пути детали одним объектом. */
export function pieceSvgPaths(piece: PatternPiece): PieceSvgPaths {
  const allowance = pieceAllowance(piece);
  return {
    outline: segmentsToPathD(piece.outline),
    allowance: allowance ? segmentsToPathD(allowance) : null,
    notches: notchSegments(piece).map(segmentToPathD).join(" "),
    grain: grainArrow(piece),
    fold: foldLine(piece),
    darts: dartPath(piece),
  };
}

/**
 * Подпись детали: имя, сколько вырезать и из какой ткани.
 *
 * Материал в подписи обязателен: лекала одного изделия идут из разных тканей,
 * и без пометки человек кроет подкладку из основной ткани.
 */
export function pieceLabel(piece: PatternPiece): string {
  const cut = piece.onFold ? `${piece.cutCount} по сгибу` : `${piece.cutCount}`;
  const material = piece.materialLabel ? `, ${piece.materialLabel}` : "";
  return `Деталь ${piece.pieceNumber} — ${piece.name} (резать ${cut}${material})`;
}
