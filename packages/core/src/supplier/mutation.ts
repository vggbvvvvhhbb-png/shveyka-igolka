import type { Notch, PatternPiece, Point, SeamInterface, Segment } from "../pattern/contracts";
import { pointIdentityToleranceMm } from "../pattern/norms";
import { readRegistry } from "../registry/paths";
import { edgeLength, seamSideLength } from "./seam-graph";

/**
 * Мутационный стенд контролёра.
 *
 * Отчёт «ошибок нет» ничего не значит, пока не сказано, **сколько** поломок
 * контролёр поймал. Отчёт без числа — это «проверок не было», а не «всё
 * хорошо»: именно так звучал дефект из отзыва, где ноль блокеров означал
 * ноль сделанной работы.
 *
 * Стенд ломает выкройку намеренно, по одному способу за раз, и смотрит, что
 * скажет контролёр. Четыре класса случаев:
 *
 * - `violation` — выкройка разъехалась: стороны шва разошлись, надсечка
 *   съехала, шов ссылается на несуществующее ребро. Поймать обязательно и
 *   ошибкой; иначе гейт не работает.
 * - `unverifiable` — проверять нечем: граф пуст, источник прибавки снят.
 *   Это не ошибка, но и не «проверено»: контролёр обязан сказать, что
 *   проверки не было. Тишина здесь — тот же дефект, только тихий.
 * - `graph` — из графа вычеркнут шов. Отдельный класс: у контролёра нет
 *   второго источника правды о составе швов, и такой случай он поймать не
 *   может. Класс выделен, чтобы это было видно числом, а не замечанием.
 * - `control` — ничего не сломано. Ложное срабатывание здесь тоже брак:
 *   контролёр, который ругается на верную выкройку, непригоден.
 */

export type MutationLevel = "error" | "warn" | "info";

export type MutationIssue = {
  level: MutationLevel;
  code: string;
  human: string;
};

export type MutationKind = "violation" | "unverifiable" | "graph" | "control";

export type MutationExpectation = "error" | "flagged" | "clean";

export type MutationState = {
  pieces: PatternPiece[];
  seams: SeamInterface[];
};

export type MutationCase = {
  id: string;
  what: string;
  kind: MutationKind;
  expect: MutationExpectation;
  expectCode: string | null;
  /**
   * Применим ли случай к этой форме.
   *
   * Не задано — значит применим. Неприменимый случай в знаменатель DR не
   * входит: не поймать то, чего на этой форме нет, — не вина контролёра. Но он
   * виден в отчёте отдельной строкой: иначе DR можно было бы поднять, просто
   * выкинув неудобные случаи.
   */
  applicable?: boolean;
  /** Почему случай к этой форме неприменим (человеческим языком). */
  notApplicableReason?: string;
  apply: (state: MutationState) => void;
};

export type MutationVerdict =
  | "detected"
  | "wrong-code"
  | "flagged"
  | "silent"
  | "false-positive"
  | "clean";

export type MutationResult = {
  case: MutationCase;
  verdict: MutationVerdict;
  rightCode: boolean;
  observed: MutationIssue[];
};

export function cloneState(state: MutationState): MutationState {
  return structuredClone(state);
}

function outlineAnchors(piece: PatternPiece): Point[] {
  const points: Point[] = [];
  for (const segment of piece.outline) {
    if (segment.kind === "line") points.push(segment.a, segment.b);
    else if (segment.kind === "bezier") points.push(segment.a, segment.b);
    else points.push(segment.center);
  }
  return points;
}

export function pieceCenter(piece: PatternPiece): Point {
  const points = outlineAnchors(piece);
  if (points.length === 0) return { x: 0, y: 0 };
  let x = 0;
  let y = 0;
  for (const point of points) {
    x += point.x;
    y += point.y;
  }
  return { x: x / points.length, y: y / points.length };
}

function scaleSegment(segment: Segment, center: Point, factor: number): Segment {
  const scale = (point: Point): Point => ({
    x: center.x + (point.x - center.x) * factor,
    y: center.y + (point.y - center.y) * factor,
  });
  if (segment.kind === "line") return { ...segment, a: scale(segment.a), b: scale(segment.b) };
  if (segment.kind === "bezier") {
    return {
      ...segment,
      a: scale(segment.a),
      c1: scale(segment.c1),
      c2: scale(segment.c2),
      b: scale(segment.b),
    };
  }
  return { ...segment, center: scale(segment.center), r: segment.r * factor };
}

export function scalePieceInState(state: MutationState, pieceId: string, factor: number): void {
  const index = state.pieces.findIndex((piece) => piece.id === pieceId);
  if (index < 0) throw new Error(`Стенд: детали «${pieceId}» нет в комплекте.`);
  const piece = state.pieces[index];
  const center = pieceCenter(piece);
  state.pieces[index] = {
    ...piece,
    outline: piece.outline.map((segment) => scaleSegment(segment, center, factor)),
  };
}

type NotchRef = {
  pieceId: string;
  pair: string;
  edge: string;
};

function sideNotches(state: MutationState, edges: SeamInterface["edgesA"]): Map<string, NotchRef> {
  const byId = new Map(state.pieces.map((piece) => [piece.id, piece]));
  const result = new Map<string, NotchRef>();
  for (const edge of edges) {
    const piece = byId.get(edge.piece);
    if (!piece) continue;
    for (const notch of piece.notches) {
      if (notch.edge !== edge.edge) continue;
      if (result.has(notch.pair)) continue;
      result.set(notch.pair, { pieceId: piece.id, pair: notch.pair, edge: notch.edge });
    }
  }
  return result;
}

export function findNotchPair(state: MutationState): {
  seam: SeamInterface;
  pair: string;
  a: NotchRef;
  b: NotchRef;
} | null {
  for (const seam of state.seams) {
    const a = sideNotches(state, seam.edgesA);
    const b = sideNotches(state, seam.edgesB);
    for (const [pair, aRef] of a) {
      const bRef = b.get(pair);
      if (bRef) return { seam, pair, a: aRef, b: bRef };
    }
  }
  return null;
}

function findNotch(piece: PatternPiece, ref: NotchRef): Notch | undefined {
  return piece.notches.find((notch) => notch.pair === ref.pair && notch.edge === ref.edge);
}

function pieceOf(state: MutationState, pieceId: string): PatternPiece {
  const piece = state.pieces.find((item) => item.id === pieceId);
  if (!piece) throw new Error(`Стенд: детали «${pieceId}» нет в комплекте.`);
  return piece;
}

function seamOf(state: MutationState, seamId: string | null | undefined): SeamInterface {
  const seam = state.seams.find((item) => item.id === seamId);
  if (!seam) throw new Error(`Стенд: шва «${seamId ?? "—"}» нет в комплекте.`);
  return seam;
}

/**
 * Параметры каталога мутаций — из реестра бюджетов.
 *
 * Величина поломки — метод измерения, а не свойство изделия: она лежит в
 * реестре (`registry/budgets.json`, норма `mutationCatalog`), чтобы правка
 * была видна там же, где лежат остальные нормы.
 */
export type MutationCatalogParams = {
  /** Насколько сдвинута надсечка, мм. */
  notchShiftMm: number;
  /** Насколько укорочено ребро шва, мм. */
  seamShortenMm: number;
  /** Во сколько раз увеличена деталь (поломка слабой амплитуды). */
  scaleFactor: number;
  /** Во сколько раз увеличена деталь (поломка грубой амплитуды). */
  scaleFactorWide: number;
  /** Длина вырожденного ребра, мм. */
  degenerateSegmentMm: number;
};

function numberOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/** Параметры каталога мутаций из реестра. */
export function mutationCatalog(): MutationCatalogParams {
  const budgets = readRegistry<{ norms: Record<string, { value?: unknown }> }>("budgets.json");
  const raw = budgets.norms.mutationCatalog?.value as Partial<MutationCatalogParams> | undefined;
  return {
    notchShiftMm: numberOr(raw?.notchShiftMm, 5),
    seamShortenMm: numberOr(raw?.seamShortenMm, 3),
    scaleFactor: numberOr(raw?.scaleFactor, 1.02),
    scaleFactorWide: numberOr(raw?.scaleFactorWide, 1.05),
    degenerateSegmentMm: numberOr(raw?.degenerateSegmentMm, 0.005),
  };
}

/** Начало сегмента. */
function segmentStartOf(segment: Segment): Point {
  if (segment.kind === "arc") {
    return {
      x: segment.center.x + segment.r * Math.cos(segment.from),
      y: segment.center.y + segment.r * Math.sin(segment.from),
    };
  }
  return segment.a;
}

/** Конец сегмента. */
function segmentEndOf(segment: Segment): Point {
  if (segment.kind === "arc") {
    return {
      x: segment.center.x + segment.r * Math.cos(segment.to),
      y: segment.center.y + segment.r * Math.sin(segment.to),
    };
  }
  return segment.b;
}

/** Индексы кусков ребра в контуре, по порядку. */
function edgeSegments(piece: PatternPiece, edge: string): number[] {
  const indexes: number[] = [];
  piece.outline.forEach((segment, index) => {
    if (segment.name === edge) indexes.push(index);
  });
  return indexes;
}

/**
 * Состояние кривой в ребре — для случая «кривая заменена хордой».
 *
 * - `straight` — в ребре нет кривой: заменять нечего.
 * - `flat` — кривая лежит на хорде: замена ничего не меняет, поломки нет.
 * - `curved` — кривая отходит от хорды: замена меняет геометрию ребра.
 *
 * Случай, который ничего не ломает, в знаменатель DR не годится: поймать
 * нечего, и виноват был бы не контролёр.
 */
type EdgeCurveState = "straight" | "flat" | "curved";

function edgeCurveState(piece: PatternPiece, edge: string): EdgeCurveState {
  const segments = piece.outline.filter((segment) => segment.name === edge);
  if (segments.length === 0) return "straight";
  const curved = segments.some((segment) => segment.kind === "bezier");
  if (!curved) return "straight";
  const start = segmentStartOf(segments[0]);
  const end = segmentEndOf(segments[segments.length - 1]);
  const chord = Math.hypot(end.x - start.x, end.y - start.y);
  if (Math.abs(edgeLength(piece, edge) - chord) <= pointIdentityToleranceMm()) return "flat";
  return "curved";
}

/**
 * Зеркальное отражение детали относительно вертикальной оси через её центр.
 *
 * Отражение настоящее, а не поворот на 180°: у отражённой детали обход
 * контура идёт в другую сторону, и надсечки встают на другие места. Поэтому
 * вместе с геометрией переворачивается и положение надсечек: точка, стоявшая
 * на доле t от начала ребра, после отражения стоит на доле 1 − t. Иначе поломка
 * была бы не той, что бывает в жизни: отражённую деталь в жизни кладут
 * по-другому, и совпадение сторон шва после отражения не сохраняется.
 */
export function mirrorPieceInState(state: MutationState, pieceId: string): void {
  const index = state.pieces.findIndex((piece) => piece.id === pieceId);
  if (index < 0) throw new Error(`Стенд: детали «${pieceId}» нет в комплекте.`);
  const piece = state.pieces[index];
  const center = pieceCenter(piece);
  const mirror = (point: Point): Point => ({ x: 2 * center.x - point.x, y: point.y });

  piece.outline = piece.outline.map((segment) => {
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
    return { ...segment, center: mirror(segment.center), r: segment.r };
  });
  if (piece.grain) {
    piece.grain = { from: mirror(piece.grain.from), to: mirror(piece.grain.to) };
  }
  piece.notches = piece.notches.map((notch) => ({ ...notch, t: 1 - notch.t }));
}

/**
 * Замена ребра кривой на хорду.
 *
 * Меняется именно то ребро, которое входит в шов: хорда вместо кривой
 * меняет длину стороны шва, и это видит проверка парности. Если заменить
 * хордами все кривые детали подряд, шов может не измениться вовсе — а поломка
 * «кривая стала хордой» от этого не перестаёт быть поломкой.
 */
export function replaceEdgeWithChord(state: MutationState, pieceId: string, edge: string): void {
  const piece = pieceOf(state, pieceId);
  const outline = piece.outline;
  const indexes = edgeSegments(piece, edge);
  if (indexes.length === 0) {
    throw new Error(`Стенд: ребра «${edge}» нет в детали «${pieceId}».`);
  }
  const first = indexes[0];
  const last = indexes[indexes.length - 1];
  for (let i = first; i < last; i += 1) {
    if (!indexes.includes(i)) {
      throw new Error(`Стенд: ребро «${edge}» разорвано в контуре — склеить его нельзя.`);
    }
  }
  const start = segmentStartOf(outline[first]);
  const end = segmentEndOf(outline[last]);
  piece.outline = [
    ...outline.slice(0, first),
    { kind: "line", a: start, b: end, name: edge },
    ...outline.slice(last + 1),
  ];
}

/**
 * Изменение длины ребра детали на заданное число миллиметров.
 *
 * Ребро меняется пропорционально, от его начала, а следующий кусок контура
 * начинается там, где кончился изменённый: иначе рвётся замыкание контура, и
 * контролёр ловит не ту поломку, которую подложили.
 *
 * `deltaMm` положителен — ребро длиннее, отрицателен — короче.
 */
export function resizeEdgeInPiece(piece: PatternPiece, edge: string, deltaMm: number): void {
  const outline = piece.outline;
  const indexes = edgeSegments(piece, edge);
  if (indexes.length === 0) {
    throw new Error(`Стенд: ребра «${edge}» нет в детали «${piece.id}».`);
  }
  const first = indexes[0];
  const last = indexes[indexes.length - 1];
  const length = edgeLength(piece, edge);
  if (length + deltaMm <= 0) {
    throw new Error(`Стенд: ребро «${edge}» короче, чем изменяемый кусок.`);
  }
  const factor = (length + deltaMm) / length;
  const anchor = segmentStartOf(outline[first]);
  const scale = (point: Point): Point => ({
    x: anchor.x + (point.x - anchor.x) * factor,
    y: anchor.y + (point.y - anchor.y) * factor,
  });

  const scaled = outline.map((segment, index) => {
    if (!indexes.includes(index)) return segment;
    if (segment.kind === "line") {
      return { ...segment, a: scale(segment.a), b: scale(segment.b) };
    }
    if (segment.kind === "bezier") {
      return {
        ...segment,
        a: scale(segment.a),
        c1: scale(segment.c1),
        c2: scale(segment.c2),
        b: scale(segment.b),
      };
    }
    return segment;
  });

  const nextIndex = (last + 1) % scaled.length;
  const next = scaled[nextIndex];
  const movedEnd = segmentEndOf(scaled[last]);
  scaled[nextIndex] = next.kind === "arc" ? next : { ...next, a: movedEnd };
  piece.outline = scaled;
}

/**
 * Укорочение ребра на `byMm` миллиметров.
 *
 * Ребро укорачивается пропорционально, от его начала, а следующий кусок
 * контура начинается там, где кончился укороченный: иначе рвётся замыкание
 * контура, и контролёр ловит не ту поломку, которую подложили.
 */
export function shortenEdgeInState(
  state: MutationState,
  pieceId: string,
  edge: string,
  byMm: number
): void {
  const piece = pieceOf(state, pieceId);
  resizeEdgeInPiece(piece, edge, -byMm);
}

/**
 * Повтор точки контура: между двумя кусками появляется ребро нулевой длины.
 *
 * Точка повторяется в том смысле, в каком повторяется любой вырожденный
 * кусок: следующий кусок начинается там же, где кончился предыдущий, но
 * между ними стоит ребро, у которого начало и конец совпадают.
 */
export function repeatContourPoint(state: MutationState, pieceId: string): void {
  const piece = pieceOf(state, pieceId);
  const outline = piece.outline;
  const index = outline.findIndex((segment) => segment.kind === "line");
  if (index < 0) {
    throw new Error(`Стенд: в контуре детали «${pieceId}» нет прямого ребра.`);
  }
  const segment = outline[index];
  if (segment.kind !== "line") {
    throw new Error(`Стенд: в контуре детали «${pieceId}» нет прямого ребра.`);
  }
  piece.outline = [
    ...outline.slice(0, index),
    { kind: "line", a: segment.a, b: segment.a, name: segment.name },
    ...outline.slice(index),
  ];
}

/** Волосок в контуре: ребро длиной в доли миллиметра посреди прямого ребра. */
export function addHairSegment(state: MutationState, pieceId: string, mm: number): void {
  const piece = pieceOf(state, pieceId);
  const outline = piece.outline;
  const index = outline.findIndex((segment) => segment.kind === "line");
  if (index < 0) {
    throw new Error(`Стенд: в контуре детали «${pieceId}» нет прямого ребра.`);
  }
  const segment = outline[index];
  if (segment.kind !== "line") {
    throw new Error(`Стенд: в контуре детали «${pieceId}» нет прямого ребра.`);
  }
  const length = Math.hypot(segment.b.x - segment.a.x, segment.b.y - segment.a.y);
  if (length <= mm) {
    throw new Error(`Стенд: ребро детали «${pieceId}» короче волоска.`);
  }
  const dir = { x: (segment.b.x - segment.a.x) / length, y: (segment.b.y - segment.a.y) / length };
  const mid = { x: segment.a.x + dir.x * mm, y: segment.a.y + dir.y * mm };
  piece.outline = [
    ...outline.slice(0, index),
    { kind: "line", a: segment.a, b: mid, name: segment.name },
    { kind: "line", a: mid, b: segment.b, name: segment.name },
    ...outline.slice(index + 1),
  ];
}

export function buildMutationCases(state: MutationState): MutationCase[] {
  const cases: MutationCase[] = [];
  const byId = new Map(state.pieces.map((piece) => [piece.id, piece]));
  const MUTATION = mutationCatalog();

  const arcSeam = state.seams.find(
    (seam) =>
      (seam.mode ?? "arc-length") === "arc-length" &&
      seam.edgesA.length === 1 &&
      seam.edgesB.length === 1
  );

  let edgeA: { piece: string; edge: string } | null = null;
  let edgeB: { piece: string; edge: string } | null = null;
  let pieceA: PatternPiece | undefined;
  let seamId: string | null = null;
  let sideA = 0;
  let sideB = 0;
  let declared = 0;

  if (arcSeam) {
    edgeA = arcSeam.edgesA[0];
    edgeB = arcSeam.edgesB[0];
    pieceA = byId.get(edgeA.piece);
    seamId = arcSeam.id ?? null;
    sideA = seamSideLength(byId, arcSeam.edgesA);
    sideB = seamSideLength(byId, arcSeam.edgesB);
    declared = Math.abs(sideA - sideB);
  }

  if (arcSeam) {
    // edgeA, edgeB, pieceA, seamId гарантированно не null внутри этого блока
    const edgeA_ = edgeA!;
    const edgeB_ = edgeB!;
    const pieceA_ = pieceA!;
    const seamId_ = seamId!;

    cases.push({
      id: "parity:piece-scaled",
      what:
        `деталь «${pieceA_?.name ?? edgeA_.piece}» увеличена на 5 % — ` +
        `стороны шва «${seamId_ ?? "—"}» разошлись`,
      kind: "violation",
      expect: "error",
      expectCode: "SEAM_MISMATCH",
      apply: (target) => scalePieceInState(target, edgeA_.piece, MUTATION.scaleFactorWide),
    });

    cases.push({
      id: "parity:edge-copies",
      what: `ребро «${edgeA_.edge}» объявлено дважды — сторона шва «${seamId_ ?? "—"}» вдвое длиннее`,
      kind: "violation",
      expect: "error",
      expectCode: "SEAM_MISMATCH",
      apply: (target) => {
        const seam = seamOf(target, seamId_);
        seam.edgesA[0].copies = 2;
      },
    });

    cases.push({
      id: "parity:ease-negative",
      what: `прибавка шва «${seamId_ ?? "—"}» объявлена отрицательной (−20 мм)`,
      kind: "violation",
      expect: "error",
      expectCode: "SEAM_MISMATCH",
      apply: (target) => {
        const seam = seamOf(target, seamId_);
        seam.declaredEaseMm = -20;
      },
    });

    cases.push({
      id: "integrity:dangling-edge",
      what: `шов «${seamId_ ?? "—"}» ссылается на несуществующее ребро детали «${edgeB_.piece}»`,
      kind: "violation",
      expect: "error",
      expectCode: "DANGLING_SEAM",
      apply: (target) => {
        const seam = seamOf(target, seamId_);
        seam.edgesB[0].edge = `${edgeB_.edge}-нет-такого-ребра`;
      },
    });

    cases.push({
      id: "graph:ease-source-removed",
      what: `у шва «${seamId_ ?? "—"}» снят источник заявленной прибавки`,
      kind: "unverifiable",
      expect: "flagged",
      expectCode: "SEAM_UNVERIFIABLE",
      apply: (target) => {
        const seam = seamOf(target, seamId_);
        seam.declaredEaseSource = null;
      },
    });

    cases.push({
      id: "graph:correspondence-source-removed",
      what: `у шва «${seamId_ ?? "—"}» снят источник соответствия точек шва`,
      kind: "unverifiable",
      expect: "flagged",
      expectCode: "SEAM_UNVERIFIABLE",
      apply: (target) => {
        const seam = seamOf(target, seamId_);
        seam.correspondenceSource = null;
      },
    });

    cases.push({
      id: "graph:seam-removed",
      what:
        `шов «${seamId_ ?? "—"}» вычеркнут из графа швов — ` +
        "сверка с таблицей соответствия должна это заметить",
      kind: "graph",
      expect: "flagged",
      expectCode: "SEAM_GRAPH_INCOMPLETE",
      apply: (target) => {
        target.seams = target.seams.filter((seam) => seam.id !== seamId_);
      },
    });

    cases.push({
      id: "control:ease-declared",
      what:
        `у шва «${seamId_ ?? "—"}» прибавка объявлена по факту расхождения сторон ` +
        `(${declared.toFixed(2)} мм) — выкройка верная`,
      kind: "control",
      expect: "clean",
      expectCode: null,
      apply: (target) => {
        const seam = seamOf(target, seamId_);
        seam.declaredEaseMm = Number(declared.toFixed(2));
      },
    });

    cases.push({
      id: "control:sides-swapped",
      what: `стороны шва «${seamId_ ?? "—"}» переставлены местами — выкройка верная`,
      kind: "control",
      expect: "clean",
      expectCode: null,
      apply: (target) => {
        const seam = seamOf(target, seamId_);
        const a = seam.edgesA;
        seam.edgesA = seam.edgesB;
        seam.edgesB = a;
      },
    });
  }

  const pair = findNotchPair(state);
  if (pair) {
    const pieceA = byId.get(pair.a.pieceId);
    const lengthA = pieceA ? edgeLength(pieceA, pair.a.edge) : 0;
    const shiftMm = MUTATION.notchShiftMm;

    cases.push({
      id: "notch:shifted",
      what: `надсечка пары «${pair.pair}» сдвинута на ${shiftMm} мм по дуге`,
      kind: "violation",
      expect: "error",
      expectCode: "NOTCH_PAIR",
      apply: (target) => {
        if (lengthA <= 0) throw new Error("Стенд: ребро надсечки не найдено в контуре детали.");
        const piece = pieceOf(target, pair.a.pieceId);
        const notch = findNotch(piece, pair.a);
        if (!notch) throw new Error(`Стенд: надсечки «${pair.pair}» нет на детали.`);
        const delta = shiftMm / lengthA;
        // Надсечка у конца ребра: сдвиг вперёд упёрся бы в конец и ничего бы не
        // сдвинул. Тогда сдвигаем к началу — надсечка сходит с места.
        notch.t = notch.t + delta <= 1 ? notch.t + delta : Math.max(0, notch.t - delta);
      },
    });

    cases.push({
      id: "notch:deleted",
      what: `надсечка пары «${pair.pair}» удалена с одной стороны шва`,
      kind: "violation",
      expect: "error",
      expectCode: "NOTCH_PAIR",
      apply: (target) => {
        const piece = pieceOf(target, pair.b.pieceId);
        piece.notches = piece.notches.filter(
          (notch) => !(notch.pair === pair.b.pair && notch.edge === pair.b.edge)
        );
      },
    });

    cases.push({
      id: "notch:renamed",
      what: `пара надсечек «${pair.pair}» переименована на одной стороне шва`,
      kind: "violation",
      expect: "error",
      expectCode: "NOTCH_PAIR",
      apply: (target) => {
        const piece = pieceOf(target, pair.a.pieceId);
        const notch = findNotch(piece, pair.a);
        if (!notch) throw new Error(`Стенд: надсечки «${pair.pair}» нет на детали.`);
        notch.pair = `${pair.pair}-переименована`;
      },
    });
  }

  // 2. rotate dart 30° — поворот вытачки меняет геометрию контура.
  // Сам поворот сделан в 7b: у вытачки нет поля «угол», поэтому вершина и ножки
  // поворачиваются вокруг центра детали, а состояние выкройки меняется по
  // геометрии, а не по добавленному в прод-тип полю.

  // 3. shorten seam 3mm — укорочение ребра шва на 3 мм
  if (arcSeam) {
    // Укорачиваем ту сторону шва, которая сейчас короче: расхождение сторон
    // тогда растёт, а не сокращается. Иначе укорочение может случайно
    // привести стороны к равенству — и поломка окажется не поломкой.
    const shortenSide = sideA <= sideB ? edgeA! : edgeB!;
    cases.push({
      id: "geometry:seam-shortened",
      what: `ребро «${shortenSide.edge}» укорочено на ${MUTATION.seamShortenMm} мм — сторона шва «${seamId! ?? "—"}» короче`,
      kind: "violation",
      expect: "error",
      expectCode: "SEAM_MISMATCH",
      apply: (target) => {
        shortenEdgeInState(target, shortenSide.piece, shortenSide.edge, MUTATION.seamShortenMm);
      },
    });
  }

  // 3. delete detail — удаление детали из комплекта
  if (arcSeam) {
    cases.push({
      id: "integrity:detail-deleted",
      what: `деталь «${pieceA!.name ?? edgeA!.piece}» удалена из комплекта`,
      kind: "violation",
      expect: "error",
      expectCode: "SEAM_GRAPH_INCOMPLETE",
      apply: (target) => {
        const idx = target.pieces.findIndex((p) => p.id === edgeA!.piece);
        if (idx >= 0) target.pieces.splice(idx, 1);
        target.seams = target.seams.filter(
          (seam) =>
            !seam.edgesA.some((e) => e.piece === edgeA!.piece) &&
            !seam.edgesB.some((e) => e.piece === edgeA!.piece)
        );
      },
    });
  }

  // 4. mirror detail — зеркальное отражение детали
  if (arcSeam) {
    cases.push({
      id: "geometry:detail-mirrored",
      what: `деталь «${pieceA!.name ?? edgeA!.piece}» отражена зеркально`,
      kind: "violation",
      expect: "error",
      expectCode: null,
      apply: (target) => {
        mirrorPieceInState(target, edgeA!.piece);
      },
    });
  }

  // 6. curve→chord — замена кривой шва на хорду
  if (arcSeam) {
    cases.push({
      id: "geometry:curve-to-chord",
      what: `кривая ребра «${edgeA!.edge}» детали «${pieceA!.name ?? edgeA!.piece}» заменена на хорду`,
      kind: "violation",
      expect: "error",
      expectCode: null,
      apply: (target) => {
        replaceEdgeWithChord(target, edgeA!.piece, edgeA!.edge);
      },
    });
  }

  // 7. shift dart — сдвиг вытачки
  if (arcSeam) {
    const pieceWithDart = state.pieces.find((p) => p.darts && p.darts.length > 0);
    if (pieceWithDart && pieceWithDart.darts.length > 0) {
      cases.push({
        id: "geometry:dart-shifted",
        what: `вытачка детали «${pieceWithDart.name}» сдвинута на 5 мм`,
        kind: "violation",
        expect: "error",
        expectCode: "DART_MISMATCH",
        apply: (target) => {
          const piece = pieceOf(target, pieceWithDart.id);
          if (piece.darts && piece.darts.length > 0) {
            const dart = piece.darts[0];
            dart.apex = {
              x: dart.apex.x + 5,
              y: dart.apex.y,
            };
          }
        },
      });
    }
  }

  // 7b. rotate dart 30° — поворот вытачки меняет геометрию контура
  if (arcSeam) {
    const pieceWithDart = state.pieces.find((p) => p.darts && p.darts.length > 0);
    if (pieceWithDart && pieceWithDart.darts.length > 0) {
      cases.push({
        id: "geometry:dart-rotated",
        what: `вытачка детали «${pieceWithDart.name}» повернута на 30°`,
        kind: "violation",
        expect: "error",
        expectCode: "DART_MISMATCH",
        apply: (target) => {
          const piece = pieceOf(target, pieceWithDart.id);
          if (piece.darts && piece.darts.length > 0) {
            const dart = piece.darts[0];
            // Поворот вокруг центра детали: вершина и обе ножки вытачки
            // уезжают вместе, и вытачка оказывается не там, где её ждали.
            // Прод-тип `Dart` для этого менять не нужно: угла у вытачки
            // нет, есть только точки.
            const center = pieceCenter(piece);
            const cos = Math.cos(Math.PI / 6);
            const sin = Math.sin(Math.PI / 6);
            const turn = (point: Point): Point => {
              const dx = point.x - center.x;
              const dy = point.y - center.y;
              return {
                x: center.x + dx * cos - dy * sin,
                y: center.y + dx * sin + dy * cos,
              };
            };
            dart.apex = turn(dart.apex);
            dart.legs = [turn(dart.legs[0]), turn(dart.legs[1])] as [Point, Point];
          }
        },
      });
    }
  }

  // 8. swap upper/under — перестановка сторон шва.
  //
  // Случай убран из каталога: он делал ровно то же, что контрольный
  // `control:sides-swapped` (стороны шва меняются местами), но ожидал от
  // контролёра ошибку. Одно и то же действие не может быть и браком, и
  // нормой — и «перестановка верх и низ изделия» в каталоге гейтов (§8.1)
  // числится не измеряемой: гейта на неё нет.

  // 9. scale ×1.02 — масштаб детали 2% вместо 5%
  if (arcSeam) {
    cases.push({
      id: "parity:piece-scaled-2pct",
      what: `деталь «${pieceA!.name ?? edgeA!.piece}» увеличена на 2 % — стороны шва «${seamId! ?? "—"}» слегка разошлись`,
      kind: "violation",
      expect: "error",
      expectCode: "NOTCH_PAIR",
      apply: (target) => scalePieceInState(target, edgeA!.piece, MUTATION.scaleFactor),
    });
  }

  // 11. duplicate points — повторённая точка в контуре
  if (arcSeam) {
    cases.push({
      id: "topology:duplicate-points",
      what: `в контуре детали «${pieceA!.name ?? edgeA!.piece}» повторилась точка контура`,
      kind: "violation",
      expect: "error",
      expectCode: "CONTOUR_DEGENERATE",
      apply: (target) => {
        repeatContourPoint(target, pieceA!.id);
      },
    });
  }

  // 12. segment 0.1mm — вырожденный сегмент
  if (arcSeam) {
    cases.push({
      id: "topology:degenerate-segment",
      what: `в контуре детали «${pieceA!.name ?? edgeA!.piece}» появился волосок ${MUTATION.degenerateSegmentMm} мм`,
      kind: "violation",
      expect: "error",
      expectCode: "CONTOUR_DEGENERATE",
      apply: (target) => {
        addHairSegment(target, pieceA!.id, MUTATION.degenerateSegmentMm);
      },
    });
  }

  cases.push({
    id: "graph:empty",
    what: "граф швов пуст — парность и надсечки проверять нечем",
    kind: "unverifiable",
    expect: "flagged",
    expectCode: "SEAM_GRAPH_EMPTY",
    apply: (target) => {
      target.seams = [];
    },
  });

  const grainPiece = state.pieces.find((piece) => piece.grain);
  if (grainPiece) {
    cases.push({
      id: "control:grain-moved",
      what: `долевая детали «${grainPiece.name}» сдвинута на 10 мм — швы не тронуты`,
      kind: "control",
      expect: "clean",
      expectCode: null,
      apply: (target) => {
        const piece = pieceOf(target, grainPiece.id);
        piece.grain = {
          from: { ...piece.grain.from },
          to: { x: piece.grain.to.x + 10, y: piece.grain.to.y },
        };
      },
    });
  }

  // Применимость случаев к этой форме.
  //
  // Случай, к которому у формы нет ни графа швов, ни пары надсечек, не может
  // быть пойман — и его нельзя ставить в знаменатель DR: виноват был бы
  // контролёр. Но выкинуть такой случай молча нельзя, иначе DR можно было бы
  // поднять, убрав неудобное: поэтому неприменимые случаи помечены и видны в
  // отчёте отдельной строкой.
  const hasNotchPair = pair !== null;
  for (const item of cases) {
    if (SEAM_CASES.has(item.id)) {
      item.applicable = arcSeam !== null;
      if (!item.applicable) {
        item.notApplicableReason =
          "у формы нет шва с одной стороной на ребро: парность, надсечки и целостность шва не проверяются";
      }
      continue;
    }
    if (NOTCH_CASES.has(item.id)) {
      item.applicable = hasNotchPair;
      if (!item.applicable) {
        item.notApplicableReason =
          "у формы нет пары надсечек в шве: совпадение надсечек не проверяется";
      }
      continue;
    }
    if (item.id === "geometry:detail-mirrored") {
      item.applicable = hasNotchPair;
      if (!item.applicable) {
        item.notApplicableReason =
          "отражённая деталь видна только по надсечкам: без пары надсечек в шве её не поймать";
      }
      continue;
    }
    if (item.id === "geometry:curve-to-chord") {
      const piece = edgeA ? byId.get(edgeA.piece) : undefined;
      const state = piece && edgeA ? edgeCurveState(piece, edgeA.edge) : "straight";
      item.applicable = state === "curved";
      if (state === "straight") {
        item.notApplicableReason = "ребро шва в этой форме прямое: заменять кривую на хорду нечего";
      } else if (state === "flat") {
        item.notApplicableReason = "кривая ребра шва лежит на хорде: замена ничего бы не изменила";
      }
      continue;
    }
    if (item.id === "graph:empty") {
      item.applicable = state.seams.length > 0;
      if (!item.applicable) {
        item.notApplicableReason =
          "графа швов у формы нет и без того: контролёр уже сказал, что проверять нечем";
      }
    }
  }

  return cases;
}

/** Случаи, которым нужен шов с одной стороной на ребро. */
const SEAM_CASES = new Set([
  "parity:piece-scaled",
  "parity:edge-copies",
  "parity:ease-negative",
  "integrity:dangling-edge",
  "graph:ease-source-removed",
  "graph:correspondence-source-removed",
  "graph:seam-removed",
  "control:ease-declared",
  "control:sides-swapped",
  "geometry:seam-shortened",
  "integrity:detail-deleted",
]);

/** Случаи, которым нужна пара надсечек в шве. */
const NOTCH_CASES = new Set(["notch:shifted", "notch:deleted", "notch:renamed"]);

export function judgeMutation(
  expect: MutationExpectation,
  expectCode: string | null,
  issues: MutationIssue[]
): { verdict: MutationVerdict; rightCode: boolean } {
  const errors = issues.filter((issue) => issue.level === "error");
  const marks = issues.filter((issue) => issue.level !== "error");
  const hasCode = (list: MutationIssue[]): boolean =>
    expectCode === null ? list.length > 0 : list.some((issue) => issue.code === expectCode);

  if (expect === "clean") {
    return errors.length > 0
      ? { verdict: "false-positive", rightCode: false }
      : { verdict: "clean", rightCode: true };
  }
  if (expect === "error") {
    if (hasCode(errors)) return { verdict: "detected", rightCode: true };
    if (errors.length > 0) return { verdict: "wrong-code", rightCode: false };
    if (marks.length > 0) return { verdict: "flagged", rightCode: false };
    return { verdict: "silent", rightCode: false };
  }
  if (hasCode(marks) || hasCode(errors)) return { verdict: "detected", rightCode: true };
  if (marks.length > 0 || errors.length > 0) return { verdict: "wrong-code", rightCode: false };
  return { verdict: "silent", rightCode: false };
}

export function measureThreshold(
  probe: (delta: number) => boolean,
  from: number,
  to: number,
  iterations = 20
): number | null {
  if (probe(from)) return from;
  if (!probe(to)) return null;
  let low = from;
  let high = to;
  for (let i = 0; i < iterations; i += 1) {
    const middle = (low + high) / 2;
    if (probe(middle)) high = middle;
    else low = middle;
  }
  return high;
}
