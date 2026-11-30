import { desc, eq } from "drizzle-orm";
import type { DatabaseClient } from "../client";
import { designSpecs, patternVersions, patterns } from "../schema";
import { withRetry } from "../utils/withRetry";

/**
 * Хранение выкроек студии.
 *
 * Три таблицы отвечают на три разных вопроса:
 *
 * - `design_specs` — что человек придумал (спецификация и мерки);
 * - `patterns` — какая выкройка из этого получилась (рецепт, версия, отчёт
 *   контролёра);
 * - `pattern_versions` — сами детали каждой версии.
 *
 * Детали хранятся как данные, а не как картинка: из них потом собирается SVG,
 * PDF и DXF. Если хранить только PDF, то правку параметра пришлось бы
 * переделывать с нуля, а историю версий — потерять.
 */

export type DesignSpecRow = typeof designSpecs.$inferSelect;
export type PatternRow = typeof patterns.$inferSelect;
export type PatternVersionRow = typeof patternVersions.$inferSelect;

/** Что можно записать в замысел. */
export type DesignSpecInput = {
  id: string;
  /** Кто придумал: `tg:<id>` для бота, `web:<id>` для сайта. */
  userKey: string;
  garment: string;
  spec: Record<string, unknown>;
  /** Мерки, по которым строили, миллиметры. */
  measurements: Record<string, number>;
};

/** Что можно записать в выкройку. */
export type PatternInput = {
  id: string;
  /** Замысел, из которого собрана выкройка. */
  specId: string;
  /** Профиль мерок, если мерки сохранены. */
  measurementSetId?: string | null;
  /** Рецепт, которым построена выкройка. */
  recipe: string;
  /** Номер версии. */
  version?: number;
  /** Отчёт контролёра. */
  qc?: Record<string, unknown> | null;
};

/** Что можно записать в версию выкройки. */
export type PatternVersionInput = {
  id: string;
  /** Выкройка, к которой относится версия. */
  patternId: string;
  version: number;
  /** Детали выкройки. */
  pieces: unknown[];
  /** Готовый SVG чертежа. */
  svg?: string | null;
  /** Кто предложил версию: `agent` или `user`. */
  createdBy: string;
};

/** Сохраняет замысел изделия. */
export async function saveDesignSpec(
  db: DatabaseClient,
  input: DesignSpecInput
): Promise<DesignSpecRow> {
  return withRetry(async () => {
    const rows = await db
      .insert(designSpecs)
      .values({
        id: input.id,
        user_key: input.userKey,
        garment: input.garment,
        spec: input.spec,
        measurements: input.measurements,
      })
      .onConflictDoUpdate({
        target: designSpecs.id,
        set: {
          spec: input.spec,
          measurements: input.measurements,
          garment: input.garment,
        },
      })
      .returning();
    return rows[0];
  });
}

/** Замысел по идентификатору. */
export async function getDesignSpec(
  db: DatabaseClient,
  id: string
): Promise<DesignSpecRow | undefined> {
  const rows = await withRetry(() =>
    db.select().from(designSpecs).where(eq(designSpecs.id, id)).limit(1)
  );
  return rows[0];
}

/** Сохраняет выкройку. */
export async function savePattern(db: DatabaseClient, input: PatternInput): Promise<PatternRow> {
  return withRetry(async () => {
    const rows = await db
      .insert(patterns)
      .values({
        id: input.id,
        spec_id: input.specId,
        measurement_set_id: input.measurementSetId ?? null,
        recipe: input.recipe,
        version: input.version ?? 1,
        qc: input.qc ?? null,
      })
      .onConflictDoUpdate({
        target: patterns.id,
        set: {
          version: input.version ?? 1,
          qc: input.qc ?? null,
          measurement_set_id: input.measurementSetId ?? null,
        },
      })
      .returning();
    return rows[0];
  });
}

/** Выкройка по идентификатору. */
export async function getPattern(db: DatabaseClient, id: string): Promise<PatternRow | undefined> {
  const rows = await withRetry(() =>
    db.select().from(patterns).where(eq(patterns.id, id)).limit(1)
  );
  return rows[0];
}

/** Сохраняет версию выкройки: сами детали. */
export async function savePatternVersion(
  db: DatabaseClient,
  input: PatternVersionInput
): Promise<PatternVersionRow> {
  return withRetry(async () => {
    const rows = await db
      .insert(patternVersions)
      .values({
        id: input.id,
        pattern_id: input.patternId,
        version: input.version,
        pieces: input.pieces,
        svg: input.svg ?? null,
        created_by: input.createdBy,
      })
      .onConflictDoUpdate({
        target: [patternVersions.pattern_id, patternVersions.version],
        set: {
          pieces: input.pieces,
          svg: input.svg ?? null,
          created_by: input.createdBy,
        },
      })
      .returning();
    return rows[0];
  });
}

/** Версии выкройки: от свежей к старой. */
export async function listPatternVersions(
  db: DatabaseClient,
  patternId: string
): Promise<PatternVersionRow[]> {
  return withRetry(() =>
    db
      .select()
      .from(patternVersions)
      .where(eq(patternVersions.pattern_id, patternId))
      .orderBy(desc(patternVersions.version))
  );
}

/** Последняя версия выкройки. */
export async function getLatestPatternVersion(
  db: DatabaseClient,
  patternId: string
): Promise<PatternVersionRow | undefined> {
  const rows = await listPatternVersions(db, patternId);
  return rows[0];
}
