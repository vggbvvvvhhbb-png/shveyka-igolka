/**
 * Временный дамп: рёбра и надсечки деталей формы поставщика.
 *
 * Нужен, чтобы таблица соответствия опиралась на измерение, а не на догадку.
 * Скрипт ничего не пишет в реестр: он только печатает.
 */

import type { DesignSpec } from "@shveyka/core/pattern/contracts";
import { buildSupplierPattern } from "../src/supplier/build";
import { REFERENCE_BODY } from "../src/supplier/fixtures/reference-body";
import { segmentLength } from "../src/geometry/path";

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
    supplier: { supplierId: "freesewing", templateId },
  };
}

async function dump(templateId: string): Promise<void> {
  const pattern = await buildSupplierPattern({
    spec: specFor(templateId),
    measurements: REFERENCE_BODY,
  });
  console.log(`\n################ ${templateId} ################`);
  for (const piece of pattern.pieces) {
    console.log(
      `\n--- ${piece.id}  (${piece.name})  onFold=${piece.onFold ?? false} cutCount=${piece.cutCount}`
    );
    /** Сумма длин по именам рёбер. */
    const edges = new Map<string, number>();
    for (const segment of piece.outline) {
      if (!segment.name) continue;
      edges.set(segment.name, (edges.get(segment.name) ?? 0) + segmentLength(segment));
    }
    for (const [name, length] of [...edges.entries()].sort((a, b) => b[1] - a[1])) {
      console.log(`    ребро ${name.padEnd(22)} ${length.toFixed(1)} мм`);
    }
    const unnamed = piece.outline.filter((segment) => !segment.name).length;
    if (unnamed > 0) console.log(`    безымянных сегментов: ${unnamed}`);
    for (const notch of piece.notches) {
      console.log(
        `    надсечка ${notch.pair.padEnd(30)} ребро=${notch.edge} t=${notch.t.toFixed(4)}`
      );
    }
  }
  console.log(`\n  швов в графе: ${pattern.seams.length}`);
  for (const seam of pattern.seams) {
    const side = (edges: { piece: string; edge: string }[]) =>
      edges.map((edge) => `${edge.piece}/${edge.edge}`).join(" + ");
    console.log(`    ${seam.id ?? "—"}: ${side(seam.edgesA)} ↔ ${side(seam.edgesB)}`);
  }
  if (pattern.warnings.length > 0) {
    console.log("  предупреждения:");
    for (const warning of pattern.warnings) console.log(`    — ${warning}`);
  }
}

const templates = process.argv.slice(2).filter((arg) => !arg.startsWith("-"));
for (const templateId of templates.length > 0
  ? templates
  : ["jaeger", "cornelius", "sven", "brian"]) {
  await dump(templateId);
}
