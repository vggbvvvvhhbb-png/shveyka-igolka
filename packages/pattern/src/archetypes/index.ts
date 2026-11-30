import type { DesignSpec, PatternPiece, QcReport } from "@shveyka/core/pattern/contracts";
import type { DraftingProgram } from "@shveyka/core/pattern/program";
import { runQc } from "../qc";
import { ARCHETYPE_BUILDERS, type BuildContext } from "./builders";

/**
 * Исполнение программы построения.
 *
 * Это точка, где правила превращаются в чертёж: программа уже посчитана
 * компилятором, здесь остаётся построить детали и прогнать контроль.
 *
 * Исполнение не может «исправить» программу: если архетип неизвестен или
 * параметр отсутствует, это ошибка программы, а не повод догадаться.
 */

/** Строит детали программы. */
export function executeProgram(program: DraftingProgram, context: BuildContext): PatternPiece[] {
  const pieces: PatternPiece[] = [];
  let number = 1;

  for (const part of program.parts) {
    const builder = ARCHETYPE_BUILDERS[part.archetype];
    if (!builder) {
      throw new Error(`Архетип «${part.archetype}» не умеет строить деталь.`);
    }
    for (const piece of builder(part, context)) {
      pieces.push({
        ...piece,
        pieceNumber: number,
        seamAllowance: { ...piece.seamAllowance, mm: part.seamAllowanceMm },
      });
      number += 1;
    }
  }

  return pieces;
}

/**
 * Талия изделия по программе.
 *
 * Берётся из того параметра, который связан с меркой «талия»: именно это
 * число должна дать выкройка. Если такого параметра нет, берётся сама мерка.
 */
export function expectedWaistMm(
  program: DraftingProgram,
  measurements: Record<string, number>
): number | undefined {
  for (const part of program.parts) {
    for (const [name, binding] of Object.entries(part.bindings)) {
      if (binding.kind !== "measurement" || binding.of !== "waist") continue;
      const value = part.params[name];
      if (typeof value === "number") return value;
    }
  }
  return measurements.waist;
}

/**
 * Строит выкройку по программе и проверяет её.
 *
 * Контроль — часть исполнения: выкройка с ошибкой не должна уйти к
 * человеку.
 */
export function runProgram(
  program: DraftingProgram,
  input: { spec: DesignSpec; measurements: Record<string, number> }
): { pieces: PatternPiece[]; qc: QcReport } {
  const context: BuildContext = { spec: input.spec, measurements: input.measurements };
  const pieces = executeProgram(program, context);
  const qc = runQc(
    pieces,
    input.spec,
    expectedWaistMm(program, input.measurements),
    input.measurements.hip,
    { measurements: input.measurements }
  );
  return { pieces, qc };
}

export { ARCHETYPE_BUILDERS } from "./builders";
export type { ArchetypeBuilder, BuildContext } from "./builders";
