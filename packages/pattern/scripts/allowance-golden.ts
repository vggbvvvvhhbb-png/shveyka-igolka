/**
 * Золотой набор припуска: снятие эталона и сверка с ним.
 *
 * Запуск:
 *   pnpm --filter @shveyka/pattern exec tsx scripts/allowance-golden.ts --write
 *   pnpm --filter @shveyka/pattern exec tsx scripts/allowance-golden.ts
 *
 * `--write` перезаписывает эталон (`packages/pattern/fixtures/allowance-golden.json`).
 * Без флага скрипт сверяет текущий припуск с эталоном и печатает расхождение
 * по каждой детали; ненулевой код выхода — расхождение больше бюджета.
 *
 * Эталон снимается только при согласованной смене булевой стадии: снять
 * эталон с той же кодовой базы, которую он проверяет, — значит не проверить
 * ничего.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import {
  contourDeviation,
  goldenAllowances,
  segmentFromGolden,
  segmentToGolden,
} from "../src/geometry/allowance-golden";
import toleranceBudgetJson from "../../../registry/tolerance-budget.json";

/** Бюджет расхождения: общий допуск геометрической цепочки, мм. */
const BUDGET_MM = toleranceBudgetJson.totalMm;

const target = join(process.cwd(), "fixtures", "allowance-golden.json");

type GoldenFile = {
  version: string;
  source: string;
  budgetMm: number;
  pieces: { id: string; segments: unknown[][] }[];
};

/**
 * Текст эталона: по одному ребру на строку.
 *
 * Файл — 22 тысячи рёбер, и в git он должен оставаться обозримым: сплошной
 * JSON в одну строку не читается, а pretty-print с отступом раздувает файл
 * вчетверо. Поэтому пишем сами — по одному ребру на строку.
 */
function serializeGolden(payload: GoldenFile): string {
  const lines: string[] = [];
  lines.push("{");
  lines.push(`  "version": ${JSON.stringify(payload.version)},`);
  lines.push(`  "source": ${JSON.stringify(payload.source)},`);
  lines.push(`  "budgetMm": ${payload.budgetMm},`);
  lines.push('  "pieces": [');
  payload.pieces.forEach((piece, index) => {
    const tail = index < payload.pieces.length - 1 ? "," : "";
    lines.push(`    { "id": ${JSON.stringify(piece.id)}, "segments": [`);
    piece.segments.forEach((segment, segmentIndex) => {
      const comma = segmentIndex < piece.segments.length - 1 ? "," : "";
      lines.push(`      ${JSON.stringify(segment)}${comma}`);
    });
    lines.push(`    ] }${tail}`);
  });
  lines.push("  ]");
  lines.push("}");
  return `${lines.join("\n")}\n`;
}

if (process.argv.includes("--write")) {
  const pieces = goldenAllowances().map(({ id, allowance }) => ({
    id,
    segments: allowance.map((segment) => segmentToGolden(segment)),
  }));
  const payload: GoldenFile = {
    version: "1.0.0",
    source:
      "припуск деталей нашей базы, снят булевой стадией на собственной арифметике " +
      "(до перехода на Clipper2), 12.12.2026",
    budgetMm: BUDGET_MM,
    pieces,
  };
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, serializeGolden(payload), "utf8");
  console.log(`Записано: ${target}`);
  console.log(`Деталей в эталоне: ${pieces.length}`);
  process.exit(0);
}

const golden = JSON.parse(readFileSync(target, "utf8")) as GoldenFile;
const current = goldenAllowances();
const byId = new Map(current.map((entry) => [entry.id, entry.allowance]));

let worst = 0;
let failed = false;
for (const piece of golden.pieces) {
  const allowance = byId.get(piece.id);
  if (!allowance) {
    console.log(`  ${piece.id}: детали нет в текущей сборке — эталон устарел`);
    failed = true;
    continue;
  }
  const reference = piece.segments.map((segment) => segmentFromGolden(segment));
  const deviation = contourDeviation(reference, allowance);
  if (deviation > worst) worst = deviation;
  const verdict = deviation <= BUDGET_MM ? "в бюджете" : "ВНЕ БЮДЖЕТА";
  console.log(
    `  ${piece.id}: расхождение ${deviation.toFixed(4)} мм ` +
      `(${verdict}, бюджет ${BUDGET_MM} мм), рёбер эталон ${reference.length}, сейчас ${allowance.length}`
  );
  if (deviation > BUDGET_MM) failed = true;
}

console.log(`\nМаксимальное расхождение: ${worst.toFixed(4)} мм при бюджете ${BUDGET_MM} мм`);
process.exit(failed ? 1 : 0);
