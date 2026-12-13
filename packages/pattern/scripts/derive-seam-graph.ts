/**
 * Временная разведка: имена рёбер в собранных деталях.
 *
 * Нужно, чтобы понять, что меняется при переходе на разбивку по точкам
 * конструкции: какие имена рёбер у деталей сейчас и что на них держится.
 */

import { buildSupplierPattern } from "../src/supplier/build";
import { REFERENCE_BODY } from "../src/supplier/fixtures/reference-body";
import { DEFAULT_SEAM_ALLOWANCE_MM } from "../src/norms";
import type { DesignSpec } from "@shveyka/core/pattern/contracts";
import { collectNamedEdges } from "../src/supplier/freesewing";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { repoRoot } from "@shveyka/core/registry/registry";

const which = process.argv[2] ?? "jaeger";
const lines: string[] = [];
const say = (text: string): void => {
  lines.push(text);
};

const spec: DesignSpec = {
  garment: "custom",
  customLabel: which,
  silhouette: "straight",
  waistFinish: "none",
  dartPlacement: "none",
  sleeve: "set-in-1",
  collar: "none",
  closure: "none",
  lengthMm: 600,
  easeProfile: "classic",
  seamAllowanceMm: DEFAULT_SEAM_ALLOWANCE_MM,
  supplier: { supplierId: "freesewing", templateId: which },
};

const pattern = await buildSupplierPattern({
  spec,
  measurements: REFERENCE_BODY as unknown as Record<string, number>,
  id: which,
});

for (const piece of pattern.pieces) {
  const edges = collectNamedEdges(piece.outline);
  say(`\n=== ${piece.id}  (${piece.name})`);
  for (const edge of edges) {
    say(`   ${edge.name.padEnd(24)} ${edge.total.toFixed(1).padStart(8)} мм`);
  }
  if (edges.length === 0) say("   (рёбер с именами нет)");
  say(`   надсечек: ${piece.notches.length}`);
  for (const notch of piece.notches) {
    say(`      ${notch.edge} t=${notch.t.toFixed(3)} пара=${notch.pair}`);
  }
}

say("\n--- швы ---");
for (const seam of pattern.seams) {
  say(
    `  ${seam.id}: ${seam.edgesA.map((e) => `${e.piece}/${e.edge}`).join(" + ")} ↔ ` +
      `${seam.edgesB.map((e) => `${e.piece}/${e.edge}`).join(" + ")}`
  );
}
say("\n--- предупреждения ---");
for (const warning of pattern.warnings) say(`  ${warning}`);

writeFileSync(join(repoRoot(), `tmp-probe-${which}.txt`), `${lines.join("\n")}\n`, "utf8");
console.log(`записано: tmp-probe-${which}.txt`);
