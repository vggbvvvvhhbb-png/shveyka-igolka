import { normalizeBaseUrl } from "@shveyka/core";

/**
 * Публичный адрес сайта.
 *
 * Задаётся `NEXT_PUBLIC_SITE_URL`; без него — localhost для разработки.
 * Адрес нужен для sitemap, robots.txt и абсолютных ссылок в разметке.
 *
 * Боевой адрес сейчас бесплатный: `https://shveyka.34.88.114.146.sslip.io`
 * (sslip.io отдаёт DNS-имя по IP, без регистрации и без аккаунта).
 * Прежний домен shveyka-igolka.ru заблокирован — DNS его не резолвится,
 * поэтому в окружении нужно указывать sslip.io-адрес.
 */
export const SITE_URL = normalizeBaseUrl(process.env.NEXT_PUBLIC_SITE_URL);

/**
 * Адрес Telegram-бота Швейки.
 *
 * Задаётся `NEXT_PUBLIC_TELEGRAM_BOT_URL`; по умолчанию — бот в проде
 * (@shveyka_igolka_bot). Адрес нужен кнопкам «Открыть бота» в подвале
 * и на странице помощника.
 */
export const TELEGRAM_BOT_URL =
  process.env.NEXT_PUBLIC_TELEGRAM_BOT_URL ?? "https://t.me/shveyka_igolka_bot";

/**
 * Адрес канала мастерской в Telegram.
 *
 * Задаётся `NEXT_PUBLIC_TELEGRAM_CHANNEL_URL`; по умолчанию — канал
 * @shveyka_igolka. Канал ведёт мастерскую: заметки о шитье, анонсы и разборы.
 * Адрес нужен кнопке «Открыть канал» в подвале и на главной.
 */
export const TELEGRAM_CHANNEL_URL =
  process.env.NEXT_PUBLIC_TELEGRAM_CHANNEL_URL ?? "https://t.me/shveyka_igolka";

/**
 * Название канала — подпись кнопки и заголовка блока на сайте.
 *
 * Задаётся `NEXT_PUBLIC_TELEGRAM_CHANNEL_TITLE`.
 */
export const TELEGRAM_CHANNEL_TITLE =
  process.env.NEXT_PUBLIC_TELEGRAM_CHANNEL_TITLE ?? "Швейка · мастерская";

/**
 * Телеграм владельца сайта — для прямой связи.
 *
 * Задаётся `NEXT_PUBLIC_OWNER_TELEGRAM` (логин без @); по умолчанию —
 * @Anon1074. Это личный аккаунт, а не бот Швейки: по нему можно
 * написать владельцу, если письмо идёт долго или ответ не пришёл.
 */
export const OWNER_TELEGRAM =
  process.env.NEXT_PUBLIC_OWNER_TELEGRAM?.trim().replace(/^@/, "") || "Anon1074";

/** Адрес профиля владельца в Telegram. */
export const OWNER_TELEGRAM_URL = `https://t.me/${OWNER_TELEGRAM}`;

/**
 * Страницы без динамических сегментов, которые попадают в sitemap.
 *
 * Личные страницы (мерки, журнал) сюда не входят: их нет в индексе.
 */
export const STATIC_PAGES = [
  "/fabrics",
  "/seams",
  "/projects",
  "/assistant",
  "/start",
  "/calculator",
  "/profit",
  "/analog",
  "/hardware",
  "/care",
  "/rules",
  "/contacts",
  "/truth",
] as const;
