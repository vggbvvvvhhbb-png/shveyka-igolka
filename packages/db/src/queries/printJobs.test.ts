import { describe, it, expect, beforeAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import type { DatabaseClient } from "../client";
import * as schema from "../schema";
import {
  createPrintJob,
  getPrintJob,
  listPrintJobs,
  markPrintJobDelivered,
  markPrintJobFailed,
} from "./printJobs";

describe("заказы на печать в pglite", () => {
  let db: DatabaseClient;

  beforeAll(async () => {
    const client = new PGlite();
    db = drizzle(client, { schema }) as unknown as DatabaseClient;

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
  });

  it("сохраняет заказ и читает его обратно", async () => {
    const saved = await createPrintJob(db, {
      id: "job-1",
      userKey: "tg:42",
      garment: "circle-skirt",
      spec: { garment: "circle-skirt", lengthMm: 600 },
      measurements: { waist: 700 },
      pages: 3,
      pdfPath: "/data/print-jobs/job-1.pdf",
    });

    expect(saved.id).toBe("job-1");
    expect(saved.status).toBe("issued");

    const loaded = await getPrintJob(db, "job-1");
    expect(loaded?.user_key).toBe("tg:42");
    expect(loaded?.measurements).toEqual({ waist: 700 });
    expect(loaded?.pdf_path).toBe("/data/print-jobs/job-1.pdf");
  });

  it("не находит несуществующий заказ", async () => {
    expect(await getPrintJob(db, "нет-такого")).toBeUndefined();
  });

  it("отмечает доставку и время", async () => {
    await createPrintJob(db, {
      id: "job-2",
      userKey: "tg:42",
      garment: "circle-skirt",
      spec: {},
      measurements: { waist: 700 },
    });

    await markPrintJobDelivered(db, "job-2");
    const loaded = await getPrintJob(db, "job-2");
    expect(loaded?.status).toBe("delivered");
    expect(loaded?.delivered_at).toBeInstanceOf(Date);
  });

  it("запоминает причину неудачи", async () => {
    await createPrintJob(db, {
      id: "job-3",
      userKey: "tg:42",
      garment: "circle-skirt",
      spec: {},
      measurements: { waist: 700 },
    });

    await markPrintJobFailed(db, "job-3", "файл не собрался");
    const loaded = await getPrintJob(db, "job-3");
    expect(loaded?.status).toBe("failed");
    expect(loaded?.error).toBe("файл не собрался");
  });

  it("перечисляет заказы от новых к старым", async () => {
    const jobs = await listPrintJobs(db);
    expect(jobs.length).toBeGreaterThanOrEqual(3);
    expect(jobs[0].created_at.getTime()).toBeGreaterThanOrEqual(
      jobs[jobs.length - 1].created_at.getTime()
    );
  });
});
