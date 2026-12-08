import { NextResponse } from "next/server";
import { DesignSpecSchema } from "@shveyka/core/pattern/contracts";
import { parsePatternFormat } from "@shveyka/core/pattern/format";
import { getDbSingleton, queries } from "@shveyka/db";
import { buildPatternSet, MissingMeasurementsError, RECIPES } from "@shveyka/pattern";
import { buildPatternPdf } from "@shveyka/pattern/export/pdf";
import { savePrintJobPdf } from "@/lib/printJobs";

/**
 * Заказ на печать: собрать выкройку и отдать файл.
 *
 * Этим маршрутом пользуется Telegram-бот: он просит выкройку, получает файл
 * и отправляет его в чат. Сама геометрия считается здесь же, на сервере: бот
 * о выкройках ничего не знает и не должен.
 */

export const runtime = "nodejs";

/** Тело запроса: спецификация, мерки и формат печати. */
type PrintJobRequest = {
  spec?: unknown;
  measurements?: unknown;
  format?: unknown;
  title?: unknown;
  /** Отразить детали: нужно проектору, который переворачивает изображение. */
  mirror?: unknown;
  /** Выкройка, из которой вырос заказ: если заказ идёт из студии. */
  patternId?: unknown;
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

/** Кто заказал: заголовок бота `X-Shveyka-User`. */
function readUserKey(request: Request): string {
  const header = request.headers.get("x-shveyka-user");
  if (typeof header === "string" && header.trim().length > 0) {
    return header.trim().slice(0, 64);
  }
  return "web:anonymous";
}

/** Выкройка, из которой вырос заказ: если её передали. */
function readPatternId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.slice(0, 120) : null;
}

export async function POST(request: Request) {
  let payload: PrintJobRequest;
  try {
    payload = (await request.json()) as PrintJobRequest;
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
    const pattern = await buildPatternSet({ spec: spec.data, measurements, id: "print" });
    const pdf = await buildPatternPdf({
      pieces: pattern.pieces,
      format,
      mirror,
      title: title ?? "Выкройка",
      // Инструкция по пошиву едет вместе с выкройкой: в Telegram файл один.
      steps: RECIPES[spec.data.garment]?.steps,
    });

    const db = getDbSingleton();

    // Ссылка на выкройку добровольная, но если она есть — она должна вести
    // в существующую выкройку: иначе заказ не сохранится. Проверяем до
    // записи файла, чтобы не оставлять его на диске.
    const patternId = readPatternId(payload.patternId);
    if (patternId && !(await queries.getPattern(db, patternId))) {
      return NextResponse.json(
        { error: "Выкройка не найдена: пересоберите её в студии." },
        { status: 400 }
      );
    }

    const id = `print-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const pdfPath = await savePrintJobPdf(id, pdf.bytes);

    const job = await queries.createPrintJob(db, {
      id,
      userKey: readUserKey(request),
      garment: spec.data.garment,
      patternId,
      format,
      spec: spec.data as unknown as Record<string, unknown>,
      measurements,
      pages: pdf.pages,
      pdfPath,
    });

    return NextResponse.json({
      id: job.id,
      pages: job.pages,
      filename: `vykroyka-${spec.data.garment}.pdf`,
      status: job.status,
    });
  } catch (cause) {
    if (cause instanceof MissingMeasurementsError) {
      return NextResponse.json({ error: cause.message }, { status: 400 });
    }
    // Клиенту — обобщённое сообщение, в журнал — подробности.
    console.error("[print-jobs] не удалось собрать выкройку:", cause);
    return NextResponse.json(
      { error: "Не удалось построить выкройку. Проверьте мерки." },
      { status: 500 }
    );
  }
}
