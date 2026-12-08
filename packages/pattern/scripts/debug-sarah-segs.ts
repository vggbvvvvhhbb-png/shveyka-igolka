import { loadFreesewingTemplates } from "../src/supplier/freesewing";
import { collectContourPaths } from "../src/supplier/freesewing";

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
          console.log(`Found ${contourPaths.length} contour paths:`);
          for (let i = 0; i < contourPaths.length; i++) {
            const cp = contourPaths[i];
            const ops = cp.ops ?? [];
            console.log(`  Path ${i}: ${ops.length} ops`);
            if (ops.length > 0) {
              console.log(
                `    first op: ${ops[0].type}${ops[0].to ? ` (${ops[0].to?.x.toFixed(1)},${ops[0].to?.y.toFixed(1)})` : ""}`
              );
              console.log(
                `    last op: ${ops[ops.length - 1].type}${ops[ops.length - 1].to ? ` (${ops[ops.length - 1].to?.x.toFixed(1)},${ops[ops.length - 1].to?.y.toFixed(1)})` : ""}`
              );
            }
          }
        }
      }
    }
  }
}

debug().catch(console.error);
