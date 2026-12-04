/**
 * Гейт 18, вторая половина: «припуск шире возможностей детали».
 *
 * ## Что случилось
 *
 * Гейт 18 («припуск не накладывается сам на себя») ловил этот дефект тем, что
 * линия припуска сходила сама с собой. После решения 67 припуск строится
 * объединением полос с деталью, и наложение сводится: линия припуска
 * становится простой, и гейт молчит. А дефект остался: если припуск шире
 * узкого выреза детали, вырез исчезает из линии припуска, и кроить по такому
 * чертежу нечем — прорезь вырезать нечем.
 *
 * ## Как ловим
 *
 * У вогнутой вершины детали смещённые прямые пересекаются в митере. Пока
 * припуск помещается в деталь, митер лежит **на границе припуска**: это вершина
 * провала в линии припуска, и по ней видно, что вырез остался вырезом.
 * Когда припуск шире возможностей детали, объединение поглощает митер, и
 * вершина оказывается **внутри** припуска — вырез закрыт, а деталь в припуске
 * больше не различить.
 *
 * Проверка простая: митер должен лежать на границе припуска. Ушёл внутрь —
 * значит, припуск велик.
 *
 * ## Оговорки: что проверяем, а что нет
 *
 * - **Только прямые смежные рёбра.** Митер — это пересечение смещённых прямых;
 *   для кривых его нет, и такая вершина проверяется иначе (гейт 19).
 * - **Только митер, прошедший по пределу.** На остром вогнутом угле митер не
 *   годится: стык скругляется, длинный митер уходит за пределы рёбер, и
 *   проверка дала бы ложное срабатывание. Поэтому проверяются только вершины,
 *   где митер не длиннее предела и опирается на свои рёбра.
 * - **Только настоящие углы.** Почти прямая вершина — это сгиб ломаной, а не
 *   признак детали: такой митер ничего не говорит о ширине припуска.
 *
 * ## Почему это гейт 18, а не новый гейт
 *
 * Правило то же самое — «припуск не должен быть шире, чем позволяет деталь»,
 * — просто после объединения оно измеряется иначе. Номер гейта не меняется:
 * новые правила качества — решение владельца, а не следствие разбора.
 */

import type { PatternPiece, Point, QcIssue, Segment } from "@shveyka/core/pattern/contracts";
import {
  closestPointOnPath,
  PARALLEL_EPSILON,
  pathSignedArea,
  pointInPath,
  toDegrees,
} from "../geometry/path";
import { baseEdgeName } from "../geometry/split";
import { DEFAULT_MITER_LIMIT } from "../geometry/offset";
import { buildPieceAllowance, hasAllowance } from "../export/svg";
import { ALLOWANCE_MITER_TOLERANCE_MM, MIN_CONCAVE_TURN_DEG } from "../norms";

/**
 * Допуск «митер лежит на границе припуска», миллиметры.
 *
 * Припуск строится на целочисленной сетке (шаг 0,0001 мм), и митер считается
 * по настоящим координатам детали. Расхождение в сотые доли миллиметра — это
 * шум округления, а не признак дефекта.
 *
 * Значение — в реестре (`registry/budgets.json → allowanceMiter`): в `qc/**`
 * запрещены числовые литералы норм (конституция V5.1, инвариант 27).
 */
export { ALLOWANCE_MITER_TOLERANCE_MM };

/**
 * Минимальный поворот вогнутой вершины, градусы.
 *
 * Сгиб ломаной (кусок построенной цепочки) даёт поворот в доли градуса. Такой
 * митер — шум построения, а не признак детали: по нему нельзя судить о
 * ширине припуска. Настоящий угол детали поворачивает хотя бы на десяток
 * градусов.
 *
 * Значение — в реестре (`registry/budgets.json → allowanceMiter`).
 */
export { MIN_CONCAVE_TURN_DEG };

/** Вогнутая вершина контура: вершина и её смежные рёбра. */
type ConcaveVertex = {
  /** Сама вершина: конец предыдущего ребра и начало следующего. */
  point: Point;
  /** Ребро, приходящее в вершину. */
  before: Extract<Segment, { kind: "line" }>;
  /** Ребро, уходящее из вершины. */
  after: Extract<Segment, { kind: "line" }>;
  /** Поворот в вершине, градусы: 0 — рёбра идут по одной прямой. */
  turnDeg: number;
};

/**
 * Проверка: припуск не шире, чем позволяет сама деталь.
 *
 * Проверяется ровно тот припуск, который пойдёт в чертёж: припуск строится тем
 * же кодом, что и в PDF, — иначе проверка говорила бы не о том, что напечатано.
 */
export function checkAllowanceTooWide(pieces: PatternPiece[]): QcIssue[] {
  const issues: QcIssue[] = [];

  for (const piece of pieces) {
    if (!hasAllowance(piece)) continue;
    let allowance: Segment[];
    try {
      allowance = buildPieceAllowance(piece);
    } catch {
      // Припуск не построился вовсе — это замечание другого правила
      // (гейт 18, «вырожденный контур»). Здесь повторять его не нужно.
      continue;
    }

    const distanceFor = allowanceDistanceFor(piece);
    // Сторона, где ткани нет, — от направления обхода контура детали.
    const interiorOnLeft = pathSignedArea(piece.outline) > 0;
    for (const vertex of concaveVertices(piece.outline, interiorOnLeft)) {
      const verdict = judgeVertex(vertex, distanceFor, allowance, interiorOnLeft);
      if (!verdict) continue;
      issues.push({
        level: "error",
        code: "ALLOWANCE_TOO_WIDE",
        human:
          `У детали «${piece.name}» припуск на швы шире, чем позволяет сама деталь: ` +
          `вогнутая вершина (${verdict.vertex.x.toFixed(1)}, ${verdict.vertex.y.toFixed(1)}) мм ` +
          `оказалась внутри припуска, и вырез из линии припуска исчез. ` +
          `По такому чертежу кроить нельзя: вырезать прорезь нечем. ` +
          `Уменьшите припуск или сделайте вырез шире.`,
        pieces: [piece.id],
      });
    }
  }

  return issues;
}

/**
 * Припуск по ребру: у каждого ребра своё расстояние.
 *
 * Так же, как при построении припуска для чертежа (`export/svg.ts`): свои
 * припуски у рёбер — у юбки-солнца по талии 10 мм, по низу 30 мм, — и общий
 * припуск достаётся тем рёбрам, у которых своего нет.
 */
function allowanceDistanceFor(piece: PatternPiece): (name?: string) => number {
  const general = piece.seamAllowance.mm;
  const perEdge = piece.seamAllowance.perEdge ?? {};
  return (name) => {
    if (!name) return general;
    if (perEdge[name] !== undefined) return perEdge[name];
    // Разрезанное ребро: «waist#2» — это то же ребро, что «waist».
    const base = baseEdgeName(name);
    return perEdge[base] ?? general;
  };
}

/**
 * Вогнутые вершины контура: те, где ткань заходит внутрь угла.
 *
 * Вогнутая вершина — та, где внутренний угол детали больше развёрнутого.
 * Такие вершины и есть места, где припуск может не поместиться.
 */
function concaveVertices(outline: Segment[], interiorOnLeft: boolean): ConcaveVertex[] {
  const result: ConcaveVertex[] = [];
  for (let i = 0; i < outline.length; i += 1) {
    const before = outline[(i + outline.length - 1) % outline.length];
    const after = outline[i];
    if (before.kind !== "line" || after.kind !== "line") continue;
    const first = directionOf(before);
    const second = directionOf(after);
    const cross = first.x * second.y - first.y * second.x;
    // Внутренность слева: поворот направо — это вогнутая вершина. Контур,
    // обведённый по часовой стрелке, — наоборот.
    const concave = interiorOnLeft ? cross < 0 : cross > 0;
    if (!concave) continue;
    const dot = first.x * second.x + first.y * second.y;
    const turnDeg = toDegrees(Math.atan2(Math.abs(cross), dot));
    result.push({
      point: before.b,
      before,
      after,
      turnDeg,
    });
  }
  return result;
}

/** Единичный вектор направления ребра. */
function directionOf(segment: Extract<Segment, { kind: "line" }>): Point {
  const dx = segment.b.x - segment.a.x;
  const dy = segment.b.y - segment.a.y;
  const length = Math.hypot(dx, dy) || 1;
  return { x: dx / length, y: dy / length };
}

/**
 * Наружная нормаль ребра: единичный вектор в сторону, где ткани нет.
 *
 * Направление обхода контура задаёт сторону: при обходе с внутренностью слева
 * наружу — вправо от направления, и наоборот.
 */
function outwardNormal(
  segment: Extract<Segment, { kind: "line" }>,
  interiorOnLeft: boolean
): Point {
  const direction = directionOf(segment);
  return interiorOnLeft ? { x: direction.y, y: -direction.x } : { x: -direction.y, y: direction.x };
}

/** Пересечение двух прямых. */
function intersectLines(a1: Point, b1: Point, a2: Point, b2: Point): Point | null {
  const d1x = b1.x - a1.x;
  const d1y = b1.y - a1.y;
  const d2x = b2.x - a2.x;
  const d2y = b2.y - a2.y;
  const cross = d1x * d2y - d1y * d2x;
  if (Math.abs(cross) < PARALLEL_EPSILON) return null;
  const t = ((a2.x - a1.x) * d2y - (a2.y - a1.y) * d2x) / cross;
  return { x: a1.x + d1x * t, y: a1.y + d1y * t };
}

/** Основание перпендикуляра из точки на прямую: лежит ли оно на отрезке. */
function footOnSegment(point: Point, a: Point, b: Point): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return false;
  const t = ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared;
  return t >= 0 && t <= 1;
}

/**
 * Вердикт по вогнутой вершине.
 *
 * `null` — вершина не показала, что припуск велик: митер лежит на границе
 * припуска, либо вершина не проверяется (острый угол, сгиб ломаной, кривые
 * смежные рёбра).
 */
function judgeVertex(
  vertex: ConcaveVertex,
  distanceFor: (name?: string) => number,
  allowance: Segment[],
  interiorOnLeft: boolean
): { vertex: Point } | null {
  // Сгиб ломаной — не признак детали.
  if (vertex.turnDeg < MIN_CONCAVE_TURN_DEG) return null;

  const beforeDistance = distanceFor(vertex.before.name);
  const afterDistance = distanceFor(vertex.after.name);
  // Припуска нет — судить не о чем: «шире детали» не значит, когда припуска
  // не было вовсе (у юбки-солнца по сгибу припуска нет).
  const width = Math.max(beforeDistance, afterDistance);
  if (width <= 0) return null;
  const beforeNormal = outwardNormal(vertex.before, interiorOnLeft);
  const afterNormal = outwardNormal(vertex.after, interiorOnLeft);

  const miter = intersectLines(
    {
      x: vertex.before.a.x + beforeNormal.x * beforeDistance,
      y: vertex.before.a.y + beforeNormal.y * beforeDistance,
    },
    {
      x: vertex.before.b.x + beforeNormal.x * beforeDistance,
      y: vertex.before.b.y + beforeNormal.y * beforeDistance,
    },
    {
      x: vertex.after.a.x + afterNormal.x * afterDistance,
      y: vertex.after.a.y + afterNormal.y * afterDistance,
    },
    {
      x: vertex.after.b.x + afterNormal.x * afterDistance,
      y: vertex.after.b.y + afterNormal.y * afterDistance,
    }
  );
  // Смещённые прямые параллельны — митера нет.
  if (!miter) return null;

  const miterLength = Math.hypot(miter.x - vertex.point.x, miter.y - vertex.point.y);
  // Митер не прошёл по пределу: на остром вогнутом угле стык скругляется,
  // и длинный митер ничего не значит.
  if (miterLength > DEFAULT_MITER_LIMIT * width) return null;
  // Митер должен опираться на свои рёбра: если основание перпендикуляра ушло
  // за конец ребра, митер — это не стык, а продолжение мимо детали.
  if (
    !footOnSegment(miter, vertex.before.a, vertex.before.b) ||
    !footOnSegment(miter, vertex.after.a, vertex.after.b)
  ) {
    return null;
  }

  const distance = closestPointOnPath(allowance, miter).distance;
  // Митер лежит на границе припуска — всё в порядке.
  if (distance <= ALLOWANCE_MITER_TOLERANCE_MM) return null;
  // Митер снаружи припуска: полосы не накрыли друг друга, вырез остался.
  if (!pointInPath(allowance, miter)) return null;
  // Уход митера внутрь меньше ширины припуска — это шум построения, а не
  // закрытый вырез.
  if (distance <= width) return null;

  return { vertex: vertex.point };
}
