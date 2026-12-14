/**
 * Проверки реестров — «реестры в CI» (§16.1).
 *
 * Модуль работает только в Node: читает файлы реестра и сверяет их с кодом и
 * с прозой. В браузерный бандл он не попадает намеренно — в barrel пакета
 * `index.ts` его нет.
 *
 * Каждая проверка возвращает список нарушений (пустой список — зелёный CI).
 * Нарушение описывается словами: «реестр врёт» — это не то же самое, что
 * «код сломался», и чинить надо то, что именно разошлось.
 */

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

import { GRAMMAR_VERSION, KERNEL_VERSION, MEASURE_MAP_VERSION } from "@shveyka/core/pattern/version";
import { checkDocCodeDivergence } from "@shveyka/core/registry/doc-code";
import { checkLicenses } from "@shveyka/core/registry/licenses";
import { readRegistry, repoRoot } from "@shveyka/core/registry/paths";
import type { Budgets, Capabilities, GateEfficacy, Manifest, Shims, Suppliers } from "./types";

export { readRegistry, repoRoot } from "@shveyka/core/registry/paths";
export type {
  Budgets,
  Capabilities,
  GateEfficacy,
  Manifest,
  NormEntry,
  PathStatus,
  Shims,
  Suppliers,
  Watcher,
} from "./types";

/** Нарушение проверки реестра. */
export type Violation = string;

/* ── Формы реестров ───────────────────────────────────────────────────────── */

export const manifest = (): Manifest => readRegistry<Manifest>("manifest.json");
export const budgets = (): Budgets => readRegistry<Budgets>("budgets.json");
export const suppliers = (): Suppliers => readRegistry<Suppliers>("suppliers.json");
export const shims = (): Shims => readRegistry<Shims>("shims.json");
export const capabilities = (): Capabilities => readRegistry<Capabilities>("capabilities.json");
export const gateEfficacy = (): GateEfficacy => readRegistry<GateEfficacy>("gate-efficacy.json");

/* ── Проверки ─────────────────────────────────────────────────────────────── */

/**
 * Пути из манифеста: `exists` — есть на диске, `planned` — не должен существовать.
 *
 * Пока промт описывает только `main` (§1.2), проверка вторая половина важна
 * не меньше первой: если «planned»-путь уже лежит в репозитории, то либо
 * конституция врёт, либо работа сделана и забыта в реестре. Оба случая —
 * расхождение, которое надо закрыть, а не переписать реестр под себя.
 */
export function checkRegistryPaths(): Violation[] {
  const root = repoRoot();
  const out: Violation[] = [];
  for (const [path, entry] of Object.entries(manifest().paths)) {
    const exists = existsSync(join(root, path));
    if (entry.status === "exists" && !exists) {
      out.push(`путь помечен exists, но его нет: ${path}`);
    }
    if (entry.status === "planned" && exists) {
      out.push(`путь помечен planned, но он уже есть в репозитории: ${path}`);
    }
  }
  return out;
}

/**
 * У каждой нормы есть источник: таблица, версия и строка.
 *
 * Число без источника — это «на глаз», и оно неотличимо от точного (§13.1).
 */
export function checkBudgetSources(): Violation[] {
  const out: Violation[] = [];
  const b = budgets();
  for (const [key, norm] of Object.entries(b.norms)) {
    if (!norm.table) out.push(`норма ${key}: нет таблицы-источника`);
    if (!norm.version) out.push(`норма ${key}: нет версии`);
    if (!norm.row) out.push(`норма ${key}: нет строки-источника`);
    if (!norm.sourceSystem) out.push(`норма ${key}: нет указания на источник значений`);
  }
  for (const [key, table] of Object.entries(b.tables)) {
    if (!table.table) out.push(`таблица ${key}: нет имени таблицы`);
    if (!table.version) out.push(`таблица ${key}: нет версии`);
  }
  return out;
}

/** Ссылка гейта на норму должна разрешаться — иначе гейт проверяет неизвестно что. */
export function checkGateBudgetRefs(): Violation[] {
  const b = budgets();
  const known = new Set([
    ...Object.keys(b.norms),
    ...Object.keys(b.tables),
    ...Object.keys(b.settings),
  ]);
  const out: Violation[] = [];
  for (const gate of manifest().gates) {
    if (!gate.budgetRef) continue;
    if (!known.has(gate.budgetRef)) {
      out.push(
        `гейт ${gate.id} (${gate.name}): ссылка на норму «${gate.budgetRef}» не разрешается`
      );
    }
  }
  return out;
}

/**
 * Расхождение кода и реестра — красный CI (§13.2).
 *
 * Версии объявлены в коде (`packages/core/src/pattern/version.ts`), реестр
 * хранит их же для машин и людей. Разошлись — значит, кто-то поднял версию
 * в одном месте и забыл про другое.
 */
export function checkCodeVersions(): Violation[] {
  const m = manifest();
  const out: Violation[] = [];
  if (m.kernelVersion !== KERNEL_VERSION) {
    out.push(`версия ядра: код ${KERNEL_VERSION}, реестр ${m.kernelVersion}`);
  }
  if (m.grammarVersion !== GRAMMAR_VERSION) {
    out.push(`версия грамматики: код ${GRAMMAR_VERSION}, реестр ${m.grammarVersion}`);
  }
  if (m.measureMapVersion !== MEASURE_MAP_VERSION) {
    out.push(`версия карты мерок: код ${MEASURE_MAP_VERSION}, реестр ${m.measureMapVersion}`);
  }
  if (m.budgetsVersion !== budgets().version) {
    out.push(`версия бюджетов: budgets.json ${budgets().version}, манифест ${m.budgetsVersion}`);
  }
  if (m.describesBranch !== "main") {
    out.push(`манифест описывает ветку ${m.describesBranch}, а документ описывает только main`);
  }
  return out;
}

/** У каждого источника есть карточка с лицензией на код и на данные (§11.1). */
export function checkSupplierCards(): Violation[] {
  const out: Violation[] = [];
  for (const card of suppliers().suppliers) {
    if (!card.licenseCode) out.push(`поставщик ${card.id}: нет licenseCode`);
    if (!card.licenseData) out.push(`поставщик ${card.id}: нет licenseData`);
    if (!card.redistribution) out.push(`поставщик ${card.id}: нет redistribution`);
    if (!["verified", "unverified"].includes(card.verifiedStatus)) {
      out.push(`поставщик ${card.id}: неизвестный статус проверки ${card.verifiedStatus}`);
    }
    if (card.verifiedStatus === "verified" && !card.verifiedDate) {
      out.push(`поставщик ${card.id}: статус verified без даты проверки`);
    }
    if (card.verifiedStatus === "verified" && !card.verifiedSource) {
      out.push(`поставщик ${card.id}: статус verified без источника проверки`);
    }
  }
  return out;
}

/** Костыль без сторожа и срока не принимается (§14.3). */
export function checkShimRegistry(): Violation[] {
  const root = repoRoot();
  const out: Violation[] = [];
  for (const shim of shims().shims) {
    if (!shim.guardTest) out.push(`костыль ${shim.id}: нет guardTest`);
    if (!shim.diesWhen) out.push(`костыль ${shim.id}: нет diesWhen`);
    if (!shim.reviewBy) out.push(`костыль ${shim.id}: нет reviewBy`);
    if (!shim.risk) out.push(`костыль ${shim.id}: не указан риск`);
    if (shim.status === "planned") continue;
    if (shim.guardTest && !existsSync(join(root, shim.guardTest))) {
      out.push(`костыль ${shim.id}: тест-сторож не найден (${shim.guardTest})`);
    }
  }
  return out;
}

/**
 * Capability matrix честна: без прогона — unprobed и пустая (§4.0, §12.2).
 */
export function checkCapabilitiesHonesty(): Violation[] {
  const cap = capabilities();
  const out: Violation[] = [];
  if (cap.status === "unprobed") {
    if (cap.probedAt !== null) out.push("capabilities: статус unprobed, но указана дата прогона");
    if (Object.keys(cap.suppliers).length > 0) {
      out.push("capabilities: статус unprobed, но матрица не пуста");
    }
  }
  if (cap.status === "measured" && !cap.probedAt) {
    out.push("capabilities: статус measured, но нет даты прогона");
  }
  return out;
}

/**
 * Бюджет прозы: baseline измерен, и лимит не меньше baseline (§13.4).
 */
export function checkDocTokensBudget(): Violation[] {
  const root = repoRoot();
  const out: Violation[] = [];
  const docTokens = budgets().settings.docTokens as
    | {
        files?: string[];
        tokenizer?: string;
        maxTotal?: number | null;
        maxPerSection?: number | null;
        baseline?: { total?: number; perSection?: Record<string, number> } | null;
      }
    | undefined;
  if (!docTokens) {
    return ["budgets.json: нет настроек docTokens"];
  }
  if (docTokens.tokenizer !== "cl100k_base") {
    out.push(`docTokens: токенизатор ${docTokens.tokenizer ?? "не задан"}, а норма — cl100k_base`);
  }
  for (const file of docTokens.files ?? []) {
    if (!existsSync(join(root, file))) out.push(`docTokens: файл не найден (${file})`);
  }
  if (!docTokens.baseline || typeof docTokens.baseline.total !== "number") {
    out.push("docTokens: baseline не измерен — гейт не включается (§13.4)");
  }
  if (typeof docTokens.maxTotal !== "number") {
    out.push("docTokens: не задан maxTotal");
  } else if (
    typeof docTokens.baseline?.total === "number" &&
    docTokens.maxTotal < docTokens.baseline.total
  ) {
    out.push(
      `docTokens: maxTotal ${docTokens.maxTotal} меньше измеренного baseline ${docTokens.baseline.total}`
    );
  }
  const baselineSections = Object.values(docTokens.baseline?.perSection ?? {});
  if (baselineSections.length > 0) {
    const worst = Math.max(...baselineSections);
    if (typeof docTokens.maxPerSection !== "number") {
      out.push("docTokens: не задан maxPerSection");
    } else if (docTokens.maxPerSection < worst) {
      out.push(
        `docTokens: maxPerSection ${docTokens.maxPerSection} меньше измеренного baseline ${worst}`
      );
    }
  }
  return out;
}

/**
 * Gate efficacy: error-гейт держит норматив DR/FPR, а мёртвый — понижен (§8.6).
 *
 * Проверяется то, что можно проверить по факту замера:
 * - у каждого гейта каталога есть запись (пустой записи быть не должно: «не
 *   измеряется» — это тоже запись, с причиной);
 * - у измеренного error-гейта DR и FPR в норме;
 * - гейт, пониженный за DR < 0.5, действительно помечен как `metric`.
 */
export function checkGateEfficacy(): Violation[] {
  const out: Violation[] = [];
  const efficacy = gateEfficacy();
  const settings = budgets().settings.gateEfficacy as
    | { drMin?: number; fprMax?: number; demoteBelowDr?: number }
    | undefined;
  if (!settings?.drMin || !settings.fprMax || !settings.demoteBelowDr) {
    return ["budgets.json: нет норматива gateEfficacy"];
  }
  for (const gate of manifest().gates) {
    const measured = efficacy.gates[String(gate.id)];
    if (!measured) {
      out.push(`гейт ${gate.id} (${gate.name}): нет замера DR/FPR`);
      continue;
    }
    if (measured.demoted && measured.level !== "metric") {
      out.push(
        `гейт ${gate.id} (${gate.name}): помечен пониженным (не держит норматив DR/FPR), но уровень ${measured.level}`
      );
    }
    if (measured.status !== "measured") continue;
    if (measured.dr === null || measured.fpr === null) {
      out.push(`гейт ${gate.id} (${gate.name}): статус measured без чисел DR/FPR`);
      continue;
    }
    if (measured.level === "error") {
      if (measured.dr < settings.drMin) {
        out.push(
          `гейт ${gate.id} (${gate.name}): error при DR ${measured.dr.toFixed(2)} < ${settings.drMin}`
        );
      }
      if (measured.fpr > settings.fprMax) {
        out.push(
          `гейт ${gate.id} (${gate.name}): error при FPR ${measured.fpr.toFixed(2)} > ${settings.fprMax}`
        );
      }
    }
  }
  return out;
}

/* ── Линтер норм ──────────────────────────────────────────────────────────── */

/** Убирает комментарии и текст строк, сохраняя выражения внутри `${…}`. */
export function stripCommentsAndStrings(source: string): string {
  let out = "";
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") i += 1;
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) {
        // Переводы строк внутри комментария сохраняем: иначе номера строк в
        // отчёте линтера не совпадают с файлом.
        if (source[i] === "\n") out += "\n";
        i += 1;
      }
      i += 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i += 1;
      while (i < source.length && source[i] !== quote) {
        if (source[i] === "\\") i += 1;
        // Перевод строки внутри строки сохраняем: номера строк в отчёте
        // линтера должны совпадать с файлом.
        if (source[i] === "\n") out += "\n";
        i += 1;
      }
      i += 1;
      out += " ";
      continue;
    }
    if (ch === "`") {
      i += 1;
      out += " ";
      while (i < source.length && source[i] !== "`") {
        if (source[i] === "$" && source[i + 1] === "{") {
          // Выражение внутри ${…} — это код, а не текст: его сохраняем.
          i += 2;
          let depth = 1;
          let expr = "";
          while (i < source.length && depth > 0) {
            const inner = source[i];
            if (inner === "{") depth += 1;
            if (inner === "}") {
              depth -= 1;
              if (depth === 0) break;
            }
            expr += inner;
            i += 1;
          }
          out += ` ${expr} `;
          i += 1;
          continue;
        }
        if (source[i] === "\n") out += "\n";
        i += 1;
      }
      i += 1;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

/** Все файлы контролёра (без тестов). */
function qcFiles(): string[] {
  const dir = join(repoRoot(), "packages", "pattern", "src", "qc");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
    .map((name) => join(dir, name));
}

/**
 * Файлы, в которых числовой литерал означает допуск.
 *
 * Контролёр (`src/qc/**`) и сборка клиентских швов (`src/build-client-seams.ts`):
 * во втором случае допуски тоже задаются числом, и раньше они стояли прямо в
 * коде — мимо реестра.
 */
function normsLintedFiles(): string[] {
  const clientSeams = join(repoRoot(), "packages", "pattern", "src", "build-client-seams.ts");
  return existsSync(clientSeams) ? [...qcFiles(), clientSeams] : qcFiles();
}

/**
 * С чем сравнивается литерал: текст слева от оператора или справа.
 *
 * Возвращает `null`, если рядом с литералом нет оператора сравнения: значит,
 * число не является допуском.
 */
function comparisonOperand(before: string, after: string): string | null {
  const left = before.match(/.*(<=|>=|===|!==|<|>)\s*$/s);
  if (left) return left[0].slice(0, left[0].length - left[1].length);
  const right = after.match(/^\s*(<=|>=|===|!==|<|>)/);
  if (right) return after.slice(right[0].length);
  return null;
}

/**
 * Линтер норм: в `qc/**` и сборке клиентских швов нет числовых литералов
 * допусков (инвариант 27, A7).
 *
 * Норма — число, по которому что-то сравнивается или умножается: порог в
 * миллиметрах, градусах или процентах. Не норма: 0 и 1, разряд показа
 * (`toFixed`), ссылка на страницу книги и порог по количеству объектов
 * (`.length`, `.size`) — это структура кода, а не допуск.
 */
export function lintNormsInQc(): Violation[] {
  const out: Violation[] = [];
  for (const file of normsLintedFiles()) {
    const source = stripCommentsAndStrings(readFileSync(file, "utf8"));
    source.split(/\r?\n/).forEach((line, index) => {
      const matches = [...line.matchAll(/\b\d+(?:\.\d+)?(?:e[-+]?\d+)?\b/g)];
      for (const match of matches) {
        const literal = match[0];
        const value = Number(literal);
        // Пропускаем только 0 и 1: это не допуски, а структура кода. Дробь
        // вроде 0,4 — уже коэффициент, и она подлежит реестру.
        if (value === 0 || value === 1) continue;
        const start = match.index ?? 0;
        const before = line.slice(0, start);
        const after = line.slice(start + literal.length);
        if (/to(Fixed|Precision)\(\s*$/.test(before)) continue;
        if (/page\s*:\s*$/.test(before)) continue;
        const operand = comparisonOperand(before, after);
        const multiplied = /\*\s*$/.test(before);
        if (operand === null && !multiplied) continue;
        // Во множителе берём текст перед последней звёздочкой: так видно,
        // что именно умножается.
        const operandText =
          operand ?? (multiplied ? before.slice(0, before.lastIndexOf("*")) : before);
        if (/\.(length|size)\b/.test(operandText)) continue;
        out.push(
          `${relative(repoRoot(), file)}:${index + 1}: числовой литерал ${literal} — норма должна лежать в registry/budgets.json`
        );
      }
    });
  }
  return out;
}

/* ── Линтер границ пакетов ────────────────────────────────────────────────── */

/** Пакеты, из которых нельзя импортировать: `core` — чистая логика, `db` — данные. */
const FORBIDDEN_IMPORTS: { pkg: string; forbidden: string[] }[] = [
  { pkg: "packages/core", forbidden: ["apps", "db", "pattern", "agents"] },
  { pkg: "packages/db", forbidden: ["apps"] },
  { pkg: "packages/pattern", forbidden: ["apps", "db"] },
];

/** Импорты вида `from "…"` в исходниках пакета. */
function importsIn(pkgDir: string): { file: string; spec: string }[] {
  const found: { file: string; spec: string }[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!entry.name.endsWith(".ts") && !entry.name.endsWith(".tsx")) continue;
      const source = readFileSync(full, "utf8");
      const pattern = /from\s+"([^"]+)"/g;
      let match = pattern.exec(source);
      while (match) {
        found.push({ file: relative(repoRoot(), full), spec: match[1] });
        match = pattern.exec(source);
      }
    }
  };
  const srcDir = join(pkgDir, "src");
  if (existsSync(srcDir)) walk(srcDir);
  return found;
}

/**
 * Линтер границ: `core` не тянет `apps` и `db`, `db` не тянет `apps`.
 *
 * Проверка идёт по спецификаторам импорта: относительный путь внутри пакета
 * либо имя workspace-пакета. Внешние имена (`zod`, `next`) не трогаем.
 */
export function checkPackageBoundaries(): Violation[] {
  const out: Violation[] = [];
  for (const rule of FORBIDDEN_IMPORTS) {
    const pkgDir = join(repoRoot(), ...rule.pkg.split("/"));
    for (const item of importsIn(pkgDir)) {
      if (item.spec.startsWith(".")) continue;
      const target = item.spec.startsWith("@shveyka/")
        ? item.spec.slice("@shveyka/".length).split("/")[0]
        : item.spec.split("/")[0];
      if (rule.forbidden.includes(target)) {
        out.push(
          `${item.file}: ${rule.pkg} не должен импортировать ${item.spec} (границы пакетов)`
        );
      }
    }
  }
  return out;
}

/** Все проверки реестров разом — так их зовёт CI. */
export function checkAll(): Violation[] {
  return [
    ...checkRegistryPaths(),
    ...checkBudgetSources(),
    ...checkGateBudgetRefs(),
    ...checkCodeVersions(),
    ...checkSupplierCards(),
    ...checkShimRegistry(),
    ...checkCapabilitiesHonesty(),
    ...checkDocTokensBudget(),
    ...checkGateEfficacy(),
    ...checkDocCodeDivergence(),
    ...checkLicenses(),
    ...lintNormsInQc(),
    ...checkPackageBoundaries(),
  ];
}
