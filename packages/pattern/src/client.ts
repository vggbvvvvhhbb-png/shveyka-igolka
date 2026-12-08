/**
 * Клиентская точка входа для @shveyka/pattern.
 *
 * Экспортирует только браузеробезопасный код: геометрию, взаимодействие,
 * рецепты (данные), базовые типы, сборку выкройки (async, без node:path).
 * НЕ экспортирует:
 * - qc — тянет @shveyka/core/supplier/seam-graph → node:path
 * - export/pdf — серверные шрифты
 * - supplier — адаптеры форм поставщиков
 * - scripts — только для Node.js
 */
export * from "./geometry/path";
export * from "./geometry/offset";
export * from "./geometry/boolean";
export * from "./geometry/split";
export * from "./geometry/dart";
export * from "./geometry/transform";
export * from "./geometry/drafting";
export * from "./interaction/pick";
export * from "./interaction/handles";
export * from "./recipes";
export * from "./export/layout";
export * from "./export/svg";
export * from "./export/dimensions";
export * from "./export/dxf";
export * from "./layout/nesting";
export * from "./print/tiles";
export * from "./print/seamless";

// buildPatternSetClient — синхронная версия для браузера (без QC, без node:path)
export {
  buildPatternSetClient,
  MissingMeasurementsError,
  DEFAULT_SEAM_ALLOWANCE_MM,
} from "./build-client";
export { cutTotal } from "./utils";

// Тип рецепта живёт в ядре, но каталог рецептов — здесь.
export type { Recipe } from "@shveyka/core/pattern/contracts";
export type { PatternSet, BuildPatternInput } from "./build-client";
