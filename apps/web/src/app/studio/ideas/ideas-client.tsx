"use client";

import { useState, type FormEvent } from "react";
import {
  GARMENT_CATALOG,
  isBrainstormTraceEvent,
  type BrainstormTraceEvent,
  type DesignSpec,
} from "@shveyka/core";
import { btnCls, Card, inputCls } from "@/components/ui";
import { readTraceStream } from "@/lib/traceStream";

/**
 * Подбор изделия по желанию.
 *
 * Варианты считает сервер: ядро отдаёт и спецификацию, и эскиз, и
 * объяснение — всё из одного места, чтобы страница и бот видели одно и то же.
 *
 * Ответ приходит потоком: пока подбор идёт, человек видит, что страница не
 * зависла, иначе ожидание выглядит как поломка.
 */

/** Вариант изделия в ответе сервера. */
type Idea = {
  id: string;
  title: string;
  summary: string;
  spec: DesignSpec;
  sketch: string;
  reasons: string[];
};

/** Подпись изделия. */
const LABELS: Record<string, string> = Object.fromEntries(
  GARMENT_CATALOG.map((item) => [item.id, item.label])
);

export function IdeasClient() {
  const [wish, setWish] = useState("");
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Что сейчас происходит: «Думаю…» и найденные варианты по ходу дела.
  const [phase, setPhase] = useState<string | null>(null);
  // Картинки эскизов по идее: рисует сервер, ключ в браузере не появляется.
  const [images, setImages] = useState<Record<string, string>>({});
  const [drawing, setDrawing] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);

  /**
   * Просит сервер нарисовать идею.
   *
   * Картинка — украшение: схема силуэта, нарисованная кодом, остаётся
   * основной, потому что она честная и не зависит от генератора.
   */
  async function drawSketch(idea: Idea) {
    setDrawing(idea.id);
    setImageError(null);
    try {
      const response = await fetch("/api/studio/sketch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: idea.title,
          summary: idea.summary,
          silhouette: idea.spec.silhouette,
        }),
      });
      const data = (await response.json()) as { image?: string; error?: string };
      if (!response.ok || !data.image) {
        setImageError(data.error ?? "Не удалось нарисовать эскиз.");
        return;
      }
      setImages((current) => ({ ...current, [idea.id]: data.image as string }));
    } catch {
      setImageError("Сервер недоступен. Проверьте соединение.");
    } finally {
      setDrawing(null);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (wish.trim().length === 0) {
      setError("Напишите, что хотите сшить: например «юбка в пол».");
      return;
    }
    setBusy(true);
    setError(null);
    setIdeas([]);
    setPhase("Думаю…");
    try {
      const response = await fetch("/api/studio/brainstorm", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify({ wish }),
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error ?? "Не удалось подобрать изделие.");
        return;
      }

      // Поток читается тем же разборщиком, что и трасса сборки.
      const events = await readTraceStream<BrainstormTraceEvent>(
        response,
        (event) => {
          if (event.t === "status") setPhase(event.message ?? "Думаю…");
          else if (event.t === "delta") setPhase(event.text);
          else if (event.t === "error") setError(event.message);
          else if (event.t === "done") setIdeas(event.ideas);
        },
        isBrainstormTraceEvent
      );

      // Поток оборвался на середине: ни результата, ни объяснения нет.
      if (!events.some((event) => event.t === "done" || event.t === "error")) {
        setError("Ответ сервера не дошёл до конца. Попробуйте ещё раз.");
      }
    } catch {
      setError("Сервер недоступен. Проверьте соединение.");
      setIdeas([]);
    } finally {
      setBusy(false);
      setPhase(null);
    }
  }

  return (
    <div className="space-y-6">
      <Card title="Что хотите сшить?">
        <form onSubmit={submit} className="space-y-4">
          <label className="block space-y-1">
            <span className="text-sm font-medium text-ink-2">Желание</span>
            <input
              className={inputCls}
              value={wish}
              onChange={(event) => setWish(event.target.value)}
              placeholder="например: лёгкая юбка в пол на лето"
              maxLength={400}
            />
          </label>
          <button
            className={`${btnCls} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-thread/30 focus-visible:ring-offset-2 focus-visible:ring-offset-paper`}
            type="submit"
            disabled={busy}
          >
            {busy ? "Подбираю…" : "Подобрать"}
          </button>
        </form>
        {busy && phase && (
          <p className="mt-4 text-sm text-ink-3" role="status">
            {phase}
          </p>
        )}
        {error && (
          <p className="mt-4 rounded border border-ink-3/40 bg-ink/5 px-4 py-3 text-sm text-ink-2">
            {error}
          </p>
        )}
      </Card>

      {ideas.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          {ideas.map((idea) => (
            <Card key={idea.id} title={idea.title}>
              <div className="mx-auto w-40">
                {images[idea.id] ? (
                  // Картинка от сервера: это иллюстрация, а не чертёж.
                  <img
                    src={images[idea.id]}
                    alt={`Эскиз: ${idea.title}`}
                    className="w-full rounded border border-hair bg-white"
                  />
                ) : (
                  <div
                    // Эскиз рисует ядро: строка SVG собрана там, не приходит из сети.
                    dangerouslySetInnerHTML={{ __html: idea.sketch }}
                  />
                )}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="text-sm underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-thread/30 focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
                  disabled={drawing === idea.id}
                  onClick={() => drawSketch(idea)}
                >
                  {drawing === idea.id ? "Рисую…" : "Нарисовать картинкой"}
                </button>
                {images[idea.id] && (
                  <button
                    type="button"
                    className="text-sm underline text-ink-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-thread/30 focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
                    onClick={() =>
                      setImages((current) => {
                        const next = { ...current };
                        delete next[idea.id];
                        return next;
                      })
                    }
                  >
                    Вернуть схему
                  </button>
                )}
              </div>
              {imageError && <p className="mt-2 text-xs text-thread">{imageError}</p>}
              <p className="mt-3 text-sm text-ink-2">{idea.summary}</p>
              <dl className="mt-3 space-y-1 text-xs text-ink-3">
                <div className="flex justify-between gap-3">
                  <dt>Изделие</dt>
                  <dd>{LABELS[idea.spec.garment] ?? idea.spec.garment}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>Длина</dt>
                  <dd>{Math.round(idea.spec.lengthMm / 10)} см</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>Пояс</dt>
                  <dd>{idea.spec.waistFinish}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>Посадка</dt>
                  <dd>{idea.spec.easeProfile}</dd>
                </div>
              </dl>
              <ul className="mt-3 space-y-1 text-xs text-ink-3">
                {idea.reasons.map((reason) => (
                  <li key={reason}>— {reason}</li>
                ))}
              </ul>
              <a className="mt-4 inline-block text-sm underline" href="/studio">
                Построить выкройку по меркам
              </a>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
