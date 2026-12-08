import type { Notch, PatternPiece, Point, SeamInterface, Segment } from "../pattern/contracts";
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

/** Уровень замечания контролёра. */
export type MutationLevel = "error" | "warn" | "info";

/** Замечание контролёра в том виде, в каком его видит стенд. */
export type MutationIssue = {
  level: MutationLevel;
  code: string;
  human: string;
};

/** Что мутация имитирует. */
export type MutationKind = "violation" | "unverifiable" | "graph" | "control";

/** Ожидаемый исход мутации. */
export type MutationExpectation =
  /** Ошибка: поломка обязана быть поймана. */
  | "error"
  /** Отметка: проверки не было, и это обязано быть сказано. */
  | "flagged"
  /** Тишина: ложное срабатывание недопустимо. */
  | "clean";

/** Комплект, который ломает стенд. */
export type MutationState = {
  pieces: PatternPiece[];
  seams: SeamInterface[];
};

/** Один случай стенда. */
export type MutationCase = {
  /** Короткое имя случая. */
  id: string;
  /** Что делает мутация — по-русски, для отчёта. */
  what: string;
  /** Что мутация имитирует. */
  kind: MutationKind;
  /** Ожидаемый исход. */
  expect: MutationExpectation;
  /** Код замечания, которого ждём; `null` — код не важен. */
  expectCode: string | null;
  /** Применить мутацию к комплекту. */
  apply: (state: MutationState) => void;
};

/** Итог одного случая. */
export type MutationVerdict =
  /** Ожидаемое замечание есть. */
  | "detected"
  /** Поломка поймана, но другим кодом. */
  | "wrong-code"
  /** Ошибка не поймана, но отмечена. */
  | "flagged"
  /** Не отмечено вовсе. */
  | "silent"
  /** Сработало там, где не должно было. */
  | "false-positive"
  /** Контрольный случай: ложного срабатывания нет. */
  | "clean";

/** Результат разбора одного случая. */
export type MutationResult = {
  /** Случай. */
  case: MutationCase;
  /** Что вышло. */
  verdict: MutationVerdict;
  /** Совпал ли код замечания с ожидаемым. */
  rightCode: boolean;
  /** Что сказал контролёр. */
  observed: MutationIssue[];
};

/**
 * Копия комплекта.
 *
 * Мутация не должна трогать исходную выкройку: иначе следующий случай
 * пойдёт по уже испорченной, и числа будут правдой лишь для первого.
 */
export function cloneState(state: MutationState): MutationState {
  return structuredClone(state);
}

/** Опорные точки контура детали — по ним считается центр масштабирования. */
function outlineAnchors(piece: PatternPiece): Point[] {
  const points: Point[] = [];
  for (const segment of piece.outline) {
    if (segment.kind === "line") points.push(segment.a, segment.b);
    else if (segment.kind === "bezier") points.push(segment.a, segment.b);
    else points.push(segment.center);
  }
  return points;
}

/** Центр детали: среднее по опорным точкам контура. */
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

/** Сегмент, растянутый от центра детали. */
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

/**
 * Масштабировать деталь в комплекте.
 *
 * Это правдоподобная поломка: деталь построена по неверной мерке, и все её
 * рёбра стали длиннее на один и тот же процент. Контур остаётся замкнутым,
 * а длины рёбер растут пропорционально — как в настоящей выкройке, а не как
 * при выдуманной порче координат.
 */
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

/** Где стоит надсечка: деталь и имя пары. */
type NotchRef = {
  pieceId: string;
  pair: string;
  edge: string;
};

/** Надсечки стороны шва: имя пары → где она стоит. */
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

/** Первая пара надсечек, у которой есть обе стороны шва. */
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

/** Надсечка детали по паре и ребру. */
function findNotch(piece: PatternPiece, ref: NotchRef): Notch | undefined {
  return piece.notches.find((notch) => notch.pair === ref.pair && notch.edge === ref.edge);
}

/** Деталь комплекта по идентификатору. */
function pieceOf(state: MutationState, pieceId: string): PatternPiece {
  const piece = state.pieces.find((item) => item.id === pieceId);
  if (!piece) throw new Error(`Стенд: детали «${pieceId}» нет в комплекте.`);
  return piece;
}

/** Шов комплекта по имени. */
function seamOf(state: MutationState, seamId: string | null | undefined): SeamInterface {
  const seam = state.seams.find((item) => item.id === seamId);
  if (!seam) throw new Error(`Стенд: шва «${seamId ?? "—"}» нет в комплекте.`);
  return seam;
}

/**
 * Случаи стенда для одного комплекта.
 *
 * Случаи строятся по тому, что есть в комплекте: если в графе нет шва с
 * одной стороной из одного ребра, часть случаев не создаётся, и стенд
 * говорит об этом, а не молчит.
 */
export function buildMutationCases(state: MutationState): MutationCase[] {
  const cases: MutationCase[] = [];
  const byId = new Map(state.pieces.map((piece) => [piece.id, piece]));

  // Шов, у которого каждая сторона — одно ребро: на нём проверяется парность.
  const arcSeam = state.seams.find(
    (seam) =>
      (seam.mode ?? "arc-length") === "arc-length" &&
      seam.edgesA.length === 1 &&
      seam.edgesB.length === 1
  );

  if (arcSeam) {
    const edgeA = arcSeam.edgesA[0];
    const edgeB = arcSeam.edgesB[0];
    const pieceA = byId.get(edgeA.piece);
    const seamId = arcSeam.id ?? null;
    const sideA = seamSideLength(byId, arcSeam.edgesA);
    const sideB = seamSideLength(byId, arcSeam.edgesB);
    const declared = Math.abs(sideA - sideB);

    cases.push({
      id: "parity:piece-scaled",
      what:
        `деталь «${pieceA?.name ?? edgeA.piece}» увеличена на 5 % — ` +
        `стороны шва «${seamId ?? "—"}» разошлись`,
      kind: "violation",
      expect: "error",
      expectCode: "SEAM_MISMATCH",
      apply: (target) => scalePieceInState(target, edgeA.piece, 1.05),
    });

    cases.push({
      id: "parity:edge-copies",
      what: `ребро «${edgeA.edge}» объявлено дважды — сторона шва «${seamId ?? "—"}» вдвое длиннее`,
      kind: "violation",
      expect: "error",
      expectCode: "SEAM_MISMATCH",
      apply: (target) => {
        const seam = seamOf(target, seamId);
        seam.edgesA[0].copies = 2;
      },
    });

    cases.push({
      id: "parity:ease-negative",
      what: `прибавка шва «${seamId ?? "—"}» объявлена отрицательной (−20 мм)`,
      kind: "violation",
      expect: "error",
      expectCode: "SEAM_MISMATCH",
      apply: (target) => {
        const seam = seamOf(target, seamId);
        seam.declaredEaseMm = -20;
      },
    });

    cases.push({
      id: "integrity:dangling-edge",
      what: `шов «${seamId ?? "—"}» ссылается на несуществующее ребро детали «${edgeB.piece}»`,
      kind: "violation",
      expect: "error",
      expectCode: "DANGLING_SEAM",
      apply: (target) => {
        const seam = seamOf(target, seamId);
        seam.edgesB[0].edge = `${edgeB.edge}-нет-такого-ребра`;
      },
    });

    cases.push({
      id: "graph:ease-source-removed",
      what: `у шва «${seamId ?? "—"}» снят источник заявленной прибавки`,
      kind: "unverifiable",
      expect: "flagged",
      expectCode: "SEAM_UNVERIFIABLE",
      apply: (target) => {
        const seam = seamOf(target, seamId);
        seam.declaredEaseSource = null;
      },
    });

    cases.push({
      id: "graph:correspondence-source-removed",
      what: `у шва «${seamId ?? "—"}» снят источник соответствия точек шва`,
      kind: "unverifiable",
      expect: "flagged",
      expectCode: "SEAM_UNVERIFIABLE",
      apply: (target) => {
        const seam = seamOf(target, seamId);
        seam.correspondenceSource = null;
      },
    });

    cases.push({
      id: "graph:seam-removed",
      what:
        `шов «${seamId ?? "—"}» вычеркнут из графа швов — ` +
        "сверка с таблицей соответствия должна это заметить",
      kind: "graph",
      expect: "flagged",
      expectCode: "SEAM_GRAPH_INCOMPLETE",
      apply: (target) => {
        target.seams = target.seams.filter((seam) => seam.id !== seamId);
      },
    });

    cases.push({
      id: "control:ease-declared",
      what:
        `у шва «${seamId ?? "—"}» прибавка объявлена по факту расхождения сторон ` +
        `(${declared.toFixed(2)} мм) — выкройка верная`,
      kind: "control",
      expect: "clean",
      expectCode: null,
      apply: (target) => {
        const seam = seamOf(target, seamId);
        seam.declaredEaseMm = Number(declared.toFixed(2));
      },
    });

    cases.push({
      id: "control:sides-swapped",
      what: `стороны шва «${seamId ?? "—"}» переставлены местами — выкройка верная`,
      kind: "control",
      expect: "clean",
      expectCode: null,
      apply: (target) => {
        const seam = seamOf(target, seamId);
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
    const shiftMm = 10;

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
        notch.t = Math.min(1, notch.t + shiftMm / lengthA);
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

  return cases;
}

/**
 * Разбор исхода мутации.
 *
 * `expect: "error"` — нарушение обязано дать ошибку с нужным кодом;
 * `expect: "flagged"` — контролёр обязан сказать, что проверять нечем
 * (предупреждение или сведение), и не выдать чистый отчёт;
 * `expect: "clean"` — ошибок быть не должно вовсе.
 */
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
  // expect === "flagged"
  if (hasCode(marks) || hasCode(errors)) return { verdict: "detected", rightCode: true };
  if (marks.length > 0 || errors.length > 0) return { verdict: "wrong-code", rightCode: false };
  return { verdict: "silent", rightCode: false };
}

/**
 * Порог обнаружения: минимальное возмущение, которое контролёр замечает.
 *
 * Ищет границу двоичным делением. Предполагается, что при `from` возмущение
 * не замечено, а при `to` — замечено; если это не так, возвращается `null`,
 * и стенд говорит об этом прямо, а не выдаёт выдуманное число.
 */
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
