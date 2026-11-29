import { z } from "zod";

/**
 * Формат печати выкройки.
 *
 * Словарь закрытый: страница студии, бот и API-маршруты предлагают ровно эти
 * форматы. Всё остальное отбрасывается — иначе в продукт попадёт режим,
 * которого никто не проверял.
 *
 * - `a4-puzzle` — A4 пазловыми листами: листы стыкуются впритык по
 *   пазловому шву, наложения нет, на листах с чертежом миллиметровка 5 мм,
 *   на каждом листе трёхзначный код. Базовый путь для домашнего принтера;
 * - `a4-tiles` — A4 с нахлёстом 10 мм и крестиками совмещения. Оставлен для
 *   случая, когда принтер не печатает по краям и листы приходится
 *   подкладывать друг под друга;
 * - `a0` — вся выкройка на одном листе A0 (копицентр);
 * - `projector` — режим проектора: тёмный фон, светлые толстые линии, без
 *   припусков. Калибровку проектора пользователь делает сам.
 */
export const PatternFormatSchema = z.enum(["a4-puzzle", "a4-tiles", "a0", "projector"]);

export type PatternFormat = z.infer<typeof PatternFormatSchema>;

/** Формат по умолчанию: бумага A4 пазловыми листами. */
export const DEFAULT_PATTERN_FORMAT: PatternFormat = "a4-puzzle";

/** Все форматы — для кнопок в интерфейсе и для проверок. */
export const PATTERN_FORMATS: readonly PatternFormat[] = PatternFormatSchema.options;

/**
 * Подписи форматов для интерфейса.
 *
 * Подпись объясняет, что получит человек, а не как называется режим внутри:
 * «A4 — листы встык» понятнее, чем «a4-puzzle».
 */
export const PATTERN_FORMAT_LABELS: Record<PatternFormat, string> = {
  "a4-puzzle": "A4 — листы встык, без наложений",
  "a4-tiles": "A4 — листы с нахлёстом",
  a0: "A0 — один большой лист",
  projector: "Проектор — тёмный фон, без припусков",
};

/**
 * Разбор формата из тела запроса.
 *
 * Значение приходит из сети, поэтому это `unknown`. Неизвестное или отсутствующее
 * значение даёт формат по умолчанию: бумажный A4 — тот, который печатают чаще
 * всего, и он работает всегда.
 */
export function parsePatternFormat(value: unknown): PatternFormat {
  const parsed = PatternFormatSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_PATTERN_FORMAT;
}

/** Проверка без разбора: подходит ли значение как формат печати. */
export function isPatternFormat(value: unknown): value is PatternFormat {
  return PatternFormatSchema.safeParse(value).success;
}
