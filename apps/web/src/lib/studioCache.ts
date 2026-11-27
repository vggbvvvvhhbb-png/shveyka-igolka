import { TtlLruCache } from "@shveyka/core";

/**
 * Готовые PDF выкроек, собранные в ходе запуска агентов.
 *
 * Живут в памяти процесса: файл нужен сразу после трассы, а хранить его
 * на диске для этого не нужно. Кэш переживает горячую перезагрузку модуля
 * в dev и вытесняет старые записи сам.
 */
export type StudioPdf = {
  bytes: Uint8Array;
  /** Всего страниц в файле. */
  pages: number;
  /** Имя файла для сохранения. */
  filename: string;
};

const globals = globalThis as unknown as { __shveykaStudioPdfs?: TtlLruCache<StudioPdf> };

/** Не больше двадцати файлов и не больше часа жизни: PDF нужен сразу. */
export const studioPdfs = (globals.__shveykaStudioPdfs ??= new TtlLruCache<StudioPdf>(
  20,
  60 * 60_000
));
