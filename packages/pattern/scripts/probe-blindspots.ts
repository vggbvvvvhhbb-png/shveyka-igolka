/**
 * Проба: что на самом деле делает каждая «слепая» мутация.
 *
 * Для каждой мутации из списка слепых пятен печатает: сколько якорей она
 * изменила, какие коды сработали и — по существу — что изменилось в геометрии.
 * Классифицировать «слепое пятно» (дефект / законное изменение / невидимый
 * дефект) можно только по измерению, а не по догадке.
 */

import { MUTATIONS, prepareAnchors } from "../src/qc/efficacy";
import { runQc, sleeveEaseMm } from "../src/qc/index";
import { generateSeamGraphFromPieces } from "@shveyka/core/supplier/seam-graph";
import { pathArea } from "../src/geometry/path";
import { buildPieceAllowance, hasAllowance } from "../src/export/svg";

const BLIND = [
  "remove-piece",
  "grain-reversed",
  "allowance-over-neck-1mm",
  "allowance-over-neck-5mm",
  "trousers-side-shortened-5mm",
  "dart-shift-3mm",
  "trousers-inseam-shortened-15mm",
  "trousers-side-shortened-15mm",
  "trousers-inseam-lengthened-5mm",
  "trousers-side-lengthened-5mm",
  "neckline-bezier-to-arc",
  "armhole-bezier-to-arc",
  "sleeve-cap-bezier-to-arc",
  "notch-pair-mixed",
];

const { prepared } = prepareAnchors();

/** Длины ног вытачек: до и после мутации. */
function dartLegDiff(
  pieces: { darts: { apex: { x: number; y: number }; legs: { x: number; y: number }[] }[] }[]
): number[] {
  const diffs: number[] = [];
  for (const piece of pieces) {
    for (const dart of piece.darts) {
      const [a, b] = dart.legs;
      const lenA = Math.hypot(a.x - dart.apex.x, a.y - dart.apex.y);
      const lenB = Math.hypot(b.x - dart.apex.x, b.y - dart.apex.y);
      diffs.push(Math.abs(lenA - lenB));
    }
  }
  return diffs;
}

/** Площадь напечатанного припуска: сколько ткани в полосе. */
function allowanceAreas(pieces: Parameters<typeof hasAllowance>[0][]): number[] {
  const areas: number[] = [];
  for (const piece of pieces) {
    if (!hasAllowance(piece)) continue;
    try {
      areas.push(pathArea(buildPieceAllowance(piece)) - pathArea(piece.outline));
    } catch {
      areas.push(Number.NaN);
    }
  }
  return areas;
}

for (const id of BLIND) {
  const mutation = MUTATIONS.find((item) => item.id === id);
  if (!mutation) {
    console.log(`\n${id}: НЕТ В КАТАЛОГЕ`);
    continue;
  }
  let applied = 0;
  const codes = new Map<string, number>();
  let dartBefore = "";
  let dartAfter = "";
  let areaBefore = "";
  let areaAfter = "";
  let easeBefore = "";
  let easeAfter = "";

  for (const { pieces, anchor } of prepared) {
    const mutated = mutation.apply(pieces);
    if (JSON.stringify(mutated) === JSON.stringify(pieces)) continue;
    applied += 1;
    const seams = anchor.spec.seams ?? generateSeamGraphFromPieces(mutated);
    const report = runQc(mutated, anchor.spec, undefined, anchor.measurements.hip, {
      seams,
      declaredSeams: seams
        .map((seam) => seam.id)
        .filter((value): value is string => Boolean(value)),
    });
    for (const code of new Set(report.issues.map((issue) => issue.code))) {
      codes.set(code, (codes.get(code) ?? 0) + 1);
    }
    if (applied === 1) {
      dartBefore = dartLegDiff(pieces)
        .map((v) => v.toFixed(2))
        .join(",");
      dartAfter = dartLegDiff(mutated)
        .map((v) => v.toFixed(2))
        .join(",");
      areaBefore = allowanceAreas(pieces)
        .map((v) => v.toFixed(0))
        .join(",");
      areaAfter = allowanceAreas(mutated)
        .map((v) => v.toFixed(0))
        .join(",");
      const ease = sleeveEaseMm(pieces);
      const ease2 = sleeveEaseMm(mutated);
      easeBefore = ease ? ease.ease.toFixed(1) : "—";
      easeAfter = ease2 ? ease2.ease.toFixed(1) : "—";
    }
  }

  console.log(`\n${id} (гейт ${mutation.gate}, код ${mutation.expectedCode})`);
  console.log(`  применилась на ${applied} якорях`);
  console.log(
    `  коды после мутации: ${[...codes.entries()].map(([c, n]) => `${c}:${n}`).join(", ") || "—"}`
  );
  if (dartBefore || dartAfter)
    console.log(`  ноги вытачки |Δ| мм: было [${dartBefore}] стало [${dartAfter}]`);
  if (areaBefore || areaAfter)
    console.log(`  площадь полосы мм²: было [${areaBefore}] стало [${areaAfter}]`);
  if (easeBefore) console.log(`  посадка оката мм: было ${easeBefore} стало ${easeAfter}`);
}
