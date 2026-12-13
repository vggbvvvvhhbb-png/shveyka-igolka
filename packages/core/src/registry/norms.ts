/**
 * Нормы припуска на швы — из реестра.
 *
 * Припуск не константа и не таблица исключений (требование владельца,
 * 13.12.2026): общий припуск лежит в `registry/budgets.json →
 * norms.defaultSeamAllowance`, припуск отдельного класса детали — в
 * `norms.pieceAllowance`. Число в коде означало бы «зашитая правка одной
 * формы»: она молчит про остальные выкройки и разъезжается с реестром.
 *
 * Модуль лежит в `core`, а не в `pattern`: спецификацию изделия собирают и в
 * браузере студии, и значение должно доезжать туда вместе с кодом, а не
 * читаться с диска.
 */

import budgetsJson from "../../../../registry/budgets.json";

/** Общий припуск на швы, мм (`budgets.norms.defaultSeamAllowance`). */
export const DEFAULT_SEAM_ALLOWANCE_MM: number =
  budgetsJson.norms.defaultSeamAllowance.value;

/** Припуск по классу детали, мм (`budgets.norms.pieceAllowance`). */
export const PIECE_ALLOWANCE_MM: Record<string, number> =
  budgetsJson.norms.pieceAllowance.value;
