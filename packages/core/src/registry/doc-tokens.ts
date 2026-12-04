import { readFileSync } from "node:fs";
import { join } from "node:path";

import { getEncoding } from "js-tiktoken";

import { repoRoot } from "./paths";

/**
 * Измерение размера прозы (§13.4).
 *
 * Правило «проза только сокращается» — инвариант, а не пожелание, поэтому оно
 * проверяется измерением: токенизатор `cl100k_base`, список файлов и
 * бюджеты лежат в `registry/budgets.json → settings.docTokens`. Baseline
 * измерен в итерации 0; дальше лимит не растёт.
 *
 * «Раздел» — блок, начинающийся с заголовка `## ` (в конституции это `## §N`).
 * Таблицы по умолчанию не считаются: таблица — это данные, а не проза, и
 * машиночитаемый реестр со временем заменит её целиком.
 */

/** Отчёт по размеру прозы. */
export type DocTokensReport = {
  tokenizer: string;
  /** Всего токенов по всем файлам. */
  total: number;
  /** Токены по файлам. */
  perFile: Record<string, number>;
  /** Токены по разделам: «файл § раздел». */
  perSection: Record<string, number>;
  /** Самый объёмный раздел. */
  worstSection: { key: string; tokens: number } | null;
};

/** Убирает markdown-таблицы: строки, начинающиеся с «|». */
function withoutTables(text: string): string {
  return text
    .split(/\r?\n/)
    .filter((line) => !line.trimStart().startsWith("|"))
    .join("\n");
}

/** Делит текст на разделы по заголовкам `## `. */
export function splitSections(text: string): { title: string; body: string }[] {
  const parts = text.split(/^(## .+)$/m);
  const sections: { title: string; body: string }[] = [];
  for (let i = 1; i < parts.length; i += 2) {
    sections.push({ title: parts[i].trim(), body: `${parts[i]}\n${parts[i + 1] ?? ""}` });
  }
  if (sections.length === 0) return [{ title: "без разделов", body: text }];
  return sections;
}

/**
 * Считает токены прозы по файлам.
 *
 * Файлы читаются от корня репозитория; пути — как в `settings.docTokens.files`.
 */
export function measureDocTokens(
  files: string[],
  options: { tokenizer?: string; countsTables?: boolean } = {}
): DocTokensReport {
  const tokenizer = options.tokenizer ?? "cl100k_base";
  const countsTables = options.countsTables ?? false;
  const encoding = getEncoding(tokenizer as "cl100k_base");

  const perFile: Record<string, number> = {};
  const perSection: Record<string, number> = {};
  let total = 0;

  for (const file of files) {
    const raw = readFileSync(join(repoRoot(), file), "utf8");
    const text = countsTables ? raw : withoutTables(raw);
    const fileTokens = encoding.encode(text).length;
    perFile[file] = fileTokens;
    total += fileTokens;
    for (const section of splitSections(text)) {
      const key = `${file} ${section.title}`;
      perSection[key] = encoding.encode(section.body).length;
    }
  }

  let worstSection: { key: string; tokens: number } | null = null;
  for (const [key, tokens] of Object.entries(perSection)) {
    if (!worstSection || tokens > worstSection.tokens) worstSection = { key, tokens };
  }

  return { tokenizer, total, perFile, perSection, worstSection };
}
