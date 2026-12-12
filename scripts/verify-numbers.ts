#!/usr/bin/env node
/**
 * Сверка чисел конституции с измеренным состоянием репозитория.
 *
 * ## Зачем
 *
 * Конституция обещает, что числа в ней — измерение, а не пересказ (§1.2, §13.4).
 * Пока это не проверялось машинно, проза расходилась с репозиторием: таблица
 * «что реально изменилось» описывала состояние на 05.12, а `main` уехал на
 * четыре дня вперёд. Расхождение было видно только человеку, который помнит
 * прошлое.
 *
 * Скрипт закрывает этот зазор: он меряет состояние репозитория и сверяет его с
 * числами, объявленными в конституции. Расхождение — ненулевой код выхода.
 *
 * ## Что сверяется
 *
 * - **Текущие числа** (`current`) — проверяются: docVersion манифеста, число
 *   файлов реестров, число решений, число форм поставщика, эффективность
 *   гейтов (n/DR/FPR) и покрытие графом швов.
 * - **Числа акта сверки** (`history`) — печатаются, но не проверяются: они
 *   описывают состояние на дату акта и со временем устаревают сами по себе.
 *
 * ## Как читать числа конституции
 *
 * Объявленные числа лежат в самой конституции, в блоке между маркерами
 * `<!-- verified-numbers:start -->` и `<!-- verified-numbers:end -->`: это JSON,
 * который читает и человек, и машина. Правка прозы и правка чисел — одно и то
 * же действие: расходиться они не могут.
 *
 * ## Запуск
 *
 * ```bash
 * pnpm exec tsx scripts/verify-numbers.ts          # сверка (код 1 при расхождении)
 * pnpm exec tsx scripts/verify-numbers.ts --write  # перезаписать блок измеренными
 * ```
 */

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const CONSTITUTION = join(ROOT, "docs", "architecture", "ARCHITECTURE_PROMPT.md");
const START = "<!-- verified-numbers:start -->";
const END = "<!-- verified-numbers:end -->";

type Json = Record<string, unknown>;

/** Читает JSON-файл репозитория. */
function readJson<T>(...parts: string[]): T {
  return JSON.parse(readFileSync(join(ROOT, ...parts), "utf8")) as T;
}

/** Команда git; при ошибке — пустая строка. */
function git(...args: string[]): string {
  try {
    return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();
  } catch {
    return "";
  }
}

/** Число строк в выводе команды. */
function gitLines(...args: string[]): string[] {
  const out = git(...args);
  return out.length === 0 ? [] : out.split("\n").filter((line) => line.trim().length > 0);
}

/** Файлы реестров, зафиксированные в git: «реестр» — это то, что в репозитории. */
function registryFiles(): string[] {
  return gitLines("ls-files", "registry");
}

/** Решения владельца: пронумерованные файлы в docs/solutions. */
function decisionCount(): number {
  return gitLines("ls-files", "docs/solutions").filter((path) => {
    const name = path.split("/").pop() ?? "";
    return /^\d+-.*\.md$/.test(name) && name !== "00-index.md";
  }).length;
}

/** Последний номер решения. */
function lastDecisionNumber(): number {
  const numbers = gitLines("ls-files", "docs/solutions")
    .map((path) => Number((path.split("/").pop() ?? "").split("-")[0]))
    .filter((value) => Number.isFinite(value) && value > 0);
  return numbers.length > 0 ? Math.max(...numbers) : 0;
}

/** Формы поставщика: сколько шаблонов в измеренной матрице возможностей. */
function supplierTemplates(): number {
  const capabilities = readJson<{ suppliers?: Record<string, Record<string, unknown>> }>(
    "registry",
    "capabilities.json"
  );
  for (const templates of Object.values(capabilities.suppliers ?? {})) {
    return Object.keys(templates).length;
  }
  return 0;
}

/** Эффективность гейтов: n/DR/FPR по каждому гейту с измерением. */
function gateEfficacy(): Record<string, { n: number; dr: number | null; fpr: number | null }> {
  const efficacy = readJson<{
    gates?: Record<string, { n?: number; dr?: number | null; fpr?: number | null }>;
  }>("registry", "gate-efficacy.json");
  const result: Record<string, { n: number; dr: number | null; fpr: number | null }> = {};
  for (const [id, gate] of Object.entries(efficacy.gates ?? {})) {
    if (!gate || (gate.n ?? 0) === 0) continue;
    result[id] = { n: gate.n ?? 0, dr: gate.dr ?? null, fpr: gate.fpr ?? null };
  }
  return result;
}

/** Норматив §8.6 из реестра бюджетов. */
function efficacyNorms(): { drMin: number; fprMax: number } {
  const budgets = readJson<{
    settings?: { gateEfficacy?: { drMin?: number; fprMax?: number } };
  }>("registry", "budgets.json");
  return {
    drMin: budgets.settings?.gateEfficacy?.drMin ?? 0.9,
    fprMax: budgets.settings?.gateEfficacy?.fprMax ?? 0.02,
  };
}

/**
 * Сводка по гейтам: не полные числа, а то, что проза утверждает.
 *
 * Полные DR/FPR лежат в `registry/gate-efficacy.json` и проверяются пробником
 * мутаций. Конституции нужны агрегаты: сколько гейтов измерено, какие ниже
 * норматива, какие шумят. Держать в прозе копию всех чисел — значит держать
 * копию, которая протухнет.
 */
function gateSummary(): {
  measured: number;
  belowNorm: string[];
  aboveFprNorm: string[];
} {
  const gates = gateEfficacy();
  const norms = efficacyNorms();
  const belowNorm: string[] = [];
  const aboveFprNorm: string[] = [];
  for (const [id, gate] of Object.entries(gates)) {
    if (gate.dr !== null && gate.dr < norms.drMin) belowNorm.push(id);
    if (gate.fpr !== null && gate.fpr > norms.fprMax) aboveFprNorm.push(id);
  }
  return {
    measured: Object.keys(gates).length,
    belowNorm: belowNorm.sort((a, b) => Number(a) - Number(b)),
    aboveFprNorm: aboveFprNorm.sort((a, b) => Number(a) - Number(b)),
  };
}

/** Покрытие графом швов по формам поставщика. */
function graphCoverage(): Record<string, { coverage: number; pieces: number; attached: number }> {
  const coverage = readJson<{
    garments?: Record<string, { coverage?: number; pieces?: number; attached?: number }>;
  }>("registry", "graph-coverage.json");
  const result: Record<string, { coverage: number; pieces: number; attached: number }> = {};
  for (const [id, record] of Object.entries(coverage.garments ?? {})) {
    result[id] = {
      coverage: record.coverage ?? 0,
      pieces: record.pieces ?? 0,
      attached: record.attached ?? 0,
    };
  }
  return result;
}

/** Сводка по покрытию: связано деталей из скольких и сколько форм не проверено. */
function coverageSummary(): { attached: number; pieces: number; unverifiedForms: number } {
  const coverage = graphCoverage();
  let attached = 0;
  let pieces = 0;
  let unverifiedForms = 0;
  for (const record of Object.values(coverage)) {
    attached += record.attached;
    pieces += record.pieces;
    if (record.coverage === 0) unverifiedForms += 1;
  }
  return { attached, pieces, unverifiedForms };
}

/** Версия документа конституции: заголовок «Версия X.Y». */
function constitutionVersion(): string | null {
  const text = readFileSync(CONSTITUTION, "utf8");
  const match = text.match(/^>\s*\*\*Версия\s+([0-9]+\.[0-9]+)/m);
  return match ? match[1] : null;
}

/** Измеренное состояние — то, что сейчас в репозитории. */
function measure(): Json {
  const manifest = readJson<{ docVersion?: string }>("registry", "manifest.json");
  return {
    docVersion: manifest.docVersion ?? null,
    constitutionVersion: constitutionVersion(),
    registryFiles: registryFiles().length,
    decisions: decisionCount(),
    lastDecision: lastDecisionNumber(),
    supplierTemplates: supplierTemplates(),
    gates: gateSummary(),
    graphCoverage: coverageSummary(),
  };
}

/** Состояние на дату акта сверки: то, что было замерено и объявлено. */
function history(): Json {
  return {
    commit: git("rev-parse", "--short", "HEAD"),
    commits: Number(git("rev-list", "--count", "HEAD")) || 0,
    tags: gitLines("tag"),
  };
}

/** Читает объявленный блок чисел из конституции. */
function readDeclared(): { current: Json; history: Json } {
  const text = readFileSync(CONSTITUTION, "utf8");
  const start = text.indexOf(START);
  const end = text.indexOf(END);
  if (start < 0 || end < 0 || end < start) {
    return { current: {}, history: {} };
  }
  const block = text.slice(start + START.length, end).trim();
  const jsonStart = block.indexOf("{");
  const jsonEnd = block.lastIndexOf("}");
  if (jsonStart < 0 || jsonEnd < 0) return { current: {}, history: {} };
  try {
    const parsed = JSON.parse(block.slice(jsonStart, jsonEnd + 1)) as {
      current?: Json;
      history?: Json;
    };
    return { current: parsed.current ?? {}, history: parsed.history ?? {} };
  } catch {
    return { current: {}, history: {} };
  }
}

/** Записывает измеренные числа обратно в конституцию. */
function writeDeclared(current: Json, hist: Json): void {
  const text = readFileSync(CONSTITUTION, "utf8");
  const payload = `${START}\n\`\`\`json\n${JSON.stringify({ current, history: hist }, null, 2)}\n\`\`\`\n${END}`;
  const start = text.indexOf(START);
  const end = text.indexOf(END);
  if (start < 0 || end < 0) {
    console.error("В конституции нет блока чисел — добавлять нечего.");
    process.exit(2);
  }
  const next = text.slice(0, start) + payload + text.slice(end + END.length);
  writeFileSync(CONSTITUTION, next, "utf8");
  console.log("Блок чисел в конституции перезаписан измеренными значениями.");
}

/** Сравнение одного поля. */
function compare(field: string, expected: unknown, actual: unknown, drift: string[]): void {
  const left = JSON.stringify(expected);
  const right = JSON.stringify(actual);
  const mark = left === right ? "=" : "≠";
  console.log(`  ${mark} ${field.padEnd(28)} объявлено: ${left}  измерено: ${right}`);
  if (left !== right) drift.push(field);
}

function main(): void {
  const write = process.argv.includes("--write");
  const measured = measure();
  const hist = history();
  const declared = readDeclared();

  if (write) {
    writeDeclared(measured, hist);
    return;
  }

  console.log("=== Сверка чисел конституции ===\n");
  console.log("Текущее состояние:");
  const drift: string[] = [];
  compare("docVersion", declared.current.docVersion ?? null, measured.docVersion, drift);
  compare(
    "constitutionVersion",
    declared.current.constitutionVersion ?? null,
    measured.constitutionVersion,
    drift
  );
  compare("registryFiles", declared.current.registryFiles ?? null, measured.registryFiles, drift);
  compare("decisions", declared.current.decisions ?? null, measured.decisions, drift);
  compare("lastDecision", declared.current.lastDecision ?? null, measured.lastDecision, drift);
  compare(
    "supplierTemplates",
    declared.current.supplierTemplates ?? null,
    measured.supplierTemplates,
    drift
  );
  compare("gates", declared.current.gates ?? null, measured.gates, drift);
  compare("graphCoverage", declared.current.graphCoverage ?? null, measured.graphCoverage, drift);

  console.log("\nЧисла акта сверки (исторические, не проверяются):");
  console.log(
    `  коммит: ${hist.commit}  всего коммитов: ${hist.commits}  теги: ${hist.tags.join(", ")}`
  );

  if (drift.length > 0) {
    console.error(`\nРАСХОЖДЕНИЕ (${drift.length}): ${drift.join(", ")}`);
    console.error("Конституция разошлась с репозиторием. Либо правь прозу, либо --write.");
    process.exit(1);
  }
  console.log("\nРасхождений нет: проза соответствует измеренному состоянию.");
}

main();
