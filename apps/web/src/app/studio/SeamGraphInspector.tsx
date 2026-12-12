"use client";

import { useMemo } from "react";
import type {
  DesignSpec,
  PatternPiece,
  QcIssue,
  SeamInterface,
} from "@shveyka/core/pattern/contracts";
import { Card } from "@/components/ui";
import { generateSeamGraphClient } from "./studio-spec";

/** Проверка шва: статус и детали. */
type SeamCheckResult = {
  seam: SeamInterface;
  /** Код проверки: "parity" | "notches" | "integrity" */
  check: string;
  /** Статус: "pass" | "fail" | "unverifiable" | "note" */
  status: "pass" | "fail" | "unverifiable" | "note";
  /** Объяснение для человека. */
  human: string;
  /** ID деталей, к которым относится проверка. */
  pieces: string[];
};

/**
 * Инспектор графа швов.
 *
 * Показывает граф швов из спецификации (read-only) и результаты проверок
 * контролёра по каждому шву. Человек видит: какие швы заданы, какая прибавка
 * объявлена, откуда она взялась, и сходятся ли стороны.
 *
 * Переопределение (override) параметров шва — через сервер: человек меняет
 * `declaredEaseMm` / `declaredEaseSource` / `correspondenceSource` в форме
 * спека, перезапускает студию, и новая выкройка собирается с исправленным графом.
 */
export function SeamGraphInspector({
  spec,
  pieces,
  qcIssues,
}: {
  spec: DesignSpec;
  pieces: readonly PatternPiece[];
  qcIssues: readonly QcIssue[];
}) {
  // Используем швы из спеки, или генерируем клиентский граф из seamEdges
  const seams =
    spec.seams ??
    generateSeamGraphClient(
      pieces.map((p) => ({ id: p.id, seamEdges: p.seamEdges, outline: p.outline }))
    );

  // Группируем замечания QC по кодам графа швов
  const seamGraphIssues = useMemo(() => {
    const bySeam = new Map<string, QcIssue[]>();
    for (const issue of qcIssues) {
      // Коды графа швов: SEAM_MISMATCH, DANGLING_SEAM, SEAM_UNVERIFIABLE, NOTCH_PAIR, SEAM_GRAPH_EMPTY, SEAM_GRAPH_INCOMPLETE, PIECE_UNATTACHED
      if (
        [
          "SEAM_MISMATCH",
          "DANGLING_SEAM",
          "SEAM_UNVERIFIABLE",
          "NOTCH_PAIR",
          "SEAM_GRAPH_EMPTY",
          "SEAM_GRAPH_INCOMPLETE",
          "PIECE_UNATTACHED",
        ].includes(issue.code)
      ) {
        // Пытаемся определить, к какому шву относится замечание
        const seamId = issue.pieces[0] ? `piece-${issue.pieces[0]}` : "global";
        const list = bySeam.get(seamId) ?? [];
        list.push(issue);
        bySeam.set(seamId, list);
      }
    }
    return bySeam;
  }, [qcIssues]);

  // Строим результаты проверок для каждого шва
  const seamResults = useMemo((): SeamCheckResult[] => {
    if (seams.length === 0) return [];

    const byId = new Map(pieces.map((piece) => [piece.id, piece]));

    return seams.map((seam) => {
      // Проверяем целостность
      let integrityFail = false;
      for (const edge of [...seam.edgesA, ...seam.edgesB]) {
        const piece = byId.get(edge.piece);
        if (!piece) {
          integrityFail = true;
          break;
        }
        const hasEdge = piece.outline.some((seg) => seg.name === edge.edge);
        if (!hasEdge) {
          integrityFail = true;
          break;
        }
      }

      // Проверяем парность (есть ли declaredEaseSource)
      const parityUnverifiable = !seam.declaredEaseSource;

      // Проверяем надсечки (есть ли correspondenceSource)
      const notchUnverifiable = !seam.correspondenceSource;

      // Собираем замечания QC для этого шва
      const issues =
        seamGraphIssues.get(`piece-${seam.edgesA[0]?.piece ?? seam.edgesB[0]?.piece ?? ""}`) ?? [];
      const hasFail = issues.some((i) => i.level === "error");
      const hasUnverifiable = issues.some(
        (i) => i.level === "warn" && i.code === "SEAM_UNVERIFIABLE"
      );

      // Определяем общий статус и человеческое объяснение
      let overallStatus: "pass" | "fail" | "unverifiable" | "note" = "pass";
      let human: string;

      if (hasFail) {
        overallStatus = "fail";
        human = issues.map((i) => i.human).join("; ");
      } else if (integrityFail) {
        overallStatus = "fail";
        human = "Целостность нарушена: деталь или ребро не найдены в комплекте";
      } else if (parityUnverifiable || notchUnverifiable || hasUnverifiable) {
        overallStatus = "unverifiable";
        const reasons: string[] = [];
        if (parityUnverifiable) reasons.push("нет источника объявленной прибавки");
        if (notchUnverifiable) reasons.push("нет источника соответствия точек");
        if (hasUnverifiable) reasons.push("QC: нет источника нормы");
        human = "Проверить нечем: " + reasons.join(", ");
      } else if (issues.length > 0) {
        overallStatus = "note";
        human = issues.map((i) => i.human).join("; ");
      } else {
        human = "Проверки пройдены";
      }

      return {
        seam,
        check: "all",
        status: overallStatus,
        human,
        pieces: [...new Set(issues.flatMap((i) => i.pieces))],
      };
    });
  }, [seams, pieces, seamGraphIssues]);

  const statusLabel = (status: SeamCheckResult["status"]) => {
    switch (status) {
      case "pass":
        return <span className="text-green">✓ пройдено</span>;
      case "fail":
        return <span className="text-thread">✗ ошибка</span>;
      case "unverifiable":
        return <span className="text-gold">⚠ проверить нечем</span>;
      case "note":
        return <span className="text-ink-3">ℹ сведения</span>;
    }
  };

  if (seams.length === 0) {
    return (
      <Card title="Граф швов">
        <div className="rounded-plate border border-gold bg-gold-wash p-3">
          <p className="text-sm font-semibold text-ink">Граф швов пуст</p>
          <p className="text-sm text-ink-2">
            В спецификации нет графа швов. Парность швов и совпадение надсечек не проверялись.
            Добавьте швы в спецификацию (поле <code>seams</code>), чтобы включить гейт 1
            (SEAM_MISMATCH).
          </p>
        </div>
        <p className="mt-2 text-xs text-ink-3">
          Граф швов — это явные пары сторон с заявленной прибавкой. Прибавка обязана прийти извне
          (из бюджета прибавок или из режима шитья), а не из разности длин.
        </p>
      </Card>
    );
  }

  return (
    <Card title="Граф швов">
      <p className="text-xs text-ink-3 mb-3">
        {seams.length} шв{seams.length > 1 ? "а" : ""} в графе. Статусы:{" "}
        {seamResults.filter((r) => r.status === "pass").length} пройдено,{" "}
        {seamResults.filter((r) => r.status === "fail").length} ошибок,{" "}
        {seamResults.filter((r) => r.status === "unverifiable").length} проверить нечем.
      </p>

      <div className="space-y-3">
        {seamResults.map((result, index) => {
          const seam = result.seam;
          const label = seam.id
            ? `«${seam.id}»`
            : `${seam.edgesA.map((e) => `${e.piece}/${e.edge}`).join(" + ")} ↔ ${seam.edgesB.map((e) => `${e.piece}/${e.edge}`).join(" + ")}`;

          return (
            <details
              key={seam.id ?? index}
              className="rounded-plate border border-hair bg-paper-hi p-3"
            >
              <summary className="flex items-baseline justify-between gap-2 cursor-pointer">
                <span className="font-mono text-sm text-ink">{label}</span>
                <span className="text-xs">{statusLabel(result.status)}</span>
              </summary>
              <div className="mt-2 space-y-1 text-xs text-ink-2">
                <p>
                  <strong>Режим:</strong> {seam.mode ?? "arc-length"}{" "}
                  {seam.mode === "eased" && (
                    <span>
                      {" "}
                      (растяжение {((seam.declaredEaseFraction ?? 0) * 100).toFixed(0)}%)
                    </span>
                  )}
                  {seam.mode === "gathered" && (
                    <span> (сборка {((seam.declaredEaseFraction ?? 0) * 100).toFixed(0)}%)</span>
                  )}
                </p>
                <p>
                  <strong>Прибавка:</strong> {seam.declaredEaseMm?.toFixed(1) ?? "не задана"} мм
                  {seam.declaredEaseSource && (
                    <span className="text-green ml-1">(источник: {seam.declaredEaseSource})</span>
                  )}
                  {!seam.declaredEaseSource && (
                    <span className="text-gold ml-1">(источник не указан)</span>
                  )}
                </p>
                <p>
                  <strong>Соответствие точек:</strong>{" "}
                  {seam.correspondenceSource ? (
                    <span className="text-green">источник: {seam.correspondenceSource}</span>
                  ) : (
                    <span className="text-gold">не указан</span>
                  )}
                </p>
                <p>
                  <strong>Допуск надсечек:</strong>{" "}
                  {seam.notchToleranceMm !== null && seam.notchToleranceMm !== undefined
                    ? `${seam.notchToleranceMm.toFixed(2)} мм`
                    : "по умолчанию (0.5 мм)"}
                  {seam.notchToleranceSource && (
                    <span className="text-green ml-1">(источник: {seam.notchToleranceSource})</span>
                  )}
                </p>
                <p>
                  <strong>Тип шва:</strong> {seam.seamType ?? "plain"}
                </p>
                <p className="font-mono">{result.human}</p>
                {result.pieces.length > 0 && (
                  <p className="text-ink-3">Детали: {result.pieces.join(", ")}</p>
                )}
              </div>
            </details>
          );
        })}
      </div>

      {/* Глобальные замечания графа */}
      <details className="mt-4 rounded-plate border border-hair bg-paper-hi p-3">
        <summary className="text-sm font-semibold text-green">Полнота графа</summary>
        <div className="mt-2 text-xs text-ink-2">
          <p>Все детали, участвующие в швах:</p>
          <ul className="list-disc list-inside mt-1 space-y-1">
            {seams
              .flatMap((seam) => [...seam.edgesA, ...seam.edgesB].map((e) => e.piece))
              .filter((v, i, a) => a.indexOf(v) === i)
              .map((pieceId) => (
                <li key={pieceId}>
                  {pieceId} — рёбра:{" "}
                  {seams
                    .flatMap((seam) => [...seam.edgesA, ...seam.edgesB])
                    .filter((e) => e.piece === pieceId)
                    .map((e) => e.edge)
                    .join(", ")}
                </li>
              ))}
          </ul>
          <p className="mt-2">
            Детали без швов:{" "}
            {pieces
              .filter(
                (p) => !seams.some((s) => [...s.edgesA, ...s.edgesB].some((e) => e.piece === p.id))
              )
              .map((p) => p.id)
              .join(", ") || "нет"}
          </p>
        </div>
      </details>
    </Card>
  );
}
