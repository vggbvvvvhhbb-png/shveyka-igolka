import { loadFreesewingTemplates } from "../src/supplier/freesewing";
import { collectContourPaths } from "../src/supplier/freesewing";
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

          // Проверяем фильтр collectContourPaths вручную
          const candidateNames = Object.keys(paths).filter((name) => {
            if (name.startsWith("__macro_")) return false;
            if (name.startsWith("mirrored")) return false;
            if (name === "hint" || name === "helpers") return false;
            if (name === "seam" || name === "outline") return false;
            const path = paths[name];
            if (!path?.ops || path.ops.length === 0) return false;
            return true;
          });
          console.log(`Candidate names: ${candidateNames.join(", ")}`);

          const contourPaths = collectContourPaths(paths);
          console.log(`collectContourPaths returned: ${contourPaths.length} paths`);
        }
      }
    }
  }
}

debug().catch(console.error);
