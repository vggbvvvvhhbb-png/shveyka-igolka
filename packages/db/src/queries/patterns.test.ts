import { describe, it, expect, beforeAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import type { DatabaseClient } from "../client";
import * as schema from "../schema";
import {
  getDesignSpec,
  getLatestPatternVersion,
  getPattern,
  getQcReportOpensloper,
  listPatternVersions,
  saveDesignSpec,
  savePattern,
  savePatternVersion,
  saveQcReportOpensloper,
} from "./patterns";

describe("выкройки студии в pglite", () => {
  let db: DatabaseClient;

  beforeAll(async () => {
    const client = new PGlite();
    db = drizzle(client, { schema }) as unknown as DatabaseClient;

    await client.exec(`
      CREATE TABLE design_specs (
        id TEXT PRIMARY KEY,
        user_key TEXT NOT NULL,
        garment TEXT NOT NULL,
        spec JSONB NOT NULL,
        measurements JSONB NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);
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
    // Уникальный индекс по (выкройка, версия): без него нельзя перезаписать
    // версию — а перезапись нужна, когда агент пересобирает ту же версию.
    await client.exec(`
      CREATE UNIQUE INDEX pattern_versions_pattern_version_idx
      ON pattern_versions (pattern_id, version)
    `);
  });

  it("хранит замысел: спецификацию и мерки", async () => {
    await saveDesignSpec(db, {
      id: "spec-1",
      userKey: "web:1",
      garment: "circle-skirt",
      spec: { garment: "circle-skirt", lengthMm: 600 },
      measurements: { waist: 700 },
    });

    const loaded = await getDesignSpec(db, "spec-1");
    expect(loaded?.garment).toBe("circle-skirt");
    expect(loaded?.measurements).toEqual({ waist: 700 });
  });

  it("перезаписывает замысел по тому же идентификатору", async () => {
    await saveDesignSpec(db, {
      id: "spec-1",
      userKey: "web:1",
      garment: "circle-skirt",
      spec: { garment: "circle-skirt", lengthMm: 620 },
      measurements: { waist: 700 },
    });

    const loaded = await getDesignSpec(db, "spec-1");
    expect(loaded?.spec).toEqual({ garment: "circle-skirt", lengthMm: 620 });
  });

  it("хранит выкройку и её версии", async () => {
    await savePattern(db, {
      id: "pattern-1",
      specId: "spec-1",
      recipe: "circle-skirt",
      version: 1,
      qc: { issues: [], passed: true },
    });

    await savePatternVersion(db, {
      id: "v1",
      patternId: "pattern-1",
      version: 1,
      pieces: [{ id: "skirt" }],
      svg: "<svg/>",
      createdBy: "agent",
    });
    await savePatternVersion(db, {
      id: "v2",
      patternId: "pattern-1",
      version: 2,
      pieces: [{ id: "skirt", lengthMm: 620 }],
      createdBy: "user",
    });

    const pattern = await getPattern(db, "pattern-1");
    expect(pattern?.recipe).toBe("circle-skirt");
    expect(pattern?.version).toBe(1);

    const versions = await listPatternVersions(db, "pattern-1");
    expect(versions.map((item) => item.version)).toEqual([2, 1]);

    const latest = await getLatestPatternVersion(db, "pattern-1");
    expect(latest?.created_by).toBe("user");
  });

  it("не находит несуществующую выкройку", async () => {
    expect(await getPattern(db, "нет-такой")).toBeUndefined();
    expect(await getLatestPatternVersion(db, "нет-такой")).toBeUndefined();
  });

  it("хранит отчёт независимого контролёра отдельно от нашего", async () => {
    const report = {
      engine: "opensloper",
      version: "0.10.0",
      verdict: "warn",
      diffs: [{ metric: "waist", ours: 700, theirs: 704, deltaMm: -4 }],
    };

    await saveQcReportOpensloper(db, { patternId: "pattern-1", report });

    const loaded = await getQcReportOpensloper(db, "pattern-1");
    expect(loaded?.verdict).toBe("warn");
    expect(loaded?.engine).toBe("opensloper");

    // Наш собственный отчёт контролёра не должен пострадать.
    const pattern = await getPattern(db, "pattern-1");
    expect(pattern?.qc).toEqual({ issues: [], passed: true });
  });

  it("отчёта второго мнения может не быть", async () => {
    expect(await getQcReportOpensloper(db, "нет-такой")).toBeUndefined();
  });
});
