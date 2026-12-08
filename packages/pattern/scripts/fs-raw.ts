/**
 * Временная разведка: точки конструкции на контуре деталей FreeSewing.
 *
 * Нужна, чтобы написать таблицу соответствия по фактам: какая точка где
 * стоит и в каком порядке идёт по контуру.
 */

import type { Point, Segment } from "@shveyka/core/pattern/contracts";
import { REFERENCE_BODY } from "../src/supplier/fixtures/reference-body";
import { segmentTAtPoint } from "../src/geometry/split";
import { segmentLength } from "../src/geometry/path";

type FsPoint = { x: number; y: number };
type FsOp = { type: string; to?: FsPoint; cp1?: FsPoint; cp2?: FsPoint };

function opsToSegments(ops: FsOp[]): Segment[] {
  const segments: Segment[] = [];
  let current: Point | null = null;
  let start: Point | null = null;
  for (const op of ops) {
    if (op.type === "move" && op.to) {
      current = op.to;
      start = op.to;
      continue;
    }
    if (!current) continue;
    if (op.type === "line" && op.to) {
      segments.push({ kind: "line", a: current, b: op.to });
      current = op.to;
      continue;
    }
    if (op.type === "curve" && op.to && op.cp1 && op.cp2) {
      segments.push({ kind: "bezier", a: current, c1: op.cp1, c2: op.cp2, b: op.to });
      current = op.to;
      continue;
    }
    if (op.type === "close" && start) {
      if (Math.hypot(current.x - start.x, current.y - start.y) > 0.05) {
        segments.push({ kind: "line", a: current, b: start });
      }
      current = start;
    }
  }
  return segments;
}

const which = process.argv[2] ?? "jaeger";
const exports: Record<string, string> = {
  jaeger: "Jaeger",
  cornelius: "Cornelius",
  sven: "Sven",
  brian: "Brian",
};
const mod = (await import(`@freesewing/${which}`)) as Record<string, unknown>;
const Design = mod[exports[which]] as unknown as new (sets: Record<string, unknown>) => {
  draft(): {
    parts?: Record<
      string,
      Record<
        string,
        {
          hidden?: boolean;
          points?: Record<string, FsPoint>;
          paths?: Record<string, { ops?: FsOp[] }>;
          snippets?: Record<string, { anchor?: FsPoint }>;
        }
      >
    >;
  };
};

const design = new Design({
  measurements: REFERENCE_BODY,
  options: {},
  units: "mm",
  sa: 0,
  layout: false,
  complete: true,
  expand: true,
});

const drafted = design.draft();
const parts = drafted.parts?.[0] ?? {};

for (const [name, data] of Object.entries(parts)) {
  if (data.hidden) continue;
  const paths = data.paths ?? {};
  const contourPath = paths["seam"] ?? paths["outline"];
  if (!contourPath) continue;
  const segments = opsToSegments(contourPath.ops ?? []);
  const points = Object.entries(data.points ?? {});

  /** Точки, лежащие на контуре. */
  const onContour: { name: string; index: number; t: number }[] = [];
  for (const [pointName, coords] of points) {
    for (let index = 0; index < segments.length; index += 1) {
      const t = segmentTAtPoint(segments[index], coords, 0.5);
      if (t === null) continue;
      onContour.push({ name: pointName, index, t });
      break;
    }
  }
  onContour.sort((a, b) => (a.index === b.index ? a.t - b.t : a.index - b.index));

  console.log(`\n=== ${name}  (контурных точек: ${onContour.length})`);
  console.log(
    `  ${onContour.map((item) => `${item.name}@${item.index}:${item.t.toFixed(2)}`).join("  ")}`
  );
  /** Накопленная длина контура до каждой точки. */
  let walked = 0;
  const arcs: string[] = [];
  let lastIndex = 0;
  for (const item of onContour) {
    while (lastIndex < item.index) {
      walked += segmentLength(segments[lastIndex]);
      lastIndex += 1;
    }
    const partial = segmentLength(segments[item.index]) * item.t;
    walked += partial;
    arcs.push(`${item.name}=${walked.toFixed(1)}`);
  }
  console.log(`  дуги: ${arcs.join(" ")}`);
  const snippets = Object.entries(data.snippets ?? {});
  if (snippets.length > 0) {
    console.log(
      `  надсечки: ${snippets
        .map(([key, value]) => {
          const anchor = value.anchor;
          return anchor ? `${key}(${anchor.x.toFixed(1)},${anchor.y.toFixed(1)})` : key;
        })
        .join("  ")}`
    );
  }
}
