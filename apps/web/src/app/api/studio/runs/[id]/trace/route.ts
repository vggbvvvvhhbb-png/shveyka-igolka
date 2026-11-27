import { createRequestId, type Trace } from "@shveyka/core";
import { getDbSingleton, queries } from "@shveyka/db";
import { errorResponse, logFailure } from "@/lib/apiResponse";

/**
 * Трасса запуска агентов: повторное чтение.
 *
 * Трасса сохранена в базе, поэтому её можно открыть заново — например, из
 * истории студии — и увидеть ровно те же шаги, что были в момент сборки.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/studio/runs/:id/trace — события трассы потоком. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const requestId = createRequestId();
  const { id } = await params;

  if (!process.env.DATABASE_URL) {
    return errorResponse("История запусков недоступна: нет подключения к базе.", 503, requestId);
  }

  try {
    const run = await queries.getAgentRun(getDbSingleton(), id);
    if (!run) return errorResponse("Запуск не найден", 404, requestId);

    const trace = (run.trace ?? []) as Trace[];
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const event of trace) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        }
        controller.close();
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Request-Id": requestId,
      },
    });
  } catch (err) {
    logFailure("studio/trace", requestId, err);
    return errorResponse("Не удалось прочитать трассу, попробуйте позже", 500, requestId);
  }
}
