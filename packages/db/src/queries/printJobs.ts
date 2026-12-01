import { desc, eq } from "drizzle-orm";
import type { DatabaseClient } from "../client";
import { printJobs } from "../schema";
import { withRetry } from "../utils/withRetry";

export type PrintJob = typeof printJobs.$inferSelect;

/** Как прошёл заказ: выдан, доставлен или не получился. */
export type PrintJobStatus = "issued" | "delivered" | "failed";

/** Что можно записать в заказ на печать. */
export type PrintJobInput = {
  id: string;
  /** Кто заказал: `tg:<id>` для бота, `web:<id>` для сайта. */
  userKey: string;
  garment: string;
  /**
   * Выкройка, из которой вырос заказ.
   *
   * Ссылка добровольная: заказ может идти мимо студии (бот печатает по
   * спецификации). Ссылка с `ON DELETE SET NULL` — выкройку можно удалить, а
   * заказ на печать останется.
   */
  patternId?: string | null;
  /** Формат печати: `a4-butt`, `a4-bleed`, `a0`, `projector`. */
  format?: string | null;
  spec: Record<string, unknown>;
  measurements: Record<string, number>;
  pages?: number | null;
  pdfPath?: string | null;
};

/**
 * Записывает заказ на печать.
 *
 * Заказ появляется вместе с файлом: без файла он не нужен, поэтому запись
 * создаётся после того, как PDF собран и сохранён.
 */
export async function createPrintJob(db: DatabaseClient, job: PrintJobInput): Promise<PrintJob> {
  return withRetry(async () => {
    const rows = await db
      .insert(printJobs)
      .values({
        id: job.id,
        user_key: job.userKey,
        garment: job.garment,
        pattern_id: job.patternId ?? null,
        format: job.format ?? null,
        spec: job.spec,
        measurements: job.measurements,
        pages: job.pages ?? null,
        pdf_path: job.pdfPath ?? null,
        status: "issued",
      })
      .returning();
    return rows[0];
  });
}

/** Заказ по идентификатору или undefined. */
export async function getPrintJob(db: DatabaseClient, id: string): Promise<PrintJob | undefined> {
  const rows = await withRetry(() =>
    db.select().from(printJobs).where(eq(printJobs.id, id)).limit(1)
  );
  return rows[0];
}

/** Отмечает заказ доставленным: файл ушёл человеку. */
export async function markPrintJobDelivered(db: DatabaseClient, id: string): Promise<void> {
  await withRetry(() =>
    db
      .update(printJobs)
      .set({ status: "delivered", delivered_at: new Date() })
      .where(eq(printJobs.id, id))
  );
}

/** Отмечает заказ неудачным и записывает причину. */
export async function markPrintJobFailed(
  db: DatabaseClient,
  id: string,
  error: string
): Promise<void> {
  await withRetry(() =>
    db.update(printJobs).set({ status: "failed", error }).where(eq(printJobs.id, id))
  );
}

/** Последние заказы: их показывает владельцу. */
export async function listPrintJobs(db: DatabaseClient, limit = 20): Promise<PrintJob[]> {
  return withRetry(() =>
    db.select().from(printJobs).orderBy(desc(printJobs.created_at)).limit(limit)
  );
}
