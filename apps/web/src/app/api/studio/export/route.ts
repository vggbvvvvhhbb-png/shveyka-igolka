import { NextResponse } from "next/server";
import { DesignSpecSchema } from "@shveyka/core/pattern/contracts";
import { parsePatternFormat } from "@shveyka/core/pattern/format";
import { buildPatternSet, MissingMeasurementsError } from "@shveyka/pattern";
import { buildPatternPdf } from "@shveyka/pattern/export/pdf";

/**
 * Выгрузка выкройки в PDF.
 *
 * Серверная часть нужна из-за шрифта: в PDF должны быть русские подписи, а
 * файл шрифта лежит на сервере. Ключи и секреты здесь не участвуют — весь
 * маршрут считает геометрию.
 */

export const runtime = "nodejs";

/** Тело запроса: спецификация, мерки и формат печати. */
type ExportRequest = {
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

export async function POST(request: Request) {
  let payload: ExportRequest;
  try {
    payload = (await request.json()) as ExportRequest;
  } catch {
    return NextResponse.json({ error: "Не удалось прочитать запрос." }, { status: 400 });
  }

  const spec = DesignSpecSchema.safeParse(payload.spec);
  if (!spec.success) {
    return NextResponse.json(
      { error: "Проверьте мерки и параметры изделия: запрос не проходит проверку." },
      { status: 400 }
    );
  }

  const measurements = readMeasurements(payload.measurements);
  if (!measurements) {
    return NextResponse.json({ error: "Мерки должны быть числами." }, { status: 400 });
  }

  const format = parsePatternFormat(payload.format);
  const mirror = payload.mirror === true;
  const title = typeof payload.title === "string" ? payload.title.slice(0, 120) : undefined;

  try {
    const pattern = buildPatternSet({ spec: spec.data, measurements, id: "studio" });
    const pdf = await buildPatternPdf({
      pieces: pattern.pieces,
      format,
      mirror,
      title: title ?? "Выкройка",
    });

    return new NextResponse(Buffer.from(pdf.bytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="vykroyka-${spec.data.garment}.pdf"`,
        "Cache-Control": "no-store",
        "X-Pattern-Pages": String(pdf.pages),
      },
    });
  } catch (cause) {
    if (cause instanceof MissingMeasurementsError) {
      return NextResponse.json({ error: cause.message }, { status: 400 });
    }
    // Клиенту — обобщённое сообщение, в журнал — подробности.
    console.error("[studio/export] не удалось собрать PDF:", cause);
    return NextResponse.json(
      { error: "Не удалось построить выкройку. Проверьте мерки." },
      { status: 500 }
    );
  }
}
