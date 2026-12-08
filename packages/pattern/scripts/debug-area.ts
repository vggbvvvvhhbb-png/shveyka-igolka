import { loadFreesewingTemplates } from "../src/supplier/freesewing";
import {
  collectContourPaths,
  joinPaths,
  opsToSegments,
  dropSpurs,
  segmentStart,
  segmentEnd,
  distance,
} from "../src/supplier/freesewing";
import { REFERENCE_BODY } from "../src/supplier/fixtures/reference-body";

function polygonArea(points: { x: number; y: number }[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length;
    area += points[i].x * points[j].y;
    area -= points[j].x * points[i].y;
  }
  return Math.abs(area) / 2;
}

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

          const contourPaths = collectContourPaths(paths);
          const joined = joinPaths(contourPaths);
          const joinedSegs = dropSpurs(opsToSegments(joined));

          const vertices: { x: number; y: number }[] = [segmentStart(joinedSegs[0])];
          for (const seg of joinedSegs) {
            vertices.push(segmentEnd(seg));
          }

          const area = polygonArea(vertices);
          const start = segmentStart(joinedSegs[0]);
          const end = segmentEnd(joinedSegs[joinedSegs.length - 1]);
          const gap = distance(start, end);

          console.log(`Area: ${area.toFixed(1)} mm² (expected ~247500 ±10%)`);
          console.log(`Gap: ${gap.toFixed(3)}mm`);
          console.log(`Segments: ${joinedSegs.length}`);
          console.log(`Vertices: ${vertices.length}`);

          // Проверяем дубликаты вершин
          const uniqueVertices = vertices.filter(
            (v, i, arr) => i === 0 || Math.hypot(v.x - arr[i - 1].x, v.y - arr[i - 1].y) > 1e-6
          );
          console.log(`Unique vertices: ${uniqueVertices.length}`);
        }
      }
    }
  }
}

debug().catch(console.error);
