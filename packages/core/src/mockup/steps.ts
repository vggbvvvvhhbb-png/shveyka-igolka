import type { ProjectStep } from "../schemas/knowledge";
import type { AssemblyStep } from "./contracts";

/**
 * Порядок сборки из графа швов — в формате шагов инструкции.
 *
 * Шаги инструкции и шаги сборки — одно и то же, но в разных словарях:
 * инструкция печатается в PDF и показывается на экране, сборка живёт в
 * протоколе макета. Переводить одно в другое вручную нельзя — разойдутся
 * формулировки, и человек получит два разных порядка сборки.
 *
 * Перевод ничего не добавляет и ничего не убирает: порядок, заголовок и
 * описание берутся из графа, а честная пометка шага (`note`) уезжает в
 * `tip` — так она печатается в инструкции и не теряется.
 */
export function assemblyStepsToProjectSteps(steps: AssemblyStep[]): ProjectStep[] {
  return steps.map((step) => ({
    order: step.order,
    title: step.title,
    description: step.description,
    ...(step.note ? { tip: step.note } : {}),
  }));
}
