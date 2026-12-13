/**
 * Формы поставщика, которые нельзя выдавать.
 *
 * Пометка живёт в реестре (`registry/supplier-issuability.json`), а не в коде:
 * причина адресована человеку, и она меняется не вместе с логикой сборки.
 * Причина в коде — это литерал припуска, привязанный к одной форме: через
 * четыре формы он размножится, и правка одной формы не тронет остальные.
 *
 * Что делает пометка: она не запрещает сборку (сборка идёт, и гейт видит
 * настоящую ошибку припуска), а добавляет к отчёту заявление с адресом
 * причины. Человек читает «это изделие не выдаётся, потому что …» вместо
 * технического кода, который ничего не говорит.
 *
 * Сторож: `issuability.test.ts` падает, когда помеченное изделие стало
 * собираться чисто. Значит, пометку надо снять — иначе она врёт.
 */

import type { QcIssue } from "@shveyka/core/pattern/contracts";

import registry from "../../../../registry/supplier-issuability.json";

/** Пометка одного изделия: почему его не выдают и что должно измениться. */
export type NotIssuableDesign = {
  /** Название для человека. */
  label: string;
  /** Почему изделие не выдаётся. */
  reason: string;
  /** Измерение, на котором стоит причина. */
  measured: string;
  /** Код ошибки, которым изделие блокируется. */
  blocksOn: string;
  /** Тест-сторож: где проверяется, что пометка ещё нужна. */
  guardTest: string;
  /** Что должно измениться, чтобы пометку сняли. */
  diesWhen: string;
  /** Когда причину пересматривают. */
  reviewBy: string;
};

const designs = registry.designs as Record<string, NotIssuableDesign>;

/**
 * Пометка изделия по шаблону поставщика.
 *
 * `null` — изделие выдаётся (пометки нет или она снята).
 */
export function notIssuableDesign(templateId: string): NotIssuableDesign | null {
  return designs[templateId] ?? null;
}

/**
 * Заявление контролёра о том, что изделие не выдаётся.
 *
 * Уровень — ошибка: файл с таким изделием человек не должен забрать. Но
 * причина здесь не в геометрии, а в том, что геометрия не в порядке, —
 * поэтому текст говорит про изделие, а не про код.
 */
export function notIssuableIssue(templateId: string): QcIssue | null {
  const marked = notIssuableDesign(templateId);
  if (!marked) return null;
  return {
    level: "error",
    code: "NOT_ISSUABLE",
    human:
      `Изделие «${marked.label}» не выдаётся: ${marked.reason} ` +
      `Причина измерена (${marked.measured}). Что должно измениться: ${marked.diesWhen}.`,
    pieces: [],
  };
}
