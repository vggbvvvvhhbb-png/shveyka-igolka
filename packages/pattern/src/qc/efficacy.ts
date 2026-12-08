import type { DesignSpec, PatternPiece, Point } from "@shveyka/core/pattern/contracts";

import manifestJson from "../../../../registry/manifest.json";
import { buildCircleSkirt, CIRCLE_SKIRT_EASE } from "../recipes/circle-skirt";
import { buildGoredSkirt, GORED_SKIRT_EASE } from "../recipes/gored-skirt";
import { buildIcsSlip, SLIP_EASE } from "../recipes/slip-ics";
import { segmentLength } from "../geometry/path";
import {
  MUTATION_CATALOG,
  GATE_DEMOTE_BELOW_DR,
  GATE_MIN_INJECTIONS,
  DEFAULT_SEAM_ALLOWANCE_MM,
} from "../norms";
import { runQc } from "./index";

/**
 * Первый прогон gate-efficacy (§8.6).
 *
 * Вопрос, на который отвечает этот файл: «сколько дефектов система
 * качества реально ловит?». Пока этого числа не было, у нас были зелёные
 * тесты и гейты — и мусор на выходе. Зелёный CI ничего не значит, если
 * неизвестно, какие дефекты он ловит.
 *
 * Метод: заведомо хорошие выкройки (якоря) кладём под мутации из каталога
 * §8.6 и смотрим, какой гейт сработал.
 *
 * - **DR (detection rate)** — доля мутаций, которые поймал нужный гейт.
 * - **FPR (false positive rate)** — доля заведомо хороших якорей, на которых
 *   гейт сработал впустую.
 *
 * Честная часть методики: при n = 3 инъекции на класс (норматив §8.6 —
 * n ≥ 139) вывод о DR нельзя делать: это шум, а не измерение. Поэтому
 * результат с малой выборкой получает статус `provisional`, а авто-понижение
 * гейта до `metric` (DR < 0.5) применяется только когда инъекций хватает
 * для вывода. Иначе мы бы понизили рабочий гейт по случайности.
 *
 * Вторая честная часть: мутация, которую никто не поймал, — это слепое пятно
 * системы, и оно попадает в отчёт как факт, а не как «ошибка прогона».
 */

const manifest = manifestJson;

/** Якорь: заведомо хорошая выкройка для замера. */
export type Anchor = {
  id: string;
  label: string;
  spec: DesignSpec;
  measurements: Record<string, number>;
};

/** Мутация: подложенный дефект. */
export type Mutation = {
  id: string;
  label: string;
  /** Гейт каталога §8.1, который должен поймать дефект. */
  gate: number | null;
  /** Код проверки, который ожидается. */
  expectedCode: string | null;
  /** Мутация зафиксирована, но её гейт ещё не реализован — измерить нечем. */
  notMeasured?: string;
  apply: (pieces: PatternPiece[]) => PatternPiece[];
};

/* ── Якоря ────────────────────────────────────────────────────────────────── */

/** Юбка-солнце: четыре сектора, круглая талия. */
const circleSpec: DesignSpec = {
  garment: "circle-skirt",
  silhouette: "circle",
  waistFinish: "band",
  dartPlacement: "none",
  sleeve: "none",
  collar: "none",
  closure: "none",
  lengthMm: 600,
  easeProfile: "classic",
  seamAllowanceMm: DEFAULT_SEAM_ALLOWANCE_MM,
};

/** Комбинация ICS 1926: вытачка собирается, деталь с нагрудной вытачкой. */
const slipSpec: DesignSpec = {
  garment: "slip",
  silhouette: "straight",
  waistFinish: "none",
  dartPlacement: "gathered",
  sleeve: "none",
  collar: "none",
  closure: "none",
  lengthMm: 1000,
  easeProfile: "classic",
  seamAllowanceMm: DEFAULT_SEAM_ALLOWANCE_MM,
};

/** Шестиклинная юбка: клинья с поясом. */
const goredSpec: DesignSpec = {
  garment: "gored-skirt",
  silhouette: "gored-6",
  waistFinish: "band",
  dartPlacement: "none",
  sleeve: "none",
  collar: "none",
  closure: "none",
  lengthMm: 700,
  easeProfile: "classic",
  seamAllowanceMm: DEFAULT_SEAM_ALLOWANCE_MM,
};

/** Три якоря: по одному на каждую проверенную ветку построения. */
export const ANCHORS: Anchor[] = [
  {
    id: "circle-skirt",
    label: "юбка-солнце",
    spec: circleSpec,
    measurements: { waist: 700 },
  },
  {
    id: "slip",
    label: "комбинация ICS 1926",
    spec: slipSpec,
    measurements: { bust: 860, hip: 980, underarmToDart: 360 },
  },
  {
    id: "gored-skirt",
    label: "шестиклинная юбка",
    spec: goredSpec,
    measurements: { waist: 700, hip: 1000 },
  },
];

/** Строит детали якоря. */
export function buildAnchor(anchor: Anchor): PatternPiece[] {
  const options = { modernEase: {}, seamAllowanceMm: DEFAULT_SEAM_ALLOWANCE_MM };
  if (anchor.id === "circle-skirt") {
    return buildCircleSkirt("circle", anchor.measurements, anchor.spec, {
      ...options,
      modernEase: { waistMm: CIRCLE_SKIRT_EASE.classic.waistMm },
    });
  }
  if (anchor.id === "slip") {
    return buildIcsSlip(anchor.measurements, anchor.spec, {
      ...options,
      modernEase: { bustMm: SLIP_EASE.classic.bustMm, hipMm: SLIP_EASE.classic.hipMm },
    });
  }
  return buildGoredSkirt(anchor.measurements, anchor.spec, {
    ...options,
    modernEase: {
      waistMm: GORED_SKIRT_EASE.classic.waistMm,
      hipMm: GORED_SKIRT_EASE.classic.hipMm,
    },
  });
}

/* ── Инструменты мутаций ──────────────────────────────────────────────────── */

/** Точка, повёрнутая вокруг центра на угол в градусах. */
function rotate(point: Point, center: Point, degrees: number): Point {
  const rad = (degrees * Math.PI) / 180;
  const dx = point.x - center.x;
  const dy = point.y - center.y;
  return {
    x: center.x + dx * Math.cos(rad) - dy * Math.sin(rad),
    y: center.y + dx * Math.sin(rad) + dy * Math.cos(rad),
  };
}

/** Точка, отражённая по вертикали. */
function mirrorX(point: Point): Point {
  return { x: -point.x, y: point.y };
}

/** Заменяет координаты точек отрезка (для зеркала и масштаба). */
function mapSegment(
  segment: PatternPiece["outline"][number],
  fn: (point: Point) => Point
): PatternPiece["outline"][number] {
  if (segment.kind === "line") return { ...segment, a: fn(segment.a), b: fn(segment.b) };
  if (segment.kind === "bezier") {
    return {
      ...segment,
      a: fn(segment.a),
      c1: fn(segment.c1),
      c2: fn(segment.c2),
      b: fn(segment.b),
    };
  }
  return { ...segment, center: fn(segment.center) };
}

/* ── Каталог мутаций (§8.6) ──────────────────────────────────────────────── */

/** Каталог из §8.6: десять измеренных мутаций плюс две, чей гейт ещё не реализован. */
export const MUTATIONS: Mutation[] = [
  {
    id: "notch-shift-5mm",
    label: "надсечка сдвинута на 5 мм",
    gate: 5,
    expectedCode: "NOTCHES",
    apply: (pieces) =>
      pieces.map((piece) => {
        if (piece.notches.length === 0) return piece;
        const notch = piece.notches[0];
        const edge = piece.outline.find((segment) => segment.name === notch.edge);
        if (!edge) return piece;
        const length = segmentLength(edge);
        if (length === 0) return piece;
        return {
          ...piece,
          notches: piece.notches.map((item, index) =>
            index === 0 ? { ...item, t: item.t + MUTATION_CATALOG.notchShiftMm / length } : item
          ),
        };
      }),
  },
  {
    id: "grain-rotate-30",
    label: "долевая повёрнута на 30°",
    gate: 14,
    expectedCode: "GRAIN",
    apply: (pieces) =>
      pieces.map((piece) => ({
        ...piece,
        grain: {
          from: piece.grain.from,
          to: rotate(piece.grain.to, piece.grain.from, MUTATION_CATALOG.grainRotateDeg),
        },
      })),
  },
  {
    id: "seam-shorten-3mm",
    label: "шов укорочен на 3 мм",
    gate: 1,
    expectedCode: "SEAM_MISMATCH",
    apply: (pieces) => {
      if (pieces.length === 0) return pieces;
      const [first, ...rest] = pieces;
      const outline = first.outline;
      const index = outline.findIndex(
        (segment) => segment.kind === "line" && Boolean(segment.name)
      );
      if (index < 0) return pieces;
      const segment = outline[index];
      if (segment.kind !== "line") return pieces;
      const length = segmentLength(segment);
      if (length <= MUTATION_CATALOG.seamShortenMm) return pieces;
      const ratio = (length - MUTATION_CATALOG.seamShortenMm) / length;
      const moved = {
        x: segment.a.x + (segment.b.x - segment.a.x) * ratio,
        y: segment.a.y + (segment.b.y - segment.a.y) * ratio,
      };
      const nextIndex = (index + 1) % outline.length;
      const next = outline[nextIndex];
      const nextMoved = next.kind === "arc" ? next : { ...next, a: moved };
      const outline2 = [...outline];
      outline2[index] = { ...segment, b: moved };
      outline2[nextIndex] = nextMoved;
      return [{ ...first, outline: outline2 }, ...rest];
    },
  },
  {
    id: "remove-piece",
    label: "деталь убрана из комплекта",
    gate: 5,
    expectedCode: "NOTCHES",
    apply: (pieces) => (pieces.length > 1 ? pieces.slice(1) : pieces),
  },
  {
    id: "double-allowance",
    label: "припуск удвоен",
    gate: 18,
    expectedCode: "ALLOWANCE_COLLAPSE",
    apply: (pieces) =>
      pieces.map((piece) => ({
        ...piece,
        seamAllowance: {
          ...piece.seamAllowance,
          mm: piece.seamAllowance.mm * MUTATION_CATALOG.allowanceMultiplier,
        },
      })),
  },
  {
    id: "mirror-piece",
    label: "деталь отражена по вертикали",
    gate: 1,
    expectedCode: "SEAM_MISMATCH",
    apply: (pieces) =>
      pieces.map((piece, index) =>
        index === 0
          ? {
              ...piece,
              outline: piece.outline.map((segment) => mapSegment(segment, mirrorX)),
              grain: { from: mirrorX(piece.grain.from), to: mirrorX(piece.grain.to) },
            }
          : piece
      ),
  },
  {
    id: "curve-to-chord",
    label: "кривая заменена хордой",
    gate: 17,
    expectedCode: null,
    notMeasured: "гейт 17 (горловина — кривая) в main не реализован: проверять нечем",
    apply: (pieces) =>
      pieces.map((piece) => ({
        ...piece,
        outline: piece.outline.map((segment) =>
          segment.kind === "bezier"
            ? { kind: "line" as const, a: segment.a, b: segment.b, name: segment.name }
            : segment
        ),
      })),
  },
  {
    id: "dart-shift-5mm",
    label: "вытачка сдвинута на 5 мм",
    gate: null,
    expectedCode: "DART_LEGS",
    apply: (pieces) =>
      pieces.map((piece) => {
        if (piece.darts.length === 0) return piece;
        return {
          ...piece,
          darts: piece.darts.map((item, index) =>
            index === 0
              ? {
                  ...item,
                  legs: [
                    item.legs[0],
                    { x: item.legs[1].x + MUTATION_CATALOG.dartShiftMm, y: item.legs[1].y },
                  ],
                }
              : item
          ),
        };
      }),
  },
  {
    id: "swap-upper-under",
    label: "верх и низ изделия переставлены",
    gate: null,
    expectedCode: null,
    notMeasured: "в каталоге нет гейта на перестановку частей изделия (§8.1)",
    apply: (pieces) => {
      if (pieces.length < 2) return pieces;
      const [a, b, ...rest] = pieces;
      return [
        { ...b, id: a.id, name: a.name, pieceNumber: a.pieceNumber },
        { ...a, id: b.id, name: b.name, pieceNumber: b.pieceNumber },
        ...rest,
      ];
    },
  },
  {
    id: "scale-1.02",
    label: "выкройка увеличена на 2%",
    gate: 13,
    expectedCode: null,
    notMeasured: "гейт 13 (детерминизм) проверяет повторяемость, а не масштаб",
    apply: (pieces) =>
      pieces.map((piece) => ({
        ...piece,
        outline: piece.outline.map((segment) =>
          mapSegment(segment, (point) => ({
            x: point.x * MUTATION_CATALOG.scaleFactor,
            y: point.y * MUTATION_CATALOG.scaleFactor,
          }))
        ),
        grain: {
          from: {
            x: piece.grain.from.x * MUTATION_CATALOG.scaleFactor,
            y: piece.grain.from.y * MUTATION_CATALOG.scaleFactor,
          },
          to: {
            x: piece.grain.to.x * MUTATION_CATALOG.scaleFactor,
            y: piece.grain.to.y * MUTATION_CATALOG.scaleFactor,
          },
        },
      })),
  },
  {
    id: "not-wearable",
    label: "изделие не надевается (горловина уже головы)",
    gate: 27,
    expectedCode: null,
    notMeasured: "гейт 27 (изделие надевается) в main не реализован",
    apply: (pieces) =>
      pieces.map((piece) => ({
        ...piece,
        outline: piece.outline.map((segment) =>
          mapSegment(segment, (point) => ({
            x: point.x * MUTATION_CATALOG.wearableScaleFactor,
            y: point.y,
          }))
        ),
      })),
  },
  {
    id: "delta-topology-break",
    label: "топология дельты сломана (деталь пропала из графа)",
    gate: 29,
    expectedCode: null,
    notMeasured: "гейт 29 (топология дельты) требует графа швов — его нет (Б.2)",
    apply: (pieces) => (pieces.length > 2 ? pieces.filter((_, index) => index !== 1) : pieces),
  },
];

/* ── Замер ────────────────────────────────────────────────────────────────── */

/** Что ловит каждый гейт: коды проверок контролёра. */
export const TARGETS: { gate: number | null; codes: string[] }[] = [
  { gate: 1, codes: ["SEAM_MISMATCH"] },
  { gate: 2, codes: ["SLEEVE_EASE"] },
  { gate: 3, codes: ["TROUSERS_INSEAM", "TROUSERS_SIDE", "TROUSERS_CROTCH"] },
  { gate: 5, codes: ["NOTCHES"] },
  { gate: 6, codes: ["OPEN_CONTOUR"] },
  { gate: 14, codes: ["GRAIN"] },
  { gate: 18, codes: ["ALLOWANCE_COLLAPSE"] },
  { gate: null, codes: ["DART_LEGS"] },
];

/** Замер одного гейта. */
export type GateMeasurement = {
  gate: number | null;
  name: string;
  level: string;
  bearing: boolean;
  dr: number | null;
  fpr: number | null;
  /** Сколько инъекций стояло за DR. */
  n: number;
  /** `measured` — выборка достаточна для вывода; `provisional` — нет. */
  status: "measured" | "provisional" | "not-measured";
  /** Гейт понижен до metric: DR ниже 0.5 при достаточной выборке. */
  demoted: boolean;
  note?: string;
};

/** Отчёт по прогону. */
export type EfficacyReport = {
  measuredAt: string;
  anchors: { id: string; label: string; pieces: number }[];
  mutations: {
    id: string;
    label: string;
    gate: number | null;
    measured: boolean;
    detected: boolean;
    note?: string;
  }[];
  gates: GateMeasurement[];
  /** Мутации, которые никто не поймал: слепые пятна системы. */
  blindSpots: string[];
};

/** Прогон: мутации на якорях и замер DR/FPR по гейтам. */
export function runEfficacy(minInjections = GATE_MIN_INJECTIONS): EfficacyReport {
  const built = ANCHORS.map((anchor) => ({ anchor, pieces: buildAnchor(anchor) }));

  const targetOf = (code: string) => TARGETS.find((target) => target.codes.includes(code));

  // FPR: чистые якоря не должны вызывать замеряемые проверки.
  const cleanFired = new Map<string, number>();
  for (const { pieces, anchor } of built) {
    const report = runQc(pieces, anchor.spec, undefined, anchor.measurements.hip);
    for (const target of TARGETS) {
      const fired = report.issues.some((issue) => target.codes.includes(issue.code));
      if (fired) {
        cleanFired.set(target.codes[0], (cleanFired.get(target.codes[0]) ?? 0) + 1);
      }
    }
  }

  // DR: каждая измеренная мутация на каждом якоре.
  const injections = new Map<string, { total: number; detected: number }>();
  const mutationResults: EfficacyReport["mutations"] = [];

  for (const mutation of MUTATIONS) {
    const target = mutation.expectedCode ? targetOf(mutation.expectedCode) : undefined;
    const measurable = Boolean(target);
    let detectedAny = false;
    if (target) {
      for (const { pieces, anchor } of built) {
        const mutated = mutation.apply(pieces);
        const report = runQc(mutated, anchor.spec, undefined, anchor.measurements.hip);
        const detected = report.issues.some((issue) => target.codes.includes(issue.code));
        detectedAny = detectedAny || detected;
        const counter = injections.get(target.codes[0]) ?? { total: 0, detected: 0 };
        counter.total += 1;
        if (detected) counter.detected += 1;
        injections.set(target.codes[0], counter);
      }
    }
    mutationResults.push({
      id: mutation.id,
      label: mutation.label,
      gate: mutation.gate,
      measured: measurable,
      detected: detectedAny,
      note: mutation.notMeasured,
    });
  }

  const gates: GateMeasurement[] = TARGETS.map((target) => {
    const counter = injections.get(target.codes[0]) ?? { total: 0, detected: 0 };
    const dr = counter.total === 0 ? null : counter.detected / counter.total;
    const fpr = built.length === 0 ? null : (cleanFired.get(target.codes[0]) ?? 0) / built.length;
    const catalog =
      target.gate === null ? undefined : manifest.gates.find((item) => item.id === target.gate);
    // Вывод об уровне гейта делаем только при достаточной выборке: иначе мы
    // понизили бы рабочий гейт по шуму (§8.6, норматив n ≥ 139).
    const enough = counter.total >= minInjections;
    const demoted = Boolean(dr !== null && enough && dr < GATE_DEMOTE_BELOW_DR);
    const status: GateMeasurement["status"] =
      dr === null ? "not-measured" : enough ? "measured" : "provisional";
    return {
      gate: target.gate,
      name:
        catalog?.name ??
        (target.gate === null ? `вне каталога: ${target.codes[0]}` : `gate-${target.gate}`),
      level: demoted ? "metric" : (catalog?.level ?? "warn"),
      bearing: catalog?.bearing ?? false,
      dr,
      fpr,
      n: counter.total,
      status,
      demoted,
      note:
        status === "provisional"
          ? `выборка ${counter.total} < ${minInjections}: решение об уровне не принимается`
          : status === "not-measured"
            ? "мутаций этого класса в прогоне не было"
            : target.codes.join(", "),
    };
  });

  return {
    measuredAt: new Date().toISOString().slice(0, 10),
    anchors: built.map(({ anchor, pieces }) => ({
      id: anchor.id,
      label: anchor.label,
      pieces: pieces.length,
    })),
    mutations: mutationResults,
    gates,
    blindSpots: mutationResults
      .filter((mutation) => mutation.measured && !mutation.detected)
      .map((mutation) => mutation.id),
  };
}
