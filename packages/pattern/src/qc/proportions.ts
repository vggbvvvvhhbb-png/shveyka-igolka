/**
 * Гейт 21 — статусы сверки пропорций.
 *
 * Пропорция, у которой нет статуса, в выдаче недопустима: сказать «это число
 * правильное» можно только после сверки — с референсом выкройки или с макетом.
 * Пока сверки не было, честный статус — `provisional`, и человек должен об этом
 * знать.
 *
 * Гейт не мешает шить: в обычном режиме это предупреждение. В режиме выпуска
 * то же самое становится ошибкой — до релиза пропорции либо сверяют, либо
 * подтверждают макетом.
 */

import type { QcIssue } from "@shveyka/core/pattern/contracts";
import {
  GARMENT_PROPORTION_GROUPS,
  PROPORTION_GROUPS,
  proportionEntries,
  type ProportionEntry,
  type ProportionGroupId,
} from "../base/tables";

/** Сколько пропорций перечислять в замечании целиком. */
const LIST_LIMIT = 6;

/**
 * Проверка статусов пропорций изделия.
 *
 * `garment` — изделие каталога. У книжных кроёв своей базы нет, поэтому для
 * них проверка молчит: статусы пропорций к книгам не относятся.
 */
export function checkProportionStatuses(
  garment: string,
  options?: { release?: boolean }
): QcIssue[] {
  const groups = GARMENT_PROPORTION_GROUPS[garment];
  if (!groups) return [];

  const entries = proportionEntries(groups);
  const issues: QcIssue[] = [];

  // Пропорция без статуса: в таблицу попало число, о котором никто не сказал.
  const withoutStatus = entries.filter((entry) => !entry.status);
  if (withoutStatus.length > 0) {
    issues.push({
      level: "error",
      code: "PROPORTION_STATUS",
      human:
        `У ${withoutStatus.length} пропорций таблицы базы нет статуса сверки ` +
        `(${withoutStatus.map((entry) => entry.key).join(", ")}). ` +
        `Пропорция без статуса в выдаче недопустима: сказать «это правильное ` +
        `число» можно только после сверки.`,
      pieces: [],
    });
  }

  const provisional = entries.filter((entry) => entry.status === "provisional");
  if (provisional.length === 0) return issues;

  const release = options?.release ?? false;
  for (const [groupId, groupEntries] of groupById(provisional)) {
    const groupTitle = PROPORTION_GROUPS[groupId].title;
    issues.push({
      level: release ? "error" : "warn",
      code: "PROPORTION_UNVERIFIED",
      human:
        `Пропорции «${groupTitle}» (${groupEntries.length}) не сверены с референсом ` +
        `выкройки и без макета: ${listTitles(groupEntries)}. ` +
        (release
          ? `Выпуск изделия заблокирован: до релиза каждую пропорцию нужно сверить ` +
            `с референсом или подтвердить макетом.`
          : `Числа в чертеже рабочие, но подтверждения у них нет.`),
      pieces: [],
    });
  }

  return issues;
}

/** Группировка пропорций по группам таблиц — порядок групп сохраняется. */
function groupById(entries: ProportionEntry[]): Map<ProportionGroupId, ProportionEntry[]> {
  const grouped = new Map<ProportionGroupId, ProportionEntry[]>();
  for (const entry of entries) {
    const list = grouped.get(entry.group) ?? [];
    list.push(entry);
    grouped.set(entry.group, list);
  }
  return grouped;
}

/** Список пропорций по-человечески: первые несколько и «и ещё N». */
function listTitles(entries: ProportionEntry[]): string {
  const titles = entries.map((entry) => entry.title);
  if (titles.length <= LIST_LIMIT) return titles.join("; ");
  return `${titles.slice(0, LIST_LIMIT).join("; ")}; и ещё ${titles.length - LIST_LIMIT}`;
}
