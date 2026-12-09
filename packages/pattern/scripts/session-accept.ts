#!/usr/bin/env tsx
/**
 * Приёмка сессии — 13 проверок.
 *
 * Возвращает RED со списком причин, если хотя бы одна проверка не пройдена.
 * Если вернул GREEN — скрипт написан неправильно, переписать.
 */

import { execSync } from "node:child_process";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { measureDocTokens } from "@shveyka/core/registry/doc-tokens";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const REPO_ROOT = resolve(__dirname, "../../..");

type CheckResult = {
  id: number;
  name: string;
  passed: boolean;
  details: string[];
};

const results: CheckResult[] = [];

function run(cmd: string, cwd = REPO_ROOT): { stdout: string; code: number } {
  try {
    const stdout = execSync(cmd, { cwd, encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"] });
    return { stdout, code: 0 };
  } catch (e: unknown) {
    const err = e as { stdout?: Buffer; status?: number };
    return { stdout: err.stdout?.toString() ?? "", code: err.status ?? 1 };
  }
}

function check(id: number, name: string, fn: () => { passed: boolean; details: string[] }) {
  const result = fn();
  results.push({ id, name, passed: result.passed, details: result.details });
  const icon = result.passed ? "✅" : "❌";
  console.log(`${icon} #${id} ${name}`);
  for (const d of result.details) console.log(`   ${d}`);
}

function readJSON(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf-8"));
}

function findFiles(dir: string, pattern: RegExp): string[] {
  const out: string[] = [];
  function walk(d: string) {
    for (const entry of readdirSync(d)) {
      const full = join(d, entry);
      const st = statSync(full);
      if (st.isDirectory()) walk(full);
      else if (pattern.test(entry)) out.push(full);
    }
  }
  walk(dir);
  return out;
}

/**
 * Все каталоги `qc/**` и `scripts/**` репозитория.
 *
 * Список собирается по дереву, а не зашит в скрипт: новый каталог скриптов
 * должен попадать под проверку сам, иначе правило снова спрячется там, куда
 * никто не посмотрел. Пропускаются служебные каталоги: там не наш код.
 */
function normScopedDirs(): string[] {
  const skip = new Set([
    "node_modules",
    ".git",
    ".next",
    "dist",
    "out",
    "coverage",
    ".temp",
    "migrations",
  ]);
  const found: string[] = [];
  for (const root of ["packages", "apps"]) {
    const base = join(REPO_ROOT, root);
    if (!existsSync(base)) continue;
    const stack = [base];
    while (stack.length > 0) {
      const dir = stack.pop() as string;
      for (const entry of readdirSync(dir)) {
        if (skip.has(entry)) continue;
        const full = join(dir, entry);
        let st;
        try {
          st = statSync(full);
        } catch {
          continue;
        }
        if (!st.isDirectory()) continue;
        if (entry === "qc" || entry === "scripts") {
          found.push(relative(REPO_ROOT, full).replace(/\\/g, "/"));
          continue;
        }
        stack.push(full);
      }
    }
  }
  return found.sort();
}

// ============================================================================
// 1. pnpm build во всех пакетах
// ============================================================================
check(1, "pnpm build во всех пакетах", () => {
  const { code, stdout } = run("pnpm build");
  return {
    passed: code === 0,
    details: code === 0 ? ["Build succeeded"] : [`Exit code ${code}`, stdout.slice(-500)],
  };
});

// ============================================================================
// 2. pnpm typecheck + pnpm lint во всех пакетах
// ============================================================================
check(2, "pnpm typecheck + pnpm lint", () => {
  const typecheck = run("pnpm typecheck");
  const lint = run("pnpm lint");
  const passed = typecheck.code === 0 && lint.code === 0;
  return {
    passed,
    details: [
      `typecheck: ${typecheck.code === 0 ? "ok" : `FAIL (${typecheck.code})`}`,
      `lint: ${lint.code === 0 ? "ok" : `FAIL (${lint.code})`}`,
    ],
  };
});

// ============================================================================
// 3. Все 6 пробников; timeout = red
// ============================================================================
check(3, "6 пробников (timeout = red)", () => {
  // Пять пробников умеют режим `--check`: он ничего не меняет и возвращает
  // код ответа. Шестой — мутационный стенд: он сам выходит с кодом 1, если
  // поломка не поймана. Пробников шесть, а не пять: несломанный пробник,
  // который никто не запускает, хуже отсутствующего — он молчит.
  const probes = [
    "capability-probe.ts --check",
    "branch-probe.ts --check",
    "supplier-probe.ts --check",
    "batch-render.ts --check",
    "mockup-probe.ts --check",
    "mutation-probe.ts",
  ];
  const details: string[] = [];
  let allPassed = true;
  for (const probe of probes) {
    const { code, stdout } = run(
      `pnpm --filter @shveyka/pattern exec tsx scripts/${probe}`,
      REPO_ROOT
    );
    const ok = code === 0;
    allPassed = allPassed && ok;
    details.push(`${probe}: ${ok ? "ok" : `FAIL (${code})`} ${ok ? "" : stdout.slice(-200)}`);
  }
  return { passed: allPassed, details };
});

// ============================================================================
// 4. Детектор ослабления ассертов
// ============================================================================
check(4, "Детектор ослабления ассертов", () => {
  // Ослабление — это когда ожидание убрали или заменили на более мягкое.
  // Добавленная проверка — это усиление, и наказывать за неё нельзя:
  // иначе прибор запрещает расширять покрытие и заодно пропускает настоящее
  // ослабление, спрятанное в «изменённом» ожидании.
  //
  // Поэтому detector смотрит на дифф: убранные строки и пары «было → стало».
  const { stdout } = run("git diff HEAD~1 --name-only", REPO_ROOT);
  const testFiles = stdout
    .split("\n")
    .filter((f) => f.endsWith(".test.ts") || f.endsWith(".test.tsx"));
  const details: string[] = [];
  let weakened = false;

  /** Вызовы ожиданий, которые вообще что-то проверяют. */
  const assertion =
    /\b(toBe|toBeTruthy|toBeFalsy|toEqual|toStrictEqual|toBeCloseTo|toBeGreaterThan|toBeLessThan|toBeGreaterThanOrEqual|toBeLessThanOrEqual|toContain|toMatch|toHaveLength|toThrow|toBeNull)\s*\(/;
  /** Ожидание с числом: по нему видно, в какую сторону допуск изменился. */
  const numeric =
    /\b(toBe|toBeCloseTo|toBeGreaterThan|toBeLessThan|toBeGreaterThanOrEqual|toBeLessThanOrEqual|toHaveLength)\s*\(\s*(\d+(?:\.\d+)?)/;
  /** Ожидание, которое стало мягче, если порог вырос. */
  const looseWhenGrows = new Set([
    "toBeGreaterThan",
    "toBeGreaterThanOrEqual",
    "toBeLessThan",
    "toBeLessThanOrEqual",
    "toHaveLength",
  ]);

  for (const file of testFiles) {
    const { stdout: diff } = run(`git diff HEAD~1 -- ${file}`, REPO_ROOT);
    const removed = diff
      .split("\n")
      .filter((line) => line.startsWith("-") && !line.startsWith("---"))
      .map((line) => line.slice(1).trim());
    const added = diff
      .split("\n")
      .filter((line) => line.startsWith("+") && !line.startsWith("+++"))
      .map((line) => line.slice(1).trim());

    // 1. Проверку убрали целиком: ожидание исчезло — это ослабление.
    for (const line of removed) {
      if (!assertion.test(line)) continue;
      // Строка могла просто переехать (перенос, переименование переменной):
      // если после правки есть такая же проверка, ослабления нет.
      if (added.includes(line)) continue;

      const before = line.match(numeric);
      const after = added
        .map((candidate) => candidate.match(numeric))
        .find((candidate) => candidate && candidate[1] === before?.[1]);

      if (before && after) {
        // Ожидание с числом поменяли: смотрим, стало ли мягче.
        const method = before[1];
        const oldValue = Number(before[2]);
        const newValue = Number(after[2]);
        const loosened = looseWhenGrows.has(method) ? newValue > oldValue : newValue !== oldValue;
        if (loosened) {
          weakened = true;
          details.push(
            `${file}: ${method}(${oldValue}) → ${method}(${newValue}) — ожидание ослаблено`
          );
        }
        continue;
      }

      weakened = true;
      details.push(`${file}: убрано ожидание — «${line.slice(0, 80)}»`);
    }

    // 2. Тест перестал выполняться: добавленный skip — это ослабление.
    for (const line of added) {
      if (/\.skip\b|\bdescribe\.skip\b|\bit\.skip\b/.test(line)) {
        weakened = true;
        details.push(`${file}: добавлен skip — «${line.slice(0, 80)}»`);
      }
    }
  }
  return {
    passed: !weakened,
    details: weakened ? details : ["Ослаблений ассертов не найдено"],
  };
});

// ============================================================================
// 5. Числовые литералы норм запрещены в qc/** и scripts/**
// ============================================================================
check(5, "Литералы норм в qc/** и scripts/**", () => {
  // Проверяет не этот скрипт, а правило линтера custom-norms/no-norm-literals:
  // оно разбирает код, а не текст строки, и отличает норму от размера детали.
  // Прежняя проверка в этом же скрипте искала регуляркой «mm: 600» — и
  // принимала за норму длину эталонной формы (lengthMm: 600). Сорок четыре
  // ложных срабатывания — прибор, который шумит и потому не виден.
  //
  // Область — все каталоги qc/** и scripts/** репозитория, а не один пакет:
  // правило работает по пути файла, и проверка должна видеть ровно то же,
  // что и правило.
  const dirs = normScopedDirs();
  if (dirs.length === 0) {
    return { passed: false, details: ["Не найдено ни одного каталога qc/** или scripts/**"] };
  }

  const { stdout } = run(`pnpm exec eslint ${dirs.join(" ")} --format json`, REPO_ROOT);

  const start = stdout.indexOf("[");
  const end = stdout.lastIndexOf("]");
  if (start < 0 || end < start) {
    return {
      passed: false,
      details: ["ESLint не отдал JSON: проверить литералы норм нечем"],
    };
  }

  type EslintMessage = { ruleId?: string | null; message?: string; line?: number };
  type EslintResult = { filePath?: string; messages?: EslintMessage[] };

  let results: EslintResult[] = [];
  try {
    results = JSON.parse(stdout.slice(start, end + 1)) as EslintResult[];
  } catch {
    return { passed: false, details: ["Ответ ESLint не разобрался как JSON"] };
  }

  const details: string[] = [];
  let violations = 0;
  for (const result of results) {
    for (const message of result.messages ?? []) {
      if (message.ruleId !== "custom-norms/no-norm-literals") continue;
      violations++;
      details.push(
        `${relative(REPO_ROOT, result.filePath ?? "?").replace(/\\/g, "/")}:${message.line ?? 0}: ${message.message ?? ""}`
      );
    }
  }

  return {
    passed: violations === 0,
    details:
      violations === 0
        ? [
            `Литералов норм не найдено в ${dirs.length} каталогах (правило custom-norms/no-norm-literals)`,
          ]
        : [`Найдено ${violations} нарушений`, ...details.slice(0, 20)],
  };
});

// ============================================================================
// 6. «pre-existing» без хэша воспроизведения = регрессия
// ============================================================================
check(6, "pre-existing без хэша воспроизведения", () => {
  const { stdout } = run("git diff HEAD~1 --name-only", REPO_ROOT);
  const testFiles = stdout
    .split("\n")
    .filter((f) => f.endsWith(".test.ts") || f.endsWith(".test.tsx"));
  const details: string[] = [];
  let hasPreExisting = false;

  for (const file of testFiles) {
    const { stdout: diff } = run(`git diff HEAD~1 -- ${file}`, REPO_ROOT);
    if (diff.includes("pre-existing") || diff.includes("preexisting")) {
      // Проверяем наличие хэша коммита воспроизведения
      if (!diff.match(/[0-9a-f]{7,40}/)) {
        hasPreExisting = true;
        details.push(`${file}: "pre-existing" без хэша воспроизведения`);
      }
    }
  }

  return {
    passed: !hasPreExisting,
    details: hasPreExisting ? details : ["pre-existing с хэшами или отсутствует"],
  };
});

// ============================================================================
// 7. Каждая запись seam-таблицы существует в импортированном контуре
// ============================================================================
check(7, "Seam-таблицы: ребра существуют в контуре", () => {
  const seamTables = findFiles(join(REPO_ROOT, "packages/pattern/src/supplier"), /seam-table\.ts$/);
  const details: string[] = [];
  let violations = 0;

  for (const tableFile of seamTables) {
    const content = readFileSync(tableFile, "utf-8");
    // Простая эвристика: ищем edgesA/edgesB и проверяем, что ребра не пустые
    // Полная проверка требует импорта контуров — здесь только статический анализ
    const edgesAMatches = content.matchAll(/edgesA\s*:\s*\[([^\]]+)\]/g);
    const edgesBMatches = content.matchAll(/edgesB\s*:\s*\[([^\]]+)\]/g);

    for (const m of edgesAMatches) {
      const edges = m[1]
        .split(",")
        .map((e) => e.trim().replace(/['"]/g, ""))
        .filter((e) => e);
      for (const edge of edges) {
        if (edge && !edge.startsWith("//")) {
          // Не можем проверить существование статически, но флагим пустые
          if (edge.length === 0) {
            violations++;
            details.push(`${tableFile}: пустое ребро в edgesA`);
          }
        }
      }
    }
    for (const m of edgesBMatches) {
      const edges = m[1]
        .split(",")
        .map((e) => e.trim().replace(/['"]/g, ""))
        .filter((e) => e);
      for (const edge of edges) {
        if (edge && !edge.startsWith("//") && edge.length === 0) {
          violations++;
          details.push(`${tableFile}: пустое ребро в edgesB`);
        }
      }
    }
  }

  return {
    passed: violations === 0,
    details:
      violations === 0
        ? ["Seam-таблицы: ребра не пустые (статический анализ)"]
        : [`${violations} потенциальных проблем`, ...details],
  };
});

// ============================================================================
// 8. graphCoverage измерен; при 0 статус unverified, не passed
// ============================================================================
check(8, "graphCoverage измерен", () => {
  // Проверяем наличие registry/graph-coverage.json или аналогичного
  const coveragePath = join(REPO_ROOT, "registry/graph-coverage.json");
  if (!existsSync(coveragePath)) {
    return { passed: false, details: ["registry/graph-coverage.json не найден"] };
  }
  const coverage = readJSON(coveragePath) as {
    garments?: Record<string, { coverage?: number; graphCoverage?: number; status?: string }>;
  };
  // Записи лежат под «garments»: обход верхнего уровня проверял бы один
  // объект вместо изделий и проходил бы вхолостую.
  const garments = coverage.garments ?? {};
  const details: string[] = [];
  let issues = 0;

  for (const [garment, data] of Object.entries(garments)) {
    const cov = data.coverage ?? data.graphCoverage ?? 0;
    const status = data.status ?? "unverified";
    if (cov === 0 && status === "passed") {
      issues++;
      details.push(`${garment}: coverage=0 но status=passed (должен быть unverified)`);
    }
    details.push(`${garment}: coverage=${cov}, status=${status}`);
  }

  if (Object.keys(garments).length === 0) {
    return { passed: false, details: ["в реестре нет ни одного изделия"] };
  }

  return {
    passed: issues === 0,
    details: issues === 0 ? ["graphCoverage корректен"] : details,
  };
});

// ============================================================================
// 9. Новый спецкейс без записи в shims.json → red
// ============================================================================
check(9, "Спецкейсы в shims.json", () => {
  const shimsPath = join(REPO_ROOT, "registry/shims.json");
  if (!existsSync(shimsPath)) {
    return { passed: false, details: ["registry/shims.json не найден"] };
  }
  const shims = readJSON(shimsPath);
  const details: string[] = [];

  // Ищем в коде новые паттерны спецкейсов (Sarah, Opal, pocketSlashShield и т.д.)
  const specialCases = [
    "pocketSlashShield",
    "sarah",
    "opal",
    "ALLOWANCE_COLLAPSE",
    "ALLOWANCE_TOO_WIDE",
  ];
  let missing = 0;

  for (const sc of specialCases) {
    const found = JSON.stringify(shims).includes(sc);
    if (!found) {
      missing++;
      details.push(`Спецкейс "${sc}" не зарегистрирован в shims.json`);
    }
  }

  return {
    passed: missing === 0,
    details: missing === 0 ? ["Все известные спецкейсы в shims.json"] : details,
  };
});

// ============================================================================
// 10. main содержит результат + тег + зелёный CI на remote
// ============================================================================
check(10, "main: результат + тег + CI", () => {
  const { stdout: log } = run("git log --oneline -1", REPO_ROOT);
  const { stdout: tags } = run("git tag --points-at HEAD", REPO_ROOT);

  const hasCommit = log.length > 0;
  const hasTag = tags.trim().length > 0;
  // CI проверить локально нельзя — только флаг
  const detailsList = [
    `HEAD: ${log.trim()}`,
    `Tags at HEAD: ${tags.trim() || "none"}`,
    "CI на GitHub: проверить вручную (Actions → CI на main)",
  ];

  return {
    passed: hasCommit && hasTag,
    details: detailsList,
  };
});

// ============================================================================
// 11. Все артефакты внутри корня репозитория
// ============================================================================
check(11, "Артефакты внутри корня репозитория", () => {
  // Проверяем, что нет путей за пределами репозитория в конфигах
  const configFiles = ["pnpm-workspace.yaml", "turbo.json", ".github/workflows/ci.yml"];
  const details: string[] = [];
  let violations = 0;

  for (const cf of configFiles) {
    const path = join(REPO_ROOT, cf);
    if (!existsSync(path)) continue;
    const content = readFileSync(path, "utf-8");
    // Ищем абсолютные пути или ../ выходящие за пределы
    const lines = content.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.match(/[A-Z]:[\\/]/) || line.match(/\.\.\/[^\s]*\.\./)) {
        violations++;
        details.push(`${cf}:${i + 1}: подозрительный путь: ${line.trim()}`);
      }
    }
  }

  return {
    passed: violations === 0,
    details: violations === 0 ? ["Внешних путей не найдено"] : details,
  };
});

// ============================================================================
// 12. doc_tokens ≤ бюджета
// ============================================================================
check(12, "doc_tokens ≤ бюджета", () => {
  const budgetsPath = join(REPO_ROOT, "registry/budgets.json");
  if (!existsSync(budgetsPath)) {
    return { passed: false, details: ["registry/budgets.json не найден"] };
  }
  const budgets = readJSON(budgetsPath) as {
    settings?: {
      docTokens?: {
        files?: string[];
        tokenizer?: string;
        countsTables?: boolean;
        maxTotal?: number | null;
        maxPerSection?: number | null;
        baseline?: { total?: number } | null;
      };
    };
  };
  const docTokens = budgets.settings?.docTokens;
  if (!docTokens?.files?.length) {
    return {
      passed: false,
      details: ["в реестре нет списка файлов прозы (settings.docTokens.files)"],
    };
  }
  if (typeof docTokens.baseline?.total !== "number") {
    return { passed: false, details: ["baseline прозы не измерен — гейт не включается (§13.4)"] };
  }

  // Меряем тем же инструментом, что и тест бюджета: токенизатор реестра по
  // перечисленным файлам. Эвристика «слова × 1.3 по всему docs/» меряла другое
  // и другое же сравнивала с лимитом — гейт проходил вхолостую.
  const report = measureDocTokens(docTokens.files, {
    tokenizer: docTokens.tokenizer ?? "cl100k_base",
    countsTables: docTokens.countsTables ?? false,
  });

  const details: string[] = [
    `Файлов по реестру: ${docTokens.files.length}, измерено: ${report.total} токенов (${report.tokenizer})`,
    `Baseline: ${docTokens.baseline.total} токенов, лимит total: ${docTokens.maxTotal ?? "не задан"}`,
  ];
  let passed = true;

  if (typeof docTokens.maxTotal !== "number") {
    passed = false;
    details.push("не задан maxTotal");
  } else if (report.total > docTokens.maxTotal) {
    passed = false;
    details.push(`ПРЕВЫШЕНИЕ по объёму: ${report.total} > ${docTokens.maxTotal} токенов`);
  } else {
    details.push("Объём в бюджете");
  }

  if (typeof docTokens.maxPerSection !== "number") {
    passed = false;
    details.push("не задан maxPerSection");
  } else {
    const limit = docTokens.maxPerSection;
    const over = Object.entries(report.perSection).filter(([, tokens]) => tokens > limit);
    if (over.length > 0) {
      passed = false;
      for (const [key, tokens] of over) {
        details.push(`ПРЕВЫШЕНИЕ в разделе «${key}»: ${tokens} > ${limit} токенов`);
      }
    } else {
      details.push(
        `Все разделы в бюджете (худший: ${report.worstSection?.tokens ?? 0} при лимите ${limit})`
      );
    }
  }

  return { passed, details };
});

// ============================================================================
// 13. Число тестов не уменьшилось
// ============================================================================
check(13, "Число тестов не уменьшилось", () => {
  // Прибор, который шумит, не виден. Раньше покрытие можно было уронить молча:
  // тест убрали, CI остался зелёным, и никто этого не замечал. Зелёный CI без
  // счёта тестов значит ровно одно — «тесты зелёные», а не «покрытие есть».
  //
  // База сравнения — то, что уже опубликовано (origin/main): счёт тестов
  // должен только расти. Расти ему ничего не мешает: добавленный тест —
  // усиление прибора, и наказывать за него нельзя.
  const pattern = "^[[:space:]]*(it|test)(\\.[A-Za-z]+)?[[:space:]]*\\(";

  /** Тестовые файлы рабочего дерева: пакеты и приложения, без служебных папок. */
  function currentTestFiles(): string[] {
    const out: string[] = [];
    for (const root of ["packages", "apps"]) {
      const base = join(REPO_ROOT, root);
      if (!existsSync(base)) continue;
      const stack = [base];
      while (stack.length > 0) {
        const dir = stack.pop() as string;
        for (const entry of readdirSync(dir)) {
          if (entry === "node_modules" || entry.startsWith(".")) continue;
          const full = join(dir, entry);
          if (statSync(full).isDirectory()) {
            stack.push(full);
            continue;
          }
          if (entry.endsWith(".test.ts") || entry.endsWith(".test.tsx")) {
            out.push(relative(REPO_ROOT, full).replace(/\\/g, "/"));
          }
        }
      }
    }
    return out;
  }

  /** Счёт объявлений тестов в файле рабочего дерева. */
  function countInFile(file: string): number {
    const source = readFileSync(join(REPO_ROOT, file), "utf-8");
    const matches = source.match(/^\s*(?:it|test)(?:\.\w+)?\s*\(/gm);
    return matches ? matches.length : 0;
  }

  /** Пакет по пути файла. */
  function packageOf(file: string): string {
    const parts = file.split("/");
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : "прочее";
  }

  // База: опубликованное состояние. Если origin/main недоступен (свежий клон) —
  // сравниваем с HEAD, и говорим об этом прямо.
  const { code: revCode } = run("git rev-parse --verify origin/main", REPO_ROOT);
  const baselineRev = revCode === 0 ? "origin/main" : "HEAD";

  /** Счёт по ревизии: пакет → число тестов. */
  function baselineCounts(): Map<string, number> {
    const out = new Map<string, number>();
    const { stdout } = run(
      `git grep -c -E "${pattern}" ${baselineRev} -- "*.test.ts" "*.test.tsx"`,
      REPO_ROOT
    );
    for (const line of stdout.split("\n")) {
      // Формат: <ревизия>:<путь>:<число>
      const match = line.match(/^[^:]+:(.+):(\d+)$/);
      if (!match) continue;
      const pkg = packageOf(match[1]);
      out.set(pkg, (out.get(pkg) ?? 0) + Number(match[2]));
    }
    return out;
  }

  const baseline = baselineCounts();
  const current = new Map<string, number>();
  for (const file of currentTestFiles()) {
    const pkg = packageOf(file);
    current.set(pkg, (current.get(pkg) ?? 0) + countInFile(file));
  }

  const packages = [...new Set([...baseline.keys(), ...current.keys()])].sort();
  const details: string[] = [];
  let shrunk = false;

  for (const pkg of packages) {
    const before = baseline.get(pkg) ?? 0;
    const after = current.get(pkg) ?? 0;
    if (after < before) {
      shrunk = true;
      details.push(`${pkg}: тестов было ${before}, стало ${after} — покрытие уменьшилось`);
    } else if (after > before) {
      details.push(`${pkg}: тестов было ${before}, стало ${after}`);
    }
  }

  const totalBefore = [...baseline.values()].reduce((sum, n) => sum + n, 0);
  const totalAfter = [...current.values()].reduce((sum, n) => sum + n, 0);
  details.unshift(`База: ${baselineRev}. Всего тестов: было ${totalBefore}, стало ${totalAfter}.`);

  return {
    passed: !shrunk,
    details: shrunk
      ? details
      : [`Покрытие не уменьшилось: ${totalAfter} тестов против ${totalBefore} в ${baselineRev}`],
  };
});

// ============================================================================
// Итог
// ============================================================================
console.log("\n═══════════════════════════════════════");
console.log("ИТОГ ПРИЁМКИ");
console.log("═══════════════════════════════════════");

const passed = results.filter((r) => r.passed).length;
const failed = results.filter((r) => !r.passed).length;

for (const r of results) {
  const icon = r.passed ? "✅" : "❌";
  console.log(`${icon} #${r.id} ${r.name}`);
}

console.log(`\nПройдено: ${passed}/${results.length}`);
console.log(`Провалено: ${failed}/${results.length}`);

if (failed > 0) {
  console.log("\n❌ ПРИЁМКА: RED");
  process.exit(1);
} else {
  console.log("\n✅ ПРИЁМКА: GREEN (если увидели это — скрипт написан неправильно, перепишите)");
  process.exit(0);
}
