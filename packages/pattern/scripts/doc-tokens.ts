/**
 * Измерение прозы и проверка бюджета (§13.4).
 *
 * Запуск:
 *   pnpm --filter @shveyka/pattern exec tsx scripts/doc-tokens.ts
 *
 * Baseline измерен в итерации 0 и лежит в `registry/budgets.json`. Скрипт его
 * **не поднимает**: если проза выросла, прогон падает. Поднять лимит можно
 * только новой версией бюджета через `docs/solutions/` — иначе гейт
 * превращается в пустую формальность.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { measureDocTokens } from "@shveyka/core/registry/doc-tokens";
import { repoRoot } from "@shveyka/core/registry/paths";

const registryPath = join(repoRoot(), "registry", "budgets.json");
const raw = readFileSync(registryPath, "utf8");
const budgets = JSON.parse(raw) as {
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

console.log(`Токенизатор: ${report.tokenizer}`);
console.log(`Файлов: ${settings.files.length}, всего токенов: ${report.total}`);
for (const [file, tokens] of Object.entries(report.perFile)) {
  console.log(`  ${file}: ${tokens}`);
}
if (report.worstSection) {
  console.log(`Самый объёмный раздел: ${report.worstSection.tokens} — ${report.worstSection.key}`);
}

/**
 * Первый прогон: baseline ещё не измерен — записываем и выходим.
 *
 * Дальше baseline не перезаписывается никогда: иначе гейт сдвигается следом
 * за прозой и перестаёт что-либо проверять.
 */
if (!settings.baseline) {
  settings.baseline = { total: report.total, perSection: report.perSection };
  settings.maxTotal = report.total;
  const worst = report.worstSection?.tokens ?? report.total;
  settings.maxPerSection = worst;
  writeFileSync(registryPath, `${JSON.stringify(budgets, null, 2)}\n`, "utf8");
  console.log(`Baseline записан: ${report.total} токенов, maxTotal = ${settings.maxTotal}`);
  process.exit(0);
}

const problems: string[] = [];

const totalLimit = settings.maxTotal ?? Number.POSITIVE_INFINITY;
if (report.total > totalLimit) {
  problems.push(
    `проза выросла: ${report.total} > ${totalLimit} токенов (лимит total не поднимается автоматически)`
  );
}

const sectionLimit = settings.maxPerSection ?? Number.POSITIVE_INFINITY;
for (const [key, tokens] of Object.entries(report.perSection)) {
  if (tokens > sectionLimit) {
    problems.push(`раздел «${key}» — ${tokens} > ${sectionLimit} токенов`);
  }
}

if (problems.length > 0) {
  console.error("ПРОЗА ВЫШЛА ЗА БЮДЖЕТ:");
  for (const problem of problems) console.error(`  ${problem}`);
  console.error(
    "Лимит не поднимается автоматически — правка бюджета только через docs/solutions/ с новой версией."
  );
  process.exit(1);
}

console.log(
  `Baseline: ${settings.baseline.total}, лимиты: total ${settings.maxTotal}, раздел ${settings.maxPerSection}. Прозы не больше лимита.`
);
