/**
 * Клиентская генерация графа швов.
 *
 * В браузере нет доступа к реестру через `node:fs`, поэтому нормы берутся из
 * того же JSON-реестра, что и на сервере, — прямым импортом. Так клиент и
 * сервер считают по одним и тем же допускам, и разойтись они молча не могут.
 */

import type { PatternPiece, SeamInterface } from "@shveyka/core/pattern/contracts";
import { NOTCH_ARC_TOLERANCE_MM, SEAM_TOLERANCE_MM } from "./norms";

/** Базовое имя ребра (клиентская версия). */
export function baseEdgeName(name: string): string {
  const marker = name.indexOf("#");
  return marker < 0 ? name : name.slice(0, marker);
}

/** Есть ли у детали ребро с таким именем. */
export function hasEdge(piece: PatternPiece, edge: string): boolean {
  return piece.outline.some((segment) => segment.name === edge);
}

/**
 * Допуски клиента — те же, что в реестре.
 *
 * Раньше здесь стояли числа, вписанные руками: они могли разойтись с
 * `registry/budgets.json`, и расхождение никто не замечал.
 */
const CLIENT_TOLERANCES = {
  pairedSeamsMm: SEAM_TOLERANCE_MM,
  notchArcMm: NOTCH_ARC_TOLERANCE_MM,
};

/**
 * Генерирует граф швов из деталей для клиентского превью.
 *
 * Допуски берутся из того же реестра, что и на сервере, — прямой импорт JSON
 * работает и в браузере. Так клиент и сервер считают по одним и тем же
 * величинам, и разойтись они молча не могут.
 */
export function generateSeamGraphClient(pieces: PatternPiece[]): SeamInterface[] {
  const byBaseName = new Map<string, Array<{ piece: PatternPiece; edge: string }>>();

  // Группируем рёбра по базовому имени
  for (const piece of pieces) {
    for (const edgeName of piece.seamEdges ?? []) {
      const base = baseEdgeName(edgeName);
      const list = byBaseName.get(base) ?? [];
      list.push({ piece, edge: edgeName });
      byBaseName.set(base, list);
    }
  }

  const seams: SeamInterface[] = [];
  let seamIndex = 0;

  for (const [baseName, items] of byBaseName) {
    // Только пары: если ровно 2 детали имеют это ребро — это шов
    if (items.length !== 2) continue;

    const [itemA, itemB] = items;

    // Проверяем, что рёбра реально существуют в контурах
    const hasEdgeA = hasEdge(itemA.piece, itemA.edge);
    const hasEdgeB = hasEdge(itemB.piece, itemB.edge);
    if (!hasEdgeA || !hasEdgeB) continue;

    seamIndex += 1;
    const seamId = `auto-${baseName}-${seamIndex}`;

    seams.push({
      id: seamId,
      edgesA: [{ piece: itemA.piece.id, edge: itemA.edge, copies: itemA.piece.onFold ? 2 : 1 }],
      edgesB: [{ piece: itemB.piece.id, edge: itemB.edge, copies: itemB.piece.onFold ? 2 : 1 }],
      declaredEaseMm: 0,
      declaredEaseSource: "budget:pairedSeams",
      declaredEaseFraction: null,
      notchToleranceMm: CLIENT_TOLERANCES.notchArcMm,
      notchToleranceSource: "budget:notchArcPosition",
      seamType: "plain",
      mode: "arc-length",
      correspondenceSource: "recipe:edge-name-pairing",
    });
  }

  return seams;
}
