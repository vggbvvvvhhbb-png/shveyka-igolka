import { asc, eq, ilike, inArray, sql } from "drizzle-orm";
import type { DatabaseClient } from "../client";
import { seams, fabrics } from "../schema";
import type { SeamType } from "@shveyka/core";
import { withRetry } from "../utils/withRetry";

export type Seam = typeof seams.$inferSelect;

/** Результат пагинированного списка швов. */
export type PaginatedSeams = {
  seams: Seam[];
  total: number;
};

/**
 * List all seams ordered by name.
 */
export async function listSeams(db: DatabaseClient): Promise<Seam[]> {
  return withRetry(() => db.select().from(seams).orderBy(asc(seams.name)));
}

/**
 * List seams with pagination, optional search and sorting.
 */
export async function listSeamsPaginated(
  db: DatabaseClient,
  options: {
    limit: number;
    offset: number;
    sort?: "name" | "type" | "difficulty";
    q?: string;
  }
): Promise<PaginatedSeams> {
  const { limit, offset, sort = "name", q } = options;

  // Build where clause for search
  const whereClause = q ? ilike(seams.name, `%${q}%`) : undefined;

  // Build order by
  const orderBy = (() => {
    switch (sort) {
      case "type":
        return [asc(seams.type), asc(seams.name)];
      case "difficulty":
        return [asc(seams.difficulty), asc(seams.name)];
      default:
        return [asc(seams.name)];
    }
  })();

  const [data, totalResult] = await Promise.all([
    withRetry(() =>
      db
        .select()
        .from(seams)
        .where(whereClause)
        .orderBy(...orderBy)
        .limit(limit)
        .offset(offset)
    ),
    withRetry(() =>
      db
        .select({ count: sql<number>`count(*)` })
        .from(seams)
        .where(whereClause)
    ),
  ]);

  return { seams: data, total: totalResult[0]?.count ?? 0 };
}

/**
 * Названия швов по их slug.
 *
 * Нужны там, где список швов приходит ссылками: ткань хранит рекомендованные
 * обработки среза как slug. Слаги, которых нет в каталоге, пропускаются.
 */
export async function getSeamNames(
  db: DatabaseClient,
  ids: string[]
): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = await withRetry(() =>
    db.select({ id: seams.id, name: seams.name }).from(seams).where(inArray(seams.id, ids))
  );
  return new Map(rows.map((row) => [row.id, row.name]));
}

/**
 * Get a single seam by its slug id.
 */
export async function getSeamById(db: DatabaseClient, id: string): Promise<Seam | undefined> {
  const rows = await withRetry(() => db.select().from(seams).where(eq(seams.id, id)).limit(1));
  return rows[0];
}

/**
 * List seams filtered by type.
 */
export async function listSeamsByType(db: DatabaseClient, type: SeamType): Promise<Seam[]> {
  return db.select().from(seams).where(eq(seams.type, type));
}

/**
 * Find seams suitable for a given fabric slug.
 * Matches by the fabric's weight_class against seam.suitable_weight_classes.
 */
export async function findSeamsForFabric(db: DatabaseClient, fabricSlug: string): Promise<Seam[]> {
  const fabricRows = await db
    .select({ weight_class: fabrics.weight_class })
    .from(fabrics)
    .where(eq(fabrics.id, fabricSlug))
    .limit(1);

  const weightClass = fabricRows[0]?.weight_class;
  if (!weightClass) return [];

  return db
    .select()
    .from(seams)
    .where(sql`${seams.suitable_weight_classes} @> ${JSON.stringify([weightClass])}::jsonb`);
}
