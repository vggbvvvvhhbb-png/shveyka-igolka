// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DatabaseClient } from "@shveyka/db";
import { agentRuns, patterns, patternVersions, queries } from "@shveyka/db";
import { buildPatternSet, RECIPES } from "@shveyka/pattern";
import { buildPatternPdf } from "@shveyka/pattern/export/pdf";
import { clearStudioPdfMemory, resetStudioPdfCache } from "@/lib/studioCache";
import { GET } from "./route";

/**
 * Тест маршрута /api/studio/runs/:id/pdf.
 *
 * Главное здесь — пересборка: файл лежит в базе как детали, а PDF собирается
 * заново тем же экспортёром. Поэтому в базе настоящий Postgres (PGlite), а не
 * заглушки.
 */

const mocks = vi.hoisted(() => ({ getDbSingleton: vi.fn() }));

vi.mock("@shveyka/db", async () => {
  const actual = await vi.importActual<typeof import("@shveyka/db")>("@shveyka/db");
  return { ...actual, getDbSingleton: mocks.getDbSingleton };
});

/** Спецификация, из которой строится выкройка. */
const SPEC = {
  garment: "circle-skirt",
  silhouette: "circle",
  waistFinish: "band",
  dartPlacement: "none",
  sleeve: "none",
  collar: "none",
  closure: "none",
  lengthMm: 600,
  easeProfile: "classic",
  seamAllowanceMm: 10,
} as const;

describe("PDF выкройки студии", () => {
  let db: DatabaseClient;
  let dir: string;
  let previousDatabaseUrl: string | undefined;

  beforeAll(async () => {
    const client = new PGlite();
    db = drizzle(client, {
      schema: { agentRuns, patterns, patternVersions },
    }) as unknown as DatabaseClient;

    await client.exec(`
      CREATE TABLE patterns (
        id TEXT PRIMARY KEY,
        spec_id TEXT NOT NULL,
        measurement_set_id TEXT,
        recipe TEXT NOT NULL,
        recipe_version TEXT,
        version INTEGER DEFAULT 1 NOT NULL,
        qc JSONB,
        qc_report_opensloper JSONB,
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
        spec_snapshot JSONB,
        print_params JSONB,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);
    await client.exec(`
      CREATE UNIQUE INDEX pattern_versions_pattern_version_idx
      ON pattern_versions (pattern_id, version)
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

    mocks.getDbSingleton.mockReturnValue(db);
    previousDatabaseUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = "postgres://localhost/shveyka-test";

    dir = await mkdtemp(join(tmpdir(), "shveyka-studio-pdf-"));
    process.env.STUDIO_CACHE_DIR = dir;
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
    delete process.env.STUDIO_CACHE_DIR;
    if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousDatabaseUrl;
  });

  beforeEach(async () => {
    await resetStudioPdfCache();
    mocks.getDbSingleton.mockReturnValue(db);
    mocks.getDbSingleton.mockClear();
  });

  /** Готовит выкройку, версию и запуск агентов. */
  async function seedRun(
    runId: string,
    patternId: string
  ): Promise<Awaited<ReturnType<typeof buildPatternSet>>> {
    const pattern = await buildPatternSet({
      spec: { ...SPEC },
      measurements: { waist: 700 },
      id: patternId,
    });

    await queries.savePattern(db, {
      id: patternId,
      specId: patternId,
      recipe: "circle-skirt",
      version: 1,
    });
    await queries.savePatternVersion(db, {
      id: `${patternId}-v1`,
      patternId,
      version: 1,
      pieces: pattern.pieces,
      createdBy: "agent",
      specSnapshot: { ...SPEC },
      printParams: { format: "a4-butt", mirror: false, title: "Выкройка" },
    });
    await queries.saveAgentRun(db, {
      id: runId,
      garment: "circle-skirt",
      patternId,
      status: "done",
      trace: [],
    });
    return pattern;
  }

  it("собирает файл заново из базы, когда кэш пуст", async () => {
    const pattern = await seedRun("run-1", "pattern-1");

    // Перезапуск процесса: память пуста, на диске ничего нет.
    clearStudioPdfMemory();

    const response = await GET(new Request("http://localhost/api/studio/runs/run-1/pdf"), {
      params: Promise.resolve({ id: "run-1" }),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");

    const body = new Uint8Array(await response.arrayBuffer());
    expect(new TextDecoder().decode(body.slice(0, 5))).toBe("%PDF-");

    const expected = await buildPatternPdf({
      pieces: pattern.pieces,
      format: "a4-butt",
      mirror: false,
      title: "Выкройка",
      steps: RECIPES["circle-skirt"]?.steps,
    });
    expect(response.headers.get("x-pattern-pages")).toBe(String(expected.pages));
  });

  it("отдаёт файл с диска и не ходит в базу", async () => {
    await seedRun("run-2", "pattern-2");

    // Первый запрос собирает файл и кладёт его в кэш.
    await GET(new Request("http://localhost/api/studio/runs/run-2/pdf"), {
      params: Promise.resolve({ id: "run-2" }),
    });

    // Второй — после перезапуска: файл лежит на диске, база не нужна.
    clearStudioPdfMemory();
    const callsBefore = mocks.getDbSingleton.mock.calls.length;

    const response = await GET(new Request("http://localhost/api/studio/runs/run-2/pdf"), {
      params: Promise.resolve({ id: "run-2" }),
    });

    expect(response.status).toBe(200);
    expect(mocks.getDbSingleton.mock.calls.length).toBe(callsBefore);
  });

  it("без сохранённой выкройки отвечает 410 и просит собрать заново", async () => {
    await queries.saveAgentRun(db, {
      id: "run-3",
      garment: "circle-skirt",
      status: "done",
      trace: [],
    });

    const response = await GET(new Request("http://localhost/api/studio/runs/run-3/pdf"), {
      params: Promise.resolve({ id: "run-3" }),
    });

    expect(response.status).toBe(410);
    const body = (await response.json()) as { error: string };
    expect(body.error).toContain("пересоберите");
  });

  it("неизвестный запуск отвечает 410, а не 404", async () => {
    const response = await GET(new Request("http://localhost/api/studio/runs/нет-такого/pdf"), {
      params: Promise.resolve({ id: "нет-такого" }),
    });

    expect(response.status).toBe(410);
  });

  it("при упавшей базе и пустом кэше отвечает 410", async () => {
    mocks.getDbSingleton.mockImplementation(() => {
      throw new Error("база недоступна");
    });

    const response = await GET(new Request("http://localhost/api/studio/runs/run-4/pdf"), {
      params: Promise.resolve({ id: "run-4" }),
    });

    expect(response.status).toBe(410);
  });
});
