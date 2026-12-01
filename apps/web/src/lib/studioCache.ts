import { hashString, TtlLruCache } from "@shveyka/core";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

/**
 * Кэш готовых PDF выкроек студии.
 *
 * Два уровня:
 *
 * - **память** — горячий кэш: файл нужен сразу после сборки трассы, и в памяти
 *   он лежит без лишних походов в файловую систему;
 * - **диск** — файл в папке `STUDIO_CACHE_DIR`: он переживает перезапуск
 *   процесса и пересоздание контейнера.
 *
 * Если файла нет ни в памяти, ни на диске, его можно собрать заново из базы:
 * детали лежат в `pattern_versions`, а PDF — производная от них. Поэтому
 * байты файла в базе не хранятся никогда.
 *
 * Папка на диске задаётся переменной `STUDIO_CACHE_DIR`. В контейнере это
 * должен быть тот же том, что у заказов на печать: иначе файл не переживёт
 * пересборку образа.
 */

/** Готовый PDF выкройки. */
export type StudioPdf = {
  bytes: Uint8Array;
  /** Всего страниц в файле. */
  pages: number;
  /** Имя файла для сохранения. */
  filename: string;
};

/** Не больше двадцати файлов и не больше часа жизни: PDF нужен сразу. */
const MEMORY_MAX = 20;
const MEMORY_TTL_MS = 60 * 60_000;

/** Файл на диске живёт неделю: этого хватает, чтобы дождаться печати. */
const DISK_TTL_MS = 7 * 24 * 3600_000;

const globals = globalThis as unknown as { __shveykaStudioPdfs?: TtlLruCache<StudioPdf> };

/** Горячий кэш в памяти процесса. */
function memoryCache(): TtlLruCache<StudioPdf> {
  return (globals.__shveykaStudioPdfs ??= new TtlLruCache<StudioPdf>(MEMORY_MAX, MEMORY_TTL_MS));
}

/** Папка с файлами на диске. */
export function studioCacheDir(): string {
  const configured = process.env.STUDIO_CACHE_DIR;
  return configured ? resolve(configured) : resolve(process.cwd(), ".temp", "studio-cache");
}

/**
 * Имя файла на диске.
 *
 * Идентификатор приходит из адреса, поэтому в имя попадают только безопасные
 * символы, а от разных идентификаторов — разный хэш: иначе `a/b` и `a_b`
 * ссылались бы на один и тот же файл.
 */
function diskName(id: string): string {
  const safe = id.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80);
  return `${safe}-${hashString(id).slice(0, 8)}`;
}

/** Что лежит рядом с файлом: страницы и имя для сохранения. */
type DiskMeta = {
  pages: number;
  filename: string;
};

/** Записывает файл и его метаданные на диск. */
async function writeToDisk(id: string, pdf: StudioPdf): Promise<void> {
  const dir = studioCacheDir();
  const name = diskName(id);
  await mkdir(dir, { recursive: true });
  await writeFile(resolve(dir, `${name}.pdf`), pdf.bytes);
  const meta: DiskMeta = { pages: pdf.pages, filename: pdf.filename };
  await writeFile(resolve(dir, `${name}.json`), JSON.stringify(meta), "utf8");
  await pruneDisk(dir);
}

/** Читает файл с диска, если он не протух. */
async function readFromDisk(id: string): Promise<StudioPdf | undefined> {
  const dir = studioCacheDir();
  const name = diskName(id);
  const pdfPath = resolve(dir, `${name}.pdf`);
  try {
    const info = await stat(pdfPath);
    if (Date.now() - info.mtimeMs > DISK_TTL_MS) {
      await rm(pdfPath, { force: true });
      await rm(resolve(dir, `${name}.json`), { force: true });
      return undefined;
    }
    const [bytes, raw] = await Promise.all([
      readFile(pdfPath),
      readFile(resolve(dir, `${name}.json`), "utf8"),
    ]);
    const meta = JSON.parse(raw) as Partial<DiskMeta>;
    return {
      bytes: new Uint8Array(bytes),
      pages: typeof meta.pages === "number" ? meta.pages : 0,
      // Имя файла попадает в заголовок ответа: кавычки и переводы строк там
      // не нужны.
      filename:
        typeof meta.filename === "string"
          ? meta.filename.replace(/[^\w.\- ]+/g, "_")
          : `${name}.pdf`,
    };
  } catch {
    // Файла нет или он не читается: значит, пересобирать из базы.
    return undefined;
  }
}

/**
 * Убирает протухшие файлы.
 *
 * Чистим при каждой записи: отдельный фоновый сборщик — лишняя деталь, а
 * файлов здесь немного.
 */
async function pruneDisk(dir: string): Promise<void> {
  let entries: string[];
  try {
    entries = await readdir(dir);
  } catch {
    return;
  }
  const now = Date.now();
  for (const entry of entries) {
    if (!entry.endsWith(".pdf") && !entry.endsWith(".json")) continue;
    try {
      const info = await stat(resolve(dir, entry));
      if (now - info.mtimeMs <= DISK_TTL_MS) continue;
      await rm(resolve(dir, entry), { force: true });
      // Парный файл уходит вместе с ним: половинка не нужна.
      const pair = entry.endsWith(".pdf")
        ? `${entry.slice(0, -4)}.json`
        : `${entry.slice(0, -5)}.pdf`;
      await rm(resolve(dir, pair), { force: true });
    } catch {
      // Файл исчез между чтением списка и проверкой — это не ошибка.
    }
  }
}

/**
 * Кэш в памяти: то, чем пользуются маршруты студии.
 *
 * `set` кладёт файл и в память, и на диск (диск — в фоне: ошибка записи не
 * должна ронять сборку выкройки). `get` читает только память: она hot.
 */
export const studioPdfs = {
  /** Файл из памяти. */
  get(id: string): StudioPdf | undefined {
    return memoryCache().get(id);
  },
  /** Кладёт файл в кэш: в память и на диск. */
  set(id: string, pdf: StudioPdf): void {
    memoryCache().set(id, pdf);
    void writeToDisk(id, pdf).catch(() => {
      // Диск может быть недоступен (нет места, только чтение). Файл в памяти
      // всё равно отдаётся, а после перезапуска его соберём заново.
    });
  },
};

/** Файл из кэша: сначала память, потом диск. */
export async function getStudioPdf(id: string): Promise<StudioPdf | undefined> {
  const fromMemory = memoryCache().get(id);
  if (fromMemory) return fromMemory;
  const fromDisk = await readFromDisk(id);
  if (fromDisk) memoryCache().set(id, fromDisk);
  return fromDisk;
}

/** Кладёт файл в кэш: в память и на диск, с ожиданием записи. */
export async function putStudioPdf(id: string, pdf: StudioPdf): Promise<void> {
  memoryCache().set(id, pdf);
  await writeToDisk(id, pdf);
}

/** Очищает только память: так выглядит перезапуск процесса. */
export function clearStudioPdfMemory(): void {
  globals.__shveykaStudioPdfs = new TtlLruCache<StudioPdf>(MEMORY_MAX, MEMORY_TTL_MS);
}

/** Очищает кэш целиком: и память, и файлы на диске. */
export async function resetStudioPdfCache(): Promise<void> {
  clearStudioPdfMemory();
  await rm(studioCacheDir(), { recursive: true, force: true });
}
