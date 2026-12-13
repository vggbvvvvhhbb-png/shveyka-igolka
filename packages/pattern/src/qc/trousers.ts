import type { PatternPiece, QcIssue } from "@shveyka/core/pattern/contracts";
import { segmentLength } from "../geometry/path";
import { baseEdgeName } from "../geometry/split";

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

/**
 * Имена рёбер, по которым сравниваются швы брюк.
 *
 * Имена перечислены и для книжного кроя (Pivnick), и для новой базы: у
 * половины новой базы свои имена рёбер, потому что боковой шов у неё общий
 * для переда и спинки, а не раздельный.
 */
const EDGES = {
  frontSide: ["side-front-lower", "side-front-upper", "side-trousers"],
  backSide: ["side-back-lower", "side-back-hip", "side-back-upper", "side-trousers"],
  frontInseam: ["inseam"],
  backInseam: ["inseam-back", "inseam"],
  frontCrotch: ["crotch", "crotch-front"],
  backCrotch: ["crotch-back"],
} as const;

/**
 * Суммарная длина рёбер детали по списку имён.
 *
 * Имена сравниваются по базовым: разрезанное ребро («inseam» и «inseam#2») —
 * это один шов, и длина шва складывается из кусков. Раньше сравнение шло по
 * точному имени, и контролёр измерял половину шагового шва: в сообщении
 * человек видел «300,0 мм» вместо реальных шестисот, а поломку второго куска
 * не видел вовсе.
 */
function edgeTotal(piece: PatternPiece, names: readonly string[]): number {
  const wanted = new Set(names.map((name) => baseEdgeName(name)));
  let sum = 0;
  for (const segment of piece.outline) {
    if (!segment.name) continue;
    if (!wanted.has(baseEdgeName(segment.name))) continue;
    sum += segmentLength(segment);
  }
  return sum;
}

/** Находит деталь по идентификатору. */
function findPiece(pieces: PatternPiece[], id: string): PatternPiece | undefined {
  return pieces.find((piece) => piece.id === id);
}

/**
 * Расхождение шаговых швов переда и спинки, мм.
 *
 * `null` — сравнивать нечего: пары «перед — спинка» в комплекте нет.
 */
export function trouserInseamDiffMm(pieces: PatternPiece[]): number | null {
  const front = findPiece(pieces, "trousers-front");
  const back = findPiece(pieces, "trousers-back");
  if (!front || !back) return null;
  return Math.abs(edgeTotal(front, EDGES.frontInseam) - edgeTotal(back, EDGES.backInseam));
}

/**
 * Расхождение боковых швов переда и спинки, мм.
 *
 * `null` — сравнивать нечего: пары «перед — спинка» в комплекте нет.
 */
export function trouserSideDiffMm(pieces: PatternPiece[]): number | null {
  const front = findPiece(pieces, "trousers-front");
  const back = findPiece(pieces, "trousers-back");
  if (!front || !back) return null;
  return Math.abs(edgeTotal(front, EDGES.frontSide) - edgeTotal(back, EDGES.backSide));
}

/**
 * Расхождение кривых сиденья переда и спинки, мм.
 *
 * `null` — сравнивать нечего: пары «перед — спинка» в комплекте нет.
 */
export function trouserCrotchDiffMm(pieces: PatternPiece[]): number | null {
  const front = findPiece(pieces, "trousers-front");
  const back = findPiece(pieces, "trousers-back");
  if (!front || !back) return null;
  return Math.abs(edgeTotal(front, EDGES.frontCrotch) - edgeTotal(back, EDGES.backCrotch));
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

  // Кривая сиденья: переда и спинки сшиваются друг с другом, поэтому длины
  // у них должны совпадать. В книге Пивник они построены от разных точек и
  // расходятся на десятки миллиметров — это ошибка построения, а не
  // особенность кроя.
  const frontCrotch = edgeTotal(front, EDGES.frontCrotch);
  const backCrotch = edgeTotal(back, EDGES.backCrotch);
  const crotchDiff = Math.abs(frontCrotch - backCrotch);
  if (crotchDiff > TROUSERS_CROTCH_TOLERANCE_MM) {
    // Книжный крой построен от разных точек, и разбор расхождения лежит в
    // docs/solutions/53. Новая база строит обе кривые одной длины, поэтому
    // ссылка на книгу у неё лишняя.
    const fromBook = front.recipeRef?.book === "Pivnick 1949";
    issues.push({
      level: "warn",
      code: "TROUSERS_CROTCH",
      human:
        `Кривые сиденья переда и спинки разной длины: ` +
        `${frontCrotch.toFixed(1)} мм и ${backCrotch.toFixed(1)} мм ` +
        `(разница ${crotchDiff.toFixed(1)} мм). Эти кривые сшиваются друг с ` +
        `другом, поэтому разница уйдёт в складку на промежности.` +
        (fromBook ? ` Подробности разбора — в docs/solutions/53.` : ""),
      pieces: [front.id, back.id],
      ...(fromBook ? { source: { book: "Pivnick 1949", page: 266 } } : {}),
    });
  }

  return issues;
}
