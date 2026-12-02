import type { Trace } from "@shveyka/core";

/**
 * Источники построения из трассы.
 *
 * Трасса — это то, что человек видит: план, поиск по книгам, замечания
 * контролёра. Источники методики раньше попадали в неё только количеством
 * («найдено столько-то»), и человек не знал, на чём стоит его чертёж.
 * Теперь событие несёт сами источники, и панель методики показывает их
 * без отдельного запроса.
 */

/** Веб-страница, на которую опирался план. */
export type TraceSource = {
  title: string;
  url: string;
  snippet?: string;
};

/** Книжная выдержка: книга, глава, печатная страница и текст. */
export type TraceCitation = {
  title: string;
  chapter?: string | null;
  page: number;
  text: string;
};

/** Что нашлось в трассе: веб-страницы и книжные выдержки. */
export type Provenance = {
  sources: TraceSource[];
  citations: TraceCitation[];
};

/** Проверка: это похоже на источник? */
function isSource(value: unknown): value is TraceSource {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.title === "string" && typeof item.url === "string";
}

/** Проверка: это похоже на книжную выдержку? */
function isCitation(value: unknown): value is TraceCitation {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.title === "string" && typeof item.page === "number";
}

/**
 * Источники и выдержки из трассы.
 *
 * Берутся из событий инструментов: «pattern/plan» несёт веб-страницы,
 * «books/search» — книжные выдержки с печатными страницами.
 */
export function provenanceFromEvents(events: readonly Trace[]): Provenance {
  const sources: TraceSource[] = [];
  const citations: TraceCitation[] = [];

  for (const event of events) {
    if (event.t !== "tool") continue;
    const args = event.args;
    if (!args || typeof args !== "object") continue;
    const payload = args as { sources?: unknown; citations?: unknown };

    if (Array.isArray(payload.sources)) {
      for (const item of payload.sources) {
        if (isSource(item)) sources.push(item);
      }
    }
    if (Array.isArray(payload.citations)) {
      for (const item of payload.citations) {
        if (isCitation(item)) citations.push(item);
      }
    }
  }

  return { sources, citations };
}

/**
 * Событие трассы, по которому открывают панель методики.
 *
 * Клик по событию с источниками должен открывать методику: человек спросил
 * «на чём построено», и ответ должен быть на экране.
 */
export function opensMethodology(event: Trace | undefined): boolean {
  if (!event || event.t !== "tool") return false;
  const args = event.args;
  if (!args || typeof args !== "object") return false;
  const payload = args as { sources?: unknown; citations?: unknown };
  return (
    (Array.isArray(payload.sources) && payload.sources.length > 0) ||
    (Array.isArray(payload.citations) && payload.citations.length > 0)
  );
}
