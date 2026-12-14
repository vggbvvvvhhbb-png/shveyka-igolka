"use client";

import type { Trace } from "@shveyka/core";

/**
 * Чат студии: видная трасса работы агентов.
 *
 * Это не переписка с моделью, а журнал шагов: план, вызов инструмента,
 * артефакт, замечания контролёра. Каждое замечание кликабельно — по клику
 * на канвасе подсвечивается деталь, о которой оно говорит.
 */

export type TraceChatProps = {
  events: Trace[];
  /** Событие, по которому сейчас подсвечены детали. */
  selectedIndex: number | null;
  /** Клик по событию. */
  onSelect: (index: number) => void;
  /** Идёт ли сборка. */
  busy?: boolean;
  /** Что показать, пока событий нет. */
  emptyHint?: string;
};

/** Подпись уровня замечания. */
function levelLabel(level: "error" | "warn" | "info"): string {
  if (level === "error") return "Ошибка";
  if (level === "warn") return "Внимание";
  return "Заметка";
}

/** Цвет рамки по уровню замечания. */
function levelClass(level: "error" | "warn" | "info"): string {
  if (level === "error") return "border-thread";
  if (level === "warn") return "border-gold";
  return "border-hair";
}

/** Детали, о которых говорит событие: по ним подсвечивается чертёж. */
function eventPieces(event: Trace): string[] {
  if (event.t === "qc") return event.pieces;
  if (event.t === "artifact") return event.diff.changedPieces;
  return [];
}

/** Описание события для человека. */
function eventTitle(event: Trace): string {
  switch (event.t) {
    case "plan":
      return `План: ${event.agent}`;
    case "tool":
      return `Инструмент: ${event.name}`;
    case "artifact":
      return `Чертёж, версия ${event.version}`;
    case "qc":
      return `${levelLabel(event.level)}: ${event.code}`;
    case "done":
      return "Готово";
    case "notice":
      return `Заметка от ${event.agent}`;
    case "error":
      return "Не получилось";
  }
}

/** Что подробнее показать под заголовком события. */
function eventDetail(event: Trace): string[] {
  switch (event.t) {
    case "plan":
      return event.steps;
    case "tool":
      return [`Агент: ${event.agent}`];
    case "artifact":
      return [event.diff.summary];
    case "qc":
      return [event.human, ...(event.explanation ? [event.explanation] : [])];
    case "done":
      return [`Страниц в PDF: ${event.pages}`];
    case "notice":
      return [event.message];
    case "error":
      return [event.message];
  }
}

export function TraceChat({
  events,
  selectedIndex,
  onSelect,
  busy = false,
  emptyHint = "Запустите студию — здесь появится ход работы агентов.",
}: TraceChatProps) {
  if (events.length === 0) {
    if (busy) {
      return (
        <p className="text-sm text-ink-3">
          {emptyHint} <span className="text-thread">…</span>
        </p>
      );
    }
    return <p className="text-sm text-ink-3">{emptyHint}</p>;
  }

  return (
    <ol className="space-y-2">
      {events.map((event, index) => {
        const detail = eventDetail(event);
        const pieces = eventPieces(event);
        const clickable = pieces.length > 0;
        const selected = index === selectedIndex;
        const accent =
          event.t === "qc"
            ? levelClass(event.level)
            : event.t === "notice"
              ? "border-gold"
              : event.t === "error"
                ? "border-thread"
                : "border-hair";

        const content = (
          <>
            <p className="text-sm font-medium text-ink">{eventTitle(event)}</p>
            {detail.map((line) => (
              <p key={line} className="mt-1 text-xs text-ink-2">
                {line}
              </p>
            ))}
            {event.t === "qc" && event.fix && Object.keys(event.fix).length > 0 && (
              <p className="mt-1 text-xs text-thread">
                {`Правка параметром: ${Object.entries(event.fix)
                  .map(([key, value]) => `${key} → ${String(value)}`)
                  .join(", ")}`}
              </p>
            )}
            {clickable && (
              <p className="mt-1 text-xs text-ink-3">
                {selected
                  ? "Детали подсвечены на чертеже"
                  : `Нажмите, чтобы подсветить ${pieces.length === 1 ? "деталь" : "детали"} на чертеже`}
              </p>
            )}
          </>
        );

        return (
          <li key={`${event.t}-${index}`}>
            {clickable ? (
              <button
                type="button"
                onClick={() => onSelect(index)}
                aria-pressed={selected}
                className={[
                  "block w-full rounded-plate border-l-4 border border-hair bg-paper-hi px-3 py-2 text-left transition-colors",
                  accent,
                  selected ? "bg-wash" : "hover:bg-wash",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-thread/30 focus-visible:ring-offset-2 focus-visible:ring-offset-paper",
                ].join(" ")}
              >
                {content}
              </button>
            ) : (
              <div
                className={[
                  "rounded-plate border-l-4 border border-hair bg-paper-hi px-3 py-2",
                  accent,
                ].join(" ")}
              >
                {content}
              </div>
            )}
          </li>
        );
      })}
      {busy && <li className="text-xs text-ink-3">Продолжаю…</li>}
    </ol>
  );
}
