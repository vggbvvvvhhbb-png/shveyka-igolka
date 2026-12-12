/**
 * Клиентская генерация графа швов.
 *
 * В браузере нет доступа к реестру бюджетов и node:path, поэтому используется
 * упрощённая версия с фоллбэками допусков. Это позволяет превью в студии
 * показывать граф швов до отправки на сервер.
 */

import type { PatternPiece, SeamInterface } from "@shveyka/core/pattern/contracts";

/** Базовое имя ребра (клиентская версия). */
export function baseEdgeName(name: string): string {
  const marker = name.indexOf("#");
  return marker < 0 ? name : name.slice(0, marker);
}

/** Есть ли у детали ребро с таким именем. */
export function hasEdge(piece: PatternPiece, edge: string): boolean {
  return piece.outline.some((segment) => segment.name === edge);
}

/** Допуски клиента (фоллбэк, так как реестр недоступен в браузере). */
const CLIENT_TOLERANCES = {
  pairedSeamsMm: 2,
  notchArcMm: 0.5,
};

/**
 * Генерирует граф швов из деталей для клиентского превью.
 *
 * В браузере нет доступа к реестру бюджетов, поэтому используются фоллбэки.
 * Это позволяет SeamGraphInspector показывать граф швов в превью до отправки на сервер.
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
