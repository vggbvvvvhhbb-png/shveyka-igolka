import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, readdir, rm, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  clearStudioPdfMemory,
  getStudioPdf,
  putStudioPdf,
  resetStudioPdfCache,
  studioCacheDir,
  studioPdfs,
} from "./studioCache";

/**
 * Тест двухуровневого кэша PDF студии.
 *
 * Проверяем то, из-за чего кэш и делался: файл переживает перезапуск
 * процесса (память пуста, файл на диске) и не живёт вечно.
 */

/** Неделя в миллисекундах: столько живёт файл на диске. */
const WEEK_MS = 7 * 24 * 3600_000;

/** Готовый файл: байты не важны — важно, что они вернулись те же. */
function pdfFile(name = "vykroyka-circle-skirt.pdf") {
  return {
    bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 1, 2, 3]),
    pages: 3,
    filename: name,
  };
}

describe("кэш PDF студии", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "shveyka-studio-cache-"));
    process.env.STUDIO_CACHE_DIR = dir;
    clearStudioPdfMemory();
  });

  afterEach(async () => {
    // Запись на диск идёт в фоне: даём ей дописать файл, иначе папка
    // удаляется под ногами у писателя.
    await new Promise((resolve) => setTimeout(resolve, 20));
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    delete process.env.STUDIO_CACHE_DIR;
    clearStudioPdfMemory();
  });

  it("отдаёт файл из памяти", async () => {
    const file = pdfFile();
    await putStudioPdf("run-1", file);

    const loaded = await getStudioPdf("run-1");
    expect(loaded?.pages).toBe(3);
    expect(loaded?.filename).toBe("vykroyka-circle-skirt.pdf");
    expect(Array.from(loaded?.bytes ?? [])).toEqual(Array.from(file.bytes));
  });

  it("отдаёт файл из памяти и через studioPdfs", async () => {
    const file = pdfFile();
    studioPdfs.set("run-2", file);

    expect(studioPdfs.get("run-2")?.pages).toBe(3);
    expect((await getStudioPdf("run-2"))?.pages).toBe(3);
  });

  it("файл переживает перезапуск процесса: память пуста, файл на диске", async () => {
    const file = pdfFile();
    await putStudioPdf("run-3", file);

    // Перезапуск: память процесса обнулилась, диск остался.
    clearStudioPdfMemory();

    const loaded = await getStudioPdf("run-3");
    expect(loaded).toBeDefined();
    expect(Array.from(loaded?.bytes ?? [])).toEqual(Array.from(file.bytes));
    expect(loaded?.pages).toBe(3);
  });

  it("протухший файл на диске не отдаётся", async () => {
    await putStudioPdf("run-4", pdfFile());

    const files = await readdir(dir);
    const pdf = files.find((name) => name.endsWith(".pdf"));
    expect(pdf).toBeDefined();
    const old = new Date(Date.now() - WEEK_MS - 1000);
    await utimes(join(dir, pdf as string), old, old);

    clearStudioPdfMemory();
    expect(await getStudioPdf("run-4")).toBeUndefined();
  });

  it("протухшие файлы убираются при записи", async () => {
    await putStudioPdf("run-5", pdfFile());

    const files = await readdir(dir);
    const pdf = files.find((name) => name.endsWith(".pdf"));
    expect(pdf).toBeDefined();
    const old = new Date(Date.now() - WEEK_MS - 1000);
    await utimes(join(dir, pdf as string), old, old);

    await putStudioPdf("run-6", pdfFile());

    const after = await readdir(dir);
    expect(after.filter((name) => name.endsWith(".pdf"))).toHaveLength(1);
  });

  it("полная очистка убирает и память, и диск", async () => {
    await putStudioPdf("run-7", pdfFile());

    await resetStudioPdfCache();

    expect(await getStudioPdf("run-7")).toBeUndefined();
    await expect(readdir(studioCacheDir())).rejects.toThrow();
  });

  it("файл не может выйти за пределы папки хранения", async () => {
    await putStudioPdf("../../escape", pdfFile());

    const files = await readdir(dir);
    expect(files.filter((name) => name.endsWith(".pdf"))).toHaveLength(1);
    expect(files.every((name) => !name.includes(".."))).toBe(true);
  });
});
