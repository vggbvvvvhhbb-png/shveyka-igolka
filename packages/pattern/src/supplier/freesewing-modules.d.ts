/**
 * Декларации типов пакетов FreeSewing.
 *
 * У пакетов FreeSewing нет файлов `.d.ts`: они публикуются как ESM-модули на
 * JavaScript. Ставить `any` нельзя (правило репозитория), поэтому описываем
 * ровно ту часть API, которой пользуется адаптер.
 *
 * Фактическая форма API проверена прогоном на версии 4.10.2 (05.12.2026):
 * экспорт `Brian` — это конструктор шаблона (`new Design({...})` из
 * `@freesewing/core`), у которого есть `patternConfig` с обязательными
 * мерками и диапазонами опций.
 */

declare module "@freesewing/brian" {
  export const Brian: unknown;
}

declare module "@freesewing/jaeger" {
  export const Jaeger: unknown;
}

declare module "@freesewing/bent" {
  export const Bent: unknown;
}

declare module "@freesewing/titan" {
  export const Titan: unknown;
}

declare module "@freesewing/cornelius" {
  export const Cornelius: unknown;
}

declare module "@freesewing/shelly" {
  export const Shelly: unknown;
}

declare module "@freesewing/toni" {
  export const Toni: unknown;
}

declare module "@freesewing/sven" {
  export const Sven: unknown;
}

declare module "@freesewing/teagan" {
  export const Teagan: unknown;
}

declare module "@freesewing/wahid" {
  export const Wahid: unknown;
}

declare module "@freesewing/sarah" {
  export const Sarah: unknown;
}

declare module "@freesewing/penelope" {
  export const Penelope: unknown;
}

declare module "@freesewing/opal" {
  export const Opal: unknown;
}
