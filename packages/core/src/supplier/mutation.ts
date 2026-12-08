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

export function buildMutationCases(state: MutationState): MutationCase[] {
  const cases: MutationCase[] = [];
  const byId = new Map(state.pieces.map((piece) => [piece.id, piece]));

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
      apply: (target) => scalePieceInState(target, edgeA_.piece, 1.05),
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

  // 2. rotate dart 30° — поворот вытачки меняет геометрию контура.
  // Сам поворот сделан в 7b: у вытачки нет поля «угол», поэтому вершина и ножки
  // поворачиваются вокруг центра детали, а состояние выкройки меняется по
  // геометрии, а не по добавленному в прод-тип полю.

  // 3. shorten seam 3mm — укорочение ребра шва на 3 мм
  if (arcSeam) {
    cases.push({
      id: "geometry:seam-shortened",
      what: `ребро «${edgeA!.edge}» укоротчено на 3 мм — сторона шва «${seamId! ?? "—"}» короче`,
      kind: "violation",
      expect: "error",
      expectCode: "SEAM_MISMATCH",
      apply: (target) => {
        const piece = pieceOf(target, edgeA!.piece);
        const edgeIdx = piece.outline.findIndex((s) => s.name === edgeA!.edge);
        if (edgeIdx >= 0 && piece.outline[edgeIdx].kind === "line") {
          const seg = piece.outline[edgeIdx];
          const dir = { x: seg.b.x - seg.a.x, y: seg.b.y - seg.a.y };
          const len = Math.hypot(dir.x, dir.y);
          if (len > 3) {
            dir.x /= len;
            dir.y /= len;
            piece.outline[edgeIdx] = {
              ...seg,
              b: { x: seg.b.x - dir.x * 3, y: seg.b.y - dir.y * 3 },
            };
          }
        }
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
        const piece = pieceOf(target, edgeA!.piece);
        const center = pieceCenter(piece);
        piece.outline = piece.outline.map((seg) => {
          if (seg.kind === "line") {
            return {
              ...seg,
              a: { x: 2 * center.x - seg.a.x, y: 2 * center.y - seg.a.y },
              b: { x: 2 * center.x - seg.b.x, y: 2 * center.y - seg.b.y },
            };
          }
          if (seg.kind === "bezier") {
            return {
              ...seg,
              a: { x: 2 * center.x - seg.a.x, y: 2 * center.y - seg.a.y },
              c1: { x: 2 * center.x - seg.c1.x, y: 2 * center.y - seg.c1.y },
              c2: { x: 2 * center.x - seg.c2.x, y: 2 * center.y - seg.c2.y },
              b: { x: 2 * center.x - seg.b.x, y: 2 * center.y - seg.b.y },
            };
          }
          return {
            ...seg,
            center: { x: 2 * center.x - seg.center.x, y: 2 * center.y - seg.center.y },
            r: seg.r,
          };
        });
        if (piece.grain) {
          piece.grain = {
            from: { x: 2 * center.x - piece.grain.from.x, y: 2 * center.y - piece.grain.from.y },
            to: { x: 2 * center.x - piece.grain.to.x, y: 2 * center.y - piece.grain.to.y },
          };
        }
      },
    });
  }

  // 6. curve→chord — замена кривых на хорды
  if (arcSeam) {
    cases.push({
      id: "geometry:curve-to-chord",
      what: `кривые Безье детали «${pieceA!.name ?? edgeA!.piece}» заменены на хорды`,
      kind: "violation",
      expect: "error",
      expectCode: null,
      apply: (target) => {
        const piece = pieceOf(target, edgeA!.piece);
        piece.outline = piece.outline.map((seg) => {
          if (seg.kind === "bezier") {
            return { kind: "line", a: seg.a, b: seg.b, name: seg.name };
          }
          return seg;
        });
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

  // 8. swap upper/under — перестановка верхней и нижней части шва
  if (arcSeam) {
    cases.push({
      id: "topology:swap-upper-under",
      what: `стороны шва «${seamId! ?? "—"}» переставлены местами (upper ↔ under)`,
      kind: "violation",
      expect: "error",
      expectCode: null,
      apply: (target) => {
        const seam = seamOf(target, seamId!);
        const a = seam.edgesA;
        seam.edgesA = seam.edgesB;
        seam.edgesB = a;
      },
    });
  }

  // 9. scale ×1.02 — масштаб детали 2% вместо 5%
  if (arcSeam) {
    cases.push({
      id: "parity:piece-scaled-2pct",
      what: `деталь «${pieceA!.name ?? edgeA!.piece}» увеличена на 2 % — стороны шва «${seamId! ?? "—"}» слегка разошлись`,
      kind: "violation",
      expect: "error",
      expectCode: "NOTCH_PAIR",
      apply: (target) => scalePieceInState(target, edgeA!.piece, 1.02),
    });
  }

  // 10. neck smaller than head — горловина меньше головы
  if (arcSeam) {
    cases.push({
      id: "geometry:neck-smaller-than-head",
      what: `горловина детали «${pieceA!.name ?? edgeA!.piece}» меньше головы — невозможно одеть`,
      kind: "violation",
      expect: "error",
      expectCode: null,
      apply: (target) => {
        const piece = pieceOf(target, edgeA!.piece);
        const neckEdges = piece.outline.filter(
          (s) => s.name?.includes("neck") || s.name?.includes("gorlov")
        );
        if (neckEdges.length > 0 && neckEdges[0].kind === "line") {
          const neckSeg = neckEdges[0] as { kind: "line"; a: Point; b: Point; name?: string };
          const len = Math.hypot(neckSeg.b.x - neckSeg.a.x, neckSeg.b.y - neckSeg.a.y);
          if (len > 5) {
            const dir = {
              x: (neckSeg.b.x - neckSeg.a.x) / len,
              y: (neckSeg.b.y - neckSeg.a.y) / len,
            };
            piece.outline = piece.outline.map((seg) =>
              seg === neckEdges[0]
                ? { ...seg, b: { x: neckSeg.b.x + dir.x * 10, y: neckSeg.b.y + dir.y * 10 } }
                : seg
            );
          }
        }
      },
    });
  }

  // 11. duplicate points — дубль точек в контуре
  if (arcSeam) {
    cases.push({
      id: "topology:duplicate-points",
      what: `в контуре детали «${pieceA!.name ?? edgeA!.piece}» появились дубль точек`,
      kind: "violation",
      expect: "error",
      expectCode: null,
      apply: (target) => {
        const piece = pieceOf(target, edgeA!.piece);
        const firstSeg = piece.outline[0];
        if (firstSeg && firstSeg.kind === "line") {
          const mid = {
            x: (firstSeg.a.x + firstSeg.b.x) / 2,
            y: (firstSeg.a.y + firstSeg.b.y) / 2,
          };
          piece.outline = [
            { kind: "line", a: firstSeg.a, b: mid, name: firstSeg.name },
            { kind: "line", a: mid, b: firstSeg.b, name: firstSeg.name },
            ...piece.outline.slice(1),
          ];
        }
      },
    });
  }

  // 12. segment 0.1mm — вырожденный сегмент
  if (arcSeam) {
    cases.push({
      id: "topology:degenerate-segment",
      what: `в контуре детали «${pieceA!.name ?? edgeA!.piece}» появился сегмент 0.1 мм`,
      kind: "violation",
      expect: "error",
      expectCode: null,
      apply: (target) => {
        const piece = pieceOf(target, edgeA!.piece);
        const firstSeg = piece.outline[0];
        if (firstSeg && firstSeg.kind === "line") {
          const dir = { x: firstSeg.b.x - firstSeg.a.x, y: firstSeg.b.y - firstSeg.a.y };
          const len = Math.hypot(dir.x, dir.y);
          if (len > 0.2) {
            dir.x /= len;
            dir.y /= len;
            const microEnd = { x: firstSeg.a.x + dir.x * 0.1, y: firstSeg.a.y + dir.y * 0.1 };
            piece.outline = [
              { kind: "line", a: firstSeg.a, b: microEnd, name: firstSeg.name },
              { kind: "line", a: microEnd, b: firstSeg.b, name: firstSeg.name },
              ...piece.outline.slice(1),
            ];
          }
        }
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
