import { loadFreesewingTemplates } from "../src/supplier/freesewing";
import { REFERENCE_BODY } from "../src/supplier/fixtures/reference-body";

async function debug() {
  const templates = await loadFreesewingTemplates();
  for (const t of templates) {
    if (t.id === "sarah") {
      const pattern = new t.design({
        measurements: REFERENCE_BODY,
        options: {},
        units: "mm",
        sa: 0,
        layout: false,
        complete: true,
        expand: true,
      });
      const drafted = pattern.draft();
      console.log("=== sarah ===");
      for (const [partName, partData] of Object.entries(drafted.parts?.[0] ?? {})) {
        if (!partData.hidden) {
          console.log(`\n--- ${partName} ---`);
          const paths = partData.paths ?? {};
          for (const [name, path] of Object.entries(paths)) {
            console.log(`  ${name}: ops=${path.ops?.length ?? 0}, hidden=${path.hidden}`);
            if (path.ops && path.ops.length > 0) {
              console.log(`    first op: ${JSON.stringify(path.ops[0])}`);
              console.log(`    last op: ${JSON.stringify(path.ops[path.ops.length - 1])}`);
            }
          }
        }
      }
    }
  }
}

debug().catch(console.error);
