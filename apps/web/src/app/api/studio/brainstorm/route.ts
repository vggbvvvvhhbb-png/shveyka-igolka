import { NextResponse } from "next/server";
import { brainstorm } from "@shveyka/core/pattern/brainstorm";
import type { BrainstormTraceEvent } from "@shveyka/core/pattern/brainstormTrace";

/**
 * Подбор изделия по желанию: агент «Дизайнер».
 *
 * Отдаём потоком событий (SSE), а не обычным ответом: подбор занимает время
 * и человек должен видеть, что идёт работа, а не пустую страницу.
 *
 * Кадры — те же, что у трассы студии: строка `data: {…}`, а что за событие —
 * поле `t`. Значит, клиент читает поток тем же разборщиком и без второго
 * протокола в голове.
 */

export const runtime = "nodejs";

/** Тело запроса. */
type BrainstormRequest = {
  wish?: unknown;
};

/** Как часто шлём «пинг», чтобы прокси не закрыл простаивающее соединение. */
const HEARTBEAT_MS = 15_000;

/** Сообщение по умолчанию: без стектрейсов и внутренних деталей. */
const GENERIC_ERROR = "Не удалось подобрать изделие. Попробуйте ещё раз.";

/**
 * Объяснение сбоя человеческим языком.
 *
 * Детали ошибки человеку не нужны и не помогают: показываем, что делать.
 */
function humanMessage(err: unknown): string {
  if (err instanceof Error && err.name === "AbortError") return "Подбор отменён.";
  return GENERIC_ERROR;
}

/** POST /api/studio/brainstorm — подобрать изделие по желанию. */
export async function POST(request: Request): Promise<Response> {
  let payload: BrainstormRequest;
  try {
    payload = (await request.json()) as BrainstormRequest;
  } catch {
    return NextResponse.json({ error: "Не удалось прочитать запрос." }, { status: 400 });
  }

  const wish = typeof payload.wish === "string" ? payload.wish.trim().slice(0, 400) : "";
  if (wish.length === 0) {
    return NextResponse.json(
      { error: "Напишите, что хотите сшить: например «юбка в пол»." },
      { status: 400 }
    );
  }

  const encoder = new TextEncoder();

  // Отмена: клиент отключился — работу надо прекратить, а не досчитать.
  const abort = new AbortController();
  const stop = () => abort.abort();
  if (request.signal.aborted) stop();
  else request.signal.addEventListener("abort", stop, { once: true });

  let ping: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: BrainstormTraceEvent) => {
        if (abort.signal.aborted) return;
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };

      // Пинг: соединение не должно молчать дольше, чем ждут прокси.
      ping = setInterval(() => {
        if (abort.signal.aborted) return;
        controller.enqueue(encoder.encode(": ping\n\n"));
      }, HEARTBEAT_MS);

      try {
        send({ t: "status", phase: "thinking", message: "Думаю…" });
        const ideas = await brainstorm(
          { wish },
          {
            onDelta: (text) => send({ t: "delta", text }),
            signal: abort.signal,
          }
        );
        // Готовый результат: те же поля, что прежний ответ отдавал в JSON.
        send({ t: "done", wish, ideas });
      } catch (err) {
        if (!abort.signal.aborted) send({ t: "error", message: humanMessage(err) });
      } finally {
        if (ping) clearInterval(ping);
        try {
          controller.close();
        } catch {
          // Поток уже закрыт клиентом: закрывать второй раз не нужно.
        }
      }
    },
    cancel() {
      // Клиент ушёл: гасим работу и таймер пинга.
      abort.abort();
      if (ping) clearInterval(ping);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      // Прокси не должен копить ответ: поток должен идти кадр за кадром.
      "X-Accel-Buffering": "no",
    },
  });
}
