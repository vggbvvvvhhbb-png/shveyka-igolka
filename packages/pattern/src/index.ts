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
export * from "./geometry/split";
export * from "./geometry/dart";
export * from "./geometry/transform";
export * from "./interaction/pick";
export * from "./recipes";
export * from "./archetypes";
export * from "./grading/grading";
export * from "./qc";
export * from "./build";
export * from "./export/layout";
export * from "./export/svg";
export * from "./export/dimensions";
export * from "./export/dxf";
export * from "./layout/nesting";
export * from "./print/tiles";
export * from "./print/seamless";
