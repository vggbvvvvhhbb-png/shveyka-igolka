/**
 * Разведка гейта 1 «парные швы»: чем замер отличается от выдачи.
 *
 * Запуск:
 *   pnpm --filter @shveyka/pattern exec tsx scripts/gate1-probe.ts
 *
 * Задача пробы. Гейт 1 в прогоне DR/FPR и гейт 1 в выдаче выкройки могут быть
 * разными проверками: замер зовёт контролёра без графа швов, а выдача — с
 * графом (см. `build.ts`). Если это так, то числа реестра описывают ветку,
 * которой никто не пользуется. Проба снимает оба замера на одних и тех же
 * якорях и показывает:
 *
 * 1. какие пары швов сравнивает выдача и какие — замер;
 * 2. на каких якорях выдача даёт ложную ошибку парности (FPR по продукту);
 * 3. какие пары расходятся больше допуска и чем это объясняется.
 *
 * Ничего не меняет: только читает и печатает.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { repoRoot } from "@shveyka/core/registry/paths";
import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import { generateSeamGraphFromPieces, seamSideLength } from "@shveyka/core/supplier/seam-graph";
import { ANCHORS, prepareAnchors, type Anchor } from "../src/qc/efficacy";
import { runQc } from "../src/qc";

const cacheDir = join(repoRoot(), ".cache", "anchors");

function loadCached(hash: string): PatternPiece[] | null {
  const file = join(cacheDir, `${hash}.json`);
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8")) as PatternPiece[];
  } catch {
    return null;
  }
}

function saveCached(hash: string, pieces: unknown): void {
  try {
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(join(cacheDir, `${hash}.json`), JSON.stringify(pieces), "utf8");
  } catch {
    // Кэш не часть измерения: его недоступность замеру не мешает.
  }
}

const { prepared, skipped } = prepareAnchors(ANCHORS, (_anchor: Anchor, hash: string) =>
  loadCached(hash)
);
for (const item of prepared) saveCached(item.hash, item.pieces);
if (skipped.length > 0) console.log(`Не собрались: ${skipped.join(", ")}`);

/** Расхождение сторон шва, мм. */
function seamDiff(
  byId: Map<string, PatternPiece>,
  seam: (typeof prepared)[number]["pieces"] extends never
    ? never
    : ReturnType<typeof generateSeamGraphFromPieces>[number]
): number {
  return Math.abs(seamSideLength(byId, seam.edgesA) - seamSideLength(byId, seam.edgesB));
}

const falseErrorsIssued: string[] = [];
const falseErrorsMeasured: string[] = [];
const diffs: string[] = [];
const seamCounts = new Map<string, number>();

for (const { pieces, anchor } of prepared) {
  const byId = new Map(pieces.map((piece) => [piece.id, piece]));

  // Ветка выдачи: граф швов, как в `build.ts`.
  const seams = generateSeamGraphFromPieces(pieces);
  const declaredSeams = seams.map((seam) => seam.id).filter((id): id is string => Boolean(id));
  const issued = runQc(pieces, anchor.spec, undefined, anchor.measurements.hip, {
    seams,
    declaredSeams,
  });

  // Ветка замера: контролёр без графа (как в `runEfficacy`).
  const measured = runQc(pieces, anchor.spec, undefined, anchor.measurements.hip);

  const issuedMismatch = issued.issues.filter((issue) => issue.code === "SEAM_MISMATCH");
  const measuredMismatch = measured.issues.filter((issue) => issue.code === "SEAM_MISMATCH");

  if (issuedMismatch.length > 0) {
    falseErrorsIssued.push(
      `${anchor.id}: ${issuedMismatch.map((issue) => issue.human).join(" | ")}`
    );
  }
  if (measuredMismatch.length > 0) {
    falseErrorsMeasured.push(
      `${anchor.id}: ${measuredMismatch.map((issue) => issue.human).join(" | ")}`
    );
  }

  seamCounts.set(anchor.id, seams.length);

  for (const seam of seams) {
    const diff = seamDiff(byId, seam);
    if (diff > 0.5) {
      diffs.push(
        `${anchor.id} ${seam.id}: A=${seamSideLength(byId, seam.edgesA).toFixed(1)} ` +
          `B=${seamSideLength(byId, seam.edgesB).toFixed(1)} Δ=${diff.toFixed(1)} мм ` +
          `[${seam.edgesA.map((edge) => `${edge.piece}/${edge.edge}`).join("+")} ↔ ` +
          `${seam.edgesB.map((edge) => `${edge.piece}/${edge.edge}`).join("+")}] ` +
          `прибавка объявлена: ${seam.declaredEaseMm} мм (${seam.declaredEaseSource ?? "—"})`
      );
    }
  }
}

console.log("=== Сравнение веток ===");
console.log(`Якорей: ${prepared.length}`);
const emptyGraph = [...seamCounts.entries()].filter(([, count]) => count === 0);
console.log(`Якорей с пустым графом швов: ${emptyGraph.length}`);
console.log(
  `Якорей, где швов больше нуля: ${prepared.length - emptyGraph.length} ` +
    `(в среднем ${([...seamCounts.values()].reduce((sum, count) => sum + count, 0) / Math.max(prepared.length, 1)).toFixed(1)})`
);

console.log("\n=== Ложные ошибки в ветке выдачи (граф швов) ===");
console.log(falseErrorsIssued.length ? falseErrorsIssued.join("\n") : "нет");

console.log("\n=== Ложные ошибки в ветке замера (без графа) ===");
console.log(falseErrorsMeasured.length ? falseErrorsMeasured.join("\n") : "нет");

console.log("\n=== Пары, расходящиеся больше 0,5 мм (ветка выдачи) ===");
console.log(diffs.length ? diffs.join("\n") : "нет");
