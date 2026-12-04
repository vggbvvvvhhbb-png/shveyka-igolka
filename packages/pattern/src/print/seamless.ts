import type { PatternPiece, Point } from "@shveyka/core/pattern/contracts";
import { flattenPath } from "../geometry/path";
import { tileCode, type TileGrid } from "./tiles";

/**
 * Бесшовный перенос выкройки на листы A4.
 *
 * Задача модуля — доказать, что листы стыкуются без щели и без нахлёста, и
 * показать человеку, как их соединять.
 *
 * Три вещи, из-за которых перенос получается бесшовным:
 *
 * - **Шаг сетки равен размеру листа.** Соседние листы примыкают друг к другу
 *   ровно: правый край одного совпадает с левым краем следующего до
 *   thousandчных долей миллиметра. Ни зазора, ни второго слоя бумаги;
 * - **Чертёж обрезается по краю листа.** Контур детали, переходящий через
 *   стык, на одном листе обрывается ровно на линии стыка, а на соседнем
 *   продолжается с той же точки — обрезка не сдвигает и не дублирует линию;
 * - **Миллиметровка считается по полотну, а не по листу.** Поэтому линии сетки
 *   на стыке совпадают, и по ним видно, что листы сошлись.
 *
 * Модуль чистый: ни сети, ни БД, ни PDF. Всё, что здесь считается, покрывается
 * тестами рядом.
 */

/** Прямоугольник на полотне, миллиметры. */
export type CanvasBox = { x0: number; y0: number; x1: number; y1: number };

/** Лист раскладки и его соседи по стыкам. */
export type SheetNeighbours = {
  /** Код листа. */
  code: string;
  /** Номер строки, снизу вверх: строка A — низ полотна. */
  row: number;
  /** Номер столбца, слева направо. */
  col: number;
  /** Код соседа слева; null — край полотна. */
  left: string | null;
  /** Код соседа справа; null — край полотна. */
  right: string | null;
  /** Код соседа сверху; null — край полотна. */
  top: string | null;
  /** Код соседа снизу; null — край полотна. */
  bottom: string | null;
};

/**
 * Соседи листа по сетке.
 *
 * Стык между листами — это просто общая граница двух соседей: у листа A01
 * правый сосед — A02, а нижнего нет, потому что A01 лежит в нижнем ряду.
 */
export function neighboursOf(grid: TileGrid, row: number, col: number): SheetNeighbours {
  const code = (r: number, c: number): string | null =>
    r < 0 || c < 0 || r >= grid.rows || c >= grid.cols ? null : tileCode(grid, r, c);
  return {
    code: tileCode(grid, row, col),
    row,
    col,
    left: code(row, col - 1),
    right: code(row, col + 1),
    top: code(row + 1, col),
    bottom: code(row - 1, col),
  };
}

/** Все листы раскладки с соседями — в порядке печати. */
export function sheetNeighbours(grid: TileGrid): SheetNeighbours[] {
  const result: SheetNeighbours[] = [];
  for (let row = 0; row < grid.rows; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) {
      result.push(neighboursOf(grid, row, col));
    }
  }
  return result;
}

/**
 * Стык между двумя листами.
 *
 * Стык — это отрезок общей границы: у вертикального стыка фиксирована
 * координата X, у горизонтального — Y.
 */
export type Seam = {
  /** Вертикальный стык — листы стоят слева и справа от него. */
  axis: "vertical" | "horizontal";
  /** Координата стыка на полотне: X для вертикального, Y для горизонтального. */
  at: number;
  /** Код листа слева (для вертикального) или снизу (для горизонтального). */
  before: string;
  /** Код листа справа или сверху. */
  after: string;
  /** Начало отрезка стыка на полотне. */
  from: Point;
  /** Конец отрезка стыка на полотне. */
  to: Point;
};

/**
 * Все внутренние стыки раскладки.
 *
 * Их столько, сколько у полотна «лишних» границ: между соседними листами по
 * горизонтали и по вертикали. Внешний край полотна стыком не считается: там
 * обрезается ткань, а не соединяются листы.
 */
export function seamsOf(grid: TileGrid): Seam[] {
  const seams: Seam[] = [];

  for (let row = 0; row < grid.rows; row += 1) {
    for (let col = 0; col < grid.cols - 1; col += 1) {
      const x = (col + 1) * grid.tileW;
      seams.push({
        axis: "vertical",
        at: x,
        before: tileCode(grid, row, col),
        after: tileCode(grid, row, col + 1),
        from: { x, y: row * grid.tileH },
        to: { x, y: (row + 1) * grid.tileH },
      });
    }
  }

  for (let row = 0; row < grid.rows - 1; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) {
      const y = (row + 1) * grid.tileH;
      seams.push({
        axis: "horizontal",
        at: y,
        before: tileCode(grid, row, col),
        after: tileCode(grid, row + 1, col),
        from: { x: col * grid.tileW, y },
        to: { x: (col + 1) * grid.tileW, y },
      });
    }
  }

  return seams;
}

/** Точка пересечения отрезка с прямой `x = at`. */
export function crossVertical(a: Point, b: Point, at: number): Point | null {
  const dx = b.x - a.x;
  if (Math.abs(dx) < 1e-9) {
    // Отрезок лежит на самой линии стыка: обычного пересечения нет, но
    // контур идёт по стыку — это тоже переход, и о нём надо сказать (A13).
    if (Math.abs(a.x - at) < 1e-9 && Math.abs(b.x - at) < 1e-9) {
      return { x: at, y: a.y };
    }
    return null;
  }
  const t = (at - a.x) / dx;
  if (t < -1e-9 || t > 1 + 1e-9) return null;
  return { x: at, y: a.y + (b.y - a.y) * t };
}

/** Точка пересечения отрезка с прямой `y = at`. */
export function crossHorizontal(a: Point, b: Point, at: number): Point | null {
  const dy = b.y - a.y;
  if (Math.abs(dy) < 1e-9) return null;
  const t = (at - a.y) / dy;
  if (t < -1e-9 || t > 1 + 1e-9) return null;
  return { x: a.x + (b.x - a.x) * t, y: at };
}

/** Деталь с её положением на полотне. */
export type PlacedGeometry = {
  piece: PatternPiece;
  offset: Point;
};

/** Что проходит через стык. */
export type SeamCrossing = {
  seam: Seam;
  /** Идентификатор детали. */
  pieceId: string;
  /** Название детали для человека. */
  pieceName: string;
  /** Точки, где контур детали пересекает стык. */
  points: Point[];
};

/** Точки пересечения лежат на отрезке стыка. */
function onSeam(seam: Seam, point: Point): boolean {
  const min = seam.axis === "vertical" ? seam.from.y : seam.from.x;
  const max = seam.axis === "vertical" ? seam.to.y : seam.to.x;
  const value = seam.axis === "vertical" ? point.y : point.x;
  return value >= Math.min(min, max) - 1e-6 && value <= Math.max(min, max) + 1e-6;
}

/**
 * Ищет детали, контур которых проходит через стык.
 *
 * Это и есть то, ради чего стык нельзя оставлять щелью: если через стык идёт
 * линия детали, любой зазор разорвёт её. Модуль говорит, где именно стык
 * «режет» чертёж, — на схеме листов эти места отмечаются отдельно.
 */
export function findSeamCrossings(items: PlacedGeometry[], grid: TileGrid): SeamCrossing[] {
  const seams = seamsOf(grid);
  const result: SeamCrossing[] = [];

  for (const item of items) {
    const polyline = flattenPath(item.piece.outline).map((point) => ({
      x: point.x + item.offset.x,
      y: point.y + item.offset.y,
    }));

    for (const seam of seams) {
      const points: Point[] = [];
      for (let i = 0; i < polyline.length - 1; i += 1) {
        const a = polyline[i];
        const b = polyline[i + 1];
        const hit =
          seam.axis === "vertical" ? crossVertical(a, b, seam.at) : crossHorizontal(a, b, seam.at);
        if (!hit || !onSeam(seam, hit)) continue;
        // Близкие точки — это один и тот же переход: контур может идти по
        // стыку несколькими сегментами подряд.
        const previous = points[points.length - 1];
        if (previous && Math.hypot(previous.x - hit.x, previous.y - hit.y) < 1e-6) continue;
        points.push(hit);
      }
      if (points.length > 0) {
        result.push({
          seam,
          pieceId: item.piece.id,
          pieceName: item.piece.name,
          points,
        });
      }
    }
  }

  return result;
}

/** Отрезок, обрезанный прямоугольником (Лян–Барски). */
function clipSegment(a: Point, b: Point, box: CanvasBox): { from: Point; to: Point } | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const p = [-dx, dx, -dy, dy];
  const q = [a.x - box.x0, box.x1 - a.x, a.y - box.y0, box.y1 - a.y];

  let t0 = 0;
  let t1 = 1;
  for (let i = 0; i < 4; i += 1) {
    if (Math.abs(p[i]) < 1e-12) {
      // Отрезок параллелен стороне: если он вне полосы — целиком мимо.
      if (q[i] < 0) return null;
      continue;
    }
    const r = q[i] / p[i];
    if (p[i] < 0) {
      if (r > t1) return null;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return null;
      if (r < t1) t1 = r;
    }
  }

  return {
    from: { x: a.x + t0 * dx, y: a.y + t0 * dy },
    to: { x: a.x + t1 * dx, y: a.y + t1 * dy },
  };
}

/**
 * Обрезает ломаную прямоугольником.
 *
 * Возвращает только те участки, что попали внутрь прямоугольника, и обрезает
 * их ровно по границе: конец обрезанного участка лежит на линии границы, а не
 * рядом с ней. На этом и держится непрерывность через стык — линия, ушедшая
 * с одного листа, приходит на соседний в той же точке.
 *
 * Результат — **список пробегов, а не одна ломаная** (дефект A13). Ломаная,
 * которая выходит из прямоугольника и возвращается, даёт два куска; если
 * склеить их в одну точку, между кусками появится хорда, которой на чертеже
 * нет. Для П-образного контура это ложная вертикальная перемычка через всю
 * высоту листа.
 */
export function clipPolylineToBox(points: Point[], box: CanvasBox): Point[][] {
  const runs: Point[][] = [];
  let current: Point[] = [];
  const closeRun = () => {
    if (current.length > 1) runs.push(current);
    current = [];
  };

  for (let i = 0; i < points.length - 1; i += 1) {
    const clipped = clipSegment(points[i], points[i + 1], box);
    if (!clipped) {
      // Участок вне листа: текущий пробег закончен, следующий начнётся заново.
      closeRun();
      continue;
    }
    const last = current[current.length - 1];
    if (!last || Math.hypot(last.x - clipped.from.x, last.y - clipped.from.y) > 1e-9) {
      closeRun();
      current = [clipped.from];
    }
    current.push(clipped.to);
  }
  closeRun();
  return runs;
}

/**
 * Непрерывность через вертикальный стык.
 *
 * Возвращает точку, в которой линия переходит с левого листа на правый, если
 * переход есть. Точка одна и та же с обеих сторон — значит, стык не рвёт
 * чертёж: ни щели, ни нахлёста.
 */
export function verticalSeamJoin(
  polyline: Point[],
  seamX: number,
  y0: number,
  y1: number
): Point | null {
  for (let i = 0; i < polyline.length - 1; i += 1) {
    const hit = crossVertical(polyline[i], polyline[i + 1], seamX);
    if (!hit) continue;
    if (hit.y < Math.min(y0, y1) - 1e-6 || hit.y > Math.max(y0, y1) + 1e-6) continue;
    return hit;
  }
  return null;
}
