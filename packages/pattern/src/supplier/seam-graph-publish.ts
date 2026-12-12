import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import type { DeclaredEdge } from "./contour-edges";
import { collectNamedEdges } from "./edges";
import type { SeamTable, SupplierSeam } from "./seam-table";
import type { DerivedGraph, SeamCandidate } from "./seam-graph-derive";

/**
 * Граф швов: вывод из данных конструкции и сверка с таблицей соответствия.
 *
 * Модуль решает две задачи.
 *
 * Первая — разбивка контура на рёбра. У детали, для которой таблица
 * объявляет шов, рёбра остаются объявленными: перерезать их значило бы
 * порвать объявленный шов, а шов, который не сошёлся по длине, хуже
 * отсутствующего. У детали, для которой шва не объявлено, контур режется по
 * точкам конструкции — так у неё появляются имена рёбер, без которых в графе
 * ей не на что встать.
 *
 * Вторая — сверка выведенных швов с объявленными. Кандидат, стороны которого
 * сошлись по длине в пределах допуска `pairedSeams`, становится швом графа;
 * остальные уходят в отчёт с числами: сколько миллиметров не сошлось и
 * почему шва не будет.
 */

/**
 * Включён ли вывод графа швов по точкам конструкции.
 *
 * Вывод нужен: без рёбер, выведенных по точкам конструкции, деталь, у которой
 * нет объявленного шва, в графе не на что встать — и график швов половины
 * изделий остаётся пустым.
 *
 * Выключается флагом `SHVEYKA_DERIVED_SEAM_GRAPH=0` — на то время, пока булева
 * стадия объединения полос припуска не переписана. Объединение квадратично по
 * числу сегментов, а полоса после решения 80 (нарезка кривых по сагитте 0,01 мм)
 * раздувается до 2–3 тысяч сегментов на деталь: жакет Jaeger собирается 412 с
 * без вывода и 486 с с ним (замер 12.12.2026, решение 81). Сам вывод стоит
 * 18 % — виновата булева стадия, и лечится она отдельно.
 */
export function derivedSeamGraphEnabled(): boolean {
  if (typeof process === "undefined") return true;
  return process.env.SHVEYKA_DERIVED_SEAM_GRAPH !== "0";
}

/**
 * Источник нулевой прибавки для выведенного шва.
 *
 * Формулировка важна: «прибавки нет» — это утверждение о построении, а не
 * результат измерения. Прибавка не вычитается из разности длин, иначе
 * проверка парности превратилась бы в тождество.
 */
export const DERIVED_SEAM_EASE_SOURCE =
  "FreeSewing: длины сторон шва совпали по измерению — прибавки нет";

/**
 * Источник соответствия точек шва для выведенного шва.
 *
 * Соответствие здесь не заявлено, а выведено: стороны шва ограничены общими
 * точками конструкции двух деталей.
 */
export const DERIVED_SEAM_CORRESPONDENCE_SOURCE =
  "FreeSewing: стороны шва ограничены общими точками конструкции деталей";

/** Детали, к которым объявлен хотя бы один шов. */
export function partsWithDeclaredSeams(table: SeamTable | undefined): Set<string> {
  const parts = new Set<string>();
  for (const seam of table?.seams ?? []) {
    for (const edge of [...seam.a, ...seam.b]) parts.add(edge.part);
  }
  return parts;
}

/**
 * Рёбра детали: объявленные таблицей или выведенные по точкам конструкции.
 *
 * Объявленные рёбра детали, у которой объявлен шов, не трогаются. Для всех
 * остальных контур режется по точкам конструкции, и каждое ребро получает
 * детерминированное имя от точек, между которыми оно вырезано.
 */
export function edgesForPart(
  part: string,
  table: SeamTable | undefined,
  derived: DerivedGraph,
  declaredParts: Set<string>
): DeclaredEdge[] {
  const declared = table?.edges[part] ?? [];
  if (declared.length > 0 && declaredParts.has(part)) return declared;
  return (derived.edges[part] ?? []).map((edge) => ({
    name: edge.name,
    from: edge.from,
    to: edge.to,
  }));
}

/**
 * Объявленное ребро, совпадающее с дугой кандидата.
 *
 * Совпадение ищется по именам точек: у контура одна вершина может носить
 * несколько имён (у точки конструкции и у макро точки — одна позиция), и
 * объявленное ребро может называть любую из них.
 */
function declaredEdgeForArc(
  declared: DeclaredEdge[],
  arc: [string, string]
): DeclaredEdge | undefined {
  for (const edge of declared) {
    const forward = arc[0].includes(edge.from) && arc[1].includes(edge.to);
    const backward = arc[0].includes(edge.to) && arc[1].includes(edge.from);
    if (forward || backward) return edge;
  }
  return undefined;
}

/** Шов, объявленный выводом, и числа, по которым он подтверждён. */
export type DerivedSeamOutcome = {
  /** Шов в нашем словаре. */
  seam: SupplierSeam;
  /** Кандидат, из которого шов выведен. */
  candidate: SeamCandidate;
  /** Длина стороны A по фактическому ребру, мм. */
  lengthAMm: number;
  /** Длина стороны B по фактическому ребру, мм. */
  lengthBMm: number;
};

/** Кандидат, отвергнутый измерением. */
export type RejectedCandidate = {
  /** Кандидат, из которого шов выведен. */
  candidate: SeamCandidate;
  /** Длина стороны A по фактическому ребру, мм. */
  lengthAMm: number;
  /** Длина стороны B по фактическому ребру, мм. */
  lengthBMm: number;
  /** Расхождение длин сторон, мм. */
  diffMm: number;
  /** Допуск, в который расхождение не уложилось, мм. */
  toleranceMm: number;
};

/** Разбор вывода графа: что рассмотрено, что подтверждено, что отвергнуто. */
export type DerivedSeamReport = {
  /** Кандидатов рассмотрено. */
  considered: number;
  /** Подтверждено измерением. */
  confirmed: DerivedSeamOutcome[];
  /** Отвергнуто: расхождение длин сторон больше допуска. */
  rejected: RejectedCandidate[];
  /** Не выразимо ребром: дуга не совпадает с ребром детали. */
  inexpressible: SeamCandidate[];
};

/** Вход сбора швов, выведенных из данных конструкции. */
export type DerivedSeamInput = {
  /** Идентификатор шаблона поставщика. */
  templateId: string;
  /** Граф, выведенный по точкам конструкции. */
  derived: DerivedGraph;
  /** Таблица соответствия швов шаблона. */
  table: SeamTable | undefined;
  /** Собранные детали: их контуры дают фактические длины рёбер. */
  pieces: PatternPiece[];
  /** Идентификатор детали по имени детали у поставщика. */
  pieceIdOf: (part: string) => string | undefined;
  /** Детали, у которых рёбра выведены по точкам конструкции. */
  fineParts: Set<string>;
  /** Допуск расхождения длин сторон шва, мм. */
  toleranceMm: number;
};

/**
 * Собирает швы, выведенные из данных конструкции.
 *
 * Кандидат проходит три проверки, и все три нужны:
 *
 * 1. стороны выразимы рёбрами деталей — иначе шв не на что повесить;
 * 2. длины сторон, взятые с фактического контура собранных деталей, сошлись
 *    в пределах допуска — иначе шва нет;
 * 3. такого шва ещё нет в графе — иначе шов задвоится.
 */
export function publishDerivedSeams(input: DerivedSeamInput): {
  seams: SupplierSeam[];
  report: DerivedSeamReport;
} {
  const byId = new Map(input.pieces.map((piece) => [piece.id, piece]));

  /** Длина ребра детали по фактическому контуру, мм. */
  const edgeLengthOf = (piece: PatternPiece | undefined, edge: string): number => {
    if (!piece) return 0;
    const found = collectNamedEdges(piece.outline).find((item) => item.name === edge);
    return found?.total ?? 0;
  };

  /** Уже объявленные швы: их нельзя задваивать. */
  const declaredKeys = new Set<string>();
  for (const seam of input.table?.seams ?? []) {
    for (const side of [seam.a, seam.b]) {
      for (const edge of side) declaredKeys.add(`${edge.part}/${edge.edge}`);
    }
  }

  const confirmed: DerivedSeamOutcome[] = [];
  const rejected: RejectedCandidate[] = [];
  const inexpressible: SeamCandidate[] = [];

  for (const candidate of input.derived.candidates) {
    /** Сторона шва: имена рёбер детали. */
    const sideOf = (
      part: string,
      arc: [string, string],
      fineEdges: string[]
    ): string[] | undefined => {
      if (input.fineParts.has(part)) return fineEdges;
      const declared = input.table?.edges[part] ?? [];
      const edge = declaredEdgeForArc(declared, arc);
      return edge ? [edge.name] : undefined;
    };

    const edgesA = sideOf(candidate.a, candidate.arcA, candidate.edgesA);
    const edgesB = sideOf(candidate.b, candidate.arcB, candidate.edgesB);
    if (!edgesA || !edgesB) {
      inexpressible.push(candidate);
      continue;
    }

    const pieceA = byId.get(input.pieceIdOf(candidate.a) ?? "");
    const pieceB = byId.get(input.pieceIdOf(candidate.b) ?? "");
    const lengthA = edgesA.reduce((sum, edge) => sum + edgeLengthOf(pieceA, edge), 0);
    const lengthB = edgesB.reduce((sum, edge) => sum + edgeLengthOf(pieceB, edge), 0);
    const diffMm = Math.abs(lengthA - lengthB);

    if (diffMm > input.toleranceMm) {
      rejected.push({
        candidate,
        lengthAMm: lengthA,
        lengthBMm: lengthB,
        diffMm,
        toleranceMm: input.toleranceMm,
      });
      continue;
    }

    const keyA = `${candidate.a}/${edgesA.join("+")}`;
    const keyB = `${candidate.b}/${edgesB.join("+")}`;
    if (declaredKeys.has(keyA) || declaredKeys.has(keyB)) continue;

    const id = `${input.templateId}:derived:${candidate.a}~${candidate.b}:${candidate.arcA[0]}`;
    confirmed.push({
      seam: {
        id,
        a: edgesA.map((edge) => ({ part: candidate.a, edge })),
        b: edgesB.map((edge) => ({ part: candidate.b, edge })),
        declaredEaseMm: 0,
        declaredEaseSource: DERIVED_SEAM_EASE_SOURCE,
        correspondenceSource: DERIVED_SEAM_CORRESPONDENCE_SOURCE,
        notches: [],
      },
      candidate,
      lengthAMm: lengthA,
      lengthBMm: lengthB,
    });
  }

  return {
    seams: confirmed.map((outcome) => outcome.seam),
    report: {
      considered: input.derived.candidates.length,
      confirmed,
      rejected,
      inexpressible,
    },
  };
}
