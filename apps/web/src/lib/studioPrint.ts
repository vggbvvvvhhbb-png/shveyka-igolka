import {
  DEFAULT_PATTERN_FORMAT,
  parsePatternFormat,
  type PatternFormat,
} from "@shveyka/core/pattern/format";

/**
 * Параметры печати версии выкройки.
 *
 * PDF — производная: файл собирается из деталей и этих параметров. Чтобы
 * после перезапуска процесса отдать тот же файл, параметры сохраняются рядом
 * с версией выкройки.
 */
export type StudioPrintParams = {
  /** Формат листов: `a4-butt`, `a4-bleed`, `a0`, `projector`. */
  format: PatternFormat;
  /** Отразить детали: нужно проектору, который переворачивает изображение. */
  mirror: boolean;
  /** Заголовок документа. */
  title?: string;
  /**
   * Provenance-бейдж: строка «Основа: …» (§3.3, гейт 26).
   *
   * Хранится рядом с версией выкройки, потому что PDF собирается заново даже
   * после перезапуска процесса: без этой строки файл вышел бы без бейджа, а
   * выкройка неизвестного происхождения выглядит как брак.
   */
  attribution?: string;
};

/** Параметры по умолчанию: бумажный A4 листами встык. */
export const DEFAULT_PRINT_PARAMS: StudioPrintParams = {
  format: DEFAULT_PATTERN_FORMAT,
  mirror: false,
};

/**
 * Приводит сохранённые параметры к виду, с которым работает экспортёр.
 *
 * Значение приходит из базы, поэтому оно может быть любым: неизвестный формат
 * берётся по умолчанию, а не вызывает ошибку.
 */
export function printParamsFrom(value: unknown): StudioPrintParams {
  if (!value || typeof value !== "object" || Array.isArray(value)) return DEFAULT_PRINT_PARAMS;
  const raw = value as Record<string, unknown>;
  const title =
    typeof raw.title === "string" && raw.title.trim().length > 0
      ? raw.title.trim().slice(0, 120)
      : undefined;
  const attribution =
    typeof raw.attribution === "string" && raw.attribution.trim().length > 0
      ? raw.attribution.trim().slice(0, 240)
      : undefined;
  return {
    format: parsePatternFormat(raw.format),
    mirror: raw.mirror === true,
    ...(title ? { title } : {}),
    ...(attribution ? { attribution } : {}),
  };
}

/** Готовит параметры к записи в базу: только то, что нужно для пересборки. */
export function printParamsTo(params: StudioPrintParams): Record<string, unknown> {
  return {
    format: params.format,
    mirror: params.mirror,
    ...(params.title ? { title: params.title } : {}),
    ...(params.attribution ? { attribution: params.attribution } : {}),
  };
}
