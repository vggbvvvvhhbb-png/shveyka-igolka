/**
 * Пробник парности швов формы поставщика.
 *
 * Печатает по каждому шаблону: длины сторон каждого шва, их разницу и
 * ожидаемое значение по объявленной прибавке или растяжению. Нужно, чтобы
 * таблица соответствия опиралась на измерение, а не на догадку: человек
 * должен видеть числа, а не «проверено».
 *
 * Запуск:
 *   pnpm --filter @shveyka/pattern exec tsx scripts/seam-probe.ts --check
 */

import type { DesignSpec } from "@shveyka/core/pattern/contracts";
import { checkSeamGraph, seamSideLength } from "@shveyka/core/supplier/seam-graph";
import { buildSupplierPattern } from "../src/supplier/build";
import { REFERENCE_BODY } from "../src/supplier/fixtures/reference-body";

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
    supplier: { supplierId: "freesewing", templateId },
  };
}

/** Один шов: что с чем сшивается и насколько расходятся стороны. */
async function probe(templateId: string): Promise<void> {
  const pattern = await buildSupplierPattern({
    spec: specFor(templateId),
    measurements: REFERENCE_BODY,
  });
  const byId = new Map(pattern.pieces.map((piece) => [piece.id, piece]));

  console.log(`\n################ ${templateId} ################`);
  console.log(`  деталей: ${pattern.pieces.length}, швов в графе: ${pattern.seams.length}`);
  for (const seam of pattern.seams) {
    const lengthA = seamSideLength(byId, seam.edgesA);
    const lengthB = seamSideLength(byId, seam.edgesB);
    const mode = seam.mode ?? "arc-length";
    const factor =
      mode === "arc-length"
        ? 1
        : mode === "eased"
          ? 1 - (seam.declaredEaseFraction ?? 0)
          : 1 + (seam.declaredEaseFraction ?? 0);
    const expected = lengthB * factor;
    const diff = Math.abs(lengthA - expected);
    console.log(`  ${seam.id ?? "—"}  [${mode}]`);
    console.log(
      `    A: ${seam.edgesA.map((edge) => `${edge.piece}/${edge.edge}${edge.copies && edge.copies > 1 ? `×${edge.copies}` : ""}`).join(" + ")} = ${lengthA.toFixed(3)} мм`
    );
    console.log(
      `    B: ${seam.edgesB.map((edge) => `${edge.piece}/${edge.edge}${edge.copies && edge.copies > 1 ? `×${edge.copies}` : ""}`).join(" + ")} = ${lengthB.toFixed(3)} мм`
    );
    console.log(
      `    ожидалось ${expected.toFixed(3)} мм, расхождение ${diff.toFixed(3)} мм ` +
        `(прибавка ${seam.declaredEaseMm} мм${seam.declaredEaseFraction !== undefined && seam.declaredEaseFraction !== null ? `, растяжение ${(seam.declaredEaseFraction * 100).toFixed(0)} %` : ""})`
    );
  }

  const findings = checkSeamGraph(pattern.pieces, pattern.seams);
  console.log(`  замечаний графа: ${findings.length}`);
  for (const finding of findings) {
    console.log(`    — [${finding.kind}] ${finding.code}: ${finding.human}`);
  }

  console.log(`  замечаний контролёра: ${pattern.qc.issues.length}`);
  for (const issue of pattern.qc.issues) {
    console.log(`    — [${issue.level}] ${issue.code}: ${issue.human}`);
  }

  console.log(`  предупреждений сборки: ${pattern.warnings.length}`);
  for (const warning of pattern.warnings) {
    console.log(`    — ${warning}`);
  }

  console.log("  надсечки по деталям:");
  for (const piece of pattern.pieces) {
    if (piece.notches.length === 0) continue;
    console.log(
      `    ${piece.id}: ` +
        piece.notches
          .map(
            (notch) =>
              `${notch.pair} → ребро «${notch.edge}» t=${notch.t.toFixed(3)}` +
              `${notch.arcFrom ? ` от ${notch.arcFrom}` : ""}`
          )
          .join("; ")
    );
  }
}

const templates = process.argv.slice(2).filter((arg) => !arg.startsWith("-"));
for (const templateId of templates.length > 0 ? templates : ["jaeger", "sven", "brian"]) {
  await probe(templateId);
}
