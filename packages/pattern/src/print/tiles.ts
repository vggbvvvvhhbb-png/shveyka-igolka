import type { Point } from "@shveyka/core/pattern/contracts";

/**
 * Раскладка выкройки по листам A4 «встык» — пазловый режим печати.
 *
 * Главная идея: листы не накладываются друг на друга. Каждый лист печатает
 * свою часть выкройки, а стык между листами — не нахлёст и не крестики, а
 * пазловый шов, как на крышке коробки-пазла. Шов — одна общая кривая на двоих:
 * лист слева получает выступ, лист справа — выемку. Поэтому, когда листы
 * состыкованы, картинка продолжается без разрыва и без наложения.
 *
 * Как это устроено по координатам:
 *
 * - Полотно разбивается на сетку листов: `cols × rows`, лист `tileW × tileH`.
 * - Вертикальный шов между столбцами `c` и `c+1` — кривая
 *   `x = (c + 1) · tileW + bump(y)`, где `bump` ноль на концах шва и максимум
 *   посередине. Выступ уходит вправо, поэтому у левого листа выступ, у
 *   правого — выемка.
 * - Горизонтальный шов между рядами `r` и `r+1` — та же кривая, повёрнутая:
 *   `y = (r + 1) · tileH + bump(x)`. Выступ уходит вверх.
 * - Все четыре шва листа сходятся в номинальных углах сетки, поэтому листы
 *   делят полотно ровно: ни щели, ни наложения.
 *
 * Важное следствие для печати: чертёж детали не обрезается по прямому углу
 * листа, а обрезается по шву. На соседнем листе он продолжается ровно с той
 * же точки, поэтому линия детали не рвётся.
 */

/** Размер печатного поля листа A4 в пазловом режиме, миллиметры. */
export const PUZZLE_TILE_MM = { w: 190, h: 275 };

/**
 * Поля листа A4 в пазловом режиме, миллиметры.
 *
 * По бокам 10 мм — как у обычного принтера. Сверху и снизу 11 мм: печатное
 * поле 275 мм в высоту и поля по 11 мм дают ровно 297 мм. Обе стороны поля
 * кратны 5 мм — иначе миллиметровка не совпала бы на стыке листов.
 */
export const PUZZLE_MARGIN_MM = { x: 10, y: 11 };

/**
 * Амплитуда пазлового выступа, миллиметры.
 *
 * 5 мм — заметный на глаз «заусенок», при этом лист целиком помещается на
 * A4 вместе с полями: 10 + 190 + 5 = 205 мм по ширине и 11 + 275 + 5 = 291 мм
 * по высоте.
 */
export const PUZZLE_SEAM_AMPLITUDE_MM = 5;

/** Шаг миллиметровки на листе с чертежом, миллиметры. */
export const PUZZLE_GRID_STEP_MM = 5;

/** Шаг аппроксимации пазлового шва, миллиметры. */
export const PUZZLE_SEAM_STEP_MM = 2.5;

/** Сетка листов: сколько листов и какого размера. */
export type PuzzleGrid = {
  /** Листов по горизонтали. */
  cols: number;
  /** Листов по вертикали. */
  rows: number;
  /** Ширина листа, миллиметры. */
  tileW: number;
  /** Высота листа, миллиметры. */
  tileH: number;
  /** Ширина полотна, миллиметры. */
  width: number;
  /** Высота полотна, миллиметры. */
  height: number;
};

/**
 * Считает сетку листов под полотно.
 *
 * Лист всегда целиком: последний лист может быть пустым справа или снизу,
 * но размер его печатного поля остаётся стандартным — иначе стык «поедет».
 */
export function puzzleGrid(
  sheetWidth: number,
  sheetHeight: number,
  tile = PUZZLE_TILE_MM
): PuzzleGrid {
  const cols = Math.max(1, Math.ceil(sheetWidth / tile.w));
  const rows = Math.max(1, Math.ceil(sheetHeight / tile.h));
  return {
    cols,
    rows,
    tileW: tile.w,
    tileH: tile.h,
    width: cols * tile.w,
    height: rows * tile.h,
  };
}

/**
 * Выступ пазлового шва.
 *
 * `t` — расстояние вдоль шва от его начала, `span` — длина шва. На концах
 * выступ ноль, посередине — максимум: шов начинается и кончается в углах
 * сетки, поэтому четыре шва листа сходятся точно в одной точке.
 */
export function seamBump(t: number, span: number, amplitude = PUZZLE_SEAM_AMPLITUDE_MM): number {
  if (span <= 0) return 0;
  const phase = (t / span) * Math.PI;
  return amplitude * Math.sin(phase) * Math.sin(phase);
}

/**
 * Код листа: три знака.
 *
 * Трёхзначный код нужен, чтобы разобраться в стопке листов: у листа есть
 * подпись «A01» — строка A, лист 1. Код уникален в пределах раскладки и
 * читается с одного листа, не глядя на остальные.
 */
export function tileCode(grid: PuzzleGrid, row: number, col: number): string {
  if (grid.rows <= 26) {
    const letter = String.fromCharCode(65 + row);
    return `${letter}${String(col + 1).padStart(2, "0")}`;
  }
  // Больше 26 строк — букв не хватает, переходим на сквозной номер.
  const serial = row * grid.cols + col + 1;
  return serial <= 999 ? String(serial).padStart(3, "0") : String(serial);
}

/** Лист раскладки: рамка реза и код. */
export type TileFrame = {
  /** Номер строки, сверху вниз. */
  row: number;
  /** Номер столбца, слева направо. */
  col: number;
  /** Порядковый номер листа в раскладке, с единицы. */
  index: number;
  /** Трёхзначный код листа. */
  code: string;
  /** Номинальный прямоугольник листа на полотне, миллиметры. */
  box: { x0: number; y0: number; x1: number; y1: number };
  /** Контур реза: замкнутая ломаная в координатах полотна. */
  points: Point[];
};

/**
 * Границы листа: четыре ломаные от своего начала к своему концу.
 *
 * Порядок обхода: левая (снизу вверх), верхняя (слева направо), правая
 * (сверху вниз), нижняя (справа налево). Вместе они дают замкнутый контур
 * реза листа.
 */
export type TileEdges = {
  left: Point[];
  top: Point[];
  right: Point[];
  bottom: Point[];
};

/**
 * Границы одного листа.
 *
 * Вынесено отдельно от `tileFrame`, потому что границы листа — это и есть
 * швы: у соседей они совпадают точка в точку, и в этом суть пазловой
 * раскладки. Проверять совпадение удобно по границам, а не по общему
 * контуру.
 */
export function tileEdges(grid: PuzzleGrid, row: number, col: number): TileEdges {
  const x0 = col * grid.tileW;
  const y0 = row * grid.tileH;
  const x1 = x0 + grid.tileW;
  const y1 = y0 + grid.tileH;

  return {
    // Левая: шов с левым соседом, иначе — край полотна.
    left:
      col === 0
        ? [
            { x: x0, y: y0 },
            { x: x0, y: y1 },
          ]
        : verticalSeam(x0, y0, grid.tileH),
    // Верхняя: шов с верхним соседом.
    top:
      row === grid.rows - 1
        ? [
            { x: x0, y: y1 },
            { x: x1, y: y1 },
          ]
        : horizontalSeam(y1, x0, grid.tileW),
    // Правая: шов с правым соседом.
    right:
      col === grid.cols - 1
        ? [
            { x: x1, y: y1 },
            { x: x1, y: y0 },
          ]
        : verticalSeam(x1, y1, -grid.tileH),
    // Нижняя: шов с нижним соседом.
    bottom:
      row === 0
        ? [
            { x: x1, y: y0 },
            { x: x0, y: y0 },
          ]
        : horizontalSeam(y0, x1, -grid.tileW),
  };
}

/**
 * Рамка реза одного листа.
 *
 * Контур замкнутый и идёт против часовой стрелки: левая граница снизу вверх,
 * верхняя слева направо, правая сверху вниз, нижняя справа налево.
 */
export function tileFrame(grid: PuzzleGrid, row: number, col: number): TileFrame {
  const edges = tileEdges(grid, row, col);
  const x0 = col * grid.tileW;
  const y0 = row * grid.tileH;
  const x1 = x0 + grid.tileW;
  const y1 = y0 + grid.tileH;

  // Стыки границ не дублируем: иначе в контуре появляются нулевые рёбра.
  const order = [edges.left, edges.top, edges.right, edges.bottom];
  const points: Point[] = [];
  for (const [index, edge] of order.entries()) {
    points.push(...(index === 0 ? edge : edge.slice(1)));
  }

  return {
    row,
    col,
    index: row * grid.cols + col,
    code: tileCode(grid, row, col),
    box: { x0, y0, x1, y1 },
    points,
  };
}

/** Все листы раскладки: по порядку, слева направо и сверху вниз. */
export function tileFrames(grid: PuzzleGrid): TileFrame[] {
  const frames: TileFrame[] = [];
  for (let row = 0; row < grid.rows; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) {
      frames.push(tileFrame(grid, row, col));
    }
  }
  return frames;
}

/**
 * Вертикальный шов: точки от `y` в направлении `dir` на длину `span`.
 *
 * Шов уходит вправо от номинальной линии `x`, поэтому выступ достаётся
 * левому листу, а правый получает выемку.
 */
function verticalSeam(x: number, y: number, span: number): Point[] {
  const points: Point[] = [];
  const count = Math.ceil(Math.abs(span) / PUZZLE_SEAM_STEP_MM);
  const direction = Math.sign(span);
  for (let i = 0; i <= count; i += 1) {
    const t = direction * Math.min(i * PUZZLE_SEAM_STEP_MM, Math.abs(span));
    points.push({ x: x + seamBump(Math.abs(t), Math.abs(span)), y: y + t });
  }
  return points;
}

/**
 * Горизонтальный шов: точки от `x` в направлении `dir` на длину `span`.
 *
 * Выступ уходит вверх: нижний лист заходит на верхний, верхний получает
 * выемку.
 */
function horizontalSeam(y: number, x: number, span: number): Point[] {
  const points: Point[] = [];
  const count = Math.ceil(Math.abs(span) / PUZZLE_SEAM_STEP_MM);
  const direction = Math.sign(span);
  for (let i = 0; i <= count; i += 1) {
    const t = direction * Math.min(i * PUZZLE_SEAM_STEP_MM, Math.abs(span));
    points.push({ x: x + t, y: y + seamBump(Math.abs(t), Math.abs(span)) });
  }
  return points;
}

/** Прямоугольник на полотне, миллиметры. */
export type SheetRect = { x0: number; y0: number; x1: number; y1: number };

/** Пересекаются ли два прямоугольника. */
export function rectsIntersect(a: SheetRect, b: SheetRect): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

/**
 * Есть ли на листе чертёж.
 *
 * Миллиметровка рисуется только там, где есть что измерять: на пустом листе
 * она — лишний тонер и лишние страницы при печати.
 */
export function tileHasContent(frame: TileFrame, rects: SheetRect[]): boolean {
  return rects.some((rect) => rectsIntersect(frame.box, rect));
}
