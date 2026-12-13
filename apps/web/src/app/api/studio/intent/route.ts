import { NextResponse } from "next/server";
import { createRequestId } from "@shveyka/core";
import { providerKeyEnv } from "@shveyka/core/ai/llm";
import { parsePatternFormat } from "@shveyka/core/pattern/format";
import {
  DesignSpecSchema,
  EaseProfileSchema,
  type DesignSpec,
} from "@shveyka/core/pattern/contracts";
import { runRedThread } from "@shveyka/agents";
import { exportBlockers } from "@shveyka/pattern";
import { buildPatternPdf } from "@shveyka/pattern/export/pdf";
import { errorResponse, logFailure } from "@/lib/apiResponse";
import { searchBooks } from "@/lib/bookSearch";
import { clientIp, limitRequest } from "@/lib/guard";
import { studioPdfs } from "@/lib/studioCache";

/** Валидация мерок брюк на уровне API (в мм). */
function validateTrouserMeasurementsApi(
  intent: string,
  measurements: Record<string, number>
): string | null {
  const hasTrousers = /брюк|штаны|шорты|джинс/i.test(intent);
  if (!hasTrousers) return null;

  const checks: Array<{ key: string; minMm: number; maxMm: number; label: string }> = [
    { key: "trouserFrontLength", minMm: 300, maxMm: 2000, label: "Длина переда" },
    { key: "trouserKneeLength", minMm: 200, maxMm: 1200, label: "Длина до колена" },
    { key: "trouserCrotchDepth", minMm: 100, maxMm: 600, label: "Глубина сидения" },
    { key: "trouserBottomWidth", minMm: 100, maxMm: 2000, label: "Ширина низа" },
  ];

  for (const { key, minMm, maxMm, label } of checks) {
    const val = measurements[key];
    if (typeof val !== "number" || !Number.isFinite(val)) {
      return `${label} не указана. Введите мерки или выберите размер из таблицы.`;
    }
    if (val < minMm) {
      return `${label}: ${Math.round(val / 10)} см — меньше минимума ${minMm / 10} см. Исправьте ввод.`;
    }
    if (val > maxMm) {
      return `${label}: ${Math.round(val / 10)} см — больше максимума ${maxMm / 10} см. Проверьте ввод.`;
    }
  }
  return null;
}

/**
 * Сборка выкройки по замыслу человека.
 *
 * Это «красная нить» продукта: человек приходит со своими мерками и словами
 * «хочу такую вещь» — и получает выкройку, построенную под него.
 *
 * Ключи остаются на сервере: в браузер уходят только замысел, мерки и
 * результат. Ответ — обычный JSON (не поток): сборка занимает секунды, а
 * человек после неё получает чертёж, проверку контролёра и ссылку на PDF.
 *
 * Ошибки делятся на три вида:
 * - 400 — плохой запрос (пустой замысел, мерки не числа);
 * - 502 — провайдер не ответил: нет ключа или сеть;
 * - 200 с `failure` — конвейер отработал, но выкройку собрать не смог:
 *   план не подошёл или мерок не хватило. Это честный ответ, а не сбой.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Тело запроса. */
type IntentRequest = {
  intent?: unknown;
  measurements?: unknown;
  spec?: unknown;
  easeProfile?: unknown;
  format?: unknown;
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

/** POST /api/studio/intent — собрать выкройку по замыслу. */
export async function POST(request: Request): Promise<Response> {
  const requestId = createRequestId();

  const limited = await limitRequest(request, {
    key: `studio-intent:${clientIp(request)}`,
    limit: 10,
    requestId,
    message: "Слишком много сборок по замыслу, подождите минуту",
  });
  if (limited) return limited;

  let payload: IntentRequest;
  try {
    payload = (await request.json()) as IntentRequest;
  } catch {
    return errorResponse("Не удалось прочитать запрос.", 400, requestId);
  }

  const intent = typeof payload.intent === "string" ? payload.intent.trim().slice(0, 2000) : "";
  if (intent.length === 0) {
    return errorResponse(
      "Напишите, что хотите сшить: например «юбка в пол с оборками».",
      400,
      requestId
    );
  }

  const measurements = readMeasurements(payload.measurements);
  if (!measurements || Object.keys(measurements).length === 0) {
    return errorResponse("Укажите мерки: без них выкройку не построить.", 400, requestId);
  }

  // Ранняя валидация мерок брюк на уровне API
  const apiValidationError = validateTrouserMeasurementsApi(intent, measurements);
  if (apiValidationError) {
    return errorResponse(apiValidationError, 400, requestId);
  }

  let spec: Partial<DesignSpec> | undefined;
  if (payload.spec !== undefined) {
    const parsed = DesignSpecSchema.partial().safeParse(payload.spec);
    if (!parsed.success) {
      return errorResponse(
        "Параметры изделия не проходят проверку: проверьте посадку, длину и припуск.",
        400,
        requestId
      );
    }
    spec = parsed.data;
  }

  let easeProfile: "fitted" | "classic" | "loose" | "knit" | undefined;
  if (payload.easeProfile !== undefined) {
    const parsed = EaseProfileSchema.safeParse(payload.easeProfile);
    if (!parsed.success) {
      return errorResponse("Посадка выбрана неверно: выберите одну из четырёх.", 400, requestId);
    }
    easeProfile = parsed.data;
  }

  if (!providerKeyEnv().present) {
    return errorResponse(
      "Подбор выкройки по замыслу пока не настроен на сервере. Попробуйте позже.",
      502,
      requestId
    );
  }

  const format = parsePatternFormat(payload.format);
  const mirror = payload.mirror === true;
  const runId = crypto.randomUUID();

  try {
    const result = await runRedThread(
      { intent, measurements, ...(spec ? { spec } : {}), ...(easeProfile ? { easeProfile } : {}) },
      {
        publish: async (pieces, info) => {
          // При ошибке контролёра файл не выдаём: крой по поперечной долевой
          // убивает изделие. Чертёж остаётся на экране, чтобы человек увидел
          // и исправил построение.
          if (exportBlockers(info.qc).length > 0) {
            return { pdfUrl: "", pages: 0 };
          }
          try {
            const attribution = info.provenance?.attribution;
            const pdf = await buildPatternPdf({
              pieces,
              format,
              mirror,
              title: info.garmentLabel.slice(0, 80),
              ...(attribution ? { attribution } : {}),
            });
            studioPdfs.set(runId, {
              bytes: pdf.bytes,
              pages: pdf.pages,
              filename: "vykroyka-po-zamyslu.pdf",
            });
            return { pdfUrl: `/api/studio/runs/${runId}/pdf`, pages: pdf.pages };
          } catch (cause) {
            // Чертёж уже собран: подготовить файл не получилось, но выкройку
            // человек всё равно может посмотреть и скачать позже.
            logFailure("studio/intent/pdf", requestId, cause);
            return { pdfUrl: "", pages: 0 };
          }
        },
        // Агент-«Учитель»: ищет по книгам выдержки с номером печатной страницы.
        // Книга даёт основание, размеры по-прежнему считает код.
        searchBooks,
      }
    );

    return NextResponse.json({
      trace: result.trace,
      plan: result.plan,
      program: result.program,
      qc: result.pattern?.qc ?? null,
      pieces: result.pattern?.pieces ?? null,
      provenance: result.pattern?.provenance ?? null,
      failure: result.failure,
    });
  } catch (cause) {
    logFailure("studio/intent", requestId, cause);
    return errorResponse(
      "Не удалось обратиться к модели. Проверьте соединение и попробуйте ещё раз.",
      502,
      requestId
    );
  }
}
