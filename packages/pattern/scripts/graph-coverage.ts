/**
 * Покрытие графом швов: доля деталей изделия, которые к чему-то пришиты.
 *
 * Граф швов — это единственный способ узнать, из чего изделие собирается.
 * Если деталь в графе не упомянута, её не с чем соединить, и человек получит
 * чертёж, по которому изделие не собирается. Поэтому покрытие меряется, а не
 * выдумывается: деталь считается связанной, если она есть хотя бы в одной
 * паре швов.
 *
 * Правило честности: покрытие 0 — это «проверить нечем», а не «проверено».
 * Статус `passed` при нулевом покрытии в реестр не пишется никогда.
 *
 * Запуск:
 *   pnpm --filter @shveyka/pattern exec tsx scripts/graph-coverage.ts
 */

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { repoRoot } from "@shveyka/core/registry/registry";
import { buildSupplierPattern } from "../src/supplier/build";
import { FREESEWING_TEMPLATES } from "../src/supplier/freesewing";
import { REFERENCE_BODY } from "../src/supplier/fixtures/reference-body";
import { DEFAULT_SEAM_ALLOWANCE_MM } from "../src/norms";
import type { DesignSpec } from "@shveyka/core/pattern/contracts";

/**
 * Пробник меряет покрытие **с выводом графа швов** — иначе он мерял бы
 * объявленные швы и повторял бы реестр от 08.12.
 *
 * Вывод включается явно: пока булева стадия объединения полос припуска не
 * переписана, его можно выключить флагом (решение 81), и реестр покрытия
 * должен отражать то, что вывод даёт.
 */
process.env.SHVEYKA_DERIVED_SEAM_GRAPH = "1";

/** Спецификация формы поставщика по шаблону. */
function specFor(templateId: string): DesignSpec {
  return {
    garment: "custom",
    customLabel: templateId,
    silhouette: "straight",
    waistFinish: "none",
    dartPlacement: "none",
    sleeve: "set-in-1",
    collar: "none",
    closure: "none",
    lengthMm: 600,
    easeProfile: "classic",
    seamAllowanceMm: DEFAULT_SEAM_ALLOWANCE_MM,
    supplier: { supplierId: "freesewing", templateId },
  };
}

/** Запись покрытия по одному изделию. */
type CoverageRecord = {
  coverage: number;
  status: "passed" | "partial" | "unverified";
  note: string;
  pieces: number;
  attached: number;
};

/** Покрытие одного изделия: сколько деталей связано графом швов. */
async function measure(templateId: string): Promise<CoverageRecord> {
  const pattern = await buildSupplierPattern({
    spec: specFor(templateId),
    measurements: REFERENCE_BODY as unknown as Record<string, number>,
    id: templateId,
  });
  const attached = new Set<string>();
  for (const seam of pattern.seams) {
    for (const edge of [...seam.edgesA, ...seam.edgesB]) attached.add(edge.piece);
  }
  const total = pattern.pieces.length;
  const count = pattern.pieces.filter((piece) => attached.has(piece.id)).length;
  const coverage = total === 0 ? 0 : count / total;
  const status: CoverageRecord["status"] =
    coverage === 0 ? "unverified" : coverage === 1 ? "passed" : "partial";
  const note =
    coverage === 0
      ? "граф швов пуст: сборку изделия проверить нечем"
      : `${count} из ${total} деталей связаны графом швов`;
  return { coverage, status, note, pieces: total, attached: count };
}

const garments: Record<string, CoverageRecord> = {};
for (const template of FREESEWING_TEMPLATES) {
  garments[`freesewing:${template.id}`] = await measure(template.id);
}

const registry = {
  version: "1.0.0",
  updatedAt: new Date().toISOString().slice(0, 10),
  generator: "packages/pattern/scripts/graph-coverage.ts",
  generatorStatus: "measured",
  note:
    "Покрытие графом швов: доля деталей изделия, пришитых к чему-то. " +
    "coverage = 0 означает «проверить нечем», а не «проверено»: статус passed при нуле не пишется.",
  garments,
};

const path = join(repoRoot(), "registry", "graph-coverage.json");
writeFileSync(path, `${JSON.stringify(registry, null, 2)}\n`, "utf8");
console.log(`записано: ${path}`);
for (const [id, record] of Object.entries(garments)) {
  console.log(`  ${id}: coverage=${record.coverage.toFixed(2)} [${record.status}] ${record.note}`);
}
