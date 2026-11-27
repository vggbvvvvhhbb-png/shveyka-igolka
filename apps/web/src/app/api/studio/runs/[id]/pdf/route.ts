import { createRequestId } from "@shveyka/core";
import { errorResponse } from "@/lib/apiResponse";
import { studioPdfs } from "@/lib/studioCache";

/**
 * Готовый PDF по идентификатору запуска.
 *
 * Файл живёт в памяти процесса: он нужен сразу после сборки, а хранить его
 * на диске ради одной выгрузки незачем.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/studio/runs/:id/pdf — файл выкройки. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const requestId = createRequestId();
  const { id } = await params;

  const pdf = studioPdfs.get(id);
  if (!pdf) {
    return errorResponse("Файл уже не хранится: соберите выкройку заново.", 404, requestId);
  }

  return new Response(Buffer.from(pdf.bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${pdf.filename}"`,
      "Cache-Control": "no-store",
      "X-Pattern-Pages": String(pdf.pages),
      "X-Request-Id": requestId,
    },
  });
}
