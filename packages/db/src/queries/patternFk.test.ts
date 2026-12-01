import { describe, it, expect, beforeAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { agentRuns, printJobs } from "../schema";

/**
 * Тест миграции 0010_pattern_fk.sql.
 *
 * Проверяем не пересказ миграции, а саму миграцию: файл из `migrations/`
 * применяется к настоящему Postgres (PGlite), и дальше проверяется, что
 * получилось: осиротевшие ссылки погашены, чужая выкройка не принимается, а
 * удаление выкройки оставляет запись на месте.
 *
 * Так тест ломается, если миграцию перепишут или применят не в том порядке.
 */

/** Путь к файлу миграции: из `src/queries` — в `migrations`. */
const MIGRATIONS_DIR = new URL("../../migrations/", import.meta.url);

/** Текст миграции по имени файла. */
async function readMigration(fileName: string): Promise<string> {
  return readFile(new URL(fileName, MIGRATIONS_DIR), "utf8");
}

/** Применяет миграцию так же, как это делает drizzle-orm. */
async function applyMigration(client: PGlite, fileName: string): Promise<void> {
  const sql = await readMigration(fileName);
  for (const statement of sql.split("--> statement-breakpoint")) {
    const trimmed = statement.trim();
    if (trimmed.length === 0) continue;
    await client.exec(trimmed);
  }
}

describe("миграция ссылок на выкройку в pglite", () => {
  let client: PGlite;

  beforeAll(async () => {
    client = new PGlite();

    // Таблицы — как до миграции: ссылочной целостности ещё нет.
    await client.exec(`
      CREATE TABLE patterns (
        id TEXT PRIMARY KEY,
        spec_id TEXT NOT NULL,
        measurement_set_id TEXT,
        recipe TEXT NOT NULL,
        version INTEGER DEFAULT 1 NOT NULL,
        qc JSONB,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);
    await client.exec(`
      CREATE TABLE agent_runs (
        id TEXT PRIMARY KEY,
        garment TEXT NOT NULL,
        pattern_id TEXT,
        status TEXT NOT NULL,
        trace JSONB NOT NULL,
        model TEXT,
        usage JSONB,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);
    await client.exec(`
      CREATE TABLE pattern_versions (
        id TEXT PRIMARY KEY,
        pattern_id TEXT NOT NULL,
        version INTEGER NOT NULL,
        pieces JSONB NOT NULL,
        svg TEXT,
        created_by TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);
    await client.exec(`
      CREATE TABLE print_jobs (
        id TEXT PRIMARY KEY,
        user_key TEXT NOT NULL,
        garment TEXT NOT NULL,
        pattern_id TEXT,
        format TEXT,
        spec JSONB NOT NULL,
        measurements JSONB NOT NULL,
        pages INTEGER,
        pdf_path TEXT,
        status TEXT DEFAULT 'issued' NOT NULL,
        error TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        delivered_at TIMESTAMPTZ
      )
    `);

    await client.exec(`
      INSERT INTO patterns (id, spec_id, recipe) VALUES ('p-1', 'p-1', 'circle-skirt')
    `);
    // Осиротевшие ссылки: выкройки, на которую ссылались, нет.
    await client.exec(`
      INSERT INTO agent_runs (id, garment, pattern_id, status, trace)
      VALUES ('run-orphan', 'circle-skirt', 'нет-такой', 'done', '[]')
    `);
    await client.exec(`
      INSERT INTO agent_runs (id, garment, pattern_id, status, trace)
      VALUES ('run-good', 'circle-skirt', 'p-1', 'done', '[]')
    `);
    await client.exec(`
      INSERT INTO print_jobs (id, user_key, garment, pattern_id, spec, measurements)
      VALUES ('job-orphan', 'tg:1', 'circle-skirt', 'нет-такой', '{}', '{}')
    `);
    await client.exec(`
      INSERT INTO print_jobs (id, user_key, garment, pattern_id, spec, measurements)
      VALUES ('job-good', 'tg:1', 'circle-skirt', 'p-1', '{}', '{}')
    `);

    // Сама миграция — файл из репозитория, а не её пересказ.
    await applyMigration(client, "0010_pattern_fk.sql");
  });

  it("гасит ссылки на несуществующую выкройку", async () => {
    const runs = await client.query<{ id: string; pattern_id: string | null }>(
      "SELECT id, pattern_id FROM agent_runs ORDER BY id"
    );
    const jobs = await client.query<{ id: string; pattern_id: string | null }>(
      "SELECT id, pattern_id FROM print_jobs ORDER BY id"
    );

    expect(runs.rows.find((row) => row.id === "run-orphan")?.pattern_id).toBeNull();
    expect(jobs.rows.find((row) => row.id === "job-orphan")?.pattern_id).toBeNull();
    // Настоящая связь осталась на месте.
    expect(runs.rows.find((row) => row.id === "run-good")?.pattern_id).toBe("p-1");
    expect(jobs.rows.find((row) => row.id === "job-good")?.pattern_id).toBe("p-1");
  });

  it("не принимает ссылку на несуществующую выкройку", async () => {
    await expect(
      client.query(
        "INSERT INTO agent_runs (id, garment, pattern_id, status, trace) VALUES ('run-new', 'circle-skirt', 'нет-такой', 'done', '[]')"
      )
    ).rejects.toThrow();

    await expect(
      client.query(
        "INSERT INTO print_jobs (id, user_key, garment, pattern_id, spec, measurements) VALUES ('job-new', 'tg:1', 'circle-skirt', 'нет-такой', '{}', '{}')"
      )
    ).rejects.toThrow();
  });

  it("при удалении выкройки ссылка гаснет, а запись остаётся", async () => {
    await client.exec("DELETE FROM patterns WHERE id = 'p-1'");

    const runs = await client.query<{ id: string; pattern_id: string | null }>(
      "SELECT id, pattern_id FROM agent_runs ORDER BY id"
    );
    const jobs = await client.query<{ id: string; pattern_id: string | null }>(
      "SELECT id, pattern_id FROM print_jobs ORDER BY id"
    );

    expect(runs.rows.find((row) => row.id === "run-good")?.pattern_id).toBeNull();
    expect(jobs.rows.find((row) => row.id === "job-good")?.pattern_id).toBeNull();
    expect(runs.rows.map((row) => row.id)).toContain("run-good");
    expect(jobs.rows.map((row) => row.id)).toContain("job-good");
  });

  it("ставит ограничения с ON DELETE SET NULL и проверяет их", async () => {
    const constraints = await client.query<{
      conname: string;
      confdeltype: string;
      convalidated: boolean;
    }>(
      `SELECT conname, confdeltype, convalidated FROM pg_constraint
       WHERE conname IN ('agent_runs_pattern_id_fkey', 'print_jobs_pattern_id_fkey')
       ORDER BY conname`
    );

    expect(constraints.rows).toHaveLength(2);
    for (const constraint of constraints.rows) {
      // 'n' — SET NULL: трасса переживает удаление выкройки.
      expect(constraint.confdeltype).toBe("n");
      // Ограничение проверено, а не только объявлено.
      expect(constraint.convalidated).toBe(true);
    }
  });

  it("создаёт индексы по ссылке на выкройку", async () => {
    const indexes = await client.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes
       WHERE indexname IN ('agent_runs_pattern_id_idx', 'print_jobs_pattern_id_idx')
       ORDER BY indexname`
    );

    expect(indexes.rows.map((row) => row.indexname)).toEqual([
      "agent_runs_pattern_id_idx",
      "print_jobs_pattern_id_idx",
    ]);
  });

  it("схема драйвера и миграция называют колонки одинаково", async () => {
    const columns = await client.query<{ table_name: string; column_name: string }>(
      `SELECT table_name, column_name FROM information_schema.columns
       WHERE column_name = 'pattern_id' AND table_name IN ('agent_runs', 'print_jobs')
       ORDER BY table_name`
    );

    expect(columns.rows.map((row) => row.table_name)).toEqual(["agent_runs", "print_jobs"]);
    // Колонки в схеме драйвера — те же, что в миграции.
    expect(agentRuns.pattern_id.name).toBe("pattern_id");
    expect(printJobs.pattern_id.name).toBe("pattern_id");
  });

  it("добавляет колонки версионирования и параметров печати", async () => {
    await applyMigration(client, "0011_versioning_qc.sql");
    await applyMigration(client, "0012_studio_print_params.sql");
    // Повторный прогон не должен ломать базу: колонка nullable и добавляется
    // через IF NOT EXISTS.
    await applyMigration(client, "0012_studio_print_params.sql");

    const columns = await client.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_name = 'pattern_versions'
         AND column_name IN ('spec_snapshot', 'print_params')
       ORDER BY column_name`
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual(["print_params", "spec_snapshot"]);
  });
});
