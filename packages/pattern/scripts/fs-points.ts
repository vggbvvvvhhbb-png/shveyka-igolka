/**
 * Временная разведка: координаты точек конструкции по частям.
 *
 * Нужна, чтобы проверить, какие точки деталей совпадают: совпадение концов
 * ребра — признак одного и того же шва.
 */

import { REFERENCE_BODY } from "../src/supplier/fixtures/reference-body";

type FsPoint = { x: number; y: number };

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
    parts?: Record<string, Record<string, { hidden?: boolean; points?: Record<string, FsPoint> }>>;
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
  const points = data.points ?? {};
  const entries = Object.entries(points);
  if (entries.length === 0) continue;
  console.log(`\n=== ${name}`);
  const line = entries
    .map(([key, value]) => `${key}=(${value.x.toFixed(1)},${value.y.toFixed(1)})`)
    .join("  ");
  console.log(`  ${line}`);
}
