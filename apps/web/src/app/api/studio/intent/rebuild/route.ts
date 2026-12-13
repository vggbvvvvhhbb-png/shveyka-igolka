import { NextResponse } from "next/server";
import { createRequestId } from "@shveyka/core";
import { DraftingPlanSchema, EaseProfileSchema } from "@shveyka/core";
import { buildFromPlan } from "@shveyka/agents";
import { exportBlockers, MissingMeasurementsError } from "@shveyka/pattern";
import { buildPatternPdf } from "@shveyka/pattern/export/pdf";
import { errorResponse, logFailure } from "@/lib/apiResponse";
import { clientIp, limitRequest } from "@/lib/guard";
import { studioPdfs } from "@/lib/studioCache";

/** Валидация мерок брюк: минимальные/максимальные значения из архетипов. */
function validateTrouserMeasurements(m: Record<string, number>): string | null {
  const checks: Array<{ key: string; minMm: number; maxMm: number; label: string }> = [
    { key: "trouserFrontLength", minMm: 300, maxMm: 2000, label: "Длина переда" },
    { key: "trouserKneeLength", minMm: 200, maxMm: 1200, label: "Длина до колена" },
    { key: "trouserCrotchDepth", minMm: 100, maxMm: 600, label: "Глубина сидения" },
    { key: "trouserBottomWidth", minMm: 100, maxMm: 2000, label: "Ширина низа" },
  ];
  for (const { key, minMm, maxMm, label } of checks) {
    const val = m[key];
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
 * Перестрой чертежа по новым меркам.
 *
 * Это детерминированная перекомпиляция того же плана: ни поиск по книгам, ни
 * вызов модели. Человек поменял мерку — нажал кнопку — получил новый чертёж.
 * Модель в этом пути не участвует (красная линия T-9), поэтому перестроение
 * быстрое, бесплатное и всегда даёт тот же результат при тех же мерках.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Тело запроса. */
type RebuildRequest = {
  plan?: unknown;
  measurements?: unknown;
  easeProfile?: unknown;
  version?: unknown;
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

/** POST /api/studio/intent/rebuild — перестроить чертёж по новым меркам. */
export async function POST(request: Request): Promise<Response> {
  const requestId = createRequestId();

  const limited = await limitRequest(request, {
    key: `studio-rebuild:${clientIp(request)}`,
    limit: 30,
    requestId,
    message: "Слишком много перестроений, подождите минуту",
  });
  if (limited) return limited;

  let payload: RebuildRequest;
  try {
    payload = (await request.json()) as RebuildRequest;
  } catch {
    return errorResponse("Не удалось прочитать запрос.", 400, requestId);
  }

  const parsedPlan = DraftingPlanSchema.safeParse(payload.plan);
  if (!parsedPlan.success) {
    return errorResponse(
      "План постройки не проходит проверку. Перестроить чертёж по нему нельзя — соберите выкройку заново.",
      400,
      requestId
    );
  }

  const measurements = readMeasurements(payload.measurements);
  if (!measurements || Object.keys(measurements).length === 0) {
    return errorResponse("Укажите мерки: без них чертёж не перестроить.", 400, requestId);
  }

  let easeProfile: "fitted" | "classic" | "loose" | "knit" | undefined;
  if (payload.easeProfile !== undefined) {
    const parsed = EaseProfileSchema.safeParse(payload.easeProfile);
    if (!parsed.success) {
      return errorResponse("Посадка выбрана неверно: выберите одну из четырёх.", 400, requestId);
    }
    easeProfile = parsed.data;
  }

  // Валидация мерок брюк перед перестроением.
  const garmentKey = parsedPlan.data.parts.some(
    (p) => p.archetype === "trousers-front" || p.archetype === "trousers-back"
  )
    ? "trousers"
    : null;
  if (garmentKey === "trousers") {
    const validationError = validateTrouserMeasurements(measurements);
    if (validationError) {
      return errorResponse(validationError, 400, requestId);
    }
  }

  const currentVersion =
    typeof payload.version === "number" && Number.isFinite(payload.version) && payload.version >= 1
      ? Math.floor(payload.version)
      : 1;
  const nextVersion = currentVersion + 1;

  try {
    const result = buildFromPlan(parsedPlan.data, measurements, easeProfile ? { easeProfile } : {});

    // PDF не выдаём, пока есть ошибки контролёра: крой по поперечной долевой
    // убивает изделие. Сам чертёж при этом остаётся на экране.
    let pdfUrl = "";
    if (exportBlockers(result.qc).length === 0) {
      try {
        const runId = crypto.randomUUID();
        const attribution = result.provenance?.attribution;
        const pdf = await buildPatternPdf({
          pieces: result.pieces,
          title: result.garmentLabel.slice(0, 80),
          ...(attribution ? { attribution } : {}),
        });
        studioPdfs.set(runId, {
          bytes: pdf.bytes,
          pages: pdf.pages,
          filename: "vykroyka-po-zamyslu.pdf",
        });
        pdfUrl = `/api/studio/runs/${runId}/pdf`;
      } catch (cause) {
        // Чертёж перестроен, а файл подготовить не получилось: человек всё
        // равно видит новый чертёж и может скачать его позже.
        logFailure("studio/rebuild/pdf", requestId, cause);
      }
    }

    return NextResponse.json({
      pieces: result.pieces,
      qc: result.qc,
      program: result.program,
      steps: result.steps ?? null,
      garmentLabel: result.garmentLabel,
      provenance: result.provenance ?? null,
      version: nextVersion,
      pdfUrl,
    });
  } catch (cause) {
    if (cause instanceof MissingMeasurementsError) {
      return errorResponse(cause.message, 400, requestId);
    }
    logFailure("studio/rebuild", requestId, cause);
    return errorResponse(
      "Не удалось перестроить чертёж по этим меркам. Проверьте мерки и попробуйте ещё раз.",
      500,
      requestId
    );
  }
}
