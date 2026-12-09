/**
 * Временная разведка: границы рёбер контура по именам точек конструкции.
 *
 * Нужна, чтобы написать таблицу соответствия по фактам: какое ребро идёт от
 * какой точки к какой и сколько оно длится. Имена точек берутся из исходников
 * дизайна, длины считаются по построенному контуру.
 *
 * Запуск:
 *   pnpm --filter @shveyka/pattern exec tsx scripts/fs-edges.ts cornelius
 */

import type { Point, Segment } from "@shveyka/core/pattern/contracts";
import { REFERENCE_BODY } from "../src/supplier/fixtures/reference-body";
import { segmentLength } from "../src/geometry/path";
import { POINT_IDENTITY_TOLERANCE_MM } from "../src/norms";

type FsPoint = { x: number; y: number };
type FsOp = { type: string; to?: FsPoint; cp1?: FsPoint; cp2?: FsPoint };

/** Операции пути в сегменты нашего словаря. */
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

/** Точка у конца сегмента. */
function endOf(segment: Segment): Point {
  return segment.kind === "arc" ? segment.center : segment.b;
}

/** Точка у начала сегмента. */
function startOf(segment: Segment): Point {
  return segment.kind === "arc" ? segment.center : segment.a;
}

/** Имя точки, совпадающей с заданной. */
function nameAt(point: Point, points: Record<string, FsPoint>, tolerance: number): string | null {
  for (const [name, coords] of Object.entries(points)) {
    if (Math.hypot(coords.x - point.x, coords.y - point.y) <= tolerance) return name;
  }
  return null;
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
const TOLERANCE = POINT_IDENTITY_TOLERANCE_MM;

for (const [name, data] of Object.entries(parts)) {
  if (data.hidden) continue;
  const paths = data.paths ?? {};
  const contourPath = paths["seam"] ?? paths["outline"];
  if (!contourPath) continue;
  const segments = opsToSegments(contourPath.ops ?? []);
  const points = data.points ?? {};

  console.log(`\n=== ${name}  (сегментов контура: ${segments.length})`);
  let walked = 0;
  segments.forEach((segment, index) => {
    const from = nameAt(startOf(segment), points, TOLERANCE);
    const to = nameAt(endOf(segment), points, TOLERANCE);
    const length = segmentLength(segment);
    console.log(
      `  ${String(index).padStart(2)}  ${(from ?? "—").padEnd(14)} → ${(to ?? "—").padEnd(14)} ` +
        `${length.toFixed(1).padStart(7)} мм   дуга ${walked.toFixed(1)} → ${(walked + length).toFixed(1)}`
    );
    walked += length;
  });
  console.log(`  всего контура: ${walked.toFixed(1)} мм`);
}
