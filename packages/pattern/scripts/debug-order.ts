import { loadFreesewingTemplates } from "../src/supplier/freesewing";
import {
  joinPaths,
  opsToSegments,
  dropSpurs,
  segmentStart,
  segmentEnd,
  distance,
  orderContourPaths,
} from "../src/supplier/freesewing";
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

          // Используем orderContourPaths напрямую
          const candidateNames = Object.keys(paths).filter((name) => {
            if (name.startsWith("__macro_")) return false;
            if (name === "hint" || name === "helpers") return false;
            if (name === "seam" || name === "outline") return false;
            if (name.includes("NoDart")) return false;
            const path = paths[name];
            if (!path?.ops || path.ops.length === 0) return false;
            if (path.hidden) return false;
            return true;
          });

          const pathObjs = candidateNames.map((name) => ({ name, path: paths[name]! }));
          console.log(`Candidates: ${candidateNames.join(", ")}`);

          const ordered = orderContourPaths(pathObjs);
          console.log(`Ordered: ${ordered.map((o) => o.name).join(" → ")}`);

          // Проверяем замыкание
          const joined = joinPaths(ordered.map((o) => o.path));
          const segs = dropSpurs(opsToSegments(joined));
          const start = segmentStart(segs[0]);
          const end = segmentEnd(segs[segs.length - 1]);
          console.log(`Gap: ${distance(start, end).toFixed(3)}mm`);
          console.log(`Segments: ${segs.length}`);
        }
      }
    }
  }
}

debug().catch(console.error);
