import type { QcIssue, QcReport } from "@shveyka/core/pattern/contracts";
import { ProvenanceSchema, type Provenance } from "@shveyka/core/pattern/provenance";

/**
 * Гейт provenance (гейт 26, §3.3): у каждой выгрузки есть provenance-бейдж.
 *
 * Проверка стоит на границе выгрузки, а не внутри контролёра геометрии: её
 * дело — не «кривая получилась», а «это вообще выкройка, чьё происхождение
 * известно». Выкройка без provenance выглядит как брак: человек не может
 * понять, по чему она построена, и не может это проверить.
 *
 * Проверка идёт по схеме `ProvenanceSchema`: неполный provenance хуже
 * отсутствующего — он выглядит как заполненный, а на деле ничего не говорит.
 */

/**
 * Замечание контролёра о provenance.
 *
 * Пустой список — provenance есть и он полон.
 */
export function checkProvenance(provenance: Provenance | undefined): QcIssue[] {
  const parsed = ProvenanceSchema.safeParse(provenance);
  if (parsed.success) return [];
  const absent = provenance === undefined;
  return [
    {
      level: "error",
      code: "PROVENANCE_MISSING",
      human: absent
        ? "У выкройки нет provenance: неизвестно, чья это форма и по чему она построена. " +
          "Такой файл выгружать нельзя."
        : "Provenance выкройки заполнен не полностью: неизвестно, чья это форма и по чему она построена. " +
          "Такой файл выгружать нельзя.",
      pieces: [],
    },
  ];
}

/**
 * Отчёт контролёра с гейтом provenance.
 *
 * Возвращает новый отчёт: исходный не трогаем — он описывает геометрию, а
 * бейдж — это про выгрузку.
 */
export function withProvenanceGate(qc: QcReport, provenance: Provenance | undefined): QcReport {
  const issues = [...qc.issues, ...checkProvenance(provenance)];
  return { issues, passed: !issues.some((issue) => issue.level === "error") };
}
