import { describe, it, expect, beforeAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import type { DatabaseClient } from "../client";
import * as schema from "../schema";
import {
  getMeasurementProfile,
  getMeasurements,
  saveMeasurementProfile,
  saveMeasurements,
  MEASUREMENTS_ID,
} from "./measurements";

describe("мерки в pglite", () => {
  // PGlite-клиент отличается от node-postgres по типам (другая реализация HKT),
  // хотя SQL слоя запросов выполняется одинаково — приводим тип вручную.
  let db: DatabaseClient;

  beforeAll(async () => {
    const client = new PGlite();
    db = drizzle(client, { schema }) as unknown as DatabaseClient;

    await client.exec(`
      CREATE TABLE measurements (
        id TEXT PRIMARY KEY,
        bust INTEGER,
        waist INTEGER,
        hip INTEGER,
        height INTEGER,
        profile JSONB,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);
  });

  it("до сохранения мерок нет", async () => {
    expect(await getMeasurements(db)).toBeUndefined();
    expect(await getMeasurementProfile(db)).toBeNull();
  });

  it("сохраняет мерки и читает их обратно", async () => {
    const saved = await saveMeasurements(db, { bust: 92, waist: 74, hip: 98, height: 168 });

    expect(saved.id).toBe(MEASUREMENTS_ID);
    expect(saved.bust).toBe(92);
    expect(saved.waist).toBe(74);
    expect(saved.hip).toBe(98);
    expect(saved.height).toBe(168);

    const loaded = await getMeasurements(db);
    expect(loaded?.bust).toBe(92);
  });

  it("обновляет запись, а не создаёт вторую", async () => {
    await saveMeasurements(db, { bust: 92, waist: 74 });
    const updated = await saveMeasurements(db, { bust: 94 });

    expect(updated.bust).toBe(94);
    expect(updated.waist).toBeNull();
    expect((await getMeasurements(db))?.bust).toBe(94);
  });

  it("незаполненные мерки хранятся как null", async () => {
    const saved = await saveMeasurements(db, { waist: 70 });

    expect(saved.waist).toBe(70);
    expect(saved.bust).toBeNull();
    expect(saved.hip).toBeNull();
    expect(saved.height).toBeNull();
  });

  it("сохраняет профиль и читает его обратно", async () => {
    const profile = {
      units: "cm" as const,
      values: { waistFull: 76, hipFull: 105, bustFull: 96, height: 162, hipDepth: 22 },
      source: "manual" as const,
      flags: ["estimated"],
      shape: {
        type: "pear" as const,
        hipProjection: "high" as const,
        pelvisWidth: "wide" as const,
      },
    };

    const saved = await saveMeasurementProfile(db, profile);
    expect(saved.values.hipDepth).toBe(22);

    const loaded = await getMeasurementProfile(db);
    expect(loaded?.values.waistFull).toBe(76);
    expect(loaded?.shape?.type).toBe("pear");
    expect(loaded?.flags).toEqual(["estimated"]);
  });

  it("приводит старые колонки обхватов к профилю", async () => {
    await saveMeasurementProfile(db, {
      units: "cm",
      values: { waistFull: 76, hipFull: 105, bustFull: 96, height: 162 },
      source: "manual",
      flags: [],
    });

    const row = await getMeasurements(db);
    expect(row?.waist).toBe(76);
    expect(row?.hip).toBe(105);
    expect(row?.bust).toBe(96);
    expect(row?.height).toBe(162);
  });

  it("переводит профиль из миллиметров в сантиметры для старых колонок", async () => {
    await saveMeasurementProfile(db, {
      units: "mm",
      values: { waistFull: 760, hipFull: 1050 },
      source: "manual",
      flags: [],
    });

    const row = await getMeasurements(db);
    expect(row?.waist).toBe(76);
    expect(row?.hip).toBe(105);
  });

  it("не затирает профиль при записи старых мерок", async () => {
    await saveMeasurementProfile(db, {
      units: "cm",
      values: { waistFull: 76, hipFull: 105 },
      source: "manual",
      flags: [],
    });
    await saveMeasurements(db, { bust: 94 });

    const profile = await getMeasurementProfile(db);
    expect(profile?.values.hipFull).toBe(105);
  });
});
