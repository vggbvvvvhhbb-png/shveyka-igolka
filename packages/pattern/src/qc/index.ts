import type {
  DesignSpec,
  PatternPiece,
  QcIssue,
  QcReport,
  SeamInterface,
  Segment,
  SizeLimits,
} from "@shveyka/core/pattern/contracts";
import {
  checkSeamGraph,
  declaredSeamPairs,
  seamSideLength,
  type DeclaredSeamSide,
} from "@shveyka/core/supplier/seam-graph";
import { checkContourHealth } from "@shveyka/core/pattern/contour";
import {
  RIGHT_ANGLE_DEG,
  STRAIGHT_ANGLE_DEG,
  angleBetweenDeg,
  closestPointOnPath,
  pathIsClosed,
  pathLength,
  pathGap,
  segmentLength,
  segmentPointAt,
  segmentTangentAt,
} from "../geometry/path";
import { pathSelfIntersects, pathTouchesItself } from "../geometry/offset";
import { baseEdgeName } from "../geometry/split";
import { buildPieceAllowance, hasAllowance } from "../export/svg";
import { checkCurves, checkLapelNotch, checkNeckAngle } from "./geometry";
import { checkAllowanceTooWide } from "./allowance";
import { checkProportionStatuses } from "./proportions";
import { checkTrouserSeams } from "./trousers";
import { checkCompleteness } from "./completeness";
import { checkClassRequirements } from "./class-requirements";

/**
 * Гейт provenance живёт рядом с контролёром, но проверяет не геометрию, а
 * выгрузку: без provenance файл не отдаём (гейт 26, §3.3).
 */
export { checkProvenance, withProvenanceGate } from "./provenance";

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

import {
  CLOSURE_TOLERANCE_MM,
  DART_LEGS_TOLERANCE_MM,
  GRAIN_ANGLE_TOLERANCE_DEG,
  GRAIN_CROSS_THRESHOLD_DEG,
  GRAIN_EPSILON_DEG,
  GRAIN_MIN_ARROW_MM,
  HEM_MIN_EXTRA_MM,
  PLEAT_FABRIC_MULTIPLIER,
  PLEAT_TOLERANCE_MM,
  SEAM_TOLERANCE_MM,
  WAIST_SUM_TOLERANCE_MM,
  capEaseFor,
} from "../norms";

// Допуски контролёра живут в registry/budgets.json: в коде остались ссылки
// на записи реестра, чтобы у каждого числа был источник (конституция V5.1,
// инвариант 27; дефект A7).
export {
  CLOSURE_TOLERANCE_MM,
  DART_LEGS_TOLERANCE_MM,
  GRAIN_ANGLE_TOLERANCE_DEG,
  GRAIN_CROSS_THRESHOLD_DEG,
  GRAIN_EPSILON_DEG,
  GRAIN_MIN_ARROW_MM,
  HEM_MIN_EXTRA_MM,
  PLEAT_FABRIC_MULTIPLIER,
  PLEAT_TOLERANCE_MM,
  SEAM_TOLERANCE_MM,
  WAIST_SUM_TOLERANCE_MM,
};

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
 * Проверка равенства стачиваемых швов по **объявленным парам**.
 *
 * Пара швов — это объявление рецепта: ребро, которое деталь назвала швом
 * (`seamEdges`), и то же имя у другой детали. Проверяются длины кривых, а не
 * хорды: у скруглённого шва хорда короче дуги на миллиметры.
 *
 * Механизм — запасной. Если у выкройки есть граф швов, парность считает он
 * (`checkSeamGraph`), и эта проверка не запускается: две правды о швах
 * разойдутся, и одна из них станет молчащей. Граф — единственный источник
 * истины, когда он есть.
 *
 * Правило «пара по объявлению», а не «пара по совпадению имени»: имя ребра —
 * подпись, а не приговор. Сравнение по совпадению давало ложные ошибки там,
 * где шва нет вовсе (каждая восьмая хорошая выкройка получала ошибку шва),
 * и молчало там, где шов есть, но назван по-разному.
 */
export function walkSeams(pieces: PatternPiece[]): QcIssue[] {
  const issues: QcIssue[] = [];
  const byId = new Map(pieces.map((piece) => [piece.id, piece]));

  for (const pair of declaredSeamPairs(pieces)) {
    const lengthA = seamSideLength(byId, sideRefs(pair.a));
    const lengthB = seamSideLength(byId, sideRefs(pair.b));
    const min = Math.min(lengthA, lengthB);
    const max = Math.max(lengthA, lengthB);
    if (max - min > SEAM_TOLERANCE_MM) {
      issues.push({
        level: "error",
        code: "SEAM_MISMATCH",
        human:
          `Швы «${pair.base}» разной длины: ` +
          `${pair.a.piece.name} — ${lengthA.toFixed(1)} мм; ${pair.b.piece.name} — ${lengthB.toFixed(1)} мм. ` +
          "Деталь с такой разницей не сойдётся.",
        pieces: [pair.a.piece.id, pair.b.piece.id],
        source: { book: "Pivnick 1949", page: 5 },
      });
    }
  }

  return issues;
}

/**
 * Ссылки на рёбра стороны шва — в том же виде, что и в графе швов.
 *
 * Сторона детали, кроющейся по сгибу, встречается в изделии дважды: кратность
 * берётся та же, что и в графе, иначе запасной путь и граф считали бы разное.
 */
function sideRefs(side: DeclaredSeamSide): { piece: string; edge: string; copies: number }[] {
  const copies = side.piece.onFold ? 2 : 1;
  return side.edges.map((edge) => ({ piece: side.piece.id, edge, copies }));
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
 * Проверка линии припуска.
 *
 * Припуск строится смещением контура, и на некоторых деталях смещение
 * ломается: припуск по ребру больше, чем позволяет геометрия (у круглой
 * юбки — больше радиуса дуги талии), либо линия припуска пересекает сама
 * себя. На печати это и есть «линии, которые лезут друг на друга», и кроить
 * по такой выкройке нельзя.
 *
 * Проверяется ровно та линия, которая пойдёт в чертёж: припуск строится тем
 * же кодом, что и в PDF.
 */
export function checkAllowance(pieces: PatternPiece[]): QcIssue[] {
  const issues: QcIssue[] = [];

  for (const piece of pieces) {
    if (!hasAllowance(piece)) continue;
    let allowance;
    try {
      allowance = buildPieceAllowance(piece);
    } catch (cause) {
      issues.push({
        level: "error",
        code: "ALLOWANCE_COLLAPSE",
        human:
          `У детали «${piece.name}» припуск на швы построить нельзя: ` +
          `${cause instanceof Error ? cause.message : "вырожденный контур"}. ` +
          `Уменьшите припуск или проверьте мерки.`,
        pieces: [piece.id],
      });
      continue;
    }
    // Пересечение и касание — разные поломки, и ловятся они по-разному.
    //
    // Пересечение — это петля в линии припуска: вырезать по ней нельзя.
    // Касание — это узкий клин, который образуется на вытачке, когда припуск
    // шире вытачки: линия припуска смыкается сама с собой в вершине вытачки.
    // Такой припуск кроится (вытачка с припуском складывается и подрезается),
    // и он остаётся видимым замечанием, а не запретом на выгрузку.
    if (pathSelfIntersects(allowance)) {
      issues.push({
        level: "error",
        code: "ALLOWANCE_COLLAPSE",
        human:
          `У детали «${piece.name}» линия припуска пересекает сама себя: ` +
          `припуск на швы слишком велик для этой детали. Уменьшите припуск.`,
        pieces: [piece.id],
      });
      continue;
    }
    if (pathTouchesItself(allowance)) {
      issues.push({
        level: "warn",
        code: "ALLOWANCE_TOUCH",
        human:
          `У детали «${piece.name}» линия припуска смыкается сама с собой — ` +
          `так бывает на вытачках, где припуск шире вытачки. Кроить можно, ` +
          `но этот узел стоит проверить: лишнюю полоску припуска у вытачки подрежьте.`,
        pieces: [piece.id],
      });
    }
  }

  return issues;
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
      // Имя ребра талии может быть уточнённым («waist-front», «waist-back»):
      // полочка и спинка не сшиваются друг с другом по талии, поэтому имена
      // у них разные, а талия у них одна и та же.
      if (!segment.name || !baseEdgeName(segment.name).startsWith("waist")) continue;
      sum += segmentLength(segment) * factor;
      used.push(piece.name);
    }
  }
  if (used.length === 0) return issues;
  if (Math.abs(sum - expectedWaistMm) > WAIST_SUM_TOLERANCE_MM) {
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
 * Долевая обязана быть у каждой детали, и она должна идти перпендикулярно
 * линии талии: кроить «по диагонали» — значит получить растянутое изделие.
 *
 * Эталон — ребро талии, а не «ближайшая к долевой точка контура»: раньше
 * касательная бралась от того ребра, чья точка случайно оказалась ближе
 * всего, и проверка была инвертирована (правильную деталь ругало на 84°,
 * а поперёк талии проходило с отклонением 3°).
 *
 * Долевая может начинаться в любой точке детали — сравнение идёт с талией,
 * а не с началом стрелки.
 */
export function checkGrain(pieces: PatternPiece[]): QcIssue[] {
  const issues: QcIssue[] = [];
  for (const piece of pieces) {
    const { from, to } = piece.grain;
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    if (length < GRAIN_MIN_ARROW_MM) {
      issues.push({
        level: "error",
        code: "GRAIN",
        human: `У детали «${piece.name}» долевой стрелки почти нет (${length.toFixed(1)} мм).`,
        pieces: [piece.id],
        source: { book: "Pivnick 1949", page: 1 },
      });
      continue;
    }
    const reference = grainReferenceEdge(piece);
    if (!reference) {
      // Молчать здесь нельзя: деталь без ребра талии — это слепая зона
      // проверки, и человек должен знать, что долевую никто не сверял.
      issues.push({
        level: "warn",
        code: "GRAIN",
        human:
          `У детали «${piece.name}» нет ребра «талия» — долевую не с чем сравнить. ` +
          `Добавьте талию на контур детали или укажите, относительно чего её проверять.`,
        pieces: [piece.id],
        source: { book: "Pivnick 1949", page: 1 },
      });
      continue;
    }
    const tangent = segmentTangentAt(reference.segment, reference.t);
    const angle = angleBetweenDeg({ x: to.x - from.x, y: to.y - from.y }, tangent);
    // Отклонение от нужного направления: от перпендикуляра или от параллели.
    const deviation = reference.perpendicular
      ? Math.abs(RIGHT_ANGLE_DEG - angle)
      : Math.min(angle, STRAIGHT_ANGLE_DEG - angle);
    if (deviation <= GRAIN_ANGLE_TOLERANCE_DEG) continue;
    const level = deviation > GRAIN_CROSS_THRESHOLD_DEG + GRAIN_EPSILON_DEG ? "error" : "warn";
    issues.push({
      level,
      code: "GRAIN",
      human:
        level === "error"
          ? `Долевая детали «${piece.name}» лежит поперёк талии ` +
            `(отклонение ${deviation.toFixed(1)}°). Кроить нельзя: ткань растянется. ` +
            `Исправьте построение детали.`
          : `Долевая детали «${piece.name}» отклонена от перпендикуляра к талии ` +
            `на ${deviation.toFixed(1)}° (допуск ${GRAIN_ANGLE_TOLERANCE_DEG}°).`,
      pieces: [piece.id],
      source: { book: "Pivnick 1949", page: 1 },
    });
  }
  return issues;
}

/**
 * Ребро-эталон долевой и точка, в которой берётся касательная.
 *
 * По умолчанию эталон — ребро «талия», и долевая должна идти перпендикулярно
 * ему. Деталь может объявить другое ребро (`grainReference`): пояс и тесьма
 * кроятся вдоль нити, и для них эталон параллельный.
 *
 * Имя ребра ищется по базовому имени с уточнением: «талия» спинки лифа
 * называется «waist-back», а полочки — «waist». Раньше эталон искался только
 * по точному имени, и детали с уточнённым именем выпадали из проверки
 * целиком: контролёр писал «не с чем сравнить» и не проверял ничего.
 */
function grainReferenceEdge(
  piece: PatternPiece
): { segment: Segment; t: number; perpendicular: boolean } | null {
  const wanted = piece.grainReference?.edge ?? "waist";
  const perpendicular = piece.grainReference?.perpendicular ?? true;
  const candidates = piece.outline.filter((segment) => {
    if (!segment.name) return false;
    const base = baseEdgeName(segment.name);
    return base === wanted || base.startsWith(`${wanted}-`);
  });
  if (candidates.length === 0) return null;
  // Касательная берётся у того куска ребра, откуда проведена долевая.
  let best: { segment: Segment; t: number; distance: number } | null = null;
  for (const segment of candidates) {
    const closest = closestPointOnPath([segment], piece.grain.from);
    if (!best || closest.distance < best.distance) {
      best = { segment, t: closest.t, distance: closest.distance };
    }
  }
  if (!best) return null;
  return { segment: best.segment, t: best.t, perpendicular };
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
      const notches = piece.notches.filter(
        (notch) => baseEdgeName(notch.edge) === baseEdgeName(edge)
      );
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
 * the hip plus 6 inches». Проверка касается замкнутых низовых изделий без
 * переда-застёжки; у круглых размах заведомо больше, поэтому правило для них
 * не применяется. Жакет с застёжкой освобождён (путь надевания, G7).
 *
 * Размах считается по **всему изделию**, а не по одной детали: низ
 * клиньевой юбки собран из N клиньев, и проверка каждого по отдельности
 * давала бы ложное предупреждение («низ клинья 199 мм, а нужно 1132 мм»),
 * хотя по изделию в сумме размах нужный.
 */
export function checkHemMin(
  pieces: PatternPiece[],
  hipMm: number | undefined,
  silhouette: DesignSpec["silhouette"],
  spec?: DesignSpec
): QcIssue[] {
  if (hipMm === undefined) return [];
  if (silhouette === "circle" || silhouette === "half-circle" || silhouette === "quarter-circle") {
    return [];
  }
  // Комбинация — не юбка: её низ не размах, а обхват, и правило «бёдра плюс
  // 6 дюймов» к ней не относится.
  if (spec?.garment === "slip") return [];
  // У брюк низ — измеренная ширина штанины, а не размах: по книге «Measure
  // any desired width for the bottom of the trouser» (Pivnick 1949, стр. 261).
  // Требование «бёдра плюс 6 дюймов» к ним не относится.
  if (spec?.garment === "trousers") return [];
  // Жакет с застёжкой — путь надевания через застёжку (G7), размах низа не
  // ограничивается правилом юбки.
  if ((spec?.garment === "jacket" || spec?.garment === "coat") && spec?.closure !== "none") {
    return [];
  }
  const issues: QcIssue[] = [];
  const required = hipMm + HEM_MIN_EXTRA_MM;

  // Детали, у которых есть низ: их низы и образуют размах изделия.
  const hemPieces = pieces.filter((piece) =>
    piece.outline.some((segment) => segment.name && baseEdgeName(segment.name) === "hem")
  );
  if (hemPieces.length === 0) return [];

  // Низ может состоять из нескольких кусков (после клёша) — считаем их все.
  const sweep = hemPieces.reduce(
    (sum, piece) =>
      sum +
      piece.outline
        .filter((segment) => segment.name && baseEdgeName(segment.name) === "hem")
        .reduce((inner, segment) => inner + segmentLength(segment), 0),
    0
  );
  if (sweep === 0) return [];
  if (sweep < required) {
    // Существительное из ярлыка класса, не «юбка» hardcoded
    const classLabel = spec?.garmentClass
      ? (() => {
          const { GARMENT_CLASSES } = require("@shveyka/core/pattern/garmentClass");
          return GARMENT_CLASSES[spec.garmentClass as keyof typeof GARMENT_CLASSES]?.label ?? "изделие";
        })()
      : "изделие";
    issues.push({
      level: "warn",
      code: "HEM_MIN",
      human:
        `Размах низа ${classLabel} — ${sweep.toFixed(0)} мм, ` +
        `а для комфорта нужно от ${required.toFixed(0)} мм (обхват бёдер + ${HEM_MIN_EXTRA_MM} мм). ` +
        `Без шлицы такое ${classLabel.toLowerCase()} будет задирать.`,
      pieces: hemPieces.map((piece) => piece.id),
      source: { book: "Pivnick 1949", page: 32 },
    });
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
 * Проверка ног вытачки.
 *
 * Ноги вытачки должны быть равны: короткая нога означает, что вытачка
 * вычерчена неровно и на сгибе получится перекос. Blair и Zeisler требуют
 * равных ног, а книжные вытачки «вдвое уже к низу» — это уже про раскладку
 * вытачки, а не про её ноги.
 *
 * Собираемая вытачка — исключение: разницу ног съедает сборка. Так кроется
 * комбинация ICS (1926, стр. 5): передняя вытачка наклонена на дюйм, чтобы
 * комбинация «сидела», и собрана нитками, а не заутюжена.
 */
export function checkDartLegs(pieces: PatternPiece[]): QcIssue[] {
  const issues: QcIssue[] = [];
  for (const piece of pieces) {
    for (const [index, dart] of piece.darts.entries()) {
      if (dart.gathered) continue;
      // Книжная вытачка с намеренно разными ногами (Pivnick 1949, стр. 22) —
      // её равенство ног не требуется.
      if (dart.asymmetric) continue;
      const [legA, legB] = dart.legs;
      const lengthA = Math.hypot(legA.x - dart.apex.x, legA.y - dart.apex.y);
      const lengthB = Math.hypot(legB.x - dart.apex.x, legB.y - dart.apex.y);
      if (Math.abs(lengthA - lengthB) > DART_LEGS_TOLERANCE_MM) {
        issues.push({
          level: "error",
          code: "DART_LEGS",
          human:
            `Ноги вытачки №${index + 1} детали «${piece.name}» разной длины: ` +
            `${lengthA.toFixed(1)} мм и ${lengthB.toFixed(1)} мм. Вытачка вычерчена неровно, ` +
            `на сгибе получится перекос.`,
          pieces: [piece.id],
          source: { book: "Zeisler 1917", page: 26 },
        });
      }
    }
  }
  return issues;
}

/**
 * Посадка оката: окат минус проймы, мм.
 *
 * Считается по **интерфейсу**: окат рукава сшивается с проймами переда и
 * спинки вместе, поэтому пройма — это сумма обеих сторон, а не одна деталь.
 * Именно поэтому «двухшовный рукав = сумма»: окат в 20 мм и пройма в 20 мм
 * при одностороннем сравнении дают посадку 0 мм, а по факту рукав не влезет.
 *
 * `null` — посадку считать нечем: нет оката или нет проймы.
 */
export function sleeveEaseMm(
  pieces: PatternPiece[]
): { ease: number; cap: number; armhole: number } | null {
  let cap = 0;
  let armhole = 0;
  let hasCap = false;
  let hasArmhole = false;

  for (const piece of pieces) {
    for (const segment of piece.outline) {
      if (segment.name === "sleeveCap") {
        cap += segmentLength(segment);
        hasCap = true;
      } else if (segment.name && segment.name.startsWith("armhole")) {
        armhole += segmentLength(segment);
        hasArmhole = true;
      }
    }
  }

  if (!hasCap || !hasArmhole) return null;
  return { ease: cap - armhole, cap, armhole };
}

/**
 * Проверка посадки оката.
 *
 * По Pivnick (гл. X, стр. 115): посадка рукава — от 1¼ до 2 дюймов
 * (32–50 мм); для жёстких тканей минимум 1⅛ дюйма (29 мм). Если посадки
 * меньше, окат либо не влезет, либо придётся увеличивать высоту оката;
 * если больше — рукав соберётся в складку у проймы.
 *
 * Окат и пройма сравниваются по длине дуги, а не по хорде.
 */
export function checkSleeveEase(pieces: PatternPiece[], spec: DesignSpec): QcIssue[] {
  const issues: QcIssue[] = [];

  const measured = sleeveEaseMm(pieces);
  if (!measured) return issues;

  // Норма посадки — по классу ткани из registry/ease-tables/cap-ease.json:
  // жёсткая ткань не тянется, поэтому окат в неё влезает с меньшей посадкой.
  const stretch = spec.fabric?.stretch;
  const rigid = stretch === "none";
  const easeNorm = capEaseFor(stretch);
  const minEase = easeNorm.minMm;

  const { ease } = measured;
  const capPieces: string[] = [];
  const armholePieces: string[] = [];
  for (const piece of pieces) {
    for (const segment of piece.outline) {
      if (segment.name === "sleeveCap") capPieces.push(piece.id);
      else if (segment.name && segment.name.startsWith("armhole")) armholePieces.push(piece.id);
    }
  }

  if (ease < minEase) {
    issues.push({
      level: "warn",
      code: "SLEEVE_EASE",
      human:
        `Посадка оката — ${ease.toFixed(0)} мм, а нужно от ${minEase} мм ` +
        `(${rigid ? "жёсткая ткань" : "обычная ткань"}). Рукав не влезет в пройму: ` +
        `либо увеличьте высоту оката, либо возьмите другую ткань.`,
      pieces: [...capPieces, ...armholePieces],
      source: { book: "Pivnick 1949", page: 115 },
    });
  } else if (ease > easeNorm.maxMm) {
    issues.push({
      level: "warn",
      code: "SLEEVE_EASE",
      human:
        `Посадка оката — ${ease.toFixed(0)} мм, а больше ${easeNorm.maxMm} мм уже не посадка, ` +
        `а запас: у проймы соберётся складка.`,
      pieces: [...capPieces, ...armholePieces],
      source: { book: "Pivnick 1949", page: 115 },
    });
  }

  return issues;
}

/**
 * Проверка метража плиссировки.
 *
 * По Pivnick (стр. 96): «three times the width of the pleat times the number
 * of pleats» — на каждую складку идёт троекратная ширина ткани, потому что
 * складка втрое сложена. Значит, длина ребра со складками должна равняться
 * ширине складки, умноженной на их количество, а ткани уйдёт втрое больше.
 */
export function checkPleatMath(pieces: PatternPiece[]): QcIssue[] {
  const issues: QcIssue[] = [];
  for (const piece of pieces) {
    const pleats = piece.pleats;
    if (!pleats) continue;
    const edge = piece.outline.find((segment) => segment.name === pleats.edge);
    if (!edge) continue;
    const length = segmentLength(edge);
    const expected = pleats.widthMm * pleats.count;
    if (Math.abs(length - expected) > PLEAT_TOLERANCE_MM) {
      issues.push({
        level: "warn",
        code: "PLEAT_MATH",
        human:
          `На ребре «${pleats.edge}» детали «${piece.name}» ${length.toFixed(0)} мм, ` +
          `а по складкам должно быть ${expected.toFixed(0)} мм ` +
          `(${pleats.count} × ${pleats.widthMm.toFixed(0)} мм). ` +
          `Ткани уйдёт ${(expected * PLEAT_FABRIC_MULTIPLIER).toFixed(0)} мм.`,
        pieces: [piece.id],
        source: { book: "Pivnick 1949", page: 96 },
      });
    }
  }
  return issues;
}

/**
 * Проверка размерных ограничений рецепта.
 *
 * У книжных кроёв бывают честные пределы: комбинация ICS (1926) рассчитана
 * на бёдра не больше 44 дюймов. Мерка за пределами диапазона — это не
 * «примерно подойдёт», а изделие, которое не сядет.
 */
export function checkSizeLimit(
  measurements: Record<string, number> | undefined,
  limits: SizeLimits | undefined
): QcIssue[] {
  if (!measurements || !limits) return [];
  const issues: QcIssue[] = [];

  for (const [key, max] of Object.entries(limits.max ?? {})) {
    const value = measurements[key];
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    if (value > max) {
      issues.push({
        level: "error",
        code: "SIZE_LIMIT",
        human:
          `Мерка «${key}» — ${Math.round(value)} мм, а этот крой рассчитан максимум на ` +
          `${Math.round(max)} мм.${limits.human ? ` ${limits.human}` : ""}`,
        pieces: [],
      });
    }
  }

  for (const [key, min] of Object.entries(limits.min ?? {})) {
    const value = measurements[key];
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    if (value < min) {
      issues.push({
        level: "warn",
        code: "SIZE_LIMIT",
        human:
          `Мерка «${key}» — ${Math.round(value)} мм, а этот крой рассчитан минимум на ` +
          `${Math.round(min)} мм.${limits.human ? ` ${limits.human}` : ""}`,
        pieces: [],
      });
    }
  }

  return issues;
}

/**
 * Изделия, у которых линия талии изделия не равна обхвату талии.
 *
 * - `bodice-sloper`: талия лифа — плоская ширина «от бока до бока», взятая с
 *   фигуры по Пивник, а не обхват; сходимость половины талии с меркой
 *   проверяет сам рецепт (см. `recipes/bodice-sloper.ts`).
 * - `drawers-child` и `drawers-adult`: по Блер верх ноги отрезается от 4/7
 *   мерки пояса, а пояс кроится отдельной деталью (Blair 1897, стр. 14–15
 *   и 30–32). Линия талии панталонов потому и не равна обхвату талии.
 */
const WAIST_IS_NOT_GIRTH = new Set(["bodice-sloper", "drawers-child", "drawers-adult"]);

/**
 * Область проверки.
 *
 * - `recipe` — наша база: проверяется всё, включая проверки, смысл которых
 *   завязан на наши соглашения об именах рёбер и на наши рецепты;
 * - `corpus` — форма из корпуса поставщика (§3.1, слой 1): у формы свои имена
 *   рёбер и свой набор деталей, поэтому часть наших проверок к ней не
 *   применима. Неприменимые проверки не молчат и не проходят: они объявляются
 *   замечанием, и выкройка получает статус «проверено частично».
 */
export type QcScope = "recipe" | "corpus";

/**
 * Замечание о неприменимых проверках.
 *
 * Молчание здесь вредно: человек, увидевший «ошибок нет», решит, что форма
 * проверена целиком. Правда в том, что часть проверок к чужой форме не
 * относится.
 */
function corpusScopeNote(hasGraph: boolean): QcIssue {
  const graphPart = hasGraph
    ? "Проверен граф швов: парность швов, совпадение пар надсечек и связность деталей."
    : "Графа швов у формы нет — парность швов и совпадение надсечек не проверялись.";
  return {
    level: "info",
    code: "QC_SCOPE",
    human:
      "Форма взята из корпуса поставщика: проверены замкнутость контура и припуск на швы. " +
      graphPart +
      " Проверки по нашим соглашениям об именах рёбер (долевая, кривые линии, угол выреза " +
      "горловины) и по нашим рецептам (сумма по талии, посадка оката) к такой форме не " +
      "применимы и не выполнялись. Комплектность проверена по факту выхода: если поставщик " +
      "отдал деталь, которую мы не смогли прочитать, изделие не выдаётся.",
    pieces: [],
  };
}

/**
 * Проверки графа швов — в формате замечаний контролёра.
 *
 * Нарушение — ошибка: несовпадающие швы не сойдутся, а висячий шов означает,
 * что в графе написано то, чего в изделии нет. «Проверять нечем» —
 * предупреждение: отсутствие источника нормы означает статус «непроверено»,
 * а не «пройдено».
 */
export function checkSeamGraphQc(
  pieces: PatternPiece[],
  seams: SeamInterface[],
  declaredSeams?: readonly string[]
): QcIssue[] {
  return checkSeamGraph(pieces, seams, declaredSeams).map((finding) => ({
    level: finding.kind === "fail" ? "error" : finding.kind === "unverifiable" ? "warn" : "info",
    code: finding.code,
    human: finding.human,
    pieces: finding.pieces,
  }));
}

/**
 * Полная проверка выкройки.
 *
 * `expectedWaistMm` — талия изделия с прибавкой: именно та сумма, которую
 * должна дать выкройка.
 *
 * Исключения перечислены в `WAIST_IS_NOT_GIRTH`: у части изделий линия талии
 * по построению не равна обхвату, и сравнивать её с обхватом бессмысленно.
 */
export function runQc(
  pieces: PatternPiece[],
  spec: DesignSpec,
  expectedWaistMm?: number,
  hipMm?: number,
  context?: {
    /** Мерки в миллиметрах — для проверки размерных ограничений. */
    measurements?: Record<string, number>;
    /** Пределы мерок рецепта. */
    sizeLimits?: SizeLimits;
    /**
     * Режим выпуска.
     *
     * В обычном режиме несверенные пропорции — предупреждение: шить можно.
     * В режиме выпуска то же самое — ошибка: до релиза пропорции либо сверяют,
     * либо подтверждают макетом.
     */
    release?: boolean;
    /**
     * Область проверки.
     *
     * По умолчанию — `recipe`: это наша база, и к ней применимы все проверки.
     * Для формы корпуса ставится `corpus`: там проверяется то, что зависит от
     * нашей геометрии, а проверки по нашим соглашениям об именах рёбер и по
     * нашим рецептам объявляются неприменимыми.
     */
    scope?: QcScope;
    /**
     * Граф швов выкройки.
     *
     * Если граф задан, он — единственный источник истины о швах: парность и
     * пары надсечек считаются по нему, а проверки по именам рёбер не
     * запускаются. Две правды о швах разойдутся, и одна из них станет
     * молчащей (дефект из отзыва: «раздвоение парности»).
     */
    seams?: SeamInterface[];
    /**
     * Швы, объявленные таблицей соответствия.
     *
     * Второй источник правды о составе швов: граф строится из таблицы, и
     * без сверки с ней шов, выпавший из графа, не виден никому — отчёт
     * скажет «ошибок нет» при выкройке без части швов.
     */
    declaredSeams?: readonly string[];
  }
): QcReport {
  const corpus = context?.scope === "corpus";
  const seams = context?.seams ?? [];
  const declaredSeams = context?.declaredSeams ?? [];
  const hasGraph = seams.length > 0;

  const issues: QcIssue[] = [
    ...checkClosed(pieces),
    ...checkContourHealth(pieces),
    ...checkDartLegs(pieces),
    ...checkAllowance(pieces),
    ...checkAllowanceTooWide(pieces),
    ...checkPleatMath(pieces),
    ...checkShrinkage(spec),
    ...checkSizeLimit(context?.measurements, context?.sizeLimits),
  ];

  if (corpus) {
    // Форма поставщика: проверки по нашим именам рёбер и нашим рецептам к ней
    // не применимы, и говорить «проверено» было бы враньём. Граф швов при
    // этом проверяется: он принадлежит форме, а не нашим соглашениям.
    issues.push(corpusScopeNote(hasGraph));
    issues.push(...checkSeamGraphQc(pieces, seams, declaredSeams));
  } else {
    issues.push(...checkCompleteness(pieces, spec.garment));
    if (hasGraph) {
      // Граф есть — парность и надсечки считает он, и только он.
      issues.push(...checkSeamGraphQc(pieces, seams, declaredSeams));
    } else {
      issues.push(...walkSeams(pieces));
      issues.push(...checkNotches(pieces));
    }
    issues.push(
      ...checkGrain(pieces),
      ...checkCurves(pieces),
      ...checkNeckAngle(pieces),
      ...checkLapelNotch(pieces),
      ...checkProportionStatuses(spec.garment, { release: context?.release ?? false }),
      ...checkSleeveEase(pieces, spec),
      ...checkHemMin(pieces, hipMm, spec.silhouette, spec),
      ...checkTrouserSeams(pieces)
    );
    if (expectedWaistMm !== undefined && !WAIST_IS_NOT_GIRTH.has(spec.garment)) {
      issues.push(...checkWaistSum(pieces, expectedWaistMm));
    }
    // C3: Гейт «класс не подменён» — проверка обязательных элементов класса
    issues.push(...checkClassRequirements(pieces, spec));
  }

  const passed = !issues.some((issue) => issue.level === "error");
  return { issues, passed };
}

/** Длина всего контура детали. */
export function pieceOutlineLength(piece: PatternPiece): number {
  return pathLength(piece.outline);
}

/**
 * Замечания, из-за которых выгрузку выдавать нельзя.
 *
 * Ошибка контролёра — не «предупреждение»: крой по поперечной долевой убивает
 * изделие, а несовпадающие швы не сойдутся. Поэтому при ошибке выкройка
 * остаётся на экране, но файл не отдаётся.
 */
export function exportBlockers(qc: QcReport): QcIssue[] {
  return qc.issues.filter((issue) => issue.level === "error");
}

/**
 * Человеческое объяснение, почему выгрузка заблокирована.
 *
 * Берётся первое замечание — обычно оно и есть причина, остальные перечисляются
 * счётом.
 */
export function exportBlockMessage(qc: QcReport): string {
  const blockers = exportBlockers(qc);
  const first = blockers[0];
  if (!first) return "";
  const rest = blockers.length - 1;
  return rest > 0 ? `${first.human} И ещё замечаний: ${rest}.` : first.human;
}

/** Точка на сегменте (переиспользуется в проверках надсечек). */
export function notchPoint(piece: PatternPiece, edge: string, t: number) {
  const segment = piece.outline.find((item) => item.name === edge);
  if (!segment) return undefined;
  return segmentPointAt(segment, t);
}

export {
  CURVE_REQUIRED_EDGES,
  LAPEL_NOTCH_SHARE_TOLERANCE,
  LAPEL_NOTCH_TOLERANCE_MM,
  NECK_ANGLE_MAX_DEG,
  NECK_ANGLE_MIN_DEG,
  checkCurves,
  checkLapelNotch,
  checkNeckAngle,
} from "./geometry";
export {
  ALLOWANCE_MITER_TOLERANCE_MM,
  MIN_CONCAVE_TURN_DEG,
  checkAllowanceTooWide,
} from "./allowance";
export { checkProportionStatuses } from "./proportions";
