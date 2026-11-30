import { config as dotenvConfig } from "dotenv";
import { resolve } from "node:path";
dotenvConfig({ path: resolve(process.cwd(), "../../.env") });
import { existsSync, readFileSync } from "node:fs";
import { BOOK_CATALOG, chunkBook } from "@shveyka/core";
import { closeDbPool, getDbSingleton } from "../client";
import { upsertBookChunks } from "../queries/bookChunks";

/**
 * Папка с OCR-файлами по умолчанию.
 *
 * Она лежит в корне репозитория и в git не попадает: это рабочий материал
 * владельца, а не часть проекта.
 */
const DEFAULT_OCR_DIR = resolve(
  import.meta.dirname,
  "../../../..",
  "КНИЖКИ ПРЕОБРАЗОВАННЫЕ В ТЕКСТ"
);

/**
 * Где искать OCR-файлы: папка из переменной окружения или папка по умолчанию.
 */
function ocrDir(): string {
  const fromEnv = process.env.BOOKS_OCR_DIR?.trim();
  if (!fromEnv) return DEFAULT_OCR_DIR;
  return resolve(fromEnv);
}

/**
 * Заливает куски книг в базу.
 *
 * Книги читаются из папки с OCR-файлами, режутся на куски и записываются
 * пачками. Повторный запуск ничего не дублирует: кусок с тем же
 * идентификатором обновляется.
 */
async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("Не задан DATABASE_URL: база, в которую класть куски книг, неизвестна.");
    process.exitCode = 1;
    return;
  }

  const dir = ocrDir();
  if (!existsSync(dir)) {
    console.error(
      `Папка с OCR-файлами не найдена: ${dir}\n` +
        "Положите туда файлы из каталога книг или укажите другую папку в BOOKS_OCR_DIR."
    );
    process.exitCode = 1;
    return;
  }

  const db = getDbSingleton(connectionString);
  const missing: string[] = [];
  let total = 0;

  for (const book of BOOK_CATALOG) {
    const path = resolve(dir, book.file);
    if (!existsSync(path)) {
      missing.push(book.file);
      console.error(`Файл книги не найден: ${path}`);
      continue;
    }

    const raw = readFileSync(path, "utf-8");
    const chunks = chunkBook(raw, book);
    const written = await upsertBookChunks(db, chunks);
    total += written;
    console.log(`${book.title} (${book.year}): кусков ${written}`);
  }

  console.log(`Готово: записано кусков ${total}.`);
  if (missing.length > 0) {
    console.error(`Не залиты книги без файла: ${missing.join(", ")}.`);
    process.exitCode = 1;
  }
}

main()
  .catch((err: unknown) => {
    console.error(
      "Загрузить куски книг не удалось:",
      err instanceof Error ? err.message || err.name : err
    );
    process.exitCode = 1;
  })
  .finally(() => closeDbPool());
