import { NextResponse } from "next/server";
import { createRequestId } from "@shveyka/core";
import {
  DesignSpecSchema,
  type DesignSpec,
  type PatternPiece,
  type QcReport,
} from "@shveyka/core/pattern/contracts";
import { applyHandleDrag, writeSpecNumber } from "@shveyka/core/pattern/handles";
import { getDbSingleton, queries } from "@shveyka/db";
import {
  buildHandles,
  buildPatternSet,
  findHandle,
  MissingMeasurementsError,
} from "@shveyka/pattern";
import { piecesToSvg } from "@shveyka/pattern/export/svg-document";
import { errorResponse, logFailure } from "@/lib/apiResponse";
import { recipeVersionFor } from "@/lib/recipeVersion";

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
  /**
   * Правка перетаскиванием «ручки» на канвасе.
   *
   * Клиент присылает, куда человек перетащил точку, а параметр считает
   * сервер: он знает текущую геометрию, коэффициент и границы. Так правка
   * идёт по тому же пути, что и правка агентом, — через проверку схемой и
   * полную пересборку.
   */
  handle?: unknown;
  /**
   * Текущая спецификация с чертежа.
   *
   * Человек мог поменять параметры в форме после того, как выкройка была
   * сохранена. Тогда сервер берёт за основу то, что человек видит, — иначе
   * правка вернула бы чертёж к старому состоянию.
   */
  spec?: unknown;
  /** Кто предложил правку: `agent` или `user`. */
  createdBy?: unknown;
};

/** Правка перетаскиванием: идентификатор ручки и новая точка, миллиметры. */
type HandleDrag = {
  id: string;
  point: { x: number; y: number };
};

/** Читает правку ручкой из тела запроса; null — если её там нет. */
function readHandleDrag(value: unknown): HandleDrag | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const id = typeof record.id === "string" ? record.id : "";
  const point = record.point as Record<string, unknown> | undefined;
  if (!id || !point) return null;
  const x = typeof point.x === "number" && Number.isFinite(point.x) ? point.x : null;
  const y = typeof point.y === "number" && Number.isFinite(point.y) ? point.y : null;
  if (x === null || y === null) return null;
  return { id, point: { x, y } };
}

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

  const drag = readHandleDrag(payload.handle);
  const hasPatch =
    !!payload.patch && typeof payload.patch === "object" && !Array.isArray(payload.patch);

  if (!hasPatch && !drag) {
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

    const baseSpec =
      payload.spec && typeof payload.spec === "object"
        ? (payload.spec as DesignSpec)
        : (stored.spec as unknown as DesignSpec);

    // Правка ручкой: движение считает сервер, потому что только он знает
    // текущую геометрию, коэффициент и границы параметра.
    let nextSpec: Record<string, unknown> = { ...baseSpec };
    if (drag) {
      const current = await buildPatternSet({
        spec: baseSpec,
        measurements: stored.measurements,
        id,
        version: 1,
      });
      const handles = buildHandles({
        spec: baseSpec,
        measurements: stored.measurements,
        pieces: current.pieces,
      });
      const handle = findHandle(handles, drag.id);
      if (!handle) {
        return errorResponse(
          "Этой ручки больше нет: параметры изменились. Потяните ручку заново.",
          409,
          requestId
        );
      }
      nextSpec = applyHandleDrag(baseSpec, handle, drag.point).spec;
    }

    if (hasPatch) {
      // Патч может прийти и с путём («flare.mm»), и обычным ключом
      // спецификации: первый меняет поле внутри объекта, второй — сам объект.
      for (const [key, value] of Object.entries(payload.patch as Record<string, unknown>)) {
        nextSpec = key.includes(".")
          ? writeSpecNumber(nextSpec, key, value as number)
          : { ...nextSpec, [key]: value };
      }
    }

    // Патч накладывается на сохранённую спецификацию и проверяется схемой:
    // неизвестный параметр или неверный тип отклоняются, а не ломают
    // построение.
    const merged = DesignSpecSchema.safeParse(nextSpec);
    if (!merged.success) {
      return errorResponse("Правка не проходит проверку параметров изделия.", 400, requestId);
    }

    const pattern = await buildPatternSet({
      spec: merged.data,
      measurements: stored.measurements,
      id,
      version: 1,
    });

    const previous = await queries.getPattern(db, id);
    const version = (previous?.version ?? 1) + 1;

    // Текущая спецификация сохраняется вместе с версией: `design_specs`
    // хранит состояние «сейчас», а версия — снимок того, что именно строилось.
    await queries.saveDesignSpec(db, {
      id,
      userKey: stored.user_key,
      garment: String(merged.data.garment),
      spec: merged.data as unknown as Record<string, unknown>,
      measurements: stored.measurements,
    });

    await queries.savePattern(db, {
      id,
      specId: id,
      recipe: String(merged.data.garment),
      // Версия рецепта, которой пересобрана выкройка: по сохранённой
      // версии видно, каким кодом она построена.
      recipeVersion: recipeVersionFor(String(merged.data.garment)),
      version,
      qc: pattern.qc as unknown as Record<string, unknown>,
    });
    await queries.savePatternVersion(db, {
      id: `${id}-v${version}`,
      patternId: id,
      version,
      pieces: pattern.pieces as unknown[],
      svg: piecesToSvg(pattern.pieces),
      // Снимок спецификации этой версии: `design_specs` хранит состояние
      // «сейчас», а версия — то, из чего собрана именно она.
      specSnapshot: merged.data as unknown as Record<string, unknown>,
      createdBy: payload.createdBy === "agent" ? "agent" : "user",
    });

    return NextResponse.json({
      patternId: id,
      version,
      spec: pattern.spec,
      pieces: pattern.pieces,
      qc: pattern.qc,
      handles: buildHandles({
        spec: merged.data,
        measurements: stored.measurements,
        pieces: pattern.pieces,
      }),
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
