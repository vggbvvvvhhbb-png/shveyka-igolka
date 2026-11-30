"use client";

import { useCallback, useMemo, useState } from "react";
import type {
  DesignSpec,
  DraftingPlan,
  DraftingProgram,
  PatternPiece,
  QcReport,
  Trace,
} from "@shveyka/core";
import { btnCls, btnGhostCls, Card, NumberField, SelectField } from "@/components/ui";
import { PatternCanvas } from "./PatternCanvas";
import { TraceChat } from "./TraceChat";

/**
 * Выкройка по замыслу: человек пишет словами, что хочет сшить, и получает
 * выкройку, посчитанную по его меркам.
 *
 * Здесь всё, что человек делает руками: описывает изделие, проверяет мерки и
 * смотрит результат. Сборку делает сервер — ключи модели в браузере не
 * появляются никогда.
 *
 * Чертёж рисуется тем же канвасом, что и в студии: детали приходят в
 * готовом формате, поэтому на экране и в PDF это одна и та же выкройка.
 */

/** Ответ сервера. */
type IntentResponse = {
  trace?: Trace[];
  plan?: DraftingPlan | null;
  program?: DraftingProgram | null;
  qc?: QcReport | null;
  pieces?: PatternPiece[] | null;
  failure?: string | null;
  error?: string;
};

/** Мерки по умолчанию — те же, что и в студии, в сантиметрах. */
const DEFAULTS = {
  waist: 70,
  hip: 98,
  bust: 90,
  waistToKnee: 45,
};

export function IntentClient() {
  const [intent, setIntent] = useState("");
  const [waistCm, setWaistCm] = useState(DEFAULTS.waist);
  const [hipCm, setHipCm] = useState(DEFAULTS.hip);
  const [bustCm, setBustCm] = useState(DEFAULTS.bust);
  const [waistToKneeCm, setWaistToKneeCm] = useState(DEFAULTS.waistToKnee);
  const [easeProfile, setEaseProfile] = useState<DesignSpec["easeProfile"]>("classic");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  // Ход работы агентов и детали, к которым относится выбранное событие.
  const [events, setEvents] = useState<Trace[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [highlight, setHighlight] = useState<string[]>([]);
  const [pieces, setPieces] = useState<PatternPiece[]>([]);
  const [qc, setQc] = useState<QcReport | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);

  const measurements = useMemo(
    () => ({
      waist: Math.round(waistCm * 10),
      hip: Math.round(hipCm * 10),
      bust: Math.round(bustCm * 10),
      waistToKnee: Math.round(waistToKneeCm * 10),
    }),
    [waistCm, hipCm, bustCm, waistToKneeCm]
  );

  /** Клик по событию трассы: подсветить детали, о которых оно говорит. */
  const selectEvent = useCallback(
    (index: number) => {
      setSelectedIndex(index);
      const event = events[index];
      if (!event) return;
      if (event.t === "qc") setHighlight(event.pieces);
      else if (event.t === "artifact") setHighlight(event.diff.changedPieces);
    },
    [events]
  );

  /** Сборка выкройки по замыслу. */
  async function build() {
    if (intent.trim().length === 0) {
      setError("Напишите, что хотите сшить: например «юбка в пол с оборками».");
      return;
    }
    setBusy(true);
    setError(null);
    setFailure(null);
    setEvents([]);
    setSelectedIndex(null);
    setHighlight([]);
    setPieces([]);
    setQc(null);
    setPdfUrl(null);

    try {
      const response = await fetch("/api/studio/intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent, measurements, easeProfile }),
      });
      const data = (await response.json().catch(() => null)) as IntentResponse | null;
      if (!response.ok) {
        setError(data?.error ?? "Не удалось собрать выкройку по замыслу.");
        return;
      }
      setEvents(data?.trace ?? []);
      setPieces(data?.pieces ?? []);
      setQc(data?.qc ?? null);
      setFailure(data?.failure ?? null);
      const done = (data?.trace ?? []).find((event) => event.t === "done");
      setPdfUrl(done && done.t === "done" && done.pdfUrl ? done.pdfUrl : null);
    } catch {
      setError("Сервер недоступен. Проверьте соединение.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card title="Своя выкройка по замыслу">
        <p className="text-sm text-ink-2">
          Опишите изделие своими словами и проверьте мерки: выкройка соберётся по ним, без готовых
          размеров из каталога.
        </p>

        <label className="block space-y-1">
          <span className="text-sm font-medium text-ink-2">Что вы хотите сшить?</span>
          <textarea
            className="w-full rounded-plate border border-hair-2 bg-paper px-3 py-2 text-ink"
            value={intent}
            onChange={(event) => setIntent(event.target.value)}
            placeholder="например: юбка чуть ниже колена, с расклешем и поясом"
            rows={3}
            maxLength={2000}
          />
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <NumberField
            label="Обхват талии"
            value={waistCm}
            onChange={setWaistCm}
            suffix="см"
            step={1}
            hint="Измеряется свободно, по самому узкому месту"
          />
          <NumberField
            label="Обхват бёдер"
            value={hipCm}
            onChange={setHipCm}
            suffix="см"
            step={1}
          />
          <NumberField
            label="Обхват груди"
            value={bustCm}
            onChange={setBustCm}
            suffix="см"
            step={1}
          />
          <NumberField
            label="От талии до колена"
            value={waistToKneeCm}
            onChange={setWaistToKneeCm}
            suffix="см"
            step={1}
            hint="Через бедро, по боку"
          />
          <SelectField
            label="Посадка"
            value={easeProfile}
            onChange={(value) => setEaseProfile(value as DesignSpec["easeProfile"])}
            options={[
              { value: "fitted", label: "Приталенная" },
              { value: "classic", label: "Обычная" },
              { value: "loose", label: "Свободная" },
              { value: "knit", label: "Трикотаж" },
            ]}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button className={btnCls} onClick={build} disabled={busy}>
            {busy ? "Собираю…" : "Собрать по замыслу"}
          </button>
          {pdfUrl && (
            <a className={btnGhostCls} href={pdfUrl} download>
              Скачать PDF
            </a>
          )}
        </div>

        {error && <p className="text-sm text-thread">{error}</p>}
        {failure && <p className="text-sm text-thread">{failure}</p>}
      </Card>

      {pieces.length > 0 && (
        <Card title="Чертёж по вашему замыслу">
          <PatternCanvas pieces={pieces} highlightPieces={highlight} mode="pieces" />
          <p className="text-xs text-ink-3">
            Печатайте без масштабирования: 100%, без «подгонки под страницу». В PDF есть
            калибровочный квадрат 100×100 мм — проверьте его линейкой до раскроя.
          </p>
        </Card>
      )}

      <Card title="Ход работы">
        <TraceChat
          events={events}
          selectedIndex={selectedIndex}
          onSelect={selectEvent}
          busy={busy}
          emptyHint="Опишите изделие и нажмите «Собрать по замыслу» — здесь появится ход работы."
        />
      </Card>

      {qc && qc.issues.length > 0 && (
        <Card
          title="Проверка контролёра"
          accent={qc.issues.some((issue) => issue.level === "error")}
        >
          <ul className="space-y-2 text-sm">
            {qc.issues.map((issue, index) => (
              <li key={`${issue.code}-${index}`}>
                <b>
                  {issue.level === "error"
                    ? "Ошибка"
                    : issue.level === "warn"
                      ? "Внимание"
                      : "Заметка"}
                  :
                </b>{" "}
                {issue.human}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
