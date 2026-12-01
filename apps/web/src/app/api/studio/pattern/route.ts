import { NextResponse } from "next/server";
import { createRequestId } from "@shveyka/core";
import {
  DesignSpecSchema,
  type PatternPiece,
  type QcReport,
} from "@shveyka/core/pattern/contracts";
import { getDbSingleton, queries } from "@shveyka/db";
import { buildHandles, buildPatternSet, MissingMeasurementsError } from "@shveyka/pattern";
import { piecesToSvg } from "@shveyka/pattern/export/svg-document";
import { errorResponse, logFailure } from "@/lib/apiResponse";
import { recipeVersionFor } from "@/lib/recipeVersion";

/**
 * Сборка выкройки по спецификации и меркам.
 *
 * Маршрут отвечает на вопрос «что получится из этих мерок и этих параметров».
 * Ответ — комплект деталей и отчёт контролёра; всё, что можно посчитать,
 * считается кодом, модель здесь не участвует.
 *
 * Собранная выкройка сохраняется: по ней потом приходит правка параметров
 * (`/api/studio/pattern/:id/fix`), поэтому нужны замысел, мерки и номер
 * версии. Если базы нет (локальная сборка без `DATABASE_URL`), маршрут всё
 * равно отвечает — просто без сохранения.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Кто заказал, если это не Telegram-бот: у студии своего входа нет. */
const DEFAULT_USER_KEY = "web:studio";

/** Тело запроса. */
type PatternRequest = {
  spec?: unknown;
  measurements?: unknown;
  /** Кто заказал: `tg:<id>` для бота, `web:<id>` для сайта. */
  userKey?: unknown;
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

/** POST /api/studio/pattern — собрать выкройку и сохранить её. */
export async function POST(request: Request) {
  const requestId = createRequestId();
  let payload: PatternRequest;
  try {
    payload = (await request.json()) as PatternRequest;
  } catch {
    return errorResponse("Не удалось прочитать запрос.", 400, requestId);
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

  const userKey =
    typeof payload.userKey === "string" && payload.userKey.length > 0
      ? payload.userKey.slice(0, 120)
      : DEFAULT_USER_KEY;

  const patternId = crypto.randomUUID();

  try {
    const pattern = buildPatternSet({
      spec: spec.data,
      measurements,
      id: patternId,
      version: 1,
    });

    await savePattern({
      patternId,
      userKey,
      spec: spec.data,
      measurements,
      pieces: pattern.pieces,
      qc: pattern.qc,
      version: 1,
    });

    return NextResponse.json({
      patternId,
      version: pattern.version,
      spec: pattern.spec,
      pieces: pattern.pieces,
      qc: pattern.qc,
      handles: buildHandles({
        spec: spec.data,
        measurements,
        pieces: pattern.pieces,
      }),
    });
  } catch (cause) {
    if (cause instanceof MissingMeasurementsError) {
      return errorResponse(cause.message, 400, requestId);
    }
    logFailure("studio/pattern", requestId, cause);
    return errorResponse("Не удалось построить выкройку. Проверьте мерки.", 500, requestId);
  }
}

/**
 * Сохраняет выкройку и её первую версию.
 *
 * База может быть недоступна — тогда выкройка всё равно возвращается, просто
 * без сохранения: потерять запись лучше, чем не показать чертёж.
 */
async function savePattern(input: {
  patternId: string;
  userKey: string;
  spec: Record<string, unknown>;
  measurements: Record<string, number>;
  pieces: PatternPiece[];
  qc: QcReport;
  version: number;
}): Promise<void> {
  if (!process.env.DATABASE_URL) return;
  try {
    const db = getDbSingleton();
    const garment = String(input.spec.garment ?? "custom");
    await queries.saveDesignSpec(db, {
      id: input.patternId,
      userKey: input.userKey,
      garment,
      spec: input.spec,
      measurements: input.measurements,
    });
    await queries.savePattern(db, {
      id: input.patternId,
      specId: input.patternId,
      recipe: garment,
      // Какой версией рецепта собрана выкройка: после правки рецепта старая
      // выкройка остаётся такой, какой была сделана.
      recipeVersion: recipeVersionFor(garment),
      version: input.version,
      qc: input.qc as unknown as Record<string, unknown>,
    });
    await queries.savePatternVersion(db, {
      id: `${input.patternId}-v${input.version}`,
      patternId: input.patternId,
      version: input.version,
      pieces: input.pieces,
      svg: piecesToSvg(input.pieces),
      // Снимок спецификации: версия должна оставаться воспроизводимой, даже
      // если спецификация потом изменится.
      specSnapshot: input.spec,
      createdBy: "user",
    });
  } catch (err) {
    logFailure("studio/pattern", input.patternId, err);
  }
}
