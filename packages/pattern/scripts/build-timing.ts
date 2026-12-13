/**
 * Сколько времени занимает полная сборка формы поставщика.
 *
 * Нужен, чтобы видеть, что именно тормозит: сама компиляция формы, припуск
 * или вывод графа швов. Метки времени идут по шагам сборки, поэтому по
 * результату видно, куда смотреть.
 *
 * Примеры:
 *   pnpm exec tsx scripts/build-timing.ts "cornelius,brian"
 *   pnpm exec tsx scripts/build-timing.ts "jaeger" --no-graph
 *
 * Флаг `--no-graph` выключает вывод графа швов (тот же выключатель, что у
 * приёмки): разница во времени и есть цена вывода графа.
 */

import { buildSupplierPattern } from "../src/supplier/build";
import { REFERENCE_BODY } from "../src/supplier/fixtures/reference-body";
import { DEFAULT_SEAM_ALLOWANCE_MM } from "../src/norms";
import type { DesignSpec } from "@shveyka/core/pattern/contracts";

/** Спецификация формы поставщика по шаблону FreeSewing. */
const spec = (templateId: string): DesignSpec => ({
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
});

const args = process.argv.slice(2);
const noGraph = args.includes("--no-graph");
if (noGraph) {
  process.env.SHVEYKA_DERIVED_SEAM_GRAPH = "0";
}
const templates = (args.find((arg) => !arg.startsWith("--")) ?? "cornelius").split(",");

for (const template of templates) {
  const started = Date.now();
  const pattern = await buildSupplierPattern({
    spec: spec(template),
    measurements: REFERENCE_BODY as unknown as Record<string, number>,
    id: template,
  });
  const segments = pattern.pieces.map((piece) => piece.outline.length);
  console.log(
    `${template}: ${((Date.now() - started) / 1000).toFixed(1)} с, ` +
      `деталей ${pattern.pieces.length}, швов ${pattern.seams.length}, ` +
      `сегментов ${segments.join(",")}`
  );
}
