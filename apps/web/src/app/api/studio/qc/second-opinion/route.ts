import { NextResponse } from "next/server";
import { createRequestId } from "@shveyka/core";
import { DesignSpecSchema, type PatternPiece } from "@shveyka/core/pattern/contracts";
import { runSecondOpinion, type SecondOpinionReport } from "@shveyka/agents/qc";
import { getDbSingleton, queries } from "@shveyka/db";
import { buildPatternSet, MissingMeasurementsError } from "@shveyka/pattern";
import { errorResponse, logFailure } from "@/lib/apiResponse";

/**
 * Второе мнение: независимый контролёр OpenSloper.
 *
 * Маршрут делает ровно одну вещь: отдаёт наши мерки и нашу геометрию внешнему
 * движку и возвращает отчёт о расхождении чисел. Наше построение — первый
 * источник истины, движок — второе мнение; ничего никуда не конвертируется и
 * ни под что не подгоняется.
 *
 * Если движка нет в системе, это не поломка: маршрут отвечает 200 со статусом
 * «движок недоступен», и студия показывает бейдж без второго мнения.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Тело запроса. */
type SecondOpinionRequest = {
  /** Сохранённая выкройка: берём мерки и детали из базы. */
  patternId?: unknown;
  /** Либо спецификация с мерками — тогда выкройка собирается на ходу. */
  spec?: unknown;
  measurements?: unknown;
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

/** POST /api/studio/qc/second-opinion — спросить второе мнение. */
export async function POST(request: Request) {
  const requestId = createRequestId();
  let payload: SecondOpinionRequest;
  try {
    payload = (await request.json()) as SecondOpinionRequest;
  } catch {
    return errorResponse("Не удалось прочитать запрос.", 400, requestId);
  }

  const patternId =
    typeof payload.patternId === "string" && payload.patternId.length > 0
      ? payload.patternId
      : null;

  let pieces: PatternPiece[];
  let measurements: Record<string, number>;

  try {
    if (patternId) {
      const loaded = await loadPattern(patternId);
      if (!loaded) {
        return errorResponse("Выкройка не найдена.", 404, requestId);
      }
      pieces = loaded.pieces;
      measurements = loaded.measurements;
    } else {
      const spec = DesignSpecSchema.safeParse(payload.spec);
      if (!spec.success) {
        return errorResponse(
          "Проверьте мерки и параметры изделия: запрос не проходит проверку.",
          400,
          requestId
        );
      }
      const read = readMeasurements(payload.measurements);
      if (!read) {
        return errorResponse("Мерки должны быть числами.", 400, requestId);
      }
      measurements = read;
      pieces = (await buildPatternSet({ spec: spec.data, measurements, id: "second-opinion" }))
        .pieces;
    }
  } catch (cause) {
    if (cause instanceof MissingMeasurementsError) {
      return errorResponse(cause.message, 400, requestId);
    }
    logFailure("studio/qc/second-opinion", requestId, cause);
    return errorResponse("Не удалось подготовить выкройку для проверки.", 500, requestId);
  }

  try {
    const report = await runSecondOpinion({ measurements, pieces });
    if (patternId) await saveReport(patternId, report);
    return NextResponse.json({ report, persisted: patternId !== null });
  } catch (cause) {
    logFailure("studio/qc/second-opinion", requestId, cause);
    return errorResponse("Не удалось получить второе мнение.", 500, requestId);
  }
}

/** GET /api/studio/qc/second-opinion?patternId=… — сохранённый отчёт. */
export async function GET(request: Request) {
  const requestId = createRequestId();
  const patternId = new URL(request.url).searchParams.get("patternId");
  if (!patternId) {
    return errorResponse("Нужна выкройка: укажите её идентификатор.", 400, requestId);
  }
  if (!process.env.DATABASE_URL) {
    return errorResponse("Отчёт недоступен: нет подключения к базе.", 503, requestId);
  }
  try {
    const db = getDbSingleton();
    const report = await queries.getQcReportOpensloper(db, patternId);
    return NextResponse.json({ report: report ?? null });
  } catch (cause) {
    logFailure("studio/qc/second-opinion", requestId, cause);
    return errorResponse("Не удалось прочитать отчёт.", 500, requestId);
  }
}

/**
 * Берёт мерки и детали сохранённой выкройки.
 *
 * Версия нужна последняя: правка параметров создаёт новую версию, и сравнивать
 * надо с той, что человек видит на чертеже.
 */
async function loadPattern(
  patternId: string
): Promise<{ pieces: PatternPiece[]; measurements: Record<string, number> } | null> {
  if (!process.env.DATABASE_URL) return null;
  const db = getDbSingleton();
  const [version, spec] = await Promise.all([
    queries.getLatestPatternVersion(db, patternId),
    queries.getDesignSpec(db, patternId),
  ]);
  if (!version) return null;
  return {
    pieces: version.pieces as PatternPiece[],
    measurements: spec?.measurements ?? {},
  };
}

/**
 * Кладёт отчёт в базу.
 *
 * Отчёт — часть истории выкройки, но её потеря не должна ломать ответ: если
 * база недоступна, человек всё равно увидит вердикт.
 */
async function saveReport(patternId: string, report: SecondOpinionReport): Promise<void> {
  if (!process.env.DATABASE_URL) return;
  try {
    const db = getDbSingleton();
    await queries.saveQcReportOpensloper(db, { patternId, report });
  } catch (cause) {
    logFailure("studio/qc/second-opinion", patternId, cause);
  }
}
