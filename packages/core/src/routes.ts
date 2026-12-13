import { z } from "zod";

/**
 * Карта маршрутов сайта.
 *
 * Ссылки разбросаны по страницам, боту и письмам — и переименование одного
 * сегмента ломает три места. Поэтому адреса собраны здесь, в ядре: и веб, и бот
 * берут адрес из одной карты, а контракт-тест в `apps/web` проверяет, что
 * каждая страница существует и каждая существующая страница в карте описана.
 *
 * Параметры проверяются схемой: `href("fabric", { slug })` падает сразу, если
 * slug пустой, а не в рантайме у человека на странице.
 */

/** Схема параметров страницы. */
export const ROUTES = {
  home: { path: "/", params: z.undefined() },
  start: { path: "/start", params: z.undefined() },
  fabrics: { path: "/fabrics", params: z.undefined() },
  fabric: { path: "/fabrics/[slug]", params: z.object({ slug: z.string().min(1) }) },
  seams: { path: "/seams", params: z.undefined() },
  seam: { path: "/seams/[slug]", params: z.object({ slug: z.string().min(1) }) },
  projects: { path: "/projects", params: z.undefined() },
  project: { path: "/projects/[slug]", params: z.object({ slug: z.string().min(1) }) },
  projectMatch: { path: "/projects/[slug]/match", params: z.object({ slug: z.string().min(1) }) },
  assistant: { path: "/assistant", params: z.undefined() },
  assistantHistory: { path: "/assistant/history", params: z.undefined() },
  measurements: { path: "/measurements", params: z.undefined() },
  studio: { path: "/studio", params: z.undefined() },
  studioLayout: { path: "/studio/layout", params: z.undefined() },
  studioIdeas: { path: "/studio/ideas", params: z.undefined() },
  studioMockup: { path: "/studio/mockup", params: z.undefined() },
  calculator: { path: "/calculator", params: z.undefined() },
  profit: { path: "/profit", params: z.undefined() },
  analog: { path: "/analog", params: z.undefined() },
  hardware: { path: "/hardware", params: z.undefined() },
  care: { path: "/care", params: z.undefined() },
  journal: { path: "/journal", params: z.undefined() },
  rules: { path: "/rules", params: z.undefined() },
  truth: { path: "/truth", params: z.undefined() },
  owner: { path: "/owner", params: z.undefined() },
  contacts: { path: "/contacts", params: z.undefined() },
  offline: { path: "/offline", params: z.undefined() },
} as const;

/** Ключ маршрута. */
export type RouteKey = keyof typeof ROUTES;

/** Параметры маршрута. */
export type RouteParams<K extends RouteKey> = z.infer<(typeof ROUTES)[K]["params"]>;

/**
 * Адрес страницы по ключу карты.
 *
 * `href("fabric", { slug: "хлопок" })` → `/fabrics/%D1%85%D0%BB%D0%BE%D0%BF%D0%BE%D0%BA`.
 * Ошибка в параметрах бросается на месте вызова, а не показывается как
 * «страница не найдена».
 */
export function href<K extends RouteKey>(
  key: K,
  ...args: RouteParams<K> extends undefined ? [] : [RouteParams<K>]
): string {
  const definition = ROUTES[key];
  const parsed = definition.params.parse(args[0]) as Record<string, unknown>;
  return definition.path.replace(/\[(\w+)]/g, (_match, name: string) =>
    encodeURIComponent(String(parsed[name]))
  );
}

/** Все адреса карты — для проверок и для карты сайта. */
export function allRoutePaths(): string[] {
  return Object.values(ROUTES).map((definition) => definition.path);
}
