/**
 * Тренд DR: история измерений гейтов.
 *
 * Запуск:
 *   pnpm --filter @shveyka/pattern exec tsx scripts/gate-efficacy-trend.ts
 *
 * Скрипт читает текущее измерение (`registry/gate-efficacy.json`) и дописывает
 * его в историю (`registry/gate-efficacy-history.json`). История — это то, что
 * показывается на `/truth`: по ней видно, движется ли DR вверх или вниз.
 *
 * Запись с той же датой перезаписывается: ночной стенд может прогнаться
 * несколько раз за сутки, и дата — не ключ замера.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { repoRoot } from "@shveyka/core/registry/paths";

/** Сколько измерений держим в истории. */
const MAX_ENTRIES = 30;

type Measurement = {
  measuredAt: string;
  gates: Record<string, { dr: number | null; fpr: number | null; n: number; level: string }>;
};

type History = {
  version: string;
  note: string;
  maxEntries: number;
  measurements: Measurement[];
};

const registryDir = join(repoRoot(), "registry");
const efficacyPath = join(registryDir, "gate-efficacy.json");
const historyPath = join(registryDir, "gate-efficacy-history.json");

const efficacy = JSON.parse(readFileSync(efficacyPath, "utf8")) as {
  measuredAt: string;
  gates: Record<string, { dr: number | null; fpr: number | null; n: number; level: string }>;
};

const measurement: Measurement = {
  measuredAt: efficacy.measuredAt,
  gates: Object.fromEntries(
    Object.entries(efficacy.gates).map(([id, gate]) => [
      id,
      { dr: gate.dr, fpr: gate.fpr, n: gate.n, level: gate.level },
    ])
  ),
};

let history: History = {
  version: "1.0.0",
  note:
    "История измерений DR/FPR: по одному прогону на запись. " +
    "Пишется ночным стендом, показывается на /truth.",
  maxEntries: MAX_ENTRIES,
  measurements: [],
};
if (existsSync(historyPath)) {
  try {
    history = JSON.parse(readFileSync(historyPath, "utf8")) as History;
  } catch {
    // История битая — начинаем заново: это запись измерений, а не источник
    // истины, и потеря её не ломает ни стенд, ни витрину.
  }
}

const measurements = history.measurements.filter(
  (item) => item.measuredAt !== measurement.measuredAt
);
measurements.push(measurement);
measurements.sort((first, second) => (first.measuredAt < second.measuredAt ? -1 : 1));

const payload: History = {
  version: history.version ?? "1.0.0",
  note: history.note ?? "История измерений DR/FPR.",
  maxEntries: MAX_ENTRIES,
  measurements: measurements.slice(-MAX_ENTRIES),
};

mkdirSync(dirname(historyPath), { recursive: true });
writeFileSync(historyPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
console.log(`Записано: ${historyPath}`);
console.log(`Измерений в истории: ${payload.measurements.length}`);
