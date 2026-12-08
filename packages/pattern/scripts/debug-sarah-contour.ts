import { loadFreesewingTemplates } from "../src/supplier/freesewing";
import {
  opsToSegments,
  segmentStart,
  segmentEnd,
  distance,
  dropSpurs,
} from "../src/supplier/freesewing";
import { joinPaths, collectContourPaths } from "../src/supplier/freesewing";

async function debug() {
  const templates = await loadFreesewingTemplates();
  for (const t of templates) {
    if (t.id === "sarah") {
      const pattern = new t.design({
        measurements: {
          bust: 900,
          waist: 700,
          hips: 950,
          highBust: 850,
          backLength: 400,
          frontLength: 420,
          sleeveLength: 600,
          neck: 380,
          seat: 950,
          waistToFloor: 1000,
          waistToHip: 200,
          biceps: 300,
          wrist: 160,
          armhole: 400,
          shoulderToElbow: 330,
          shoulderToWrist: 600,
          shoulder: 120,
          chest: 900,
          highHip: 900,
          hip: 950,
        },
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
          const contourPaths = collectContourPaths(partData.paths ?? {});
          console.log(`Found ${contourPaths.length} contour paths`);
          for (const cp of contourPaths) {
            const segs = dropSpurs(opsToSegments(cp));
            const start = segmentStart(segs[0]);
            const end = segmentEnd(segs[segs.length - 1]);
            console.log(
              `  ${segs.length} segments, start=(${start.x.toFixed(1)},${start.y.toFixed(1)}), end=(${end.x.toFixed(1)},${end.y.toFixed(1)})`
            );
          }
          const joined = joinPaths(contourPaths);
          const joinedSegs = dropSpurs(opsToSegments(joined));
          console.log(`Joined: ${joinedSegs.length} segments`);
          const jStart = segmentStart(joinedSegs[0]);
          const jEnd = segmentEnd(joinedSegs[joinedSegs.length - 1]);
          console.log(
            `  start=(${jStart.x.toFixed(1)},${jStart.y.toFixed(1)}), end=(${jEnd.x.toFixed(1)},${jEnd.y.toFixed(1)}), distance=${distance(jStart, jEnd).toFixed(1)}`
          );
        }
      }
    }
  }
}

debug().catch(console.error);
