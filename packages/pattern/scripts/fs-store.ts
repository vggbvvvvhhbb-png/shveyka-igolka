/**
 * Временная проверка: значения, которые поставщик кладёт в своё хранилище.
 *
 * Для Cornelius это длины швов, которые дизайн считает сам: длина шагового
 * шва переда, длина бокового шва, длина талии переда и спинки. По ним видно,
 * какие стороны дизайн считает равными по построению.
 */

import { REFERENCE_BODY } from "../src/supplier/fixtures/reference-body";

type Store = { get(path: string): unknown; data?: Record<string, unknown> };

const which = process.argv[2] ?? "cornelius";
const exports: Record<string, string> = {
  jaeger: "Jaeger",
  cornelius: "Cornelius",
  sven: "Sven",
  brian: "Brian",
};
const mod = (await import(`@freesewing/${which}`)) as Record<string, unknown>;
const Design = mod[exports[which]] as unknown as new (sets: Record<string, unknown>) => {
  draft(): {
    parts?: Record<string, Record<string, { store?: Store; name?: string }>>;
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
const set = drafted.parts?.[0] ?? {};

for (const [name, part] of Object.entries(set)) {
  const store = part.store;
  if (!store) continue;
  /** Значения, которые дизайн посчитал сам. */
  const own = Object.entries(store as unknown as Record<string, unknown>).filter(
    ([key, value]) => typeof value === "number" && key !== "id"
  );
  if (own.length === 0) continue;
  console.log(`\n=== ${name}`);
  for (const [key, value] of own) console.log(`  ${key} = ${String(value)}`);
}
