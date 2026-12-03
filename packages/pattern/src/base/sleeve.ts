/**
 * Новая база: рукав.
 *
 * Рукав строится **из проймы**: длина шва оката обязана совпадать с длиной
 * проймы плюс посадка, иначе рукав не наденется или соберётся гармошкой.
 *
 * Почему окат не копируется из проймы «как есть»: плоская кривая проймы —
 * это проекция на плоскость лекала, а окат рукава — это купол вокруг руки.
 * Прямая пересадка одной кривой в другую даёт не рукав, а ломаную линию.
 *
 * Окат состоит из двух половин — передней и задней, — и они сшиваются друг с
 * другом в плече. Поэтому половины строятся несимметрично: длина передней
 * половины равна длине проймы переда плюс её часть посадки, задней — пройме
 * спинки. Высота купола и положение его вершины подбираются численно, чтобы
 * обе половины сошлись по длине.
 */

import type { Grain, Notch, Segment } from "@shveyka/core/pattern/contracts";
import { curve, curveThrough, distance, line, type P } from "./curves";
import { segmentLength } from "../geometry/path";
import type { DraftPiece } from "./torso";
import { SLEEVE_TABLE } from "./tables";

/** Как строится рукав. */
export type SleeveOptions = {
  /** Обхват руки; если его нет — берётся доля от обхвата груди. */
  armGirthMm?: number;
  /** Обхват груди — запасной источник ширины рукава. */
  bustMm: number;
  /** Глубина проймы: от плеча до подмышки, мм. */
  armholeDepthMm: number;
  /** Высота плеча над талией, мм. */
  shoulderHeightMm: number;
  /** От талии до колена, мм. */
  waistToKneeMm: number;
  /** Припуск на швы, мм. */
  seamAllowanceMm: number;
};

/** Плоский рукав. */
export type SleeveDraft = {
  piece: DraftPiece;
  /** Длина шва оката по дуге, мм. */
  capLengthMm: number;
  /** Длина пройм переда и спинки вместе, мм. */
  armholeLengthMm: number;
  /** Посадка оката, мм. */
  easeMm: number;
  /** Ширина рукава у проймы, мм. */
  topWidthMm: number;
};

/** Длина набора отрезков по дуге. */
function lengthOf(segments: Segment[]): number {
  return segments.reduce((sum, segment) => sum + segmentLength(segment), 0);
}

/** Купол оката: передняя и задняя половины. */
type Cap = {
  /** Положение вершины купола по горизонтали. */
  apexX: number;
  /** Высота купола. */
  height: number;
  /** Передняя половина: от подмышки переда к вершине. */
  front: Segment;
  /** Задняя половина: от вершины к подмышке спинки. */
  back: Segment;
};

/**
 * Строит купол оката.
 *
 * Форма каждой половины — дуга вроде четверти эллипса: у подмышки она
 * уходит вверх, у вершины — горизонтально. Передняя половина «выбрана»
 * (у подмышки вогнута), задняя — полнее: в неё уходит основная посадка.
 */
function buildCap(half: number, apexX: number, height: number): Cap {
  const t = SLEEVE_TABLE;
  const frontStart: P = { x: -half, y: 0 };
  const apex: P = { x: apexX, y: height };
  const backEnd: P = { x: half, y: 0 };
  const frontRun = apexX + half;
  const backRun = half - apexX;

  const front = curve(
    frontStart,
    { x: frontStart.x, y: height * 0.5523 * t.frontCapScoop },
    { x: apex.x - frontRun * 0.5523 * t.frontCapScoop, y: height },
    apex,
    "sleeveCap"
  );
  const back = curve(
    apex,
    { x: apex.x + backRun * 0.5523 * t.backCapFullness, y: height },
    { x: backEnd.x, y: height * 0.5523 * t.backCapFullness },
    backEnd,
    "sleeveCap"
  );
  return { apexX, height, front, back };
}

/**
 * Положение вершины купола при заданной высоте.
 *
 * Чем правее вершина, тем длиннее передняя половина оката и короче задняя.
 * Поэтому вершина ищется бисекцией по длине передней половины.
 */
function solveApexX(half: number, height: number, frontTargetMm: number): number {
  let low = -half;
  let high = half;
  for (let i = 0; i < 48; i += 1) {
    const mid = (low + high) / 2;
    const cap = buildCap(half, mid, height);
    if (segmentLength(cap.front) < frontTargetMm) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

/**
 * Купол, у которого обе половины совпадают по длине с проймами.
 *
 * Посадка делится между половинами пропорционально их длине: передняя
 * половина оката короче, ей и посадки меньше.
 */
function solveCap(half: number, frontTargetMm: number, backTargetMm: number): Cap {
  let low = 10;
  let high = 900;
  let result = buildCap(half, 0, 200);
  for (let i = 0; i < 60; i += 1) {
    const height = (low + high) / 2;
    const apexX = solveApexX(half, height, frontTargetMm);
    const cap = buildCap(half, apexX, height);
    result = cap;
    if (segmentLength(cap.back) < backTargetMm) low = height;
    else high = height;
  }
  return result;
}

/** Строит рукав по проймам переда и спинки. */
export function draftSleeve(
  frontArmhole: Segment[],
  backArmhole: Segment[],
  options: SleeveOptions
): SleeveDraft {
  // Длина проймы — это длина шва, который рукав должен накрыть.
  const frontArmholeMm = lengthOf(frontArmhole);
  const backArmholeMm = lengthOf(backArmhole);
  const armholeLengthMm = frontArmholeMm + backArmholeMm;

  // Ширина рукава у проймы: обхват руки, развёрнутый в плоскость детали.
  const bicepGirth = options.armGirthMm ?? options.bustMm * SLEEVE_TABLE.bicepOfBust;
  const topWidth = bicepGirth;
  const half = topWidth / 2;

  // Посадка делится между половинами оката пропорционально проймам.
  const ease = SLEEVE_TABLE.capEaseMm;
  const frontTarget = frontArmholeMm + (ease * frontArmholeMm) / armholeLengthMm;
  const backTarget = backArmholeMm + (ease * backArmholeMm) / armholeLengthMm;

  const cap = solveCap(half, frontTarget, backTarget);

  // ── Длина рукава ──────────────────────────────────────────────────────────
  // Рукав от плеча до запястья: доля расстояния «плечо — колено».
  const shoulderToKnee = options.shoulderHeightMm + options.waistToKneeMm;
  const totalLength = shoulderToKnee * SLEEVE_TABLE.sleeveLengthOfShoulderToKnee;
  const underarmLength = Math.max(120, totalLength - cap.height);

  const cuffWidth = bicepGirth * SLEEVE_TABLE.cuffWidthOfArm;
  const cuffHalf = cuffWidth / 2;
  const cuffY = -underarmLength;
  const frontUnderarm: P = { x: -half, y: 0 };
  const backUnderarm: P = { x: half, y: 0 };

  // ── Контур ───────────────────────────────────────────────────────────────
  const outline: Segment[] = [];
  outline.push(cap.front);
  outline.push(cap.back);
  // Шов подмышки: от оката вниз к манжете. Лёгкий изгиб к локтю — рукав
  // без него выглядит как мешок.
  outline.push(
    ...curveThrough(
      [
        backUnderarm,
        { x: half - (half - cuffHalf) * 0.18, y: cuffY * 0.5 },
        { x: cuffHalf, y: cuffY },
      ],
      "underarm"
    )
  );
  outline.push(line({ x: cuffHalf, y: cuffY }, { x: -cuffHalf, y: cuffY }, "cuff"));
  outline.push(
    ...curveThrough(
      [
        { x: -cuffHalf, y: cuffY },
        { x: -half + (half - cuffHalf) * 0.18, y: cuffY * 0.5 },
        frontUnderarm,
      ],
      "underarm"
    )
  );

  const capLengthMm = segmentLength(cap.front) + segmentLength(cap.back);

  const grain: Grain = {
    from: { x: 0, y: cap.height * 0.35 },
    to: { x: 0, y: cuffY + 40 },
  };

  const notches: Notch[] = [
    // Надсечка на плече: ею окат совмещается с проймой.
    { edge: "sleeveCap", t: 1, pair: "armhole" },
    { edge: "underarm", t: 0.5, pair: "underarm" },
  ];

  return {
    piece: {
      id: "sleeve",
      name: "Рукав",
      outline,
      darts: [],
      notches,
      grain,
      grainReference: { edge: "cuff", perpendicular: true },
      seamEdges: [],
    },
    capLengthMm,
    armholeLengthMm,
    easeMm: capLengthMm - armholeLengthMm,
    topWidthMm: topWidth,
  };
}

/** Расстояние между точками — используется в проверках формы. */
export { distance };
