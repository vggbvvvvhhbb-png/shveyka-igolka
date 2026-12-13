/**
 * Гейт 18: «припуск вменяем».
 *
 * ## Что проверяем
 *
 * Припуск — это полоса ткани вокруг детали. Чтобы по чертежу можно было
 * шить, полоса должна быть такой, какой её объявили: нужной ширины, без
 * наложений и без потери конструктивных элементов детали. Раньше гейт
 * смотрел только на митер вогнутой вершины — это побочный эффект алгоритма
 * построения, а не свойство припуска: на наших изделиях он не срабатывал
 * ни разу (DR = 0).
 *
 * Теперь свойств три, и все три — физические:
 *
 * 1. **Митер вогнутой вершины** (`ALLOWANCE_TOO_WIDE`). Если припуск шире
 *    возможностей детали, полосы с двух сторон смыкаются, вырез из линии
 *    припуска исчезает, и прорезь вырезать нечем.
 *
 * 2. **Площадь полосы припуска** (`ALLOWANCE_AREA`). Полоса на чертеже должна
 *    занимать ту же площадь, что и полоса заявленной ширины. Расхождение
 *    означает, что полоса где-то смыкается сама с собой и припуск теряется:
 *    на бумаге припуск один, а ткани в обрезке меньше.
 *
 * 3. **Сохранение фич** (`ALLOWANCE_FEATURE_LOST`). Припуск не должен съедать
 *    конструктивные элементы детали: вытачку (её пустота должна остаться
 *    пустотой), надсечку и внутреннюю линию (они должны остаться на
 *    напечатанной детали). Вырезы детали ловит первая проверка.
 *
 * ## На чём всё построено
 *
 * Проверяется ровно тот припуск, который пойдёт в чертёж: припуск строится
 * тем же кодом, что и в PDF, — иначе проверка говорила бы не о том, что
 * напечатано. Съеденное припуском измеряется напрямую: тот же отложенный путь
 * заливается двумя правилами — по ненулевому (объединение, то, что напечатано)
 * и по чётному (ткань, покрытая один раз). Разница между ними и есть та ткань,
 * которую объединение съело.
 *
 * ## Оговорки: что проверяем, а что нет
 *
 * - **Только прямые смежные рёбра** (митер). Для кривых митера нет, и такая
 *   вершина проверяется иначе (площадью полосы).
 * - **Только митер, прошедший по пределу.** На остром вогнутом угле митер не
 *   годится: стык скругляется, длинный митер уходит за пределы рёбер, и
 *   проверка дала бы ложное срабатывание.
 * - **Только настоящие углы.** Почти прямая вершина — это сгиб ломаной, а не
 *   признак детали.
 * - **Площадь полосы** считается по объединению: если припуск построить не
 *   удалось, об этом говорит другая проверка (гейт 18, «вырожденный
 *   контур»), и повторять её не нужно.
 */

import type { PatternPiece, Point, QcIssue, Segment } from "@shveyka/core/pattern/contracts";
import {
  closestPointOnPath,
  PARALLEL_EPSILON,
  pathArea,
  pathSignedArea,
  pointInPath,
  segmentEnd,
  segmentStart,
  toDegrees,
} from "../geometry/path";
import { baseEdgeName } from "../geometry/split";
import { DEFAULT_MITER_LIMIT, offsetPathPerEdge } from "../geometry/offset";
import { coveredAreaMm } from "../geometry/boolean";
import { toGridSegment } from "../geometry/grid";
import { buildPieceAllowance, hasAllowance, notchSegments } from "../export/svg";
import {
  ALLOWANCE_AREA_TOLERANCE_FRACTION,
  ALLOWANCE_AREA_TOLERANCE_MM2,
  ALLOWANCE_APEX_EPSILON_MM,
  ALLOWANCE_FEATURE_PROBE_FRACTIONS,
  ALLOWANCE_MITER_TOLERANCE_MM,
  MIN_CONCAVE_TURN_DEG,
} from "../norms";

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
 * Проверка: припуск вменяем.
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

    issues.push(...checkMiterOfConcaveVertices(piece, allowance));
    issues.push(...checkAllowanceStripArea(piece, allowance));
    issues.push(...checkAllowanceKeepsFeatures(piece, allowance));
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

/* ── Свойство 1: митер вогнутой вершины ───────────────────────────────────── */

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

/** Первое свойство: митер вогнутой вершины должен лежать на границе припуска. */
function checkMiterOfConcaveVertices(piece: PatternPiece, allowance: Segment[]): QcIssue[] {
  const issues: QcIssue[] = [];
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
  return issues;
}

/* ── Свойство 2: площадь полосы припуска ──────────────────────────────────── */

/**
 * Площади полосы припуска: что напечатано, что заявлено и что съедено.
 *
 * Считается по тому же припуску, что пойдёт в чертёж: напечатанная полоса —
 * это `allowance`, заявленная — отложенный путь без объединения, а «съеденное»
 * — разница между ними.
 *
 * `null` — полосу заявленной ширины построить не удалось: мерить нечем.
 */
export type AllowanceArea = {
  /** Площадь напечатанной полосы (припуск минус деталь), мм². */
  drawn: number;
  /** Площадь полосы заявленной ширины, мм². */
  declared: number;
  /** Съеденная объединением площадь, мм². */
  eaten: number;
  /** Допуск на съеденное, мм². */
  tolerance: number;
};

/**
 * Считает площади полосы припуска.
 *
 * Общая мера для проверки гейта и для замера: классификатор мутации должен
 * мерить тем же кодом, что и проверка, иначе «изделие годное» будет сказано
 * по чужой мерке.
 */
export function measureAllowanceArea(
  piece: PatternPiece,
  allowance: Segment[]
): AllowanceArea | null {
  const distanceFor = allowanceDistanceFor(piece);

  let declaredPath: Segment[];
  try {
    declaredPath = offsetPathPerEdge(piece.outline, distanceFor, { union: false });
  } catch {
    return null;
  }
  if (declaredPath.length === 0) return null;

  const pieceArea = pathArea(piece.outline);
  const drawn = pathArea(allowance) - pieceArea;

  const grid = declaredPath.map(toGridSegment);
  const singleCovered = coveredAreaMm(grid, true) - pieceArea;
  const eaten = drawn - singleCovered;
  const tolerance = Math.max(
    ALLOWANCE_AREA_TOLERANCE_MM2,
    ALLOWANCE_AREA_TOLERANCE_FRACTION * Math.abs(drawn)
  );
  return { drawn, declared: singleCovered, eaten, tolerance };
}

/**
 * Второе свойство: площадь полосы припуска.
 *
 * Полоса на чертеже — это то, что вокруг детали. Она должна занимать ту же
 * площадь, что и полоса заявленной ширины: столько ткани и пойдёт в обрезок.
 * Расхождение означает, что полоса где-то смыкается сама с собой и припуск
 * теряется: на бумаге припуск один, а ткани в обрезке меньше.
 *
 * Съеденное считается двумя правилами заливки одного и того же отложенного
 * пути: по ненулевому — объединение (то, что напечатано), по чётному — только
 * ткань, покрытая один раз. Разница между ними и есть та ткань, которую
 * объединение съело.
 *
 * Раньше ожидаемая площадь считалась как алгебраическая площадь отложенного
 * пути. Путь самопересекается (в этом и смысл объединения), и алгебраическая
 * площадь такого пути ничего не значит: на одной детали она уходила в минус,
 * на другой считала срез угла за «съеденную ткань». Сравнивать пришлось
 * несуществующие величины, и гейт ругался на верные выкройки.
 */
function checkAllowanceStripArea(piece: PatternPiece, allowance: Segment[]): QcIssue[] {
  const issues: QcIssue[] = [];

  const area = measureAllowanceArea(piece, allowance);
  if (!area) return issues;

  const drawn = area.drawn;

  // Припуск добавляет ткань, а не отнимает её. Если полоса ушла внутрь детали,
  // напечатанная деталь окажется больше, чем вырезанная, — это уже другой
  // крой, и молчать о нём нельзя.
  if (drawn <= 0) {
    issues.push({
      level: "error",
      code: "ALLOWANCE_AREA",
      human:
        `У детали «${piece.name}» припуск на швы ушёл внутрь детали: ` +
        `напечатанная полоса не добавляет ткани, а отрезает её от детали ` +
        `(${Math.abs(drawn).toFixed(0)} мм²). По такому чертежу изделие сойдётся ` +
        `меньше, чем намечено. Проверьте припуск.`,
      pieces: [piece.id],
    });
    return issues;
  }

  // Съеденное объединением: ткань, покрытая отложенным путём дважды.
  // Объединение (то, что напечатано) считается по правилу «ненулевое», а
  // полоса, покрытая один раз, — по правилу «чётности». Разница между ними и
  const eaten = area.eaten;
  const tolerance = area.tolerance;
  if (eaten <= tolerance) return issues;

  const width = Math.max(piece.seamAllowance.mm, 0);
  issues.push({
    level: "error",
    code: "ALLOWANCE_AREA",
    human:
      `У детали «${piece.name}» объединение полос припуска съело ${eaten.toFixed(0)} мм² ткани: ` +
      `полосы смыкаются сами с собой, и в обрезке ткани будет меньше, чем на чертеже ` +
      `(напечатанная полоса ${drawn.toFixed(0)} мм², допуск ${tolerance.toFixed(0)} мм²). ` +
      `Уменьшите припуск (сейчас ${width} мм) или сделайте деталь шире.`,
    pieces: [piece.id],
  });
  return issues;
}

/* ── Свойство 3: сохранение конструктивных элементов ─────────────────────── */

/**
 * Третье свойство: припуск не съедает конструктивные элементы детали.
 *
 * - **Вытачка.** Её пустота (угол между ногами) должна остаться пустотой: если
 *   полоса припуска закрыла вытачку, сложить её по чертежу нечем.
 * - **Надсечка.** Её насечка должна помещаться в полосу припуска: иначе
 *   насечка выходит за печатный край и метку не видно.
 * - **Внутренняя линия.** Она должна остаться на напечатанной детали.
 *
 * Вырезы детали (любые вогнутые вершины контура) ловит первая проверка.
 */
function checkAllowanceKeepsFeatures(piece: PatternPiece, allowance: Segment[]): QcIssue[] {
  const issues: QcIssue[] = [];

  for (const dart of piece.darts) {
    if (dart.apex === undefined) continue;
    const mouth = {
      x: (dart.legs[0].x + dart.legs[1].x) / 2,
      y: (dart.legs[0].y + dart.legs[1].y) / 2,
    };
    const axis = { x: mouth.x - dart.apex.x, y: mouth.y - dart.apex.y };
    const axisLength = Math.hypot(axis.x, axis.y);
    if (axisLength === 0) continue;
    // Пробные точки внутри угла вытачки: по ним видно, закрыла ли полоса
    // припуска пустоту вытачки.
    const probes = ALLOWANCE_FEATURE_PROBE_FRACTIONS.map((fraction) => ({
      x: dart.apex.x + axis.x * fraction,
      y: dart.apex.y + axis.y * fraction,
    }));

    // Вытачка бывает двух видов: вырезанная из контура (угол между ногами —
    // пустота в детали) и нарисованная внутри детали (ноги не вырезаны).
    // Вид определяется по самой пустоте: если угол между ногами лежит вне
    // детали, вытачка вырезана.
    const inVoid = probes.every((probe) => !pointInPath(piece.outline, probe));
    if (!inVoid) {
      // Вытачка нарисована внутри детали: на печати она видна вместе с деталью,
      // и припуск тут ни при чём. Проверяем одно: вершина вытачки лежит на
      // печати. Она либо внутри детали, либо вершина её контура (у вырезанной
      // вытачки вершина — это вершина выреза, и она стоит на самом контуре).
      // Вне детали и вне полосы припуска вершина означает, что вытачки на
      // чертеже нет вовсе.
      const apexOnOutline = piece.outline.some((segment) =>
        [segmentStart(segment), segmentEnd(segment)].some(
          (point) =>
            Math.abs(point.x - dart.apex.x) <= ALLOWANCE_APEX_EPSILON_MM &&
            Math.abs(point.y - dart.apex.y) <= ALLOWANCE_APEX_EPSILON_MM
        )
      );
      const apexPrinted =
        apexOnOutline || pointInPath(piece.outline, dart.apex) || pointInPath(allowance, dart.apex);
      if (apexPrinted) continue;
      issues.push({
        level: "error",
        code: "ALLOWANCE_FEATURE_LOST",
        human:
          `У детали «${piece.name}» вытачка (${dart.apex.x.toFixed(1)}, ${dart.apex.y.toFixed(1)}) мм ` +
          `не напечатана: её вершина лежит вне детали и вне полосы припуска. ` +
          `По такому чертежу вытачку не сложить. Проверьте построение детали.`,
        pieces: [piece.id],
      });
      continue;
    }

    // Пустота вытачки должна остаться пустотой: если полоса припуска закрыла
    // вытачку, всех пробных точек внутри угла нет — они внутри припуска.
    const allCovered = probes.every((probe) => pointInPath(allowance, probe));
    if (!allCovered) continue;
    issues.push({
      level: "error",
      code: "ALLOWANCE_FEATURE_LOST",
      human:
        `У детали «${piece.name}» припуск на швы закрыл вытачку: ` +
        `её вершина (${dart.apex.x.toFixed(1)}, ${dart.apex.y.toFixed(1)}) мм ` +
        `оказалась внутри полосы припуска, и на чертеже вытачки не видно. ` +
        `Сложить вытачку по такому чертежу нельзя. ` +
        `Уменьшите припуск или сделайте вытачку глубже.`,
      pieces: [piece.id],
    });
  }

  // Насечки: берём тот же рисунок, что уходит на чертёж (`export/svg.ts`),
  // и проверяем, что он помещается в напечатанную деталь.
  const marks = notchSegments(piece);
  let markIndex = 0;
  for (const notch of piece.notches) {
    const edge = piece.outline.find((segment) => segment.name === notch.edge);
    if (!edge) continue;
    const mark = marks[markIndex];
    markIndex += 1;
    if (!mark || mark.kind !== "line") continue;
    // У ребра без припуска насечку держать нечем, и судить тут не о чем.
    const width = allowanceDistanceFor(piece)(notch.edge);
    if (width <= 0) continue;
    // Наружный конец насечки: тот, что лежит вне детали.
    const outside = pointInPath(piece.outline, mark.a) ? mark.b : mark.a;
    if (pointInPath(allowance, outside)) continue;
    issues.push({
      level: "error",
      code: "ALLOWANCE_FEATURE_LOST",
      human:
        `У детали «${piece.name}» припуск на швы не вмещает надсечку на ребре ` +
        `«${notch.edge}»: насечка выходит за печатный край полосы, и метку ` +
        `не видно. По такой надсечке детали не сошьёте. ` +
        `Уменьшите припуск или перенесите надсечку на другое ребро.`,
      pieces: [piece.id],
    });
  }

  for (const line of piece.internalLines ?? []) {
    for (const end of [line.from, line.to]) {
      if (pointInPath(allowance, end)) continue;
      issues.push({
        level: "error",
        code: "ALLOWANCE_FEATURE_LOST",
        human:
          `У детали «${piece.name}» внутренняя линия ` +
          `(${end.x.toFixed(1)}, ${end.y.toFixed(1)}) мм оказалась вне полосы припуска: ` +
          `на чертеже её не видно, и понять, где проходит линия, негде. ` +
          `Проверьте, куда ушёл припуск.`,
        pieces: [piece.id],
      });
      break;
    }
  }

  return issues;
}
