import { NextResponse } from "next/server";
import { createRequestId } from "@shveyka/core";
import { getDbSingleton, queries } from "@shveyka/db";
import { errorResponse, logFailure } from "@/lib/apiResponse";

/**
 * Запуск агентов: изделие, модель, расход токенов.
 *
 * Сама трасса лежит рядом — на `/api/studio/runs/:id/trace`.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/studio/runs/:id — сведения о запуске. */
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
    return NextResponse.json({
      id: run.id,
      garment: run.garment,
      status: run.status,
      model: run.model,
      usage: run.usage,
      createdAt: run.created_at,
    });
  } catch (err) {
    logFailure("studio/run", requestId, err);
    return errorResponse("Не удалось прочитать запуск, попробуйте позже", 500, requestId);
  }
}
