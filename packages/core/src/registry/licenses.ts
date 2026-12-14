import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { basename, join } from "node:path";

import { repoRoot, readRegistry } from "@shveyka/core/registry/paths";
import type { Suppliers } from "./types";

/**
 * Скан лицензий (тест-сторож §8.2-12, инвариант 17).
 *
 * Правило простое и жёсткое: GPL/AGPL/NVSCL-кода в продуктовом бандле нет,
 * а чужое лекало в публичный репозиторий не попадает. OpenSloper и Seamly2D
 * — только внешние процессы и только как пересказ формата.
 *
 * Проверяются три вещи:
 *
 * - **Карточки поставщиков**: GPL-код допустим лишь как внешний процесс;
 * - **Зависимости времени выполнения**: у packages и apps лицензия читается
 *   из package.json, и запрещённая лицензия — нарушение;
 * - **Имена пакетов**: вендорить OpenSloper/Seamly2D запрещено стоп-листом
 *   §15.2, даже если лицензия в карточке ещё не проставлена.
 */

/** Запрещённые лицензии кода: инвариант 17, §8.2-12. */
const FORBIDDEN_LICENSE = /\b(AGPL|GPL|NVSCL|NVL|NVS)\b/i;

/** Пакеты, которые вендорить запрещено (стоп-лист §15.2). */
const FORBIDDEN_PACKAGES = ["opensloper", "seamly2d", "seamly", "valentina", "pdfstitcher"];

/** Режимы, при которых GPL-код в продукт попадать не может. */
const BUNDLED_MODES = ["bundled", "active", "integrated", "shipped"];

/** Метаданные установленного пакета. */
type PackageMeta = {
  name: string;
  version: string;
  /** Лицензия строкой — так её видно в отчёте. */
  license: string;
  /** Каталог пакета. */
  dir: string;
};

/** Читает package.json пакета. */
function readMeta(dir: string): PackageMeta | null {
  const file = join(dir, "package.json");
  if (!existsSync(file)) return null;
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as {
      name?: string;
      version?: string;
      license?: unknown;
      licenses?: unknown;
    };
    return {
      name: typeof raw.name === "string" ? raw.name : join(dir, "package.json"),
      version: typeof raw.version === "string" ? raw.version : "0.0.0",
      license: licenseOf(raw),
      dir,
    };
  } catch {
    return null;
  }
}

/** Лицензия из package.json: строка, объект или список. */
function licenseOf(raw: { license?: unknown; licenses?: unknown }): string {
  const value = raw.license ?? raw.licenses;
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (item && typeof item === "object" && "type" in item) {
          return String((item as { type: unknown }).type);
        }
        return String(item);
      })
      .join(", ");
  }
  if (value && typeof value === "object" && "type" in value) {
    return String((value as { type: unknown }).type);
  }
  return "НЕ УКАЗАНА";
}

/** Пакеты рабочего пространства: каталоги из pnpm-workspace.yaml. */
export function workspacePackages(): string[] {
  const root = repoRoot();
  const patterns = readFileSync(join(root, "pnpm-workspace.yaml"), "utf8")
    .split(/\r?\n/)
    .filter((line) => line.trim().startsWith("- "))
    .map((line) =>
      line
        .trim()
        .slice(2)
        .trim()
        .replace(/^["']|["']$/g, "")
    )
    .filter((pattern) => pattern.startsWith("packages/") || pattern.startsWith("apps/"));

  const dirs: string[] = [];
  for (const pattern of patterns) {
    const base = join(root, pattern.replace(/\/\*$/, ""));
    if (!existsSync(base)) continue;
    for (const entry of readdirSync(base, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      if (!existsSync(join(base, entry.name, "package.json"))) continue;
      dirs.push(join(base, entry.name));
    }
  }
  return dirs;
}

/** Прямые зависимости времени выполнения пакета. */
function runtimeDeps(pkgDir: string): string[] {
  const file = join(pkgDir, "package.json");
  if (!existsSync(file)) return [];
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as {
      dependencies?: Record<string, string>;
      optionalDependencies?: Record<string, string>;
    };
    return [...Object.keys(raw.dependencies ?? {}), ...Object.keys(raw.optionalDependencies ?? {})];
  } catch {
    return [];
  }
}

/**
 * Каталоги, где лежат зависимости пакета.
 *
 * У пакета рабочего пространства это `node_modules` рядом с ним. У пакета из
 * хранилища pnpm — соседняя папка: раскладка изолированная, и зависимости
 * лежат рядом с самим пакетом, а не внутри него.
 */
function depHolders(dir: string): string[] {
  const holders = [join(dir, "node_modules")];
  const parent = join(dir, "..");
  if (basename(parent) === "node_modules") holders.push(parent);
  return holders;
}

/**
 * Замыкание зависимостей времени выполнения.
 *
 * Считается по раскладке pnpm: у каждого пакета рядом лежат ровно его
 * зависимости, поэтому обход в ширину даёт точный продуктовый бандл — без
 * инструментов разработки.
 */
export function runtimeClosure(): PackageMeta[] {
  const seen = new Set<string>();
  const found: PackageMeta[] = [];
  const queue: string[] = [];

  for (const pkgDir of workspacePackages()) {
    for (const name of runtimeDeps(pkgDir)) {
      queue.push(join(pkgDir, "node_modules", name));
    }
  }

  while (queue.length > 0) {
    const dir = queue.shift() as string;
    if (!existsSync(dir)) continue;
    let real: string;
    try {
      real = realpathSync(dir);
    } catch {
      continue;
    }
    if (seen.has(real)) continue;
    seen.add(real);

    // Дальше идём по настоящему пути: в раскладке pnpm зависимости лежат
    // рядом с пакетом в хранилище, а не там, куда на него указывает ссылка.
    const meta = readMeta(real);
    if (!meta) continue;
    found.push(meta);

    const deps = runtimeDeps(real);
    if (deps.length === 0) continue;
    for (const holder of depHolders(real)) {
      for (const name of deps) {
        queue.push(join(holder, name));
      }
    }
  }

  return found;
}

/** Карточки поставщиков: GPL-код — только внешний процесс. */
export function checkSupplierLicenses(): string[] {
  const out: string[] = [];
  const suppliers = readRegistry<Suppliers>("suppliers.json");
  for (const card of suppliers.suppliers) {
    const code = card.licenseCode ?? "";
    const data = card.licenseData ?? "";
    const bundled = BUNDLED_MODES.includes(card.integrationStatus ?? "");
    const external = card.redistribution === "external-process-only";

    if (FORBIDDEN_LICENSE.test(code) && !(external && !bundled)) {
      out.push(
        `поставщик ${card.id}: лицензия на код ${code} — в продукт нельзя (только внешний процесс)`
      );
    }
    if (FORBIDDEN_LICENSE.test(data) && card.redistribution !== "do-not-use") {
      out.push(`поставщик ${card.id}: лицензия на данные ${data} — данные в продукт нельзя`);
    }
  }
  return out;
}

/** Зависимости времени выполнения: запрещённой лицензии быть не должно. */
export function checkInstalledLicenses(): string[] {
  const out: string[] = [];
  for (const meta of runtimeClosure()) {
    if (!FORBIDDEN_LICENSE.test(meta.license)) continue;
    out.push(
      `зависимость ${meta.name}@${meta.version}: лицензия ${meta.license} — в продуктовом бандле нельзя`
    );
  }
  return out;
}

/** Вендорить чужие лекала и GPL-инструменты запрещено (стоп-лист §15.2). */
export function checkForbiddenPackages(): string[] {
  const out: string[] = [];
  for (const pkgDir of workspacePackages()) {
    for (const name of runtimeDeps(pkgDir)) {
      const lower = name.toLowerCase();
      if (!FORBIDDEN_PACKAGES.some((forbidden) => lower.includes(forbidden))) continue;
      out.push(`${pkgDir}: зависимость ${name} — вендорить запрещено (стоп-лист §15.2)`);
    }
  }
  return out;
}

/** Все проверки лицензий разом. */
export function checkLicenses(): string[] {
  return [...checkSupplierLicenses(), ...checkInstalledLicenses(), ...checkForbiddenPackages()];
}
