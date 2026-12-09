import { readRegistry } from "../registry/paths";

/**
 * Нормы геометрии пакета — из реестра бюджетов.
 *
 * У каждого числа должен быть источник (конституция §13.1, инвариант 27):
 * допуск, взятый «на глаз», выглядит как точное число, но источника не имеет.
 *
 * Значения по умолчанию — страховка на случай, если реестр недоступен; при
 * нормальном запуске берутся из него.
 */

/** Реестр допусков: у каждой нормы есть значение и единица измерения. */
type BudgetNorms = { norms: Record<string, { value?: unknown }> };

function normValue(name: string, fallback: number): number {
  const budgets = readRegistry<BudgetNorms>("budgets.json");
  const value = budgets.norms[name]?.value;
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/**
 * Допуск незамкнутости контура, мм (гейт 6).
 *
 * Две точки ближе этого допуска — одна и та же точка.
 */
export function closureToleranceMm(): number {
  return normValue("closure", 0.01);
}

/**
 * Допуск отождествления точки, мм.
 *
 * Отдельной таблицы на отождествление точек в реестре нет, поэтому берётся
 * бюджет тотальной прибавки (`clipperTotalError`) — как и в остальных местах
 * репозитория.
 */
export function pointIdentityToleranceMm(): number {
  return normValue("clipperTotalError", 0.05);
}
