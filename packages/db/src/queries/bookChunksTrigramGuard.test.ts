import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { getTableColumns } from "drizzle-orm/utils";
import type { DatabaseClient } from "../client";
import { bookChunks } from "../schema";
import * as schema from "../schema";
import { searchBookChunks, upsertBookChunks, type BookChunkInput } from "./bookChunks";

/**
 * Страховка решения 37: поиск по книгам — триграммы, а не эмбеддинги.
 *
 * В OCR трёх книг слова слиплись, и по таким словам векторный поиск работает
 * хуже, чем совпадение кусков текста. Это решено осознанно
 * (`docs/solutions/37-book-teacher-agent.md`), и тесты ниже падают, если кто-то
 * молча заменит триграммы на эмбеддинги или уберёт индекс по `tri`.
 */

/** Миграция, которая создаёт таблицу кусков и индекс по триграммам. */
const MIGRATION = fileURLToPath(new URL("../../migrations/0008_book_chunks.sql", import.meta.url));

/** Схема таблицы кусков: индекс по триграммам объявлен в ней. */
const SCHEMA = fileURLToPath(new URL("../schema.ts", import.meta.url));

/**
 * Триграммы текста — так их считает книжный слой.
 *
 * Считаем здесь, чтобы тест базы не зависел от того, как именно нарезаны
 * книги: проверяем работу поиска, а не разбор OCR.
 */
function trigramsOf(text: string): string[] {
  const result = new Set<string>();
  for (let i = 0; i + 3 <= text.length; i += 1) result.add(text.slice(i, i + 3));
  return [...result];
}

/** Кусок с обычным текстом: слова разделены пробелами. */
const CLEAN: BookChunkInput = {
  id: "fales1917-12-0",
  book: "fales1917",
  page: 12,
  chapter: "Skirts",
  text: "Measure the skirt waist and mark it lightly.",
  norm: "the skirt waist",
  tri: trigramsOf("the skirt waist"),
};

/**
 * Кусок со слипшимися словами: в OCR пробелы потерялись.
 *
 * Именно такие слова и не находятся векторным поиском: «thewaistoftheskirt»
 * не похоже ни на что, а триграммы «skir», «waist» находятся.
 */
const GLUED: BookChunkInput = {
  id: "fales1917-14-0",
  book: "fales1917",
  page: 14,
  chapter: "Skirts",
  text: "thewaistoftheskirt",
  norm: "thewaistoftheskirt",
  tri: trigramsOf("thewaistoftheskirt"),
};

/** Кусок про другое: с запросом «skirt waist» не пересекается. */
const OTHER: BookChunkInput = {
  id: "blair1897-40-0",
  book: "blair1897",
  page: 34,
  text: "Cut the paper along the fold.",
  norm: "cut the paper along the fold",
  tri: trigramsOf("cut the paper along the fold"),
};

describe("страховка решения 37: поиск по книгам", () => {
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

    await upsertBookChunks(db, [CLEAN, GLUED, OTHER]);
  });

  it("схема объявляет GIN-индекс по колонке триграмм", () => {
    // Объявление индекса в схеме проверяем по исходнику: в этой версии
    // drizzle служебная функция с индексом наружу не отдаётся.
    const source = readFileSync(SCHEMA, "utf8");

    expect(source).toContain('index("book_chunks_tri_idx")');
    expect(source).toMatch(/using\("gin",\s*table\.tri\)/);
  });

  it("миграция создаёт GIN-индекс по колонке триграмм", () => {
    const migration = readFileSync(MIGRATION, "utf8");

    expect(migration).toMatch(/USING\s+gin\s*\(\s*"tri"\s*\)/i);
  });

  it("в таблице кусков нет колонки с эмбеддингами", () => {
    const columns = Object.keys(getTableColumns(bookChunks));

    expect(columns).not.toContain("embedding");
    expect(columns).not.toContain("vector");
  });

  it("кусок со слипшимися словами находится по триграммам", async () => {
    const hits = await searchBookChunks(db, trigramsOf("skirt waist"), 10);

    expect(hits.map((hit) => hit.id)).toContain(GLUED.id);
  });

  it("ранжирование — по числу совпавших триграмм", async () => {
    const hits = await searchBookChunks(db, trigramsOf("skirt waist"), 10);

    expect(hits.map((hit) => hit.id)).toEqual([CLEAN.id, GLUED.id]);
    // Ровно столько общих триграмм у каждого куска: подмена ранжирования
    // (например, на похожесть слов) это число сломает.
    expect(hits.map((hit) => hit.score)).toEqual([9, 6]);
  });

  it("посторонние куски не попадают в выдачу", async () => {
    const hits = await searchBookChunks(db, trigramsOf("skirt waist"), 10);

    expect(hits.map((hit) => hit.id)).not.toContain(OTHER.id);
  });
});
