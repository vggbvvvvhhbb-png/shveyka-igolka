import { asc, count, sql } from "drizzle-orm";
import type { DatabaseClient } from "../client";
import { bookChunks } from "../schema";
import { withRetry } from "../utils/withRetry";

/**
 * Найденный кусок книги: цитата с номером страницы и числом совпадений.
 *
 * Человеку показывают текст и страницу, а `score` объясняет, почему кусок
 * попал в список: чем больше триграмм запроса нашлось в куске, тем ближе он
 * к вопросу.
 */
export type BookChunkHit = {
  /** Идентификатор куска. */
  id: string;
  /** Книга, из которой взят кусок. */
  book: string;
  /** Печатный номер страницы. */
  page: number;
  /** Раздел книги, если кусок попал в него. */
  chapter: string | null;
  /** Текст куска — его и цитируют. */
  text: string;
  /** Сколько триграмм запроса совпало с куском. */
  score: number;
};

/** Книга и число её кусков в базе. */
export type BookChunksSummary = {
  /** Идентификатор книги. */
  book: string;
  /** Сколько кусков этой книги лежит в базе. */
  chunks: number;
};

/**
 * Что можно записать в таблицу кусков.
 *
 * Формат совпадает с куском книжного слоя, но объявлен здесь: пакет базы
 * не должен зависеть от внутреннего устройства разбора книг.
 */
export type BookChunkInput = {
  /** Идентификатор куска: книга, номер скана и номер куска на странице. */
  id: string;
  /** Книга, из которой взят кусок. */
  book: string;
  /** Печатный номер страницы. */
  page: number;
  /** Раздел книги, если кусок попал в него. */
  chapter?: string | null;
  /** Текст куска. */
  text: string;
  /** Нормализованный текст: по нему ищется. */
  norm: string;
  /** Триграммы нормализованного текста: по ним ищется в базе. */
  tri: string[];
};

/**
 * Сколько кусков записываем за один запрос.
 *
 * Все семь книг дают около пяти тысяч кусков, а одна большая вставка тяжелее
 * и для базы, и для пула соединений.
 */
const UPSERT_BATCH_SIZE = 500;

/**
 * Записывает куски книг, обновляя уже записанные по идентификатору.
 *
 * Обновление нужно потому, что куски перезаливают после правок OCR:
 * идентификатор куска (книга + номер скана + номер) устойчив, а текст
 * меняется. Возвращает число записанных строк.
 */
export async function upsertBookChunks(
  db: DatabaseClient,
  chunks: BookChunkInput[]
): Promise<number> {
  if (chunks.length === 0) return 0;

  let written = 0;
  for (let start = 0; start < chunks.length; start += UPSERT_BATCH_SIZE) {
    const batch = chunks.slice(start, start + UPSERT_BATCH_SIZE);
    const rows = await withRetry(() =>
      db
        .insert(bookChunks)
        .values(
          batch.map((chunk) => ({
            id: chunk.id,
            book: chunk.book,
            page: chunk.page,
            chapter: chunk.chapter ?? null,
            text: chunk.text,
            norm: chunk.norm,
            tri: chunk.tri,
          }))
        )
        .onConflictDoUpdate({
          target: bookChunks.id,
          // Значения берём из вставляемой строки: у каждого куска свои.
          set: {
            book: sql`excluded.book`,
            page: sql`excluded.page`,
            chapter: sql`excluded.chapter`,
            text: sql`excluded.text`,
            norm: sql`excluded.norm`,
            tri: sql`excluded.tri`,
          },
        })
        .returning({ id: bookChunks.id })
    );
    written += rows.length;
  }

  return written;
}

/**
 * Ищет куски книг по триграммам запроса.
 *
 * Сначала идёт отбор по GIN-индексу: оператор `&&` оставляет только куски,
 * у которых есть хотя бы одна общая триграмма с запросом. Потом считается,
 * сколько триграмм совпало на самом деле, и по этому числу куски
 * упорядочиваются: чем больше совпадений, тем ближе кусок к вопросу.
 *
 * Пустой запрос — не ошибка, а отсутствие результата: искать не по чему.
 *
 * Триграммы вместо эмбеддингов — сознательное решение, а не временная
 * мера: в OCR трёх книг слова слиплись, и векторный поиск по таким словам
 * работает хуже, чем совпадение кусков текста. Поэтому и схема, и миграция
 * держат индекс по колонке `tri` — без него поиск не работает вовсе.
 *
 * Решение и его обоснование: `docs/solutions/37-book-teacher-agent.md`.
 * Менять поиск на эмбеддинги можно только отдельной задачей с бенчмарком на
 * слипшихся словах (expand-contract), и только по решению владельца.
 * Страховку от «починки заодно» держит тест `bookChunksTrigramGuard.test.ts`.
 */
export async function searchBookChunks(
  db: DatabaseClient,
  grams: string[],
  limit = 10
): Promise<BookChunkHit[]> {
  const wanted = [...new Set(grams.filter((gram) => gram.length > 0))];
  if (wanted.length === 0) return [];

  const result = await withRetry(() =>
    db.execute<BookChunkHit>(sql`
      SELECT
        ${bookChunks.id},
        ${bookChunks.book},
        ${bookChunks.page},
        ${bookChunks.chapter},
        ${bookChunks.text},
        count(*)::int AS score
      FROM ${bookChunks}
      CROSS JOIN LATERAL unnest(${bookChunks.tri}) AS g(tri)
      WHERE ${bookChunks.tri} && ${sql.param(wanted)}::text[]
        AND g.tri = ANY(${sql.param(wanted)}::text[])
      GROUP BY ${bookChunks.id}
      ORDER BY score DESC, ${bookChunks.book}, ${bookChunks.page}
      LIMIT ${limit}
    `)
  );

  return result.rows;
}

/** Сколько кусков книг лежит в базе. */
export async function countBookChunks(db: DatabaseClient): Promise<number> {
  const rows = await withRetry(() => db.select({ n: count() }).from(bookChunks));
  return rows[0]?.n ?? 0;
}

/**
 * Книги, по которым в базе есть куски, и число кусков каждой.
 *
 * Так видно, какие книги уже залиты, а какие ещё нет.
 */
export async function listBooksInChunks(db: DatabaseClient): Promise<BookChunksSummary[]> {
  return withRetry(() =>
    db
      .select({ book: bookChunks.book, chunks: count() })
      .from(bookChunks)
      .groupBy(bookChunks.book)
      .orderBy(asc(bookChunks.book))
  );
}
