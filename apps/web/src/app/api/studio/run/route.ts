import { DesignSpecSchema, createRequestId, GARMENT_CATALOG, type Trace } from "@shveyka/core";
import { parsePatternFormat } from "@shveyka/core/pattern/format";
import { runStudio } from "@shveyka/agents";
import { getDbSingleton, queries } from "@shveyka/db";
import { buildPatternPdf } from "@shveyka/pattern/export/pdf";
import { RECIPES } from "@shveyka/pattern";
import { errorResponse, logFailure } from "@/lib/apiResponse";
import { clientIp, limitRequest } from "@/lib/guard";
import { studioPdfs } from "@/lib/studioCache";

/**
 * Запуск студии с видимой трассой.
 *
 * Маршрут отдаёт поток событий (SSE): человек видит, как строится выкройка —
 * план, инструмент, артефакт, замечания контролёра, — и может кликнуть по
 * замечанию, чтобы подсветить нужные детали на канвасе.
 *
 * Поток, а не обычный ответ, потому что работа занимает секунды: с готовым
 * файлом человек ждал бы впустую.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GENERIC_ERROR = "Не удалось собрать выкройку, попробуйте позже";

/** Тело запроса. */
type RunRequest = {
  spec?: unknown;
  measurements?: unknown;
  format?: unknown;
  title?: unknown;
  /** Отразить детали: нужно проектору, который переворачивает изображение. */
  mirror?: unknown;
};

/** Мерки: только числа. */
function readMeasurements(value: unknown): Record<string, number> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const result: Record<string, number> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (typeof item !== "number" || !Number.isFinite(item)) return null;
    result[key] = item;
  }
  return result;
}

/**
 * Сохраняет запуск агентов.
 *
 * База может быть недоступна (локальная сборка без DATABASE_URL) — тогда
 * выкройка всё равно собирается, а трасса просто не сохраняется.
 */
async function saveRun(
  id: string,
  garment: string,
  trace: Trace[],
  model: string | null,
  usage: { promptTokens: number; completionTokens: number; totalTokens: number } | null
): Promise<void> {
  if (!process.env.DATABASE_URL) return;
  try {
    await queries.saveAgentRun(getDbSingleton(), {
      id,
      garment,
      status: "done",
      trace,
      model,
      usage,
    });
  } catch (err) {
    logFailure("studio/run", id, err);
  }
}

/** POST /api/studio/run — собрать выкройку и показать трассу. */
export async function POST(request: Request): Promise<Response> {
  const requestId = createRequestId();

  const limited = await limitRequest(request, {
    key: `studio:${clientIp(request)}`,
    requestId,
    message: "Слишком много сборок, подождите минуту",
  });
  if (limited) return limited;

  let payload: RunRequest;
  try {
    payload = (await request.json()) as RunRequest;
  } catch {
    return errorResponse("Некорректный запрос", 400, requestId);
  }

  const spec = DesignSpecSchema.safeParse(payload.spec);
  if (!spec.success) {
    return errorResponse(
      "Проверьте мерки и параметры изделия: запрос не проходит проверку.",
      400,
      requestId
    );
  }

  const measurements = readMeasurements(payload.measurements);
  if (!measurements) {
    return errorResponse("Мерки должны быть числами.", 400, requestId);
  }

  const format = parsePatternFormat(payload.format);
  const mirror = payload.mirror === true;
  const title = typeof payload.title === "string" ? payload.title.slice(0, 120) : undefined;
  const runId = crypto.randomUUID();
  const garmentLabel = GARMENT_CATALOG.find((item) => item.id === spec.data.garment)?.label;

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: Trace) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };

      try {
        const result = await runStudio(
          {
            spec: spec.data,
            measurements,
            patternId: runId,
            garmentLabel,
          },
          { onEvent: send }
        );

        const pdf = await buildPatternPdf({
          pieces: result.pattern.pieces,
          format,
          mirror,
          title: title ?? "Выкройка",
          // Инструкция по пошиву печатается вместе с выкройкой: отдельный
          // файл человек потеряет, а шаги нужны сразу после раскроя.
          steps: RECIPES[spec.data.garment]?.steps,
        });

        const filename = `vykroyka-${spec.data.garment}.pdf`;
        studioPdfs.set(runId, { bytes: pdf.bytes, pages: pdf.pages, filename });

        const done: Trace = {
          t: "done",
          pdfUrl: `/api/studio/runs/${runId}/pdf`,
          pages: pdf.pages,
          spec: result.pattern.spec,
        };
        send(done);

        await saveRun(
          runId,
          spec.data.garment,
          [...result.trace, done],
          result.controllerModel,
          null
        );
      } catch (err) {
        logFailure("studio/run", requestId, err);
        send({
          t: "error",
          message:
            err instanceof Error && err.name === "MissingMeasurementsError"
              ? err.message
              : GENERIC_ERROR,
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store",
      Connection: "keep-alive",
      "X-Request-Id": requestId,
      "X-Run-Id": runId,
    },
  });
}
