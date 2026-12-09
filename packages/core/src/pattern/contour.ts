import type { PatternPiece, QcIssue } from "./contracts";
import { segmentLength } from "./geometry";
import { closureToleranceMm } from "./norms";

/**
 * Здоровье контура: вырожденные рёбра.
 *
 * Ребро, у которого начало и конец совпадают (точнее — совпадают в пределах
 * допуска незамкнутости), не несёт геометрии: это повторённая точка. Но
 * построение припуска о нём знает и ломается на нём: на вырожденной вершине
 * линия припуска схлопывается и пересекает сама себя (дефект FS-19, измерено
 * 05.12.2026 на пяти деталях жакета Jaeger).
 *
 * Проверка общая и для своей базы, и для формы поставщика: вырожденное ребро
 * — брак геометрии, а не особенность источника.
 *
 * Допуск — тот же, что у замыкания контура (`registry/budgets.json`, норма
 * `closure`): две точки ближе, чем этот допуск, — это одна и та же точка.
 */

/** Вырожденные рёбра контура: замечания по каждой детали. */
export function checkContourHealth(pieces: PatternPiece[]): QcIssue[] {
  const tolerance = closureToleranceMm();
  const issues: QcIssue[] = [];
  for (const piece of pieces) {
    for (const segment of piece.outline) {
      const length = segmentLength(segment);
      if (length >= tolerance) continue;
      issues.push({
        level: "error",
        code: "CONTOUR_DEGENERATE",
        human:
          `В контуре детали «${piece.name}» вырожденное ребро` +
          `${segment.name ? ` «${segment.name}»` : ""}: его длина ${length.toFixed(4)} мм ` +
          `(допуск ${tolerance} мм). На такой вершине линия припуска ` +
          `схлопывается и пересекает сама себя — деталь не кроится.`,
        pieces: [piece.id],
      });
    }
  }
  return issues;
}
