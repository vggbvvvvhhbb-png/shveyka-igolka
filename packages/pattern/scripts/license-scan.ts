/**
 * Скан лицензий (тест-сторож §8.2-12, инвариант 17).
 *
 * Запуск:
 *   pnpm --filter @shveyka/pattern exec tsx scripts/license-scan.ts
 *
 * Проверяется то, что может уехать в продукт: карточки поставщиков,
 * замыкание зависимостей времени выполнения и имена запрещённых пакетов.
 * Инструменты разработки в прогон не входят — они не попадают в образ.
 */

import { checkLicenses, runtimeClosure, workspacePackages } from "@shveyka/core/registry/licenses";

const packages = workspacePackages();
console.log(`Пакетов рабочего пространства: ${packages.length}`);
for (const pkgDir of packages) {
  console.log(`  ${pkgDir}`);
}

const closure = runtimeClosure();
console.log(`Зависимостей времени выполнения в замыкании: ${closure.length}`);

const violations = checkLicenses();
if (violations.length > 0) {
  console.error("НАРУШЕНИЯ ЛИЦЕНЗИОННОЙ ПОЛИТИКИ:");
  for (const violation of violations) console.error(`  ${violation}`);
  process.exit(1);
}

console.log("Запрещённых лицензий в продуктовом бандле нет.");
