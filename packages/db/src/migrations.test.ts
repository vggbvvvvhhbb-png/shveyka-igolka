import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

/**
 * Миграции применяются к настоящему Postgres (PGlite) ровно так, как это
 * сделает `drizzle-kit migrate`: файл режется по маркеру
 * `--> statement-breakpoint`, и каждая часть выполняется отдельным запросом.
 *
 * Проверяем две вещи, которые ломаются тихо:
 *   1) SQL валиден и даёт ожидаемую схему;
 *   2) повторный прогон ничего не ломает — иначе `db:migrate` на базе, где
 *      миграции уже заведены, упал бы с «already exists».
 *
 * Разбивка на две части повторяет реальное состояние живой базы: миграции
 * 0000–0007 там применены давно, а 0008 и новее ещё предстоит применить.
 * Именно «хвост» обязан быть идемпотентным: на живой базе он запускается
 * один раз, но при откате и повторе — снова.
 */

/** Уже применённые на живой базе миграции. */
const APPLIED = [
  "0000_little_barracuda.sql",
  "0001_lush_chamber.sql",
  "0002_lush_molten_man.sql",
  "0003_add_follow_ups_and_related.sql",
  "0004_contact_requests.sql",
  "0005_large_sandman.sql",
  "0006_special_vapor.sql",
  "0007_print_jobs.sql",
];

/** Те, что предстоит применить: их и надо гонять дважды. */
const PENDING = [
  "0008_book_chunks.sql",
  "0009_studio_patterns.sql",
  "0010_pattern_fk.sql",
  "0011_versioning_qc.sql",
  "0012_studio_print_params.sql",
  "0013_fit_identity.sql",
  "0014_mockup_journal.sql",
];

const MIGRATIONS_DIR = fileURLToPath(new URL("../migrations", import.meta.url));

/** Тот же разбор, что делает drizzle-orm: только по маркеру, без разбора `;`. */
function readStatements(fileName: string): string[] {
  const sql = readFileSync(`${MIGRATIONS_DIR}/${fileName}`, "utf8");
  return sql
    .split("--> statement-breakpoint")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

async function apply(client: PGlite, fileNames: string[]): Promise<void> {
  for (const fileName of fileNames) {
    for (const statement of readStatements(fileName)) {
      await client.exec(statement);
    }
  }
}

/** Поднимает базу в состоянии «живая база + применённые миграции». */
async function makeDb(): Promise<PGlite> {
  const client = new PGlite();
  await apply(client, APPLIED);
  return client;
}

/** Есть ли колонка в таблице. */
async function hasColumn(client: PGlite, table: string, column: string): Promise<boolean> {
  const result = await client.query<{ count: number }>(
    `SELECT count(*)::int AS count
       FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2`,
    [table, column]
  );
  return (result.rows[0]?.count ?? 0) > 0;
}

/** Есть ли ограничение, и проверено ли оно (convalidated). */
async function getConstraint(
  client: PGlite,
  name: string
): Promise<{ convalidated: boolean } | null> {
  const result = await client.query<{ convalidated: boolean }>(
    `SELECT convalidated
       FROM pg_constraint
      WHERE conname = $1`,
    [name]
  );
  return result.rows[0] ?? null;
}

describe("миграции базы применяются и повторяются без вреда", () => {
  it("применяет ожидающие миграции дважды подряд", async () => {
    const client = await makeDb();
    await apply(client, PENDING);
    // Второй прогон: миграции обязаны быть идемпотентными.
    await apply(client, PENDING);
    await client.close();
  });

  it("создаёт таблицы студии", async () => {
    const client = await makeDb();
    await apply(client, PENDING);

    const result = await client.query<{ table_name: string }>(
      `SELECT table_name
         FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_name IN ('design_specs', 'patterns', 'pattern_versions', 'book_chunks')
        ORDER BY table_name`
    );
    expect(result.rows.map((row) => row.table_name)).toEqual([
      "book_chunks",
      "design_specs",
      "pattern_versions",
      "patterns",
    ]);
    await client.close();
  });

  it("добавляет колонки версионирования и отчёта контролёра", async () => {
    const client = await makeDb();
    await apply(client, PENDING);

    expect(await hasColumn(client, "patterns", "recipe_version")).toBe(true);
    expect(await hasColumn(client, "patterns", "qc_report_opensloper")).toBe(true);
    expect(await hasColumn(client, "pattern_versions", "spec_snapshot")).toBe(true);
    await client.close();
  });

  it("заводит внешние ключи на выкройку и проверяет их", async () => {
    const client = await makeDb();
    await apply(client, PENDING);

    const agentRuns = await getConstraint(client, "agent_runs_pattern_id_fkey");
    const printJobs = await getConstraint(client, "print_jobs_pattern_id_fkey");
    expect(agentRuns?.convalidated).toBe(true);
    expect(printJobs?.convalidated).toBe(true);
    await client.close();
  });

  it("не пускает ссылку на несуществующую выкройку", async () => {
    const client = await makeDb();
    await apply(client, PENDING);

    await expect(
      client.exec(
        `INSERT INTO agent_runs (id, garment, status, trace, pattern_id)
         VALUES ('run-1', 'circle-skirt', 'done', '[]'::jsonb, 'нет-такой-выкройки')`
      )
    ).rejects.toThrow();
    await client.close();
  });

  it("гасит осиротевшие ссылки, а не падает на них", async () => {
    const client = await makeDb();

    // Ссылка на выкройку, которой нет, появляется до применения ограничения —
    // так выглядит живая база: колонка `pattern_id` была, а выкроек ещё нет.
    await client.exec(
      `INSERT INTO agent_runs (id, garment, status, trace, pattern_id)
       VALUES ('run-1', 'circle-skirt', 'done', '[]'::jsonb, 'нет-такой-выкройки')`
    );
    await apply(client, PENDING);

    const result = await client.query<{ pattern_id: string | null }>(
      `SELECT pattern_id FROM agent_runs WHERE id = 'run-1'`
    );
    expect(result.rows[0]?.pattern_id).toBeNull();
    await client.close();
  });

  it("не теряет уже сохранённые записи", async () => {
    const client = await makeDb();
    await client.exec(
      `INSERT INTO print_jobs (id, user_key, garment, spec, measurements)
       VALUES ('job-1', 'web:1', 'circle-skirt', '{}'::jsonb, '{}'::jsonb)`
    );
    await apply(client, PENDING);

    const result = await client.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM print_jobs WHERE id = 'job-1'`
    );
    expect(result.rows[0]?.count).toBe(1);
    await client.close();
  });

  it("заводит анонимных субъектов в схеме fit", async () => {
    const client = await makeDb();
    await apply(client, PENDING);

    await client.exec(`INSERT INTO fit.identity (id, source) VALUES ('sub_test', 'web')`);

    const result = await client.query<{ id: string; source: string }>(
      `SELECT id, source FROM fit.identity WHERE id = 'sub_test'`
    );
    expect(result.rows[0]?.id).toBe("sub_test");
    expect(result.rows[0]?.source).toBe("web");
    await client.close();
  });

  it("субъекта можно увидеть повторно, не заводя вторую запись", async () => {
    const client = await makeDb();
    await apply(client, PENDING);

    await client.exec(`INSERT INTO fit.identity (id, source) VALUES ('sub_test', 'web')`);
    await client.exec(
      `UPDATE fit.identity SET last_seen_at = now() + interval '1 minute' WHERE id = 'sub_test'`
    );

    const result = await client.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM fit.identity WHERE id = 'sub_test'`
    );
    expect(result.rows[0]?.count).toBe(1);
    await client.close();
  });
});
