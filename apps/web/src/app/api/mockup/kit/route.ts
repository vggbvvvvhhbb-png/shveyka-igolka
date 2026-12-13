import { NextResponse } from "next/server";
import { MissingMeasurementsError } from "@shveyka/pattern";
import { buildKit, mockupSelection } from "@/lib/mockup";
import { clientIp, limitRequest } from "@/lib/guard";

/**
 * Сборка комплекта макета по меркам человека.
 *
 * Ответ — план комплекта: детали, раскрой по материалам, порядок сборки,
 * протокол проверок и честный статус (что мешает, о чём предупреждаем, чего
 * не смогли проверить). Файл печати собирается отдельно: `/api/mockup/kit/pdf`.
 *
 * Сборка идёт на сервере: драфт FreeSewing тяжёлый и синхронный (FS-17).
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Лимит на сборку: 10 комплектов за минуту с одного адреса. */
const KIT_LIMIT = 10;
const KIT_WINDOW_SEC = 60;

/** Тело запроса. */
type KitRequest = {
  designId?: unknown;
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

/** POST /api/mockup/kit — собрать комплект макета. */
export async function POST(request: Request) {
  const limited = await limitRequest(request, {
    key: `mockup-kit:${clientIp(request)}`,
    limit: KIT_LIMIT,
    windowSec: KIT_WINDOW_SEC,
    requestId: "mockup-kit",
    message: "Слишком много сборок подряд. Подождите минуту.",
  });
  if (limited) return limited;

  let payload: KitRequest;
  try {
    payload = (await request.json()) as KitRequest;
  } catch {
    return NextResponse.json({ error: "Не удалось прочитать запрос." }, { status: 400 });
  }

  const designId = typeof payload.designId === "string" ? payload.designId : "";
  if (!designId) {
    return NextResponse.json(
      { error: "В запросе нет дизайна: комплект макета собирается для выбранного изделия." },
      { status: 400 }
    );
  }

  const measurements = readMeasurements(payload.measurements);
  if (!measurements) {
    return NextResponse.json({ error: "Мерки должны быть числами." }, { status: 400 });
  }

  const selection = mockupSelection();
  if (!selection.designs.includes(designId)) {
    return NextResponse.json(
      {
        error:
          "Это изделие не выбрано под макет. Под макет выбраны: " +
          selection.designs.join(", ") +
          ".",
      },
      { status: 409 }
    );
  }

  try {
    const kit = await buildKit(designId, measurements);
    if (!kit) {
      return NextResponse.json(
        { error: "По этому изделию нет измеренной основы: комплект собрать не из чего." },
        { status: 409 }
      );
    }
    return NextResponse.json({
      designId,
      designLabel: kit.designLabel,
      plan: kit.plan,
      pieces: kit.pieces,
      seams: kit.seams,
      pages: kit.pages,
      kitPages: kit.kitPages,
    });
  } catch (cause) {
    if (cause instanceof MissingMeasurementsError) {
      return NextResponse.json({ error: cause.message, missing: cause.missing }, { status: 400 });
    }
    // Клиенту — обобщённое сообщение, в журнал — подробности.
    console.error("[mockup/kit] не удалось собрать комплект:", cause);
    return NextResponse.json(
      { error: "Не удалось собрать комплект макета. Проверьте мерки." },
      { status: 500 }
    );
  }
}
