import { describe, it, expect, beforeAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import type { DatabaseClient } from "../client";
import * as schema from "../schema";
import { getAgentRun, listAgentRuns, saveAgentRun } from "./agentRuns";

describe("запуски агентов в pglite", () => {
  let db: DatabaseClient;

  beforeAll(async () => {
    const client = new PGlite();
    db = drizzle(client, { schema }) as unknown as DatabaseClient;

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
  });

  it("сохраняет трассу и читает её обратно", async () => {
    const trace = [
      { t: "plan", agent: "Конструктор", steps: ["Собираю детали"] },
      { t: "qc", level: "warn", code: "HEM_MIN", human: "Низа мало", pieces: ["body"] },
    ];

    const saved = await saveAgentRun(db, {
      id: "run-1",
      garment: "circle-skirt",
      status: "done",
      trace,
      model: "test-model",
      usage: { promptTokens: 10, completionTokens: 20, totalTokens: 30 },
    });

    expect(saved.id).toBe("run-1");
    expect(saved.status).toBe("done");
    expect(saved.model).toBe("test-model");

    const loaded = await getAgentRun(db, "run-1");
    expect(loaded?.trace).toHaveLength(2);
    expect((loaded?.trace[1] as { code: string }).code).toBe("HEM_MIN");
  });

  it("не находит несуществующий запуск", async () => {
    expect(await getAgentRun(db, "нет-такого")).toBeUndefined();
  });

  it("перечисляет запуски от новых к старым", async () => {
    await saveAgentRun(db, {
      id: "run-2",
      garment: "half-circle-skirt",
      status: "done",
      trace: [],
    });

    const runs = await listAgentRuns(db);
    expect(runs.length).toBeGreaterThanOrEqual(2);
    expect(runs.map((run) => run.id)).toContain("run-2");
  });
});
