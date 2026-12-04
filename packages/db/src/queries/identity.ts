import { eq } from "drizzle-orm";
import type { DatabaseClient } from "../client";
import { fitIdentities } from "../schema";
import { withRetry } from "../utils/withRetry";

/**
 * Анонимные субъекты (A12, §10.10).
 *
 * Пока субъекта нет, все посетители сайта — один человек под ключом
 * `web:studio`: квоты, «мои выкройки» и удаление по запросу субъекта не
 * работают. Идентификатор анонимный и ни о чём личном не говорит, но он
 * позволяет различать людей и удалять их данные по запросу.
 */

export type FitIdentityRow = typeof fitIdentities.$inferSelect;

/** Что записывается о субъекте. */
export type IdentityInput = {
  /** Идентификатор субъекта: `sub_<uuid>` для сайта, `tg:<id>` для бота. */
  id: string;
  /** Откуда пришёл: `web` или `bot`. */
  source: string;
};

/**
 * Запоминает субъекта.
 *
 * Повторный визит того же человека не плодит записи: обновляется время
 * последнего появления.
 */
export async function ensureIdentity(
  db: DatabaseClient,
  input: IdentityInput
): Promise<FitIdentityRow> {
  return withRetry(async () => {
    const rows = await db
      .insert(fitIdentities)
      .values({ id: input.id, source: input.source })
      .onConflictDoUpdate({
        target: fitIdentities.id,
        set: { last_seen_at: new Date(), source: input.source },
      })
      .returning();
    return rows[0];
  });
}

/** Субъект по идентификатору. */
export async function getIdentity(
  db: DatabaseClient,
  id: string
): Promise<FitIdentityRow | undefined> {
  const rows = await withRetry(() =>
    db.select().from(fitIdentities).where(eq(fitIdentities.id, id)).limit(1)
  );
  return rows[0];
}
