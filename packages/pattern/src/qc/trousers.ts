import type { PatternPiece, QcIssue } from "@shveyka/core/pattern/contracts";
import { segmentLength } from "../geometry/path";

/**
 * Контроль швов брюк.
 *
 * У брюк четыре шва, которые сшиваются попарно: боковой, шаговый, кривая
 * сиденья и линия талии. Общий контролёр сравнивает рёбра с одинаковым
 * именем, а в брюках переда и спинки названы по-разному (иначе сравнивались
 * бы куски одного шва, а не шов целиком). Поэтому проверка швов брюк — своя.
 *
 * ## Что проверяется
 *
 * - **Шаговый шов.** Книга требует строго: «The two lines must be made equal to
 *   each other» (Pivnick 1949, стр. 268). Это единственный шов, где расхождение
 *   недопустимо: его длина задаёт посадку ноги.
 * - **Боковой шов.** В книге разница возникает сама: точка N переда и точка 17
 *   спинки лежат на разной высоте, поэтому длины боковых швов расходятся на
 *   несколько миллиметров. Это предупреждение, а не ошибка.
 * - **Кривая сиденья.** Здесь в книге настоящее внутреннее противоречие:
 *   передняя кривая сиденья (S–J, шаг 25) и задняя (12–23, шаг 46) построены
 *   от разных точек и отличаются на десятки миллиметров. Расхождение
 *   показывается честно, с числами, и описано в `docs/solutions/53`.
 */

import {
  TROUSERS_CROTCH_TOLERANCE_MM,
  TROUSERS_INSEAM_TOLERANCE_MM,
  TROUSERS_SIDE_TOLERANCE_MM,
} from "../norms";

// Допуски — из registry/budgets.json: у каждого числа есть источник
// (конституция V5.1, инвариант 27; дефект A7).
export { TROUSERS_CROTCH_TOLERANCE_MM, TROUSERS_INSEAM_TOLERANCE_MM, TROUSERS_SIDE_TOLERANCE_MM };

/** Имена рёбер, по которым сравниваются швы брюк. */
const EDGES = {
  frontSide: ["side-front-lower", "side-front-upper"],
  backSide: ["side-back-lower", "side-back-hip", "side-back-upper"],
  frontInseam: ["inseam"],
  backInseam: ["inseam-back"],
  frontCrotch: ["crotch"],
  backCrotch: ["crotch-back"],
} as const;

/** Суммарная длина рёбер детали по списку имён. */
function edgeTotal(piece: PatternPiece, names: readonly string[]): number {
  let sum = 0;
  for (const segment of piece.outline) {
    if (!segment.name) continue;
    if (!names.includes(segment.name)) continue;
    sum += segmentLength(segment);
  }
  return sum;
}

/** Находит деталь по идентификатору. */
function findPiece(pieces: PatternPiece[], id: string): PatternPiece | undefined {
  return pieces.find((piece) => piece.id === id);
}

/**
 * Проверяет швы брюк и разницу кривых сиденья.
 *
 * Возвращает пустой список, если деталей брюк в комплекте нет: проверка
 * применима только к паре «перед — спинка».
 */
export function checkTrouserSeams(pieces: PatternPiece[]): QcIssue[] {
  const front = findPiece(pieces, "trousers-front");
  const back = findPiece(pieces, "trousers-back");
  if (!front || !back) return [];

  const issues: QcIssue[] = [];

  // Шаговый шов: книга требует полного равенства.
  const frontInseam = edgeTotal(front, EDGES.frontInseam);
  const backInseam = edgeTotal(back, EDGES.backInseam);
  const inseamDiff = Math.abs(frontInseam - backInseam);
  if (inseamDiff > TROUSERS_INSEAM_TOLERANCE_MM) {
    issues.push({
      level: "error",
      code: "TROUSERS_INSEAM",
      human:
        `Шаговые швы переда и спинки разной длины: ` +
        `${frontInseam.toFixed(1)} мм и ${backInseam.toFixed(1)} мм. ` +
        `По книге «the two lines must be made equal to each other», ` +
        `иначе нога не сядет.`,
      pieces: [front.id, back.id],
      source: { book: "Pivnick 1949", page: 268 },
    });
  }

  // Боковой шов: в книге расхождение возникает само, это предупреждение.
  const frontSide = edgeTotal(front, EDGES.frontSide);
  const backSide = edgeTotal(back, EDGES.backSide);
  const sideDiff = Math.abs(frontSide - backSide);
  if (sideDiff > TROUSERS_SIDE_TOLERANCE_MM) {
    issues.push({
      level: "warn",
      code: "TROUSERS_SIDE",
      human:
        `Боковые швы переда и спинки разной длины: ` +
        `${frontSide.toFixed(1)} мм и ${backSide.toFixed(1)} мм ` +
        `(разница ${sideDiff.toFixed(1)} мм). При сшивании подровняйте шов, ` +
        `сложив его у талии.`,
      pieces: [front.id, back.id],
      source: { book: "Pivnick 1949", page: 263 },
    });
  }

  // Кривая сиденья: расхождение в самой книге, показываем честно.
  const frontCrotch = edgeTotal(front, EDGES.frontCrotch);
  const backCrotch = edgeTotal(back, EDGES.backCrotch);
  const crotchDiff = Math.abs(frontCrotch - backCrotch);
  if (crotchDiff > TROUSERS_CROTCH_TOLERANCE_MM) {
    issues.push({
      level: "warn",
      code: "TROUSERS_CROTCH",
      human:
        `Кривые сиденья переда и спинки разной длины: ` +
        `${frontCrotch.toFixed(1)} мм и ${backCrotch.toFixed(1)} мм ` +
        `(разница ${crotchDiff.toFixed(1)} мм). В книге Пивник они построены ` +
        `от разных точек и не совпадают: передняя кривая идёт от центра ` +
        `переда (шаг 25), задняя — от линии бёдер (шаг 46). Сшивать их надо ` +
        `с лёгкой посадкой; подробности — в docs/solutions/53.`,
      pieces: [front.id, back.id],
      source: { book: "Pivnick 1949", page: 266 },
    });
  }

  return issues;
}
