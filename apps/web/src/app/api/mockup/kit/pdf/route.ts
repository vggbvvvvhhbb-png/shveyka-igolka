import { NextResponse } from "next/server";
import { MissingMeasurementsError } from "@shveyka/pattern";
import { buildKit, mockupSelection } from "@/lib/mockup";
import { clientIp, limitRequest } from "@/lib/guard";

/**
 * Файл комплекта макета: чертёж, протокол, журнал и калибровочный квадрат.
 *
 * Один файл вместо четырёх: комплект должен печататься одним жестом, иначе
 * протокол отделится от чертежа и макет перестанет быть макетом.
 *
 * Порядок страниц: чертёж → протокол и журнал → калибровочный квадрат.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Лимит на сборку файла: 5 файлов за минуту с одного адреса. */
const PDF_LIMIT = 5;
const PDF_WINDOW_SEC = 60;

/** Тело запроса. */
type PdfRequest = {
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

/** POST /api/mockup/kit/pdf — файл комплекта макета. */
export async function POST(request: Request) {
  const limited = await limitRequest(request, {
    key: `mockup-pdf:${clientIp(request)}`,
    limit: PDF_LIMIT,
    windowSec: PDF_WINDOW_SEC,
    requestId: "mockup-pdf",
    message: "Слишком много файлов подряд. Подождите минуту.",
  });
  if (limited) return limited;

  let payload: PdfRequest;
  try {
    payload = (await request.json()) as PdfRequest;
  } catch {
    return NextResponse.json({ error: "Не удалось прочитать запрос." }, { status: 400 });
  }

  const designId = typeof payload.designId === "string" ? payload.designId : "";
  if (!designId) {
    return NextResponse.json({ error: "В запросе нет дизайна." }, { status: 400 });
  }

  const measurements = readMeasurements(payload.measurements);
  if (!measurements) {
    return NextResponse.json({ error: "Мерки должны быть числами." }, { status: 400 });
  }

  const selection = mockupSelection();
  if (!selection.designs.includes(designId)) {
    return NextResponse.json({ error: "Это изделие не выбрано под макет." }, { status: 409 });
  }

  try {
    const kit = await buildKit(designId, measurements);
    if (!kit) {
      return NextResponse.json(
        { error: "По этому изделию нет измеренной основы: комплект собрать не из чего." },
        { status: 409 }
      );
    }
    return new NextResponse(Buffer.from(kit.bytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="maket-${designId.replace(/[^a-z0-9-]/gi, "-")}.pdf"`,
        "Cache-Control": "no-store",
        "X-Pattern-Pages": String(kit.pages),
      },
    });
  } catch (cause) {
    if (cause instanceof MissingMeasurementsError) {
      return NextResponse.json({ error: cause.message, missing: cause.missing }, { status: 400 });
    }
    console.error("[mockup/kit/pdf] не удалось собрать файл комплекта:", cause);
    return NextResponse.json(
      { error: "Не удалось собрать файл комплекта. Проверьте мерки." },
      { status: 500 }
    );
  }
}
