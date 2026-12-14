import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { repoRoot, readRegistry } from "@shveyka/core/registry/paths";
import type { Budgets, Manifest } from "./types";

/**
 * Расхождение кода и прозы — красный CI (§13.2, дефект A8).
 *
 * Промт и код разошлись уже один раз — на шесть пунктов, и никто этого не
 * заметил. Поэтому проверка должна быть машиночитаемой и обязательной:
 * проза говорит, какой гейт какого уровня и какая норма у него, — реестр
 * обязан говорить то же самое.
 *
 * Проверяются четыре вещи:
 *
 * - **Каталог гейтов** (§8.1): номера и уровни совпадают с манифестом;
 * - **Инварианты** (§15.1): их столько же, сколько в манифесте;
 * - **Тесты-сторожи** (§8.2): их столько же, сколько в манифесте;
 * - **Числа-якоря**: норма, названная в прозе, лежит в реестре с тем же
 *   значением. Это двусторонняя проверка: сдвинули число в прозе — краснеет,
 *   сдвинули число в реестре — тоже краснеет.
 */

/** Гейт из каталога §8.1. */
export type DocGate = {
  /** Номер гейта. */
  id: number;
  /** Название по прозе. */
  title: string;
  /** Уровень по прозе, приведённый к виду манифеста. */
  level: string;
  /** Строка таблицы целиком: по ней ищутся числа-якоря. */
  row: string;
};

/**
 * Числа-якоря: сколько написано в конституции и сколько обязано лежать в
 * реестре бюджетов.
 *
 * Якорь — это не «любое число из таблицы», а число, на котором гейт стоит:
 * поменять его можно только вместе с прозой и через решение владельца.
 */
type NumericAnchor = {
  /** Номер гейта в каталоге §8.1. */
  gate: number;
  /** Что должно быть написано в строке гейта. */
  docText: string;
  /** Имя нормы в реестре бюджетов. */
  norm: string;
  /** Поле нормы. */
  field: string;
  /** Значение, которое обязано стоять в реестре. */
  expected: number;
};

const NUMERIC_ANCHORS: NumericAnchor[] = [
  { gate: 1, docText: "≤ 2 мм", norm: "pairedSeams", field: "toleranceMm", expected: 2 },
  { gate: 6, docText: "контур 0.01 мм", norm: "closure", field: "toleranceMm", expected: 0.01 },
  {
    gate: 12,
    docText: "калибровка 100 мм ±0.2 мм",
    norm: "printCalibration",
    field: "targetMm",
    expected: 100,
  },
  {
    gate: 12,
    docText: "калибровка 100 мм ±0.2 мм",
    norm: "printCalibration",
    field: "toleranceMm",
    expected: 0.2,
  },
  {
    gate: 13,
    docText: "ε=0.1 мм",
    norm: "semanticDeterminism",
    field: "epsilonMm",
    expected: 0.1,
  },
  { gate: 19, docText: "55°…110°", norm: "neckCutAngle", field: "minDeg", expected: 55 },
  { gate: 19, docText: "55°…110°", norm: "neckCutAngle", field: "maxDeg", expected: 110 },
  { gate: 20, docText: "≤ 0.01 мм", norm: "collarCut", field: "toleranceMm", expected: 0.01 },
];

/** Разделяет строку таблицы по неэкранированным «|». */
function splitCells(row: string): string[] {
  return row
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replace(/\\\|/g, "|"));
}

/**
 * Уровень гейта по прозе — приводится к виду манифеста.
 *
 * В прозе уровень описан словами («warn → error», «гейт релиза»), в манифесте
 * он машинный. Сравнивать приходится по началу строки: «warn → error при
 * релизе» — это warn с условием, а не новый уровень.
 */
export function normalizeLevel(level: string): string {
  const value = level.trim().toLowerCase();
  if (value.startsWith("error")) return "error";
  if (value.startsWith("warn")) return "warn";
  if (value.startsWith("metric")) return "metric";
  if (value.startsWith("north star")) return "north-star";
  if (value.startsWith("гейт релиза")) return "release-gate";
  if (value.startsWith("agent-dod")) return "agent-dod";
  return value;
}

/** Строки раздела markdown: от заголовка до следующего заголовка. */
function sectionLines(markdown: string, heading: string): string[] {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim().startsWith(heading));
  if (start < 0) return [];
  const out: string[] = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^#{2,6}\s/.test(lines[i])) break;
    out.push(lines[i]);
  }
  return out;
}

/** Каталог гейтов из таблицы §8.1. */
export function parseGateCatalog(markdown: string): DocGate[] {
  const gates: DocGate[] = [];
  for (const line of sectionLines(markdown, "### 8.1")) {
    if (!line.trim().startsWith("|")) continue;
    const cells = splitCells(line);
    if (cells.length < 4) continue;
    const id = Number(cells[0]);
    if (!Number.isInteger(id)) continue;
    gates.push({
      id,
      title: cells[1],
      level: normalizeLevel(cells[cells.length - 1]),
      row: line,
    });
  }
  return gates;
}

/** Сколько пунктов в нумерованном списке раздела. */
export function countNumbered(markdown: string, heading: string): number {
  return sectionLines(markdown, heading).filter((line) => /^\d+\.\s/.test(line.trim())).length;
}

/**
 * Несущие гейты по списку §8.1.
 *
 * Список записан диапазонами («1–6, 12–13, 17–19, 21, 23–24, 26–29, 31»),
 * и в манифесте у каждого гейта есть флаг `bearing`. Расхождение здесь
 * означает, что в машинный DoD попал гейт, который проза к нему не относит, —
 * или выпал гейт, который туда относится.
 */
export function parseBearingGates(markdown: string): number[] {
  const lines = sectionLines(markdown, "### 8.1");
  // Список стоит на строке со словом «несущие», а ссылка на
  // `manifest.loadBearingGates` — на следующей: искать надо по первому.
  const line = lines.find((item) => {
    const head = item.replace(/\([^)]*\)/g, " ");
    return /несущие/i.test(head) && /\d/.test(head);
  });
  if (!line) return [];
  // Скобки убираем: в них пояснения («машинный agent-DoD»), а список гейтов
  // стоит между ними.
  const head = line.replace(/\([^)]*\)/g, " ");
  const gates: number[] = [];
  const pattern = /(\d+)\s*[–—-]\s*(\d+)|(\d+)/g;
  let match = pattern.exec(head);
  while (match) {
    if (match[1]) {
      const from = Number(match[1]);
      const to = Number(match[2]);
      for (let id = from; id <= to; id += 1) gates.push(id);
    } else if (match[3]) {
      gates.push(Number(match[3]));
    }
    match = pattern.exec(head);
  }
  return gates;
}

/** Значение поля нормы: у нормы может быть число или объект с полями. */
function normField(budgets: Budgets, norm: string, field: string): unknown {
  const entry = budgets.norms[norm];
  if (!entry) return undefined;
  const value = entry.value;
  if (value && typeof value === "object") {
    return (value as Record<string, unknown>)[field];
  }
  return value;
}

/**
 * Проверка расхождения прозы и кода.
 *
 * Возвращает список нарушений: пустой список — код и проза говорят одно и то
 * же.
 */
export function checkDocCodeDivergence(): string[] {
  const out: string[] = [];
  const constitutionPath = join(repoRoot(), "docs", "architecture", "ARCHITECTURE_PROMPT.md");
  if (!existsSync(constitutionPath)) {
    return ["конституция не найдена: docs/architecture/ARCHITECTURE_PROMPT.md"];
  }

  const markdown = readFileSync(constitutionPath, "utf8");
  const manifest = readRegistry<Manifest>("manifest.json");
  const budgets = readRegistry<Budgets>("budgets.json");

  const docGates = parseGateCatalog(markdown);
  if (docGates.length === 0) {
    out.push("в конституции не найден каталог гейтов (§8.1)");
  }

  const docIds = docGates.map((gate) => gate.id);
  const manifestIds = manifest.gates.map((gate) => gate.id);
  for (const id of docIds) {
    if (!manifestIds.includes(id)) {
      out.push(`гейт ${id}: есть в конституции (§8.1), нет в манифесте`);
    }
  }
  for (const id of manifestIds) {
    if (!docIds.includes(id)) {
      out.push(`гейт ${id}: есть в манифесте, нет в конституции (§8.1)`);
    }
  }

  for (const docGate of docGates) {
    const gate = manifest.gates.find((item) => item.id === docGate.id);
    if (!gate) continue;
    if (gate.level !== docGate.level) {
      out.push(
        `гейт ${docGate.id} (${docGate.title}): уровень в конституции «${docGate.level}», в манифесте «${gate.level}»`
      );
    }
  }

  const invariants = countNumbered(markdown, "### 15.1");
  if (invariants !== manifest.invariants.length) {
    out.push(
      `инварианты: в конституции ${invariants} (§15.1), в манифесте ${manifest.invariants.length}`
    );
  }

  const watchers = countNumbered(markdown, "### 8.2");
  const manifestWatchers = manifest.watchers?.length ?? 0;
  if (watchers !== manifestWatchers) {
    out.push(
      `тесты-сторожи рантайма: в конституции ${watchers} (§8.2), в манифесте ${manifestWatchers}`
    );
  }

  const docBearing = [...parseBearingGates(markdown)].sort((a, b) => a - b);
  const manifestBearing = manifest.gates
    .filter((gate) => gate.bearing)
    .map((gate) => gate.id)
    .sort((a, b) => a - b);
  if (docBearing.length > 0 && docBearing.join(",") !== manifestBearing.join(",")) {
    out.push(
      `несущие гейты: в конституции ${docBearing.join(",")} (§8.1), в манифесте ${manifestBearing.join(",")}`
    );
  }

  for (const anchor of NUMERIC_ANCHORS) {
    const gate = docGates.find((item) => item.id === anchor.gate);
    if (!gate) {
      out.push(`якорь гейта ${anchor.gate}: гейт не найден в каталоге §8.1`);
      continue;
    }
    if (!gate.row.includes(anchor.docText)) {
      out.push(
        `гейт ${anchor.gate}: в конституции нет «${anchor.docText}» — норма разошлась с прозой`
      );
    }
    const value = normField(budgets, anchor.norm, anchor.field);
    if (value !== anchor.expected) {
      out.push(
        `гейт ${anchor.gate}: норма ${anchor.norm}.${anchor.field} = ${String(value)}, в конституции ${anchor.expected}`
      );
    }
  }

  return out;
}
