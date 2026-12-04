/**
 * Булева стадия припуска: объединение отложенного пути с самим собой.
 *
 * ## Зачем
 *
 * Припуск детали — это не «полоска вокруг детали», а **внешняя граница
 * объединения** полосы с деталью (Minkowski sum). Полоски с двух сторон узкого
 * угла (вырез горловины, острый угол в талии) накладываются друг на друга, и
 * линия припуска «складывается» сама на себя. Настоящий припуск — внешняя
 * граница объединения: лишняя петля отбрасывается, контур в точке пересечения
 * переходит с одного ребра на другое (V4.3 §3.1).
 *
 * Раньше эта стадия искала **первое настоящее пересечение** отложенного пути и
 * отбрасывала меньшую из двух петель. Этого хватало, когда пересечение одно
 * (острый угол), и не хватало, когда полосы **накрываются** — то есть
 * пересекаются дважды либо идут встык коллинеарными рёбрами. Накрытие
 * коллинеарными рёбрами пересечением не считается: у них нет «настоящего
 * пересечения», есть общий участок.
 *
 * ## Как сделано
 *
 * 1. **Разбиение.** Отложенный путь режется во всех точках, где он
 *    пересекает сам себя: и в настоящих пересечениях, и на концах коллинеарных
 *    накрытий. Получаются атомарные куски, внутри которых пересечений нет.
 * 2. **Отсев.** Кусок лежит на внешней границе объединения тогда и только
 *    тогда, когда с одной его стороны путь покрывает, а с другой — нет.
 *    Покрытие проверяется **числом обхода** (winding number) замкнутого пути:
 *    у внешней границы число обхода с внутренней стороны ненулевое, с внешней
 *    — нулевое. Важно: покрытым считается любое ненулевое число обхода, а не
 *    «число изменилось» — между двумя покрытыми сторонами границы нет.
 * 3. **Отбраковка остриёв.** Место, где путь прошёл участок дважды и сразу
 *    вернулся, убирается целиком: обе ветки совпадают, и граница идёт по этому
 *    участку один раз.
 * 4. **Сшивка.** Оставшиеся куски собираются в замкнутый контур: следующий
 *    кусок начинается в текущей точке. Кусок, оказавшийся дублем другой полосы
 *    (две полосы, накрывшие друг друга), отбрасывается: границу уже рисует
 *    другая полоса.
 *
 * Число обхода считается по **настоящей геометрии**: прямые — точно, дуги — по
 * пересечениям с горизонтальным лучом, а не по развёртке в ломаную. Развёртка
 * вносит погрешность до 0,003 мм, а проба «снаружи» сдвигается на доли
 * миллиметра, и на развёртке ответ получается неверным.
 *
 * ## Границы модуля
 *
 * Модуль работает на целочисленной сетке (`grid.ts`): координаты — целые
 * единицы, пересечения считаются точно. Снаружи — миллиметры.
 *
 * Разность (Difference) в модуле не реализована: в коде нет места, где она
 * нужна, — припуск строится только как объединение. Механика (разбиение,
 * число обхода, отсев) общая, и разность добавляется на её же основе.
 */

import {
  fromGridSegment,
  gridArcSweep,
  gridCross,
  gridIntersectLines,
  toGridSegment,
  type GridPoint,
  type GridSegment,
} from "./grid";
import type { Segment } from "./path";

/**
 * Допуск совпадения точек при сшивке: 4 единицы сетки (0,0004 мм).
 *
 * Столкновение бывает у луча с дугой: точка пересечения округляется до сетки
 * и может лечь на пол-единицы в сторону от дуги. Такие расхождения — шум
 * округления, а не разрыв контура.
 */
const JOIN_TOLERANCE_UNITS = 4;

/**
 * Допуск «точка лежит на ребре»: 2 единицы сетки (0,0002 мм).
 *
 * Точка пересечения считается как округлённая рациональная дробь, и на
 * пол-единицы может отстоять от прямой.
 */
const ON_SEGMENT_TOLERANCE = 2;

/**
 * Отступ пробы от куска: 20 единиц сетки (0,002 мм).
 *
 * Проба — точка рядом с куском, по которой определяется, покрыта ли эта
 * сторона объединением. Отступ должен быть заметно больше шума округления
 * (пол-единицы сетки) и заметно меньше любой настоящей детали (миллиметры).
 */
const PROBE_OFFSET_UNITS = 20;

/** Прямая отложенного пути. */
type LinePrimitive = { kind: "line"; a: GridPoint; b: GridPoint; name?: string };

/** Дуга отложенного пути. */
type ArcPrimitive = {
  kind: "arc";
  center: GridPoint;
  r: number;
  from: number;
  to: number;
  name?: string;
};

/** Примитив отложенного пути на сетке. */
type Primitive = LinePrimitive | ArcPrimitive;

/**
 * Атомарный кусок отложенного пути: часть одного примитива, между
 * соседними точками пересечения.
 */
type Piece = {
  /** Примитив-источник. */
  source: Primitive;
  /** Номер примитива-источника: по нему куски собираются обратно. */
  sourceIndex: number;
  /** Начало куска в параметре примитива (0..1). */
  t0: number;
  /** Конец куска в параметре примитива (0..1). */
  t1: number;
  /** Начальная точка куска. */
  from: GridPoint;
  /** Конечная точка куска. */
  to: GridPoint;
  /** Имя ребра-источника: имя нужно для припуска по разным рёбрам. */
  name?: string;
  /** Обход куска: true — как в примитиве, false — наоборот. */
  forward: boolean;
  /** Порядковый номер куска: для сшивки и отбраковки дублей. */
  index: number;
};

/**
 * Точки разбиения примитива: параметры, в которых кусок режется.
 *
 * Хранятся вместе с самой точкой: у прямой разбить по точке — значит
 * поставить её концом куска, и обе прямые, пересекающиеся в этой точке,
 * получат одну и ту же вершину. У дуги точка задаёт угол.
 */
type Split = { t: number; point: GridPoint };

/** Точки пересечения двух примитивов. */
function intersectionPoints(first: Primitive, second: Primitive): GridPoint[] {
  if (first.kind === "line") {
    if (second.kind === "line") {
      const cross = gridCross(
        first.b.x - first.a.x,
        first.b.y - first.a.y,
        second.b.x - second.a.x,
        second.b.y - second.a.y
      );
      // Параллельные прямые: пересечения у них нет вовсе, но они могут
      // накрывать друг друга — это разбирается отдельно.
      if (cross === 0) return [];
      const point = gridIntersectLines(first.a, first.b, second.a, second.b);
      if (!point) return [];
      return liesOnBoth(first, second, point) ? [point] : [];
    }
    const roots = lineCircleRoots(first, second);
    return roots.filter((point) => liesOnBoth(first, second, point));
  }
  if (second.kind === "line") {
    const roots = lineCircleRoots(second, first);
    return roots.filter((point) => liesOnBoth(first, second, point));
  }
  const roots = arcCircleRoots(first, second);
  return roots.filter((point) => liesOnBoth(first, second, point));
}

/** Корни пересечения прямой и окружности: до двух точек. */
function lineCircleRoots(line: LinePrimitive, arc: ArcPrimitive): GridPoint[] {
  const dx = line.b.x - line.a.x;
  const dy = line.b.y - line.a.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return [];
  const ux = dx / length;
  const uy = dy / length;
  const fx = line.a.x - arc.center.x;
  const fy = line.a.y - arc.center.y;
  const b = 2 * (fx * ux + fy * uy);
  const c = fx * fx + fy * fy - arc.r * arc.r;
  const discriminant = b * b - 4 * c;
  if (discriminant < 0) return [];
  const root = Math.sqrt(discriminant);
  const t1 = (-b + root) / 2;
  const t2 = (-b - root) / 2;
  return [
    { x: Math.round(line.a.x + ux * t1), y: Math.round(line.a.y + uy * t1) },
    { x: Math.round(line.a.x + ux * t2), y: Math.round(line.a.y + uy * t2) },
  ];
}

/** Точки пересечения двух окружностей: до двух точек. */
function arcCircleRoots(first: ArcPrimitive, second: ArcPrimitive): GridPoint[] {
  const dx = second.center.x - first.center.x;
  const dy = second.center.y - first.center.y;
  const distance = Math.hypot(dx, dy);
  if (distance === 0) return [];
  if (distance > first.r + second.r || distance < Math.abs(first.r - second.r)) return [];
  const along = (first.r * first.r - second.r * second.r + distance * distance) / (2 * distance);
  const height = Math.sqrt(Math.max(0, first.r * first.r - along * along));
  const middleX = first.center.x + (along * dx) / distance;
  const middleY = first.center.y + (along * dy) / distance;
  const rx = (-dy * height) / distance;
  const ry = (dx * height) / distance;
  return [
    { x: Math.round(middleX + rx), y: Math.round(middleY + ry) },
    { x: Math.round(middleX - rx), y: Math.round(middleY - ry) },
  ];
}

/** Лежит ли точка на обоих примитивах. */
function liesOnBoth(first: Primitive, second: Primitive, point: GridPoint): boolean {
  return parameterOn(first, point) !== null && parameterOn(second, point) !== null;
}

/**
 * Параметр точки на примитиве (0..1) либо null, если точка не на нём.
 *
 * Для прямой параметр — доля длины, для дуги — доля размаха.
 */
function parameterOn(primitive: Primitive, point: GridPoint): number | null {
  if (primitive.kind === "line") return parameterOnLine(primitive, point);
  return parameterOnArc(primitive, point);
}

/** Параметр точки на прямой. */
function parameterOnLine(line: LinePrimitive, point: GridPoint): number | null {
  const dx = line.b.x - line.a.x;
  const dy = line.b.y - line.a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return null;
  const distance =
    Math.abs(gridCross(dx, dy, point.x - line.a.x, point.y - line.a.y)) / Math.sqrt(lengthSquared);
  if (distance > ON_SEGMENT_TOLERANCE) return null;
  const t = ((point.x - line.a.x) * dx + (point.y - line.a.y) * dy) / lengthSquared;
  if (t < -1e-9 || t > 1 + 1e-9) return null;
  return Math.min(1, Math.max(0, t));
}

/** Параметр точки на дуге. */
function parameterOnArc(arc: ArcPrimitive, point: GridPoint): number | null {
  const radius = Math.hypot(point.x - arc.center.x, point.y - arc.center.y);
  if (Math.abs(radius - arc.r) > ON_SEGMENT_TOLERANCE) return null;
  const sweep = gridArcSweep(arc);
  const angle = Math.atan2(point.y - arc.center.y, point.x - arc.center.x);
  const full = Math.PI * 2;
  let delta = sweep >= 0 ? angle - arc.from : arc.from - angle;
  delta = ((delta % full) + full) % full;
  const span = Math.abs(sweep);
  if (delta > span + 1e-9) return null;
  return Math.min(1, delta / span);
}

/**
 * Конец коллинеарного накрытия двух прямых.
 *
 * Две полосы припуска, идущие встык, не пересекаются — у них нет «настоящего
 * пересечения», есть общий участок. Но граница объединения проходит по этому
 * участку одна, и лишний кусок надо отбросить. Для этого нужно знать, где
 * накрытие начинается и кончается.
 */
function collinearOverlap(first: LinePrimitive, second: LinePrimitive): GridPoint[] | null {
  const dx = first.b.x - first.a.x;
  const dy = first.b.y - first.a.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return null;
  // Вторая прямая должна лежать на первой: её начало — на прямой первой.
  if (gridCross(dx, dy, second.a.x - first.a.x, second.a.y - first.a.y) !== 0) return null;
  const ux = dx / length;
  const uy = dy / length;
  const start = (second.a.x - first.a.x) * ux + (second.a.y - first.a.y) * uy;
  const end = (second.b.x - first.a.x) * ux + (second.b.y - first.a.y) * uy;
  const low = Math.max(0, Math.min(start, end));
  const high = Math.min(length, Math.max(start, end));
  if (high - low <= ON_SEGMENT_TOLERANCE) return null;
  return [
    { x: Math.round(first.a.x + ux * low), y: Math.round(first.a.y + uy * low) },
    { x: Math.round(first.a.x + ux * high), y: Math.round(first.a.y + uy * high) },
  ];
}

/**
 * Разбиения отложенного пути.
 *
 * `points` — точки, в которых путь режется; `hasOverlap` — признак того, что
 * путь накрывает сам себя и объединение нужно.
 *
 * Признак и точки — разные вещи: у накрытия, которое совпадает целиком
 * (путь, пройденный туда и обратно), резать нечего — совпадают концы, а
 * не середины, — но объединение всё равно нужно: лишний проход должен уйти
 * из припуска.
 */
type Splits = {
  /** Точки разбиения по примитивам. */
  points: Map<number, Split[]>;
  /** Путь накрывает сам себя. */
  hasOverlap: boolean;
};

/**
 * Точки, в которых отложенный путь режется.
 *
 * Если пересечений нет вовсе, путь простой и объединение ничего не меняет —
 * тогда разбиения не вычисляются вовсе.
 */
function findSplits(primitives: Primitive[]): Splits {
  const splits = new Map<number, Split[]>();
  let hasOverlap = false;
  const add = (index: number, split: Split) => {
    const bucket = splits.get(index);
    if (bucket) bucket.push(split);
    else splits.set(index, [split]);
  };

  for (let i = 0; i < primitives.length; i += 1) {
    for (let j = i + 1; j < primitives.length; j += 1) {
      const first = primitives[i];
      const second = primitives[j];
      if (first.kind === "line" && second.kind === "line") {
        const overlap = collinearOverlap(first, second);
        if (overlap) {
          // Накрытие есть даже тогда, когда совпадают целые рёбра: значит
          // путь прошёл один участок дважды, и лишний проход надо убрать.
          hasOverlap = true;
          for (const point of overlap) {
            const tFirst = parameterOnLine(first, point);
            const tSecond = parameterOnLine(second, point);
            if (tFirst === null || tSecond === null) continue;
            if (!isInterior(tFirst) && !isInterior(tSecond)) continue;
            add(i, { t: tFirst, point });
            add(j, { t: tSecond, point });
          }
          continue;
        }
      }
      for (const point of intersectionPoints(first, second)) {
        const tFirst = parameterOn(first, point);
        const tSecond = parameterOn(second, point);
        if (tFirst === null || tSecond === null) continue;
        // Общая вершина соседних рёбер — это стык, а не пересечение.
        if (!isInterior(tFirst) && !isInterior(tSecond)) continue;
        add(i, { t: tFirst, point });
        add(j, { t: tSecond, point });
        hasOverlap = true;
      }
    }
  }

  return { points: splits, hasOverlap };
}

/** Внутренняя ли точка примитива (не конец и не начало). */
function isInterior(t: number): boolean {
  return t > 1e-9 && t < 1 - 1e-9;
}

/**
 * Разбить примитивы на атомарные куски.
 *
 * Кусок помнит примитив-источник и диапазон параметров: из них он
 * восстанавливается обратно — дуга режется по углу, прямая по точке.
 */
function splitPrimitives(primitives: Primitive[], splits: Map<number, Split[]>): Piece[] {
  const pieces: Piece[] = [];
  primitives.forEach((primitive, sourceIndex) => {
    const cuts = (splits.get(sourceIndex) ?? []).slice().sort((a, b) => a.t - b.t);
    const bounds = [0, ...cuts.map((cut) => cut.t), 1];
    for (let i = 0; i < bounds.length - 1; i += 1) {
      const t0 = bounds[i];
      const t1 = bounds[i + 1];
      if (t1 - t0 <= 1e-12) continue;
      pieces.push({
        source: primitive,
        sourceIndex,
        t0,
        t1,
        from: pointAt(primitive, t0, cuts),
        to: pointAt(primitive, t1, cuts),
        name: primitive.name,
        forward: true,
        index: pieces.length,
      });
    }
  });
  return pieces;
}

/**
 * Точка примитива по параметру.
 *
 * У прямой берётся сама точка разбиения, если она есть: так обе прямые,
 * пересекающиеся в этой точке, получают одну и ту же вершину, и контур
 * сшивается без щелей.
 */
function pointAt(primitive: Primitive, t: number, cuts: Split[]): GridPoint {
  if (primitive.kind === "line") {
    const exact = cuts.find((cut) => Math.abs(cut.t - t) < 1e-12);
    if (exact) return exact.point;
    return {
      x: Math.round(primitive.a.x + (primitive.b.x - primitive.a.x) * t),
      y: Math.round(primitive.a.y + (primitive.b.y - primitive.a.y) * t),
    };
  }
  const sweep = gridArcSweep(primitive);
  const angle = primitive.from + sweep * t;
  return {
    x: Math.round(primitive.center.x + primitive.r * Math.cos(angle)),
    y: Math.round(primitive.center.y + primitive.r * Math.sin(angle)),
  };
}

/**
 * Число обхода замкнутого пути в точке.
 *
 * Число обхода отвечает на вопрос «сколько раз путь обошёл точку»: у внешней
 * границы контура оно равно ±1, у точки вне контура — 0. Обход считается
 * лучом вправо: пересечения луча считаются со знаком — вверх со знаком
 * «плюс», вниз со знаком «минус».
 */
function windingNumber(primitives: Primitive[], px: number, py: number): number {
  let winding = 0;
  for (const primitive of primitives) {
    if (primitive.kind === "line") {
      winding += lineWinding(primitive, px, py);
      continue;
    }
    winding += arcWinding(primitive, px, py);
  }
  return winding;
}

/** Вклад прямой в число обхода. */
function lineWinding(line: LinePrimitive, px: number, py: number): number {
  const { a, b } = line;
  // Полуоткрытое правило: нижний конец входит, верхний не входит. Так вершина
  // не считается пересечением дважды.
  if (a.y <= py === b.y <= py) return 0;
  const t = (py - a.y) / (b.y - a.y);
  const x = a.x + (b.x - a.x) * t;
  if (x <= px) return 0;
  return b.y > a.y ? 1 : -1;
}

/** Вклад дуги в число обхода. */
function arcWinding(arc: ArcPrimitive, px: number, py: number): number {
  let winding = 0;
  for (const part of monotonicParts(arc)) {
    const y1 = arc.center.y + arc.r * Math.sin(part.from);
    const y2 = arc.center.y + arc.r * Math.sin(part.to);
    if (y1 <= py === y2 <= py) continue;
    const dy = py - arc.center.y;
    const height = arc.r * arc.r - dy * dy;
    if (height <= 0) continue;
    const half = Math.sqrt(height);
    // Ветвь окружности: дуга лежит либо справа, либо слева от центра.
    const middle = (part.from + part.to) / 2;
    const x = arc.center.x + (Math.cos(middle) >= 0 ? half : -half);
    if (x <= px) continue;
    winding += y2 > y1 ? 1 : -1;
  }
  return winding;
}

/**
 * Части дуги, монотонные по Y.
 *
 * Дуга делится в верхней и нижней точках: на каждой такой части высота идёт
 * только в одну сторону, и пересечение с горизонтальным лучом считается
 * как у прямой.
 */
function monotonicParts(arc: ArcPrimitive): { from: number; to: number }[] {
  const sweep = gridArcSweep(arc);
  const end = arc.from + sweep;
  const parts: { from: number; to: number }[] = [];
  let start = arc.from;
  for (let k = -4; k <= 4; k += 1) {
    const theta = Math.PI / 2 + k * Math.PI;
    if (theta <= start + 1e-12) continue;
    if (theta >= end - 1e-12) break;
    parts.push({ from: start, to: theta });
    start = theta;
  }
  parts.push({ from: start, to: end });
  return parts;
}

/**
 * Отбор кусков внешней границы объединения.
 *
 * Кусок принадлежит границе, если с одной его стороны путь покрывает, а с
 * другой — нет. Покрытие определяется пробой рядом с куском: число обхода
 * в пробе отлично от нуля там, где путь покрывает точку.
 *
 * Обход куска приводится к единому виду: покрытая сторона — слева. Иначе
 * контур собрался бы с кусками разной ориентации.
 */
function selectBoundary(pieces: Piece[], primitives: Primitive[]): Piece[] {
  const boundary: Piece[] = [];
  for (const piece of pieces) {
    const middle = middleOf(piece);
    const direction = directionOf(piece);
    const length = pieceLength(piece);
    const offset = Math.min(PROBE_OFFSET_UNITS, Math.max(2, length / 4));
    const normal = { x: -direction.y, y: direction.x };
    const left = { x: middle.x + normal.x * offset, y: middle.y + normal.y * offset };
    const right = { x: middle.x - normal.x * offset, y: middle.y - normal.y * offset };
    const windingLeft = windingNumber(primitives, left.x, left.y);
    const windingRight = windingNumber(primitives, right.x, right.y);
    // Граница покрытой области: с одной стороны покрыто, с другой — нет.
    //
    // Важно: покрытым считается любое ненулевое число обхода, а не «число
    // изменилось». Между двумя покрытыми сторонами (например, участком,
    // пройденным дважды, — там покрытие вдвое) границы нет: это внутренность
    // покрытой области, и на внешней границе ей не место. Если такие куски
    // оставить, сшивка на перекрестье берёт не ту ветвь и контур уходит
    // через всю деталь.
    const coveredLeft = windingLeft !== 0;
    const coveredRight = windingRight !== 0;
    if (coveredLeft === coveredRight) continue;
    if (!coveredLeft) {
      boundary.push(reversePiece(piece));
      continue;
    }
    boundary.push(piece);
  }
  return boundary;
}

/** Середина куска в дробных единицах сетки. */
function middleOf(piece: Piece): { x: number; y: number } {
  const t = (piece.t0 + piece.t1) / 2;
  if (piece.source.kind === "line") {
    return {
      x: piece.source.a.x + (piece.source.b.x - piece.source.a.x) * t,
      y: piece.source.a.y + (piece.source.b.y - piece.source.a.y) * t,
    };
  }
  const sweep = gridArcSweep(piece.source);
  const angle = piece.source.from + sweep * t;
  return {
    x: piece.source.center.x + piece.source.r * Math.cos(angle),
    y: piece.source.center.y + piece.source.r * Math.sin(angle),
  };
}

/** Направление движения по куску (единичный вектор). */
function directionOf(piece: Piece): { x: number; y: number } {
  const t = (piece.t0 + piece.t1) / 2;
  const source = piece.source;
  let direction: { x: number; y: number };
  if (source.kind === "line") {
    const dx = source.b.x - source.a.x;
    const dy = source.b.y - source.a.y;
    const length = Math.hypot(dx, dy) || 1;
    direction = { x: dx / length, y: dy / length };
  } else {
    const sweep = gridArcSweep(source);
    const angle = source.from + sweep * t;
    const sign = sweep >= 0 ? 1 : -1;
    direction = { x: -sign * Math.sin(angle), y: sign * Math.cos(angle) };
  }
  return piece.forward ? direction : { x: -direction.x, y: -direction.y };
}

/** Длина куска. */
function pieceLength(piece: Piece): number {
  const source = piece.source;
  if (source.kind === "line") {
    return Math.hypot(source.b.x - source.a.x, source.b.y - source.a.y) * (piece.t1 - piece.t0);
  }
  return Math.abs(gridArcSweep(source)) * source.r * (piece.t1 - piece.t0);
}

/** Кусок с обратным обходом. */
function reversePiece(piece: Piece): Piece {
  return {
    ...piece,
    t0: piece.t0,
    t1: piece.t1,
    from: piece.to,
    to: piece.from,
    forward: !piece.forward,
  };
}

/**
 * Сшивка кусков в замкнутые контуры.
 *
 * Следующий кусок начинается в текущей точке. Если кандидатов несколько,
 * берётся самый правый поворот: граница должна идти по внешнему краю
 * объединения, иначе она уйдёт внутрь.
 */
function buildLoops(pieces: Piece[]): Piece[][] {
  const byStart = new Map<string, Piece[]>();
  for (const piece of pieces) {
    const key = cellKey(piece.from);
    const bucket = byStart.get(key);
    if (bucket) bucket.push(piece);
    else byStart.set(key, [piece]);
  }

  const used = new Set<number>();
  const loops: Piece[][] = [];
  for (const start of pieces) {
    if (used.has(start.index)) continue;
    const loop: Piece[] = [];
    let current: Piece = start;
    // Страховка от зацикливания: кусков не больше, чем их есть.
    for (let guard = pieces.length + 1; guard > 0; guard -= 1) {
      loop.push(current);
      used.add(current.index);
      const next = findNext(byStart, current, loop[0], used);
      if (!next) break;
      if (next.index === loop[0].index) break;
      current = next;
    }
    loops.push(loop);
  }
  return loops;
}

/**
 * Следующий кусок контура.
 *
 * Кандидаты — куски, начинающиеся в текущей точке (с допуском). Если их
 * несколько, выбирается самый правый поворот.
 */
function findNext(
  byStart: Map<string, Piece[]>,
  current: Piece,
  first: Piece,
  used: Set<number>
): Piece | null {
  const point = current.to;
  const { cx, cy } = cellOf(point);
  const direction = directionOf(current);
  let best: Piece | null = null;
  let bestTurn = Number.POSITIVE_INFINITY;
  let bestLength = Number.NEGATIVE_INFINITY;
  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dy = -1; dy <= 1; dy += 1) {
      const bucket = byStart.get(`${cx + dx},${cy + dy}`);
      if (!bucket) continue;
      for (const candidate of bucket) {
        // Первый кусок контура пропускаем: он замыкает контур.
        if (candidate.index !== first.index && used.has(candidate.index)) continue;
        if (!near(candidate.from, point)) continue;
        const turn = turnAngle(direction, directionOf(candidate));
        const length = pieceLength(candidate);
        if (turn < bestTurn - 1e-9) {
          best = candidate;
          bestTurn = turn;
          bestLength = length;
          continue;
        }
        if (Math.abs(turn - bestTurn) <= 1e-9 && length > bestLength) {
          best = candidate;
          bestLength = length;
        }
      }
    }
  }
  return best;
}

/** Знаковый угол поворота между направлениями: от −π до π. */
function turnAngle(from: { x: number; y: number }, to: { x: number; y: number }): number {
  const dot = from.x * to.x + from.y * to.y;
  const cross = from.x * to.y - from.y * to.x;
  return Math.atan2(cross, dot);
}

/** Ячейка пространственного хеша точек. */
function cellOf(point: GridPoint): { cx: number; cy: number } {
  return {
    cx: Math.floor(point.x / JOIN_TOLERANCE_UNITS),
    cy: Math.floor(point.y / JOIN_TOLERANCE_UNITS),
  };
}

/** Ключ ячейки хеша. */
function cellKey(point: GridPoint): string {
  const { cx, cy } = cellOf(point);
  return `${cx},${cy}`;
}

/** Совпадают ли точки (с допуском). */
function near(first: GridPoint, second: GridPoint): boolean {
  return (
    Math.abs(first.x - second.x) <= JOIN_TOLERANCE_UNITS &&
    Math.abs(first.y - second.y) <= JOIN_TOLERANCE_UNITS
  );
}

/**
 * Отбраковка острий: путь, прошедший один участок дважды.
 *
 * Острие — место, где отложенный путь идёт по участку и возвращается
 * обратно. Две ветки совпадают, и граница покрытой области проходит по
 * этому участку один раз: обе ветки лишние. Оставить одну — значит оставить
 * тупик, из которого контур не выходит.
 *
 * Острие ищется по порядку пути, а не по совпадению точек: две ветки могут
 * совпасть и на расстоянии (стенки выреза припуска с двух сторон идут по
 * одной прямой), но острием называется только то место, где путь сразу
 * возвращается назад.
 *
 * Ветки сравниваются с допуском: точка пересечения округляется до сетки, и
 * одна и та же точка у двух веток может лечь на единицу в сторону.
 */
function dropSpurs(pieces: Piece[]): Piece[] {
  const firstOfSource = new Map<number, Piece>();
  const lastOfSource = new Map<number, Piece>();
  for (const piece of pieces) {
    const first = firstOfSource.get(piece.sourceIndex);
    if (!first || piece.t0 < first.t0) firstOfSource.set(piece.sourceIndex, piece);
    const last = lastOfSource.get(piece.sourceIndex);
    if (!last || piece.t1 > last.t1) lastOfSource.set(piece.sourceIndex, piece);
  }

  const sourceCount = new Set(pieces.map((piece) => piece.sourceIndex)).size;
  const dropped = new Set<number>();
  for (const [sourceIndex, last] of lastOfSource) {
    if (last.t1 < 1) continue;
    // Следующий кусок пути: первый кусок следующего примитива.
    const next = firstOfSource.get((sourceIndex + 1) % sourceCount);
    if (!next || next.t0 > 0) continue;
    if (!near(last.to, next.from)) continue;
    if (!near(next.to, last.from)) continue;
    dropped.add(last.index);
    dropped.add(next.index);
  }
  return pieces.filter((piece) => !dropped.has(piece.index));
}

/**
 * Отбраковка дублей: две полосы, накрывшие друг друга, дают два куска с
 * одинаковыми концами. Границу рисует один из них — второй лишний.
 */
function dropDuplicates(pieces: Piece[]): Piece[] {
  const result: Piece[] = [];
  for (const piece of pieces) {
    const duplicate = result.find(
      (other) =>
        other.source.kind === piece.source.kind &&
        near(other.from, piece.from) &&
        near(other.to, piece.to)
    );
    if (duplicate) continue;
    result.push(piece);
  }
  return result;
}

/**
 * Склейка коллинеарных кусков одного ребра.
 *
 * После объединения на границе остаются лишние вершины там, где кусок
 * разрезали из-за пересечения. Если куски лежат на одной прямой и зовутся
 * одинаково, их склеивают обратно: вершина без причины — лишняя, а имя ребра
 * при склейке не теряется.
 */
function mergeCollinear(loop: Piece[]): Piece[] {
  const merged: Piece[] = [];
  for (const piece of loop) {
    const previous = merged[merged.length - 1];
    if (previous && canMerge(previous, piece)) {
      merged[merged.length - 1] = {
        ...previous,
        t1: piece.t1,
        to: piece.to,
      };
      continue;
    }
    merged.push(piece);
  }
  // Замыкание контура: последний кусок может продолжить первый.
  const first = merged[0];
  const last = merged[merged.length - 1];
  if (first && last && merged.length > 1 && canMerge(last, first)) {
    merged[0] = { ...first, t0: last.t0, from: last.from };
    merged.pop();
  }
  return merged;
}

/** Можно ли склеить два куска в один. */
function canMerge(first: Piece, second: Piece): boolean {
  if (first.source.kind !== "line" || second.source.kind !== "line") return false;
  if (first.name !== second.name) return false;
  if (!near(first.to, second.from)) return false;
  const a = directionOf(first);
  const b = directionOf(second);
  // Направления должны совпадать: склеиваются продолжения одного ребра.
  return Math.abs(turnAngle(a, b)) < 1e-9;
}

/** Кусок обратно в ребро контура. */
function pieceToSegment(piece: Piece): GridSegment {
  if (piece.source.kind === "line") {
    return { kind: "line", a: piece.from, b: piece.to, name: piece.name };
  }
  const sweep = gridArcSweep(piece.source);
  const start = piece.source.from + sweep * piece.t0;
  const end = piece.source.from + sweep * piece.t1;
  const from = piece.forward ? start : end;
  const to = piece.forward ? end : start;
  return {
    kind: "arc",
    center: piece.source.center,
    r: piece.source.r,
    from,
    to,
    name: piece.name,
  };
}

/**
 * Объединение замкнутого пути с самим собой: внешняя граница покрытой
 * области.
 *
 * Возвращает новый контур. Если путь простой (пересечений нет), он
 * возвращается без изменений: объединение ничего не меняет, и трогать его
 * незачем.
 *
 * Если собрать границу не удалось, возвращается исходный путь: лучше
 * припуск с наложением, который поймает проверка контролёра, чем молча
 * неверная геометрия.
 */
export function unionSelfGrid(segments: GridSegment[]): GridSegment[] {
  const primitives = toPrimitives(segments);
  if (primitives.length < 2) return segments;
  const splits = findSplits(primitives);
  if (!splits.hasOverlap) return segments;
  const pieces = splitPrimitives(primitives, splits.points);
  // Острия отбрасываем до отбора границы: у острия обе ветки совпадают, и
  // проба рядом с веткой попадает в узкую щель между ними — сторону, от
  // которой ветка идёт. По той же причине ветка оказывалась бы «границей»
  // с покрытой стороной не с той.
  const withoutSpurs = dropSpurs(pieces);
  const boundary = dropDuplicates(selectBoundary(withoutSpurs, primitives));
  if (boundary.length === 0) return segments;
  const loops = buildLoops(boundary);
  if (loops.length === 0) return segments;
  // Контуров может оказаться несколько: берём самый крупный — внешнюю
  // границу. Дыры в покрытой области (бывают у изделий с отверстиями)
  // в плоский контур не помещаются.
  let main = loops[0];
  for (const loop of loops) {
    if (Math.abs(loopArea(loop)) > Math.abs(loopArea(main))) main = loop;
  }
  return mergeCollinear(main).map(pieceToSegment);
}

/**
 * Объединение замкнутого пути с самим собой (в миллиметрах).
 *
 * Наружная обёртка над сеточной стадией: тот же результат, но для
 * вызывающего кода — в привычных единицах.
 */
export function unionSelf(segments: Segment[]): Segment[] {
  return unionSelfGrid(segments.map(toGridSegment)).map(fromGridSegment);
}

/** Примитивы отложенного пути: кривые Безье разворачиваются в ломаную. */ function toPrimitives(
  segments: GridSegment[]
): Primitive[] {
  const primitives: Primitive[] = [];
  for (const segment of segments) {
    if (segment.kind === "line" || segment.kind === "arc") {
      primitives.push(segment);
      continue;
    }
    // Кривая Безье в отложенном пути не встречается: припуск разворачивает
    // её в ломаную. Но на случай чужого вызова — разворачиваем здесь.
    const steps = 24;
    let previous: GridPoint | null = null;
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const u = 1 - t;
      const point = {
        x: Math.round(
          u * u * u * segment.a.x +
            3 * u * u * t * segment.c1.x +
            3 * u * t * t * segment.c2.x +
            t * t * t * segment.b.x
        ),
        y: Math.round(
          u * u * u * segment.a.y +
            3 * u * u * t * segment.c1.y +
            3 * u * t * t * segment.c2.y +
            t * t * t * segment.b.y
        ),
      };
      if (previous) {
        primitives.push({ kind: "line", a: previous, b: point, name: segment.name });
      }
      previous = point;
    }
  }
  return primitives;
}

/** Знаковая площадь контура из кусков. */
function loopArea(loop: Piece[]): number {
  let doubled = 0;
  for (const piece of loop) {
    if (piece.source.kind !== "line") {
      // Дуга: площадь сектора считается приблизительно, для выбора контура
      // этого хватает.
      const sweep = gridArcSweep(piece.source);
      const r = piece.source.r;
      doubled += (r * r * (sweep * (piece.t1 - piece.t0))) / 2;
      continue;
    }
    doubled += piece.from.x * piece.to.y - piece.to.x * piece.from.y;
  }
  return doubled / 2;
}
