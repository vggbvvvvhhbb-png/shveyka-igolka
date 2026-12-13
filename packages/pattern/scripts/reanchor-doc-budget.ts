/**
 * Пере-якорение baseline прозы решением владельца (решение 82).
 *
 * Скрипт правит `registry/budgets.json` и `registry/manifest.json`: baseline
 * бюджета прозы поднимается до измеренного объёма конституции, версия бюджета
 * бампится, а в манифесте обновляется `budgetsVersion`.
 *
 * Запуск (из корня репозитория):
 *   pnpm --filter @shveyka/pattern exec tsx scripts/reanchor-doc-budget.ts
 *
 * Скрипт не принимает решение сам: он только переносит измеренные числа в
 * реестр. Решение — в `docs/solutions/`.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { measureDocTokens } from "@shveyka/core/registry/doc-tokens";
import { repoRoot } from "@shveyka/core/registry/paths";

const budgetsPath = join(repoRoot(), "registry", "budgets.json");
const manifestPath = join(repoRoot(), "registry", "manifest.json");

/** Версия бюджета после пере-якорения. */
const NEXT_VERSION = "1.7.0";

const budgets = JSON.parse(readFileSync(budgetsPath, "utf8")) as {
  version: string;
  settings: {
    docTokens: {
      files: string[];
      tokenizer: string;
      countsTables: boolean;
      maxTotal: number | null;
      maxPerSection: number | null;
      baseline: { total: number; perSection: Record<string, number> } | null;
      note?: string;
    };
  };
};

const settings = budgets.settings.docTokens;
const report = measureDocTokens(settings.files, {
  tokenizer: settings.tokenizer,
  countsTables: settings.countsTables,
});

const previous = settings.baseline?.total ?? 0;
const delta = report.total - previous;

settings.baseline = { total: report.total, perSection: report.perSection };
settings.maxTotal = report.total;
settings.maxPerSection = report.worstSection?.tokens ?? report.total;
settings.note =
  `Baseline пере-якорен решением 82 (12.12.2026): ${report.total} токенов по одному файлу ` +
  `docs/architecture/ARCHITECTURE_PROMPT.md (было 38 353, рост +43: новые числа прогона 12.12 ` +
  `и блок проверенных чисел в §1.2.1 (+21), правило понижения по нормативу DoD в §8.6 (+22); §15 не вырос). ` +
  `Файл docs/solutions/00-index.md исключён — это append-only журнал, он не может убывать, его токены не считаются в бюджете прозы. ` +
  `Лимит равен baseline — храповик вниз: проза может только сокращаться, поднять лимит можно новой версией бюджета через docs/solutions/. ` +
  `«Раздел» = блок «## ».`;

budgets.version = NEXT_VERSION;

const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
  budgetsVersion: string;
  updatedAt?: string;
};
manifest.budgetsVersion = NEXT_VERSION;
manifest.updatedAt = new Date().toISOString().slice(0, 10);

writeFileSync(budgetsPath, `${JSON.stringify(budgets, null, 2)}\n`, "utf8");
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

console.log(`Baseline прозы: ${previous} → ${report.total} (${delta >= 0 ? "+" : ""}${delta}).`);
console.log(`Версия бюджета: ${NEXT_VERSION}, манифест синхронизирован.`);
