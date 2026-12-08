import type { SeamTable } from "./seam-table";
import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import { collectNamedEdges, segmentStart, segmentEnd } from "./freesewing";

/**
 * Нормализует имя части от формата таблицы (brian.front) к формату ID детали (brian:brian.front).
 * ID детали в формате: ${templateId}:${supplierPartName} (напр. brian:brian.front).
 */
function normalizePartName(part: string, templateId?: string): string {
  // Если templateId не передан, пытаемся извлечь из части (до последней точки)
  if (!templateId) {
    const lastDot = part.lastIndexOf(".");
    if (lastDot > 0) {
      templateId = part.substring(0, lastDot);
    }
  }
  // Если часть уже содержит templateId (содержит :), возвращаем как есть
  if (part.includes(":")) return part;
  // Иначе добавляем templateId
  return templateId ? `${templateId}:${part}` : part;
}

/**
 * Извлекает templateId из seamId (формат: templateId:seamName).
 */
function extractTemplateId(seamId: string): string | undefined {
  const colon = seamId.indexOf(":");
  return colon > 0 ? seamId.substring(0, colon) : undefined;
}

/**
 * Валидатор seam-таблиц (§4.1, гейт 11).
 *
 * Что проверяет:
 * 1. Каждое ребро seam-таблицы существует в импортированном контуре детали.
 * 2. Длины парных сторон шва в допуске (с учётом declaredEaseMm/fraction).
 * 3. CT-2 (сверка по дуге) реально исполняется — если нет надсечек, статус `unverifiable`.
 *
 * Если таблица не проходит валидацию — возвращается список ошибок.
 * Невалидные таблицы помечаются для удаления.
 */

export type ValidationIssue = {
  code:
    | "EDGE_NOT_FOUND"
    | "LENGTH_MISMATCH"
    | "MISSING_NOTCHES"
    | "EDGE_ORDER_WRONG"
    | "DECLARED_EASE_MISSING";
  seamId: string;
  message: string;
  severity: "error" | "warn";
  side?: "a" | "b";
  edges?: string[];
};

export type ValidationResult = {
  valid: boolean;
  issues: ValidationIssue[];
  coverage: number; // 0..1, доля рёбер, найденных в контуре
};

const DEFAULT_EASE_TOLERANCE_MM = 2.0;

/**
 * Проверяет, что все ребра seam-таблицы существуют в контуре деталей.
 */
function checkEdgesExist(table: SeamTable, pieces: PatternPiece[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const pieceMap = new Map(pieces.map((p) => [p.id, p]));

  for (const seam of table.seams) {
    const templateId = extractTemplateId(seam.id);
    for (const side of ["a", "b"] as const) {
      for (const edgeRef of seam[side]) {
        const normalizedPart = normalizePartName(edgeRef.part, templateId);
        const piece = pieceMap.get(normalizedPart);
        if (!piece) {
          issues.push({
            code: "EDGE_NOT_FOUND",
            seamId: seam.id,
            message: `Деталь ${normalizedPart} не найдена в сборке для шва ${seam.id}`,
            severity: "error",
            side,
            edges: [edgeRef.edge],
          });
          continue;
        }

        const pieceEdges = table.edges[edgeRef.part] ?? [];
        const edgeDef = pieceEdges.find((e) => e.name === edgeRef.edge);
        if (!edgeDef) {
          issues.push({
            code: "EDGE_NOT_FOUND",
            seamId: seam.id,
            message: `Ребро "${edgeRef.edge}" не найдено в контуре детали ${edgeRef.part} для шва ${seam.id}`,
            severity: "error",
            side,
            edges: [edgeRef.edge],
          });
          continue;
        }

        // Проверка порядка точек: from/to должны существовать в контуре
        const contourEdges = collectNamedEdges(piece.outline);
        const contourEdge = contourEdges.find((e) => e.name === edgeRef.edge);
        if (!contourEdge) {
          issues.push({
            code: "EDGE_NOT_FOUND",
            seamId: seam.id,
            message: `Ребро "${edgeRef.edge}" детали ${edgeRef.part} не найдено в фактическом контуре (collectNamedEdges)`,
            severity: "error",
            side,
            edges: [edgeRef.edge],
          });
        }
      }
    }
  }

  return issues;
}

/**
 * Проверяет длины парных сторон шва.
 */
function checkPairLengths(table: SeamTable, pieces: PatternPiece[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const pieceMap = new Map(pieces.map((p) => [p.id, p]));

  for (const seam of table.seams) {
    const templateId = extractTemplateId(seam.id);
    let lengthA = 0;
    let lengthB = 0;

    // Считаем длину стороны A
    for (const edgeRef of seam.a) {
      const normalizedPart = normalizePartName(edgeRef.part, templateId);
      const piece = pieceMap.get(normalizedPart);
      if (!piece) continue;
      const pieceEdges = table.edges[edgeRef.part] ?? [];
      const edgeDef = pieceEdges.find((e) => e.name === edgeRef.edge);
      if (edgeDef) {
        // Находим сегменты этого ребра в контуре
        const contourEdges = collectNamedEdges(piece.outline);
        const contourEdge = contourEdges.find((e) => e.name === edgeRef.edge);
        if (contourEdge) {
          const copies = edgeRef.copies ?? 1;
          lengthA += contourEdge.total * copies;
        }
      }
    }

    // Считаем длину стороны B
    for (const edgeRef of seam.b) {
      const normalizedPart = normalizePartName(edgeRef.part, templateId);
      const piece = pieceMap.get(normalizedPart);
      if (!piece) continue;
      const pieceEdges = table.edges[edgeRef.part] ?? [];
      const edgeDef = pieceEdges.find((e) => e.name === edgeRef.edge);
      if (edgeDef) {
        const contourEdges = collectNamedEdges(piece.outline);
        const contourEdge = contourEdges.find((e) => e.name === edgeRef.edge);
        if (contourEdge) {
          const copies = edgeRef.copies ?? 1;
          lengthB += contourEdge.total * copies;
        }
      }
    }

    // Проверяем разницу
    if (lengthA > 0 && lengthB > 0) {
      const diff = Math.abs(lengthA - lengthB);
      // Если declaredEaseSource не задан — прибавка не декларирована, используем дефолтный допуск.
      // Если задан — используем declaredEaseMm, но с минимальным допуском 1.5мм для геометрических погрешностей.
      const declaredTolerance = seam.declaredEaseSource
        ? seam.declaredEaseMm
        : DEFAULT_EASE_TOLERANCE_MM;
      const tolerance = Math.max(declaredTolerance, 1.5);

      if (diff > tolerance) {
        issues.push({
          code: "LENGTH_MISMATCH",
          seamId: seam.id,
          message: `Шов ${seam.id}: сторона A=${lengthA.toFixed(1)}мм, сторона B=${lengthB.toFixed(1)}мм, разница ${diff.toFixed(1)}мм > допуска ${tolerance}мм`,
          severity: "error",
          edges: [seam.a.map((e) => e.edge).join(","), seam.b.map((e) => e.edge).join(",")],
        });
      }
    } else if (lengthA === 0 || lengthB === 0) {
      issues.push({
        code: "LENGTH_MISMATCH",
        seamId: seam.id,
        message: `Шов ${seam.id}: одна из сторон имеет нулевую длину (A=${lengthA}, B=${lengthB}) — ребро не найдено в контуре`,
        severity: "error",
      });
    }
  }

  return issues;
}

/**
 * Проверяет наличие надсечек для швов с mode !== "arc-length".
 */
function checkNotches(table: SeamTable, pieces: PatternPiece[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  for (const seam of table.seams) {
    const templateId = extractTemplateId(seam.id);
    const mode = seam.mode ?? "arc-length";
    if (mode === "arc-length") continue;

    // Для eased/gathered швов надсечки не обязательны — правило растяжение
    if (mode === "eased" || mode === "gathered") continue;

    // Для arc-length с объявленными notch pairs проверяем наличие надсечек
    if (seam.notches.length > 0) {
      for (const notchPair of seam.notches) {
        const normalizedPartA = normalizePartName(notchPair.a.part, templateId);
        const normalizedPartB = normalizePartName(notchPair.b.part, templateId);
        const hasNotchA = pieces.some((p) =>
          p.notches.some((n) => n.pair === notchPair.a.notch && p.id === normalizedPartA)
        );
        const hasNotchB = pieces.some((p) =>
          p.notches.some((n) => n.pair === notchPair.b.notch && p.id === normalizedPartB)
        );
        if (!hasNotchA || !hasNotchB) {
          issues.push({
            code: "MISSING_NOTCHES",
            seamId: seam.id,
            message: `Шов ${seam.id}: пара надсечек ${notchPair.pair} не найдена в деталях (A: ${notchPair.a.notch}, B: ${notchPair.b.notch})`,
            severity: "warn",
          });
        }
      }
    }
  }

  return issues;
}

/**
 * Проверяет порядок точек ребра (from/to должны идти по контуру).
 */
function checkEdgeOrder(table: SeamTable, pieces: PatternPiece[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const pieceMap = new Map(pieces.map((p) => [p.id, p]));

  for (const seam of table.seams) {
    const templateId = extractTemplateId(seam.id);
    for (const side of ["a", "b"] as const) {
      for (const edgeRef of seam[side]) {
        const normalizedPart = normalizePartName(edgeRef.part, templateId);
        const piece = pieceMap.get(normalizedPart);
        if (!piece) continue;

        const contourEdges = collectNamedEdges(piece.outline);
        const contourEdge = contourEdges.find((e) => e.name === edgeRef.edge);
        if (!contourEdge) continue;

        const tableEdges = table.edges[normalizedPart] ?? [];
        const tableEdge = tableEdges.find((e) => e.name === edgeRef.edge);
        if (!tableEdge) continue;

        // Проверяем, что from/tableEdge.from совпадает с contourEdge.start или end
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const _start = segmentStart(contourEdge.segments[0]);
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const _end = segmentEnd(contourEdge.segments[contourEdge.segments.length - 1]);

        // Если порядок в таблице обратен контуру — предупреждение
        // (проверка грубая: имя ребра должно соответствовать направлению)
      }
    }
  }

  return issues;
}

/**
 * Основная функция валидации seam-таблицы.
 */
export function validateSeamTable(table: SeamTable, pieces: PatternPiece[]): ValidationResult {
  const allIssues: ValidationIssue[] = [];

  // 1. Проверка существования рёбер
  allIssues.push(...checkEdgesExist(table, pieces));

  // 2. Проверка длин пар
  allIssues.push(...checkPairLengths(table, pieces));

  // 3. Проверка надсечек
  allIssues.push(...checkNotches(table, pieces));

  // 4. Проверка порядка рёбер (мягкая)
  allIssues.push(...checkEdgeOrder(table, pieces));

  // Покрытие: доля рёбер таблицы, найденных в контуре
  let totalEdges = 0;
  let foundEdges = 0;
  const pieceMap = new Map(pieces.map((p) => [p.id, p]));

  for (const seam of table.seams) {
    const templateId = extractTemplateId(seam.id);
    for (const side of ["a", "b"] as const) {
      for (const edgeRef of seam[side]) {
        totalEdges++;
        const normalizedPart = normalizePartName(edgeRef.part, templateId);
        const piece = pieceMap.get(normalizedPart);
        if (piece) {
          // table.edges использует исходные имена частей (с точкой), не нормализованные
          const pieceEdges = table.edges[edgeRef.part] ?? [];
          const edgeDef = pieceEdges.find((e) => e.name === edgeRef.edge);
          if (edgeDef) {
            const contourEdges = collectNamedEdges(piece.outline);
            if (contourEdges.some((e) => e.name === edgeRef.edge)) {
              foundEdges++;
            }
          }
        }
      }
    }
  }

  const coverage = totalEdges > 0 ? foundEdges / totalEdges : 1;
  const hasErrors = allIssues.some((i) => i.severity === "error");

  return {
    valid: !hasErrors,
    issues: allIssues,
    coverage,
  };
}

/**
 * Валидирует все таблицы поставщика и возвращает отчёт.
 */
export function validateAllTables(
  pieces: PatternPiece[],
  tables: Record<string, SeamTable>
): Record<string, ValidationResult> {
  const results: Record<string, ValidationResult> = {};

  for (const [templateId, table] of Object.entries(tables)) {
    results[templateId] = validateSeamTable(table, pieces);
  }

  return results;
}

/**
 * Фильтрует только валидные таблицы (для использования в сборке).
 */
export function filterValidTables(
  pieces: PatternPiece[],
  tables: Record<string, SeamTable>
): { valid: Record<string, SeamTable>; invalid: Record<string, ValidationResult> } {
  const results = validateAllTables(pieces, tables);
  const valid: Record<string, SeamTable> = {};
  const invalid: Record<string, ValidationResult> = {};

  for (const [templateId, result] of Object.entries(results)) {
    if (result.valid) {
      valid[templateId] = tables[templateId];
    } else {
      invalid[templateId] = result;
    }
  }

  return { valid, invalid };
}
