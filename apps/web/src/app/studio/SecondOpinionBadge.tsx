"use client";

import { useCallback, useState } from "react";
import type { DesignSpec } from "@shveyka/core";
import { btnGhostCls, Card } from "@/components/ui";

/**
 * Бейдж «второе мнение» в студии.
 *
 * Показывает, что сказала независимая проверка OpenSloper: сошлись ли числа с
 * нашей геометрией. Наше построение остаётся первым источником истины —
 * бейдж ничего не меняет, только показывает расхождение.
 *
 * Если движка нет в системе, это не ошибка студии: бейдж честно говорит, что
 * второго мнения не было.
 */

/** Отчёт о втором мнении в том виде, в каком его отдаёт сервер. */
export type SecondOpinionReport = {
  engine: string;
  version: string;
  ranAt: string;
  available: boolean;
  status: "ok" | "problems" | "failed" | "unavailable";
  verdict: "ok" | "warn" | "fail" | "unknown";
  problems: { code: string; message: string; severity: string | null }[];
  diffs: {
    metric: string;
    labelRu: string;
    ours: number;
    theirs: number;
    deltaMm: number;
    level: "ok" | "warn" | "fail";
  }[];
  notes: string[];
  detail: string | null;
};

/** Что бейдж умеет спросить у сервера. */
type Props = {
  /** Сохранённая выкройка: если она есть, отчёт кладётся в базу. */
  patternId: string | null;
  /** Спецификация изделия — нужна, когда выкройка ещё не сохранена. */
  spec: DesignSpec;
  /** Мерки в миллиметрах. */
  measurements: Record<string, number>;
};

/** Человекочитаемый вывод по вердикту. */
function verdictLine(report: SecondOpinionReport): string {
  if (!report.available) {
    return report.detail ?? "Движок недоступен: второго мнения не было.";
  }
  if (report.verdict === "ok") {
    return "Сошлось: наши числа совпали с расчётом OpenSloper.";
  }
  if (report.verdict === "warn") {
    return "Расхождения небольшие — в пределах 5 мм.";
  }
  if (report.verdict === "fail") {
    return "Расхождение больше 5 мм: стоит перепроверить крой.";
  }
  return "Сравнить было нечего: движок не сообщил сопоставимых величин.";
}

export function SecondOpinionBadge({ patternId, spec, measurements }: Props) {
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<SecondOpinionReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** Просит у сервера второе мнение и показывает результат. */
  const ask = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/studio/qc/second-opinion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patternId ? { patternId } : { spec, measurements }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "Не удалось получить второе мнение.");
      }
      const data = (await response.json()) as { report: SecondOpinionReport };
      setReport(data.report);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось получить второе мнение.");
    } finally {
      setBusy(false);
    }
  }, [patternId, spec, measurements]);

  return (
    <Card title="Второе мнение (OpenSloper)">
      <div className="flex flex-wrap items-center gap-2">
        <button className={btnGhostCls} onClick={ask} disabled={busy}>
          {busy ? "Проверяю…" : "Проверить вторым мнением"}
        </button>
        {report && (
          <span className="text-xs text-ink-2">
            {`Движок OpenSloper ${report.version} · проверка ${new Date(
              report.ranAt
            ).toLocaleString("ru-RU")}`}
          </span>
        )}
      </div>

      {error && <p className="mt-2 text-sm text-thread">{error}</p>}

      {report && (
        <div className="mt-2 space-y-2">
          <p className="text-sm text-ink-2">{verdictLine(report)}</p>

          {report.diffs.length > 0 && (
            <ul className="space-y-1 text-xs text-ink-3">
              {report.diffs.map((diff) => (
                <li key={diff.metric}>
                  {`${diff.labelRu}: у нас ${diff.ours} мм, у OpenSloper ${diff.theirs} мм, ` +
                    `расхождение ${diff.deltaMm} мм`}
                </li>
              ))}
            </ul>
          )}

          {report.notes.map((note, index) => (
            <p key={`${index}-${note.slice(0, 12)}`} className="text-xs text-ink-3">
              {note}
            </p>
          ))}
        </div>
      )}

      {!report && !error && (
        <p className="mt-2 text-xs text-ink-3">
          Независимая проверка: OpenSloper строит свою основу из тех же мерок, и мы сравниваем
          числа. Ваша выкройка остаётся основной — расхождение только показывается.
        </p>
      )}
    </Card>
  );
}
