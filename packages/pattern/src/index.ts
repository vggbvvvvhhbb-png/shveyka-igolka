/**
 * Геометрическое ядро студии выкроек.
 *
 * Всё, что считается в миллиметрах: контуры, припуски, рецепты построения и
 * проверки контролёра. Модуль экспорта в PDF лежит отдельно
 * (`@shveyka/pattern/export/pdf`), чтобы его зависимости не попадали в
 * браузерную часть канваса.
 */

export * from "./geometry/path";
export * from "./geometry/offset";
export * from "./recipes";
export * from "./qc";
export * from "./build";
export * from "./export/layout";
export * from "./export/svg";
