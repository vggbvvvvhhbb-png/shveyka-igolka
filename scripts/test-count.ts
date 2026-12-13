#!/usr/bin/env node
/**
 * Канонический счётчик тестов по пакетам.
 * Запускает vitest --reporter=json в каждом пакете и собирает общее число тестов.
 */

import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

// Используем имена пакетов из package.json
const PKG_NAMES = [
  "@shveyka/core",
  "@shveyka/db",
  "@shveyka/pattern",
  "@shveyka/agents",
  "@shveyka/web",
  "@shveyka/bot",
  "@shveyka/admin-bot",
];

function runVitestJson(pkgName: string): { passed: number; failed: number; total: number } {
  const pnpmCmd = process.platform === "win32" ? "pnpm.cmd" : "pnpm";

  // Таймаут теста — тот же, что задаёт корневой `pnpm test` (`turbo run test --
  // --testTimeout=30000`). Без него vitest берёт свои 5 секунд, тяжёлый тест
  // падает по таймауту, и счётчик показывает красный там, где регрессии нет:
  // прибор, который шумит, не виден.
  const result = spawnSync(
    pnpmCmd,
    ["--filter", pkgName, "test", "--", "--reporter=json", "--testTimeout=30000"],
    {
      cwd: process.cwd(),
      encoding: "utf-8",
      timeout: 900000,
      shell: true,
    }
  );

  if (result.error) {
    console.error(`[${pkgName}] spawn error:`, result.error);
    return { passed: 0, failed: 0, total: 0 };
  }

  try {
    const output = result.stdout.trim();
    const lines = output.split("\n");
    const jsonLine = lines.findLast((l) => l.startsWith("{"));
    if (!jsonLine) {
      console.error(`[${pkgName}] no JSON output found`);
      console.error(`stdout (last 500):`, result.stdout.slice(-500));
      return { passed: 0, failed: 0, total: 0 };
    }
    const data = JSON.parse(jsonLine);
    const passed = data.numPassedTests || 0;
    const failed = data.numFailedTests || 0;
    return { passed, failed, total: passed + failed };
  } catch (e) {
    console.error(`[${pkgName}] parse error:`, e);
    console.error(`stdout (last 500):`, result.stdout.slice(-500));
    console.error(`stderr (last 500):`, result.stderr.slice(-500));
    return { passed: 0, failed: 0, total: 0 };
  }
}

function main() {
  console.log("=== Канонизация числа тестов ===");
  const results: Record<string, { passed: number; failed: number; total: number }> = {};
  let grandTotal = 0;
  let grandPassed = 0;
  let grandFailed = 0;

  for (const pkg of PKG_NAMES) {
    console.log(`\n--- ${pkg} ---`);
    const r = runVitestJson(pkg);
    results[pkg] = r;
    grandTotal += r.total;
    grandPassed += r.passed;
    grandFailed += r.failed;
    console.log(`  passed: ${r.passed}, failed: ${r.failed}, total: ${r.total}`);
  }

  console.log("\n=== ИТОГО ===");
  console.log(`Всего тестов: ${grandTotal}`);
  console.log(`Пройдено: ${grandPassed}`);
  console.log(`Провалено: ${grandFailed}`);

  const baseline = {
    timestamp: new Date().toISOString(),
    total: grandTotal,
    passed: grandPassed,
    failed: grandFailed,
    byPackage: results,
  };

  writeFileSync(join("registry", "test-count-baseline.json"), JSON.stringify(baseline, null, 2));
  console.log("\nBaseline сохранён в registry/test-count-baseline.json");
}

main();
