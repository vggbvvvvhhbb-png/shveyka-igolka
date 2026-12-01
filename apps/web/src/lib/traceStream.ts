import type { Trace } from "@shveyka/core";

/**
 * Разбор потока событий трассы.
 *
 * Поток приходит по SSE: строки «data: {...}», разделённые пустой строкой.
 * Событие может прийти в нескольких кусках (сеть режет как хочет), поэтому
 * разбор идёт по буферу, а не по кускам ответа.
 *
 * Разборщик общий для всех потоков студии: и трасса сборки, и подбор изделия
 * приходят одинаково — строки «data:» с JSON внутри. Тип события задаёт
 * вызывающий: по умолчанию это `Trace`, а для подбора изделия — события
 * подбора.
 */

/**
 * Проверка кадра: отбрасывает всё, что событием не является.
 *
 * Без неё разборщик пропускает любой JSON: мусор в потоке человеку показывать
 * нельзя.
 */
export type EventGuard<T> = (value: unknown) => value is T;

/**
 * Достаёт из буфера готовые события.
 *
 * Возвращает события и остаток буфера: недописанная часть ждёт следующего
 * куска.
 */
export function extractTraceEvents<T = Trace>(
  buffer: string,
  guard?: EventGuard<T>
): { events: T[]; rest: string } {
  const events: T[] = [];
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
      let parsed: unknown;
      try {
        parsed = JSON.parse(payload);
      } catch {
        // Неразобранное событие пропускаем: лучше потерять строку журнала,
        // чем уронить весь поток.
        continue;
      }
      if (guard && !guard(parsed)) continue;
      events.push(parsed as T);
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
export async function readTraceStream<T = Trace>(
  response: Response,
  onEvent: (event: T) => void,
  guard?: EventGuard<T>
): Promise<T[]> {
  const body = response.body;
  if (!body) return [];

  const reader = body.getReader();
  const decoder = new TextDecoder();
  const events: T[] = [];
  let buffer = "";

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const parsed = extractTraceEvents(buffer, guard);
    buffer = parsed.rest;
    for (const event of parsed.events) {
      events.push(event);
      onEvent(event);
    }
  }

  // Последнее событие может прийти без завершающей пустой строки.
  const tail = extractTraceEvents(`${buffer}\n\n`, guard);
  for (const event of tail.events) {
    events.push(event);
    onEvent(event);
  }

  return events;
}
