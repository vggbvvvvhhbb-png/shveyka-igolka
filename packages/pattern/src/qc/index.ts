import type { DesignSpec, PatternPiece, QcIssue, QcReport } from "@shveyka/core/pattern/contracts";
import {
  closestPointOnPath,
  pathIsClosed,
  pathLength,
  pathGap,
  segmentLength,
  segmentPointAt,
  segmentTangentAt,
} from "../geometry/path";

/**
 * Контролёр: проверки выкройки кодом.
 *
 * Проверки живут в коде, потому что в миллиметрах LLM врёт уверенно. Модель
 * может объяснить найденное и предложить правку параметров, но не решает,
 * сходятся ли швы.
 *
 * Пороги взяты из книг:
 * - равенство стачиваемых швов — Pivnick, введение (печатная стр. 5):
 *   «See that all parts of the pattern which sew together measure the same
 *   length»;
 * - замкнутость контура — Pivnick, «Common Terms»;
 * - минимальный размах низа — Pivnick, гл. IV (печатная стр. 32): ширина бёдер
 *   плюс 6 дюймов, иначе нужна шлица.
 */

/** Допуск равенства стачиваемых швов, миллиметры. */
export const SEAM_TOLERANCE_MM = 1;

/** Допуск замкнутости контура, миллиметры. */
export const CLOSURE_TOLERANCE_MM = 0.01;

/** Допуск отклонения долевой от перпендикуляра к талии, градусы. */
export const GRAIN_ANGLE_TOLERANCE_DEG = 1;

/** Минимальная ширина низа сверх обхвата бёдер, миллиметры (6″ по Pivnick). */
export const HEM_MIN_EXTRA_MM = 152;

/**
 * Проверка замкнутости контуров.
 *
 * Незамкнутый контур — ошибка построения: по нему нельзя посчитать припуск,
 * и деталь не сошьётся.
 */
export function checkClosed(pieces: PatternPiece[]): QcIssue[] {
  const issues: QcIssue[] = [];
  for (const piece of pieces) {
    if (!pathIsClosed(piece.outline, CLOSURE_TOLERANCE_MM)) {
      const gap = pathGap(piece.outline);
      issues.push({
        level: "error",
        code: "OPEN_CONTOUR",
        human: `Контур детали «${piece.name}» не замкнут: концы расходятся на ${gap.toFixed(2)} мм.`,
        pieces: [piece.id],
        source: { book: "Pivnick 1949", page: 5 },
      });
    }
  }
  return issues;
}

/**
 * Проверка равенства стачиваемых швов.
 *
 * Рёбра с одинаковым именем («бок», «спинка») должны иметь одну длину: это
 * те швы, которые потом сшивают друг с другом. Сравниваются длины кривых, а не
 * хорды: у скруглённого шва хорда короче дуги на миллиметры.
 */
export function walkSeams(pieces: PatternPiece[]): QcIssue[] {
  const issues: QcIssue[] = [];
  const byName = new Map<string, { piece: PatternPiece; length: number }[]>();

  for (const piece of pieces) {
    for (const segment of piece.outline) {
      const name = segment.name;
      if (!name) continue;
      const list = byName.get(name) ?? [];
      list.push({ piece, length: segmentLength(segment) });
      byName.set(name, list);
    }
  }

  for (const [name, list] of byName) {
    if (list.length < 2) continue;
    const lengths = list.map((item) => item.length);
    const min = Math.min(...lengths);
    const max = Math.max(...lengths);
    if (max - min > SEAM_TOLERANCE_MM) {
      issues.push({
        level: "error",
        code: "SEAM_MISMATCH",
        human:
          `Швы «${name}» разной длины: ` +
          list.map((item) => `${item.piece.name} — ${item.length.toFixed(1)} мм`).join("; ") +
          ". Деталь с такой разницей не сойдётся.",
        pieces: list.map((item) => item.piece.id),
        source: { book: "Pivnick 1949", page: 5 },
      });
    }
  }

  return issues;
}

/**
 * Сколько готовых деталей получится из куска.
 *
 * Деталь, вырезанная по сгибу, даёт сразу две; «резать 2» — это ещё две.
 * Для подсчёта талии это важно: у юбки-солнца напечатана одна деталь, а
 * готовых секторов — четыре.
 */
export function cutTotal(piece: PatternPiece): number {
  return piece.cutCount * (piece.onFold ? 2 : 1);
}

/**
 * Проверка суммы по талии.
 *
 * Сумма всех деталей по талии (плюс вытачки) должна давать талию изделия с
 * прибавкой. Если меньше — юбка не наденется, если больше — будет заломить.
 */
export function checkWaistSum(pieces: PatternPiece[], expectedWaistMm: number): QcIssue[] {
  const issues: QcIssue[] = [];
  let sum = 0;
  const used: string[] = [];
  for (const piece of pieces) {
    const factor = cutTotal(piece);
    for (const segment of piece.outline) {
      if (segment.name !== "waist") continue;
      sum += segmentLength(segment) * factor;
      used.push(piece.name);
    }
  }
  if (used.length === 0) return issues;
  if (Math.abs(sum - expectedWaistMm) > SEAM_TOLERANCE_MM) {
    issues.push({
      level: "error",
      code: "WAIST_SUM",
      human:
        `Сумма деталей по талии — ${sum.toFixed(1)} мм, а должно быть ` +
        `${expectedWaistMm.toFixed(1)} мм (обхват талии с прибавкой).`,
      pieces: used,
      source: { book: "Blair 1897", page: 57 },
    });
  }
  return issues;
}

/**
 * Проверка долевой.
 *
 * Долевая обязана быть у каждой детали, и она должна идти поперёк линии талии:
 * кроить «по диагонали» — значит получить растянутое изделие.
 */
export function checkGrain(pieces: PatternPiece[]): QcIssue[] {
  const issues: QcIssue[] = [];
  for (const piece of pieces) {
    const { from, to } = piece.grain;
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    if (length < 10) {
      issues.push({
        level: "error",
        code: "GRAIN",
        human: `У детали «${piece.name}» долевой стрелки почти нет (${length.toFixed(1)} мм).`,
        pieces: [piece.id],
        source: { book: "Pivnick 1949", page: 1 },
      });
      continue;
    }
    const waistIndex = piece.outline.findIndex((segment) => segment.name === "waist");
    if (waistIndex < 0) continue;
    const closest = closestPointOnPath(piece.outline, from);
    const tangent = segmentTangentAt(piece.outline[closest.segmentIndex], closest.t);
    // Долевая должна быть перпендикулярна линии талии в той точке, откуда
    // она проведена: отклонение считаем от 90°.
    const deviation = Math.abs(90 - angleBetween({ x: to.x - from.x, y: to.y - from.y }, tangent));
    if (deviation > GRAIN_ANGLE_TOLERANCE_DEG) {
      issues.push({
        level: "warn",
        code: "GRAIN",
        human:
          `Долевая детали «${piece.name}» отклонена от перпендикуляра к талии ` +
          `на ${deviation.toFixed(1)}° (допуск ${GRAIN_ANGLE_TOLERANCE_DEG}°).`,
        pieces: [piece.id],
        source: { book: "Pivnick 1949", page: 1 },
      });
    }
  }
  return issues;
}

/**
 * Проверка надсечек.
 *
 * Надсечка нужна у каждой пары сшиваемых швов: без неё детали при сборке
 * разъедутся на сантиметры. «Garment without notches is like a road without
 * signposts» (Pivnick).
 *
 * Проверяются только швы: ребро, которое ни с чем не сшивается (линия талии,
 * низ), надсечек не требует.
 */
export function checkNotches(pieces: PatternPiece[]): QcIssue[] {
  const issues: QcIssue[] = [];

  for (const piece of pieces) {
    const seams = piece.seamEdges ?? [];
    for (const edge of seams) {
      const notches = piece.notches.filter((notch) => notch.edge === edge);
      if (notches.length === 0) {
        issues.push({
          level: "warn",
          code: "NOTCHES",
          human: `У шва «${edge}» детали «${piece.name}» нет ни одной надсечки.`,
          pieces: [piece.id],
          source: { book: "Pivnick 1949", page: 63 },
        });
      }
    }
  }

  // Пары надсечек должны быть у всех деталей комплекта: иначе при сборке
  // одна деталь сядет не с той стороны. Сравниваются только детали, у которых
  // есть швы (пояс, пришиваемый к талии, в пару не входит).
  const participants = pieces.filter((piece) => (piece.seamEdges ?? []).length > 0);
  const pairPieces = new Map<string, Set<string>>();
  for (const piece of participants) {
    for (const notch of piece.notches) {
      const set = pairPieces.get(notch.pair) ?? new Set<string>();
      set.add(piece.id);
      pairPieces.set(notch.pair, set);
    }
  }
  for (const [pair, set] of pairPieces) {
    if (set.size > 0 && set.size < participants.length) {
      issues.push({
        level: "warn",
        code: "NOTCHES",
        human: `Пара надсечек «${pair}» стоит не у всех деталей (${set.size} из ${participants.length}).`,
        pieces: participants.map((piece) => piece.id),
        source: { book: "Pivnick 1949", page: 63 },
      });
    }
  }

  return issues;
}

/**
 * Проверка минимальной ширины низа.
 *
 * По Pivnick (гл. IV): «Usually the minimum sweep for comfort is the width of
 * the hip plus 6 inches». Проверка касается прямых юбок; у круглых размах
 * заведомо больше, поэтому правило для них не применяется.
 */
export function checkHemMin(
  pieces: PatternPiece[],
  hipMm: number | undefined,
  silhouette: DesignSpec["silhouette"]
): QcIssue[] {
  if (hipMm === undefined) return [];
  if (silhouette === "circle" || silhouette === "half-circle" || silhouette === "quarter-circle") {
    return [];
  }
  const issues: QcIssue[] = [];
  const required = hipMm + HEM_MIN_EXTRA_MM;
  for (const piece of pieces) {
    const hem = piece.outline.find((segment) => segment.name === "hem");
    if (!hem) continue;
    const sweep = segmentLength(hem);
    if (sweep < required) {
      issues.push({
        level: "warn",
        code: "HEM_MIN",
        human:
          `Размах низа детали «${piece.name}» — ${sweep.toFixed(0)} мм, ` +
          `а для комфорта нужно от ${required.toFixed(0)} мм (обхват бёдер + 152 мм). ` +
          `Без шлицы такая юбка будет задирать.`,
        pieces: [piece.id],
        source: { book: "Pivnick 1949", page: 32 },
      });
    }
  }
  return issues;
}

/**
 * Проверка усадки ткани.
 *
 * Информация, а не ошибка: ткань, которая садится, надо декатировать до
 * раскроя, иначе готовое изделие окажется меньше нужного.
 */
export function checkShrinkage(spec: DesignSpec): QcIssue[] {
  const shrinkage = spec.fabric?.shrinkagePercent ?? 0;
  if (shrinkage <= 0) return [];
  return [
    {
      level: "info",
      code: "SHRINK_WARN",
      human:
        `Ткань даёт усадку около ${shrinkage}%. Декатируйте её до раскроя, ` +
        `иначе готовое изделие окажется меньше расчёта.`,
      pieces: [],
      source: { book: "Fales 1917", page: 48 },
    },
  ];
}

/**
 * Полная проверка выкройки.
 *
 * `expectedWaistMm` — талия изделия с прибавкой: именно та сумма, которую
 * должна дать выкройка.
 */
export function runQc(
  pieces: PatternPiece[],
  spec: DesignSpec,
  expectedWaistMm?: number,
  hipMm?: number
): QcReport {
  const issues: QcIssue[] = [
    ...checkClosed(pieces),
    ...walkSeams(pieces),
    ...checkGrain(pieces),
    ...checkNotches(pieces),
    ...checkHemMin(pieces, hipMm, spec.silhouette),
    ...checkShrinkage(spec),
  ];
  if (expectedWaistMm !== undefined) {
    issues.push(...checkWaistSum(pieces, expectedWaistMm));
  }
  const passed = !issues.some((issue) => issue.level === "error");
  return { issues, passed };
}

/** Длина всего контура детали. */
export function pieceOutlineLength(piece: PatternPiece): number {
  return pathLength(piece.outline);
}

/** Угол между двумя векторами в градусах. */
function angleBetween(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dot = a.x * b.x + a.y * b.y;
  const lenA = Math.hypot(a.x, a.y) || 1;
  const lenB = Math.hypot(b.x, b.y) || 1;
  const cos = Math.max(-1, Math.min(1, dot / (lenA * lenB)));
  return (Math.acos(cos) * 180) / Math.PI;
}

/** Точка на сегменте (переиспользуется в проверках надсечек). */
export function notchPoint(piece: PatternPiece, edge: string, t: number) {
  const segment = piece.outline.find((item) => item.name === edge);
  if (!segment) return undefined;
  return segmentPointAt(segment, t);
}
