import { loadFreesewingTemplates } from "../src/supplier/freesewing";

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
        if (
          !partName.includes("mirrored") &&
          !partName.includes("helper") &&
          !partName.includes("macro")
        ) {
          console.log(`\n--- ${partName} ---`);
          console.log("Points:", Object.keys(partData.points ?? {}));
          for (const [pathName, path] of Object.entries(partData.paths ?? {})) {
            if (
              pathName.startsWith("__macro_") ||
              pathName.startsWith("mirrored") ||
              pathName === "helpers"
            )
              continue;
            console.log(`\n  Path: ${pathName}`);
            console.log("  Ops:", JSON.stringify(path.ops, null, 2));
          }
        }
      }
    }
  }
}

debug().catch(console.error);
