import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

/**
 * Хранилище выданных выкроек.
 *
 * PDF лежит файлом на диске, а в базе — только заказ: путь, страницы, кому
 * выдано. Так файл можно отдать ещё раз, не пересобирая выкройку, а база не
 * раздувается от картинок.
 *
 * Папка задаётся переменной `PRINT_JOBS_DIR`: в контейнере это том, чтобы
 * файлы пережили пересборку образа.
 */

/** Папка с выкройками. */
export function printJobsDir(): string {
  const configured = process.env.PRINT_JOBS_DIR;
  return configured ? resolve(configured) : resolve(process.cwd(), ".temp", "print-jobs");
}

/**
 * Сохраняет PDF выкройки и возвращает путь к файлу.
 *
 * Имя файла — идентификатор заказа: чужие имена сюда не попадут, а путь
 * всегда остаётся внутри папки хранилища.
 */
export async function savePrintJobPdf(id: string, bytes: Uint8Array): Promise<string> {
  const dir = printJobsDir();
  await mkdir(dir, { recursive: true });
  const path = resolve(dir, `${id}.pdf`);
  await writeFile(path, bytes);
  return path;
}

/**
 * Читает PDF по сохранённому пути.
 *
 * Путь приводится к папке хранилища: даже если в базе окажется чужой путь,
 * файл за пределами хранилища не прочитается.
 */
export async function readPrintJobPdf(path: string): Promise<Buffer> {
  const dir = printJobsDir();
  const resolved = resolve(path);
  if (!resolved.startsWith(dir)) {
    throw new Error("Файл выкройки лежит вне папки хранения");
  }
  return readFile(resolved);
}
