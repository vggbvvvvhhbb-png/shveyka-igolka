import { TtlLruCache } from "@shveyka/core";

/**
 * Картинки эскизов.
 *
 * Генерация стоит денег, а эскиз по одному и тому же изделию всегда один и
 * тот же: картинка кэшируется по промпту. Кэш живёт в памяти процесса — на
 * диск картинки класть незачем, а при нескольких инстансах сервера кэш не
 * общий (это ограничение отмечено в отчёте по решению).
 */
export type SketchImage = {
  /** Картинка как data-URL. */
  dataUrl: string;
  /** Модель, которая нарисовала. */
  model: string;
};

const globals = globalThis as unknown as { __shveykaSketchImages?: TtlLruCache<SketchImage> };

/** Не больше двадцати картинок и не больше суток жизни. */
export const sketchImages = (globals.__shveykaSketchImages ??= new TtlLruCache<SketchImage>(
  20,
  24 * 60 * 60_000
));
