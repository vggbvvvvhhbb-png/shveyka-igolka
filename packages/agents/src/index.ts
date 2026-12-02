/**
 * Бюро агентов: оркестрация работы студии выкроек.
 *
 * Пакет собирает агентов в один конвейер: конструктор считает детали,
 * контролёр проверяет и объясняет. Геометрия — в `@shveyka/pattern`,
 * модели и схемы — в `@shveyka/core`.
 */

export * from "./orchestrator";
export * from "./program-build";
export * from "./red-thread";
export * from "./red-thread-prompt";
export * from "./teacher";
