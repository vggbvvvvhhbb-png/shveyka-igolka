import { describe, it, expect, beforeAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import type { DatabaseClient } from "../client";
import * as schema from "../schema";
import {
  countBookChunks,
  listBooksInChunks,
  searchBookChunks,
  upsertBookChunks,
  type BookChunkInput,
} from "./bookChunks";

/**
 * Триграммы текста — так их считает книжный слой.
 *
 * Считаем здесь, чтобы тест базы не зависел от того, как именно нарезаны
 * книги: проверяем работу запросов, а не разбор OCR.
 */
function trigramsOf(text: string): string[] {
  const result = new Set<string>();
  for (let i = 0; i + 3 <= text.length; i += 1) result.add(text.slice(i, i + 3));
  return [...result];
}

/** Кусок про юбку: совпадений с запросом «skirt waist» больше всего. */
const SKIRT_MEASURE: BookChunkInput = {
  id: "pivnick1949-20-0",
  book: "pivnick1949",
  page: 12,
  chapter: "Skirts",
  text: "Measure the skirt waist at the hip line and mark it lightly.",
  norm: "measure the skirt waist at the hip line and mark it lightly",
  tri: trigramsOf("measure the skirt waist at the hip line and mark it lightly"),
};

/** Кусок про раскрой юбки: есть и «skirt», и «waist», но нет «t w». */
const SKIRT_CUT: BookChunkInput = {
  id: "pivnick1949-30-0",
  book: "pivnick1949",
  page: 22,
  chapter: "Skirts",
  text: "Cut the skirt in one length and fold it at the waist.",
  norm: "cut the skirt in one length and fold it at the waist",
  tri: trigramsOf("cut the skirt in one length and fold it at the waist"),
};

/** Кусок про вытачки: совпадает только слово «waist». */
const DARTS: BookChunkInput = {
  id: "blair1897-40-0",
  book: "blair1897",
  page: 34,
  text: "Mark the darts from the waist and cut them to the seam allowance.",
  norm: "mark the darts from the waist and cut them to the seam allowance",
  tri: trigramsOf("mark the darts from the waist and cut them to the seam allowance"),
};

/** Кусок, который перезаписывают: проверяем, что он не задваивается. */
const WAIST_DRAFT: BookChunkInput = {
  id: "fales1917-60-0",
  book: "fales1917",
  page: 40,
  chapter: "Waists",
  text: "Draft the waist on the straight grain of the cloth.",
  norm: "draft the waist on the straight grain of the cloth",
  tri: trigramsOf("draft the waist on the straight grain of the cloth"),
};

describe("куски книг в pglite", () => {
  let db: DatabaseClient;

  beforeAll(async () => {
    const client = new PGlite();
    db = drizzle(client, { schema }) as unknown as DatabaseClient;

    await client.exec(`
      CREATE TABLE book_chunks (
        id TEXT PRIMARY KEY,
        book TEXT NOT NULL,
        page INTEGER NOT NULL,
        chapter TEXT,
        text TEXT NOT NULL,
        norm TEXT NOT NULL,
        tri TEXT[] NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);
    await client.exec(`CREATE INDEX book_chunks_tri_idx ON book_chunks USING GIN (tri)`);

    await upsertBookChunks(db, [SKIRT_MEASURE, SKIRT_CUT, DARTS]);
  });

  it("находит кусок по триграммам запроса", async () => {
    const hits = await searchBookChunks(db, trigramsOf("darts"), 10);

    expect(hits).toHaveLength(1);
    expect(hits[0]?.id).toBe(DARTS.id);
    expect(hits[0]?.book).toBe("blair1897");
    expect(hits[0]?.page).toBe(34);
    expect(hits[0]?.chapter).toBeNull();
    expect(hits[0]?.text).toBe(DARTS.text);
    expect(hits[0]?.score).toBe(3);
  });

  it("ставит кусок с большим числом совпадений первым", async () => {
    const hits = await searchBookChunks(db, trigramsOf("skirt waist"), 10);

    expect(hits.map((hit) => hit.id)).toEqual([SKIRT_MEASURE.id, SKIRT_CUT.id, DARTS.id]);
    expect(hits.map((hit) => hit.score)).toEqual([9, 8, 4]);
    expect(hits[0]?.chapter).toBe("Skirts");
  });

  it("не находит ничего по чужим триграммам", async () => {
    const hits = await searchBookChunks(db, ["zzz", "yyy", "xxx"], 10);
    expect(hits).toEqual([]);
  });

  it("не ломается на пустом запросе", async () => {
    const hits = await searchBookChunks(db, [], 10);
    expect(hits).toEqual([]);
  });

  it("считает куски и перечисляет книги", async () => {
    expect(await countBookChunks(db)).toBe(3);
    expect(await listBooksInChunks(db)).toEqual([
      { book: "blair1897", chunks: 1 },
      { book: "pivnick1949", chunks: 2 },
    ]);
  });

  it("повторная запись обновляет кусок, а не дублирует его", async () => {
    const before = await countBookChunks(db);

    expect(await upsertBookChunks(db, [WAIST_DRAFT])).toBe(1);
    expect(await countBookChunks(db)).toBe(before + 1);

    const revised: BookChunkInput = {
      ...WAIST_DRAFT,
      text: "Draft the waist on the straight grain of the cloth and finish it with bias tape.",
      norm: "draft the waist on the straight grain of the cloth and finish it with bias tape",
      tri: trigramsOf(
        "draft the waist on the straight grain of the cloth and finish it with bias tape"
      ),
    };

    expect(await upsertBookChunks(db, [revised])).toBe(1);
    expect(await countBookChunks(db)).toBe(before + 1);

    const hits = await searchBookChunks(db, trigramsOf("bias tape"), 10);
    expect(hits).toHaveLength(1);
    expect(hits[0]?.id).toBe(WAIST_DRAFT.id);
    expect(hits[0]?.text).toBe(revised.text);
  });
});
