import { buildSupplierPattern } from "../src/supplier/build";
import { REFERENCE_BODY } from "../src/supplier/fixtures/reference-body";
import { DEFAULT_SEAM_ALLOWANCE_MM } from "../src/norms";

async function test() {
  for (const templateId of ["sarah", "opal"]) {
    console.log(`\n=== Testing ${templateId} ===`);
    try {
      const pattern = await buildSupplierPattern({
        spec: {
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
        },
        measurements: REFERENCE_BODY,
      });
      console.log(`  pieces: ${pattern.pieces.length}`);
      console.log(`  seams: ${pattern.seams.length}`);
      console.log(`  qc.passed: ${pattern.qc.passed}`);
      console.log(`  qc.issues:`);
      for (const issue of pattern.qc.issues) {
        console.log(`    [${issue.level}] ${issue.code}: ${issue.human}`);
      }
      console.log(`  warnings (${pattern.warnings.length}):`);
      for (const w of pattern.warnings.slice(0, 5)) {
        console.log(`    - ${w}`);
      }
      if (pattern.warnings.length > 5) {
        console.log(`    ... and ${pattern.warnings.length - 5} more`);
      }
    } catch (e) {
      console.error(`  ERROR: ${e}`);
    }
  }
}

test().catch(console.error);
