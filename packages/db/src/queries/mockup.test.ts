import { describe, it, expect, beforeAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import type { DatabaseClient } from "../client";
import * as schema from "../schema";
import { getMockupReport, listAllMockupEvents, listMockupEvents, saveMockupEvent } from "./mockup";

/**
 * Журнал макета в настоящем Postgres (PGlite).
 *
 * Проверяется и то, что запись живёт, и то, что чужие записи не видны:
 * журнал макета — запись о фигуре человека, поэтому он привязан к анонимному
 * субъекту (§10.10).
 */
describe("журнал макета в pglite", () => {
  let db: DatabaseClient;

  /** Субъект, чьи записи мы читаем. */
  const subjectId = "sub_test";

  beforeAll(async () => {
    const client = new PGlite();
    db = drizzle(client, { schema }) as unknown as DatabaseClient;

    // Журнал лежит в схеме `fit`: она отделена от `public` и отвечает за то,
    // что относится к фигуре человека.
    await client.exec(`CREATE SCHEMA IF NOT EXISTS "fit"`);
    await client.exec(`
      CREATE TABLE IF NOT EXISTS "fit"."mockup_events" (
        id TEXT PRIMARY KEY NOT NULL,
        design_id TEXT NOT NULL,
        subject_id TEXT NOT NULL,
        stage TEXT NOT NULL,
        verdict TEXT NOT NULL,
        note TEXT DEFAULT '' NOT NULL,
        measured JSONB DEFAULT '{}'::jsonb NOT NULL,
        delta JSONB DEFAULT '{}'::jsonb NOT NULL,
        photo_ref TEXT,
        actor TEXT DEFAULT 'user' NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
      )
    `);
  });

  it("хранит запись журнала и читает её обратно", async () => {
    const saved = await saveMockupEvent(db, {
      designId: "freesewing:jaeger",
      subjectId,
      stage: "fit",
      verdict: "issue",
      note: "плечо широкое",
      measured: { shoulder: 430 },
      delta: { shoulderEase: 12 },
      photoRef: "jaeger-1.jpg",
      actor: "user",
      createdAt: new Date("2026-12-05T10:00:00.000Z"),
    });

    expect(saved.id).toBeTruthy();
    expect(saved.design_id).toBe("freesewing:jaeger");
    expect(saved.subject_id).toBe(subjectId);
    expect(saved.stage).toBe("fit");
    expect(saved.verdict).toBe("issue");
    expect(saved.note).toBe("плечо широкое");
    expect(saved.measured).toEqual({ shoulder: 430 });
    expect(saved.delta).toEqual({ shoulderEase: 12 });
    expect(saved.photo_ref).toBe("jaeger-1.jpg");

    const events = await listMockupEvents(db, "freesewing:jaeger", subjectId);
    expect(events).toHaveLength(1);
    expect(events[0].id).toBe(saved.id);
    expect(events[0].created_at.toISOString()).toBe("2026-12-05T10:00:00.000Z");
  });

  it("подставляет значения по умолчанию", async () => {
    const saved = await saveMockupEvent(db, {
      designId: "freesewing:defaults",
      subjectId,
      stage: "print",
      verdict: "ok",
    });

    expect(saved.id).toBeTruthy();
    expect(saved.note).toBe("");
    expect(saved.measured).toEqual({});
    expect(saved.delta).toEqual({});
    expect(saved.photo_ref).toBeNull();
    expect(saved.actor).toBe("user");
  });

  it("возвращает записи дизайна по убыванию времени", async () => {
    await saveMockupEvent(db, {
      id: "opal-1",
      designId: "freesewing:opal",
      subjectId,
      stage: "print",
      verdict: "ok",
      createdAt: new Date("2026-12-01T10:00:00.000Z"),
    });
    await saveMockupEvent(db, {
      id: "opal-3",
      designId: "freesewing:opal",
      subjectId,
      stage: "fit",
      verdict: "issue",
      createdAt: new Date("2026-12-03T10:00:00.000Z"),
    });
    await saveMockupEvent(db, {
      id: "opal-2",
      designId: "freesewing:opal",
      subjectId,
      stage: "cut",
      verdict: "ok",
      createdAt: new Date("2026-12-02T10:00:00.000Z"),
    });
    // Запись чужого дизайна в список дизайна попадать не должна.
    await saveMockupEvent(db, {
      id: "sven-1",
      designId: "freesewing:sven",
      subjectId,
      stage: "fit",
      verdict: "issue",
      createdAt: new Date("2026-12-04T10:00:00.000Z"),
    });

    const events = await listMockupEvents(db, "freesewing:opal", subjectId);
    expect(events.map((item) => item.id)).toEqual(["opal-3", "opal-2", "opal-1"]);
  });

  it("возвращает записи всех дизайнов по убыванию времени", async () => {
    const all = await listAllMockupEvents(db, subjectId);
    const ids = all.map((item) => item.id);
    expect(ids).toContain("sven-1");
    expect(ids).toContain("opal-3");

    // Порядок — от свежих к старым: время в списке не должно идти вверх.
    const times = all.map((item) => item.created_at.getTime());
    expect([...times].sort((a, b) => b - a)).toEqual(times);
  });

  it("чужие записи не видны: у каждого субъекта свой журнал", async () => {
    await saveMockupEvent(db, {
      id: "чужой-1",
      designId: "freesewing:jaeger",
      subjectId: "sub_другой",
      stage: "fit",
      verdict: "issue",
      note: "чужой макет",
    });

    const свои = await listMockupEvents(db, "freesewing:jaeger", subjectId);
    expect(свои.map((item) => item.id)).not.toContain("чужой-1");

    const чужие = await listMockupEvents(db, "freesewing:jaeger", "sub_другой");
    expect(чужие.map((item) => item.id)).toEqual(["чужой-1"]);
  });

  it("считает свод по журналу и не считает записи чужого дизайна", async () => {
    await saveMockupEvent(db, {
      id: "brian-ok",
      designId: "freesewing:brian",
      subjectId,
      stage: "print",
      verdict: "ok",
    });
    await saveMockupEvent(db, {
      id: "brian-issue",
      designId: "freesewing:brian",
      subjectId,
      stage: "fit",
      verdict: "issue",
    });
    await saveMockupEvent(db, {
      id: "brian-blocked",
      designId: "freesewing:brian",
      subjectId,
      stage: "print",
      verdict: "blocked",
    });
    await saveMockupEvent(db, {
      id: "sarah-issue",
      designId: "freesewing:sarah",
      subjectId,
      stage: "fit",
      verdict: "issue",
    });

    const report = await getMockupReport(db, "freesewing:brian", subjectId);
    expect(report.designId).toBe("freesewing:brian");
    expect(report.observations).toBe(3);
    expect(report.passed).toBe(1);
    expect(report.issues).toBe(1);
    expect(report.blocked).toBe(1);
    expect(report.issuesByStage).toEqual({ print: 1, fit: 1 });
  });

  it("пустой журнал даёт нули", async () => {
    const report = await getMockupReport(db, "freesewing:не-существует", subjectId);
    expect(report.observations).toBe(0);
    expect(report.passed).toBe(0);
    expect(report.issues).toBe(0);
    expect(report.blocked).toBe(0);
    expect(report.issuesByStage).toEqual({});
  });
});
