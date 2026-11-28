import { NextResponse } from "next/server";
import { getDbSingleton, queries } from "@shveyka/db";
import { readPrintJobPdf } from "@/lib/printJobs";

/**
 * Файл выкройки по заказу.
 *
 * Маршрут нужен боту: он заказал выкройку и теперь забирает файл, чтобы
 * отправить его в чат. Отдаём ровно тот файл, который был собран: пересборка
 * дала бы другой результат, а человек уже ждёт этот.
 */

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  try {
    const db = getDbSingleton();
    const job = await queries.getPrintJob(db, id);
    if (!job?.pdf_path) {
      return NextResponse.json({ error: "Выкройка не найдена." }, { status: 404 });
    }

    const bytes = await readPrintJobPdf(job.pdf_path);
    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="vykroyka-${job.garment}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (cause) {
    console.error("[print-jobs/pdf] не удалось отдать файл:", cause);
    return NextResponse.json({ error: "Файл выкройки недоступен." }, { status: 500 });
  }
}
