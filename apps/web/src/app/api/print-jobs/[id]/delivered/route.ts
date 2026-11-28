import { NextResponse } from "next/server";
import { getDbSingleton, queries } from "@shveyka/db";

/**
 * Отметка «файл доставлен».
 *
 * Бот отмечает заказ после того, как отправил файл в чат: по заказу видно,
 * что выкройка не просто собрана, а дошла до человека.
 */

export const runtime = "nodejs";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  try {
    const db = getDbSingleton();
    const job = await queries.getPrintJob(db, id);
    if (!job) {
      return NextResponse.json({ error: "Заказ не найден." }, { status: 404 });
    }
    await queries.markPrintJobDelivered(db, id);
    return NextResponse.json({ id, status: "delivered" });
  } catch (cause) {
    console.error("[print-jobs/delivered] не удалось отметить доставку:", cause);
    return NextResponse.json({ error: "Не удалось отметить доставку." }, { status: 500 });
  }
}
