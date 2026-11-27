import type { Trace } from "@shveyka/core";

/**
 * Разбор потока событий трассы.
 *
 * Поток приходит по SSE: строки «data: {...}», разделённые пустой строкой.
 * Событие может прийти в нескольких кусках (сеть режет как хочет), поэтому
 * разбор идёт по буферу, а не по кускам ответа.
 */

/**
 * Достаёт из буфера готовые события.
 *
 * Возвращает события и остаток буфера: недописанная часть ждёт следующего
 * куска.
 */
export function extractTraceEvents(buffer: string): { events: Trace[]; rest: string } {
  const events: Trace[] = [];
  let rest = buffer;

  for (;;) {
    const boundary = rest.indexOf("\n\n");
    if (boundary < 0) break;
    const chunk = rest.slice(0, boundary);
    rest = rest.slice(boundary + 2);

    for (const line of chunk.split("\n")) {
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload) continue;
      try {
        events.push(JSON.parse(payload) as Trace);
      } catch {
        // Неразобранное событие пропускаем: лучше потерять строку журнала,
        // чем уронить весь поток.
      }
    }
  }

  return { events, rest };
}

/**
 * Читает поток ответа и отдаёт события по мере появления.
 *
 * Возвращает массив всех событий: он же отдаётся вызывающему коду, чтобы
 * можно было показать трассу целиком после потока.
 */
export async function readTraceStream(
  response: Response,
  onEvent: (event: Trace) => void
): Promise<Trace[]> {
  const body = response.body;
  if (!body) return [];

  const reader = body.getReader();
  const decoder = new TextDecoder();
  const events: Trace[] = [];
  let buffer = "";

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const parsed = extractTraceEvents(buffer);
    buffer = parsed.rest;
    for (const event of parsed.events) {
      events.push(event);
      onEvent(event);
    }
  }

  // Последнее событие может прийти без завершающей пустой строки.
  const tail = extractTraceEvents(`${buffer}\n\n`);
  for (const event of tail.events) {
    events.push(event);
    onEvent(event);
  }

  return events;
}
