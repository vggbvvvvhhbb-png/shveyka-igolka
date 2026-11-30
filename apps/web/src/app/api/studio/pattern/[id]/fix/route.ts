import { NextResponse } from "next/server";
import { createRequestId } from "@shveyka/core";
import {
  DesignSpecSchema,
  type DesignSpec,
  type PatternPiece,
  type QcReport,
} from "@shveyka/core/pattern/contracts";
import { getDbSingleton, queries } from "@shveyka/db";
import { buildPatternSet, MissingMeasurementsError } from "@shveyka/pattern";
import { piecesToSvg } from "@shveyka/pattern/export/svg-document";
import { errorResponse, logFailure } from "@/lib/apiResponse";

/**
 * Правка параметров выкройки.
 *
 * Геометрию руками не трогают: агент-«Контролёр» предлагает изменить
 * параметр спецификации, а маршрут пересобирает выкройку целиком. Так
 * припуски, надсечки и линия талии остаются согласованными — после
 * перерисовки путей они бы разъехались.
 *
 * Правка принимается только если проходит схему спецификации: сломанная
 * спецификация в построение не уедет.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Тело запроса: патч параметров. */
type FixRequest = {
  /** Параметры, которые меняются. */
  patch?: unknown;
  /** Кто предложил правку: `agent` или `user`. */
  createdBy?: unknown;
};

/** POST /api/studio/pattern/:id/fix — применить правку и пересобрать. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const requestId = createRequestId();

  let payload: FixRequest;
  try {
    payload = (await request.json()) as FixRequest;
  } catch {
    return errorResponse("Не удалось прочитать запрос.", 400, requestId);
  }

  if (!payload.patch || typeof payload.patch !== "object" || Array.isArray(payload.patch)) {
    return errorResponse("Правка должна быть объектом с параметрами.", 400, requestId);
  }

  if (!process.env.DATABASE_URL) {
    return errorResponse(
      "Правка сохранённой выкройки недоступна: нет базы данных.",
      503,
      requestId
    );
  }

  try {
    const db = getDbSingleton();
    const stored = await queries.getDesignSpec(db, id);
    if (!stored) {
      return errorResponse("Выкройка не найдена.", 404, "studio/pattern/fix");
    }

    // Патч накладывается на сохранённую спецификацию и проверяется схемой:
    // неизвестный параметр или неверный тип отклоняются, а не ломают
    // построение.
    const merged = DesignSpecSchema.safeParse({
      ...(stored.spec as unknown as DesignSpec),
      ...(payload.patch as Record<string, unknown>),
    });
    if (!merged.success) {
      return errorResponse("Правка не проходит проверку параметров изделия.", 400, requestId);
    }

    const pattern = buildPatternSet({
      spec: merged.data,
      measurements: stored.measurements,
      id,
      version: 1,
    });

    const previous = await queries.getPattern(db, id);
    const version = (previous?.version ?? 1) + 1;

    await queries.savePattern(db, {
      id,
      specId: id,
      recipe: String(merged.data.garment),
      version,
      qc: pattern.qc as unknown as Record<string, unknown>,
    });
    await queries.savePatternVersion(db, {
      id: `${id}-v${version}`,
      patternId: id,
      version,
      pieces: pattern.pieces as unknown[],
      svg: piecesToSvg(pattern.pieces),
      createdBy: payload.createdBy === "agent" ? "agent" : "user",
    });

    return NextResponse.json({
      patternId: id,
      version,
      spec: pattern.spec,
      pieces: pattern.pieces,
      qc: pattern.qc,
    });
  } catch (cause) {
    if (cause instanceof MissingMeasurementsError) {
      return errorResponse(cause.message, 400, requestId);
    }
    logFailure("studio/pattern/fix", requestId, cause);
    return errorResponse("Не удалось пересобрать выкройку после правки.", 500, requestId);
  }
}

/** Типы, которые маршрут возвращает: детали и отчёт контролёра. */
export type FixedPattern = {
  patternId: string;
  version: number;
  spec: DesignSpec;
  pieces: PatternPiece[];
  qc: QcReport;
};
