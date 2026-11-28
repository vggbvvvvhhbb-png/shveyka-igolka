import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import {
  flattenPath,
  pathArea,
  pathBBox,
  rotatePath,
  translatePath,
  type Point,
  type Segment,
} from "../geometry/path";
import { pieceAllowance } from "../export/svg";

/**
 * Раскладка деталей на полотне с учётом долевой.
 *
 * Раскладчик отвечает на два вопроса: сколько ткани взять и как детали лягут.
 * Считает это код: метраж из раскладки должен сходиться с закупкой, а человек
 * должен видеть ту же картинку, которую считает машина.
 *
 * Два правила определяют, как деталь лежит на рулоне.
 *
 * **Долевая.** Нить основы идёт вдоль рулона, поэтому деталь, кроимаяся по
 * долевой, лежит так, что её долевая параллельна длине рулона. Поперечный крой
 * — отдельное решение человека, и по умолчанию он запрещён.
 *
 * **Сгиб.** Деталь «режется по сгибу», когда ткань сложили пополам вдоль
 * рулона: сгиб проходит по середине ширины полотна, и деталь лежит от него в
 * обе стороны — на двух слоях сразу. Поэтому такая деталь занимает по ширине
 * полотна не свою ширину, а удвоенную глубину от линии сгиба, и центрируется
 * на сгибе. Это ровно тот случай, когда юбка-солнце не влезает в 140 см: её
 * глубина от сгиба — это радиус, а полотно нужно вдвое шире.
 *
 * Считаем по настоящей геометрии: габариты детали берутся с припуском на
 * швы, а не по чертежу, иначе в раскладке не хватит места на припуск.
 */

/** Зазор между деталями по умолчанию, миллиметры. */
export const DEFAULT_NEST_GAP_MM = 20;

/** Ширина рулона по умолчанию, миллиметры. */
export const DEFAULT_NEST_FABRIC_WIDTH_MM = 1400;

/** Настройки раскладки. */
export type NestingOptions = {
  /** Ширина полотна, миллиметры. */
  fabricWidthMm?: number;
  /** Зазор между деталями, миллиметры. */
  gapMm?: number;
  /**
   * Разрешён ли крой поперёк нити основы.
   *
   * По умолчанию — нет: поперечный крой растягивает изделие и бьёт по расходу
   * ткани. Если деталь не влезает по долевой, она попадает в список
   * неразложенных, и человек решает сам.
   */
  allowCrosswise?: boolean;
};

/** Деталь, поставленная на полотно. */
export type NestPlacement = {
  pieceId: string;
  pieceName: string;
  /** Номер копии: от 1 до `cutCount`. */
  instance: number;
  /** Положение левого нижнего угла детали на полотне, миллиметры. */
  x: number;
  y: number;
  /** Размер поперёк рулона, миллиметры. */
  widthMm: number;
  /** Размер вдоль рулона, миллиметры. */
  heightMm: number;
  /** Деталь кроится поперёк нити основы. */
  crosswise: boolean;
  /** Деталь кроится по сгибу. */
  onFold: boolean;
  /** Контур с припуском, перенесённый на полотно. */
  outline: Segment[];
};

/** Деталь, которая не поместилась на полотно. */
export type UnfitPiece = {
  pieceId: string;
  pieceName: string;
  /** Минимальная ширина полотна, при которой деталь поместится, миллиметры. */
  requiredWidthMm: number;
};

/** Результат раскладки. */
export type NestingResult = {
  fabricWidthMm: number;
  gapMm: number;
  /** Длина полотна, занятая деталями, миллиметры. */
  usedLengthMm: number;
  /** Метраж: округление вверх до 10 см, как режут в магазине. */
  meters: number;
  /** Площадь деталей с припуском, м². */
  netAreaM2: number;
  /** Площадь занятого полотна, м². */
  usedAreaM2: number;
  /** Доля полотна, занятая деталями (0..1). */
  utilization: number;
  /** Отходы, проценты. */
  wastePercent: number;
  placements: NestPlacement[];
  unfit: UnfitPiece[];
  notes: string[];
};

/** Внутреннее описание детали перед раскладкой. */
type PieceCut = {
  piece: PatternPiece;
  /** Контур с припуском. */
  shape: Segment[];
  /** Направление детали вдоль рулона (единичный вектор в её координатах). */
  alongDir: Point;
  /** Размер детали вдоль рулона, миллиметры. */
  alongMm: number;
  /** Размер детали поперёк рулона, миллиметры. */
  acrossMm: number;
  /** Глубина от линии сгиба, миллиметры (только для деталей по сгибу). */
  foldDepthMm?: number;
  /** Площадь детали с припуском, мм². */
  areaMm2: number;
  /** Сколько копий вырезать. */
  count: number;
  /** Угол долевой к рулону, радианы: 0 — долевая вдоль рулона. */
  grainSkewRad: number;
};

/** Единичный вектор. */
function unitVector(from: Point, to: Point): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length < 1e-9) return { x: 1, y: 0 };
  return { x: dx / length, y: dy / length };
}

/** Угол между векторами, радианы. */
function angleBetween(a: Point, b: Point): number {
  return Math.abs(Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y));
}

/**
 * Максимальное расстояние от прямой до точек контура.
 *
 * Расстояние считается по сплющенному контуру: для кривых и дуг это точнее,
 * чем по крайним точкам, и на уровне допуска в 0,05 мм неотличимо от точного.
 */
function maxDistanceFromLine(points: Point[], lineStart: Point, lineDir: Point): number {
  let max = 0;
  for (const point of points) {
    const distance = Math.abs(
      (point.x - lineStart.x) * lineDir.y - (point.y - lineStart.y) * lineDir.x
    );
    if (distance > max) max = distance;
  }
  return max;
}

/** Размер контура вдоль направления, миллиметры. */
function extentAlong(shape: Segment[], direction: Point): { along: number; across: number } {
  const angle = Math.atan2(direction.y, direction.x);
  const frame = rotatePath(shape, { x: 0, y: 0 }, -angle);
  const bbox = pathBBox(frame);
  return { along: bbox.width, across: bbox.height };
}

/**
 * Считает геометрию детали.
 *
 * Для детали по сгибу важна глубина от линии сгиба: именно она, удвоенная,
 * съедает ширину полотна. Для остальных важна долевая: по ней деталь кроится
 * вдоль рулона.
 */
function analyzePiece(piece: PatternPiece): PieceCut {
  const shape = pieceAllowance(piece) ?? piece.outline;
  const grainDir = unitVector(piece.grain.from, piece.grain.to);
  const areaMm2 = Math.abs(pathArea(shape));

  const fold = piece.onFold ? piece.foldLine : undefined;
  if (fold) {
    const foldDir = unitVector(fold.from, fold.to);
    const depth = maxDistanceFromLine(flattenPath(shape), fold.from, foldDir);
    const { along } = extentAlong(shape, foldDir);
    return {
      piece,
      shape,
      alongDir: foldDir,
      alongMm: along,
      // Деталь по сгибу лежит с двух сторон от сгиба: полотно нужно вдвое шире.
      acrossMm: depth * 2,
      foldDepthMm: depth,
      areaMm2,
      count: Math.max(1, piece.cutCount),
      grainSkewRad: angleBetween(grainDir, foldDir),
    };
  }

  const { along, across } = extentAlong(shape, grainDir);
  return {
    piece,
    shape,
    alongDir: grainDir,
    alongMm: along,
    acrossMm: across,
    areaMm2,
    count: Math.max(1, piece.cutCount),
    grainSkewRad: 0,
  };
}

/** Как деталь лежит на полотне. */
type Orientation = {
  crosswise: boolean;
  /** Размер поперёк рулона. */
  widthMm: number;
  /** Размер вдоль рулона. */
  heightMm: number;
};

/**
 * Выбирает, как деталь ляжет на полотне.
 *
 * По долевой деталь лежит так, что длина по долевой идёт вдоль рулона, а
 * ширина поперёк долевой должна уместиться в ширину полотна. Если не
 * уместилась — деталь либо кроится поперёк (если разрешено), либо не
 * раскладывается вовсе.
 */
function chooseOrientation(
  cut: PieceCut,
  usableWidthMm: number,
  allowCrosswise: boolean
): Orientation | null {
  const lengthwise: Orientation = {
    crosswise: false,
    widthMm: cut.acrossMm,
    heightMm: cut.alongMm,
  };
  if (lengthwise.widthMm <= usableWidthMm + 1e-6) return lengthwise;
  if (allowCrosswise && !cut.foldDepthMm) {
    const crosswise: Orientation = {
      crosswise: true,
      widthMm: cut.alongMm,
      heightMm: cut.acrossMm,
    };
    if (crosswise.widthMm <= usableWidthMm + 1e-6) return crosswise;
  }
  return null;
}

/**
 * Переносит контур детали на полотно.
 *
 * Деталь поворачивается так, чтобы выбранное направление лежало вдоль
 * рулона, и сдвигается на своё место. Деталь по сгибу центрируется на сгибе
 * полотна — на его середине по ширине.
 */
function placedOutline(
  cut: PieceCut,
  orientation: Orientation,
  x: number,
  y: number,
  fabricWidthMm: number
): Segment[] {
  const angle = Math.atan2(cut.alongDir.y, cut.alongDir.x);
  // Поворот так, чтобы направление детали совпало с осью рулона.
  const rotated = rotatePath(cut.shape, { x: 0, y: 0 }, Math.PI / 2 - angle);
  const bbox = pathBBox(rotated);
  const dx =
    cut.foldDepthMm === undefined
      ? x - bbox.minX
      : fabricWidthMm / 2 - foldLineX(cut, Math.PI / 2 - angle) - cut.foldDepthMm;
  const dy = y - bbox.minY;
  return translatePath(rotated, dx, dy);
}

/** Положение линии сгиба по ширине после поворота детали. */
function foldLineX(cut: PieceCut, rotationRad: number): number {
  const fold = cut.piece.foldLine;
  if (!fold) return 0;
  const cos = Math.cos(rotationRad);
  const sin = Math.sin(rotationRad);
  return fold.from.x * cos - fold.from.y * sin;
}

/** Округление метража вверх до 10 см — так режут рулон в магазине. */
function ceilTens(mm: number): number {
  return Math.ceil(mm / 100 - 1e-9) / 10;
}

/**
 * Раскладывает детали по полотну.
 *
 * Алгоритм — «высокие первыми» (First Fit Decreasing Height): детали сначала
 * идут по убыванию размера вдоль рулона, и каждая кладётся в текущий ряд, пока
 * ряд помещается. Так пустого места между рядами остаётся меньше.
 */
export function nestPieces(pieces: PatternPiece[], options: NestingOptions = {}): NestingResult {
  const fabricWidthMm = Math.max(100, options.fabricWidthMm ?? DEFAULT_NEST_FABRIC_WIDTH_MM);
  const gapMm = options.gapMm ?? DEFAULT_NEST_GAP_MM;
  const allowCrosswise = options.allowCrosswise ?? false;

  const cuts = pieces.map(analyzePiece);
  const items: Array<{ cut: PieceCut; orientation: Orientation; instance: number }> = [];
  const unfit: UnfitPiece[] = [];
  const notes: string[] = [];

  for (const cut of cuts) {
    const orientation = chooseOrientation(cut, fabricWidthMm, allowCrosswise);
    if (!orientation) {
      unfit.push({
        pieceId: cut.piece.id,
        pieceName: cut.piece.name,
        requiredWidthMm: cut.acrossMm,
      });
      continue;
    }
    if (orientation.crosswise) {
      notes.push(
        `«${cut.piece.name}» кроится поперёк нити основы: по долевой она шире полотна (${Math.round(
          cut.acrossMm
        )} мм).`
      );
    }
    if (cut.foldDepthMm !== undefined) {
      notes.push(
        `«${cut.piece.name}» кроится по сгибу: глубина от сгиба ${Math.round(
          cut.foldDepthMm
        )} мм, полотно нужно вдвое шире — ${Math.round(cut.acrossMm)} мм.`
      );
      if (cut.grainSkewRad > 0.01) {
        notes.push(
          `У «${cut.piece.name}» долевая идёт под углом к нити основы: это радиальный крой, полотно кроится веером.`
        );
      }
    }
    for (let index = 0; index < cut.count; index += 1) {
      items.push({ cut, orientation, instance: index + 1 });
    }
  }

  items.sort(
    (a, b) =>
      b.orientation.heightMm - a.orientation.heightMm ||
      b.orientation.widthMm - a.orientation.widthMm
  );

  const placements: NestPlacement[] = [];
  let cursorX = 0;
  let rowY = 0;
  let rowHeight = 0;

  for (const item of items) {
    const { widthMm, heightMm } = item.orientation;
    const startsNewRow = cursorX > 0 && cursorX + widthMm > fabricWidthMm;
    // Деталь по сгибу лежит от середины полотна в обе стороны, поэтому она
    // занимает ряд целиком и ни с кем не делит место.
    const needsOwnRow = item.cut.foldDepthMm !== undefined && cursorX > 0;
    if (startsNewRow || needsOwnRow) {
      cursorX = 0;
      rowY += rowHeight + gapMm;
      rowHeight = 0;
    }
    // Деталь по сгибу центрируется на сгибе полотна: сгиб проходит по
    // середине ширины, и деталь лежит от него в обе стороны.
    const placeX =
      item.cut.foldDepthMm === undefined ? cursorX : fabricWidthMm / 2 - item.cut.foldDepthMm;
    placements.push({
      pieceId: item.cut.piece.id,
      pieceName: item.cut.piece.name,
      instance: item.instance,
      x: placeX,
      y: rowY,
      widthMm,
      heightMm,
      crosswise: item.orientation.crosswise,
      onFold: item.cut.piece.onFold,
      outline: placedOutline(item.cut, item.orientation, placeX, rowY, fabricWidthMm),
    });
    cursorX += widthMm + gapMm;
    rowHeight = Math.max(rowHeight, heightMm);
  }

  const usedLengthMm = rowHeight > 0 ? rowY + rowHeight : 0;
  const netAreaMm2 = cuts.reduce((sum, cut) => sum + cut.areaMm2 * cut.count, 0);
  const usedAreaM2 = (usedLengthMm * fabricWidthMm) / 1_000_000;
  const netAreaM2 = netAreaMm2 / 1_000_000;
  const utilization = usedAreaM2 > 0 ? netAreaM2 / usedAreaM2 : 0;

  for (const item of unfit) {
    notes.push(
      `«${item.pieceName}» не помещается: нужен рулон шириной не менее ${Math.round(
        item.requiredWidthMm
      )} мм.`
    );
  }

  return {
    fabricWidthMm,
    gapMm,
    usedLengthMm,
    meters: ceilTens(usedLengthMm),
    netAreaM2,
    usedAreaM2,
    utilization,
    wastePercent: Math.max(0, Math.round((1 - utilization) * 100)),
    placements,
    unfit,
    notes,
  };
}
