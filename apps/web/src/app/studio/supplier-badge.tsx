import type { Provenance } from "@shveyka/core/pattern/provenance";

/**
 * Бейдж происхождения выкройки (§3.3, гейт 26).
 *
 * Бейдж — не украшение: по нему человек понимает, чья это форма, и может
 * проверить источник сам. Поэтому строка одна и та же, что в PDF: «Основа:
 * FreeSewing …, MIT, мерки ваши».
 *
 * Статус происхождения честный: «форма из корпуса» и «собственная
 * экстраполяция, не сверена с референсом» — это разные вещи, и молчать о
 * разнице нельзя.
 */

/** Как статус происхождения читается по-человечески. */
const STATUS_LABELS: Record<Provenance["status"], string> = {
  corpus: "форма взята из корпуса поставщика",
  composed: "наша композиция поверх чужих компонентов",
  extrapolated: "собственная экстраполяция, не сверена с референсом",
};

export function ProvenanceBadge({
  provenance,
  className,
}: {
  provenance: Provenance;
  className?: string;
}) {
  return (
    <div
      className={["space-y-2 rounded-plate border border-hair bg-paper px-4 py-3", className ?? ""]
        .filter(Boolean)
        .join(" ")}
    >
      <p className="text-sm font-medium text-ink">{provenance.attribution}</p>
      {provenance.instructionsUrl && (
        <p className="text-xs text-ink-3">
          {"Инструкция дизайна: "}
          <a
            className="underline decoration-hair underline-offset-2 hover:decoration-ink-3"
            href={provenance.instructionsUrl}
            target="_blank"
            rel="noreferrer noopener"
          >
            {provenance.instructionsUrl}
          </a>
        </p>
      )}
      <dl className="grid gap-x-4 gap-y-1 text-xs text-ink-3 sm:grid-cols-2">
        <div className="flex gap-2">
          <dt className="text-ink-3">Поставщик:</dt>
          <dd className="text-ink-2">
            {provenance.supplierId} {provenance.supplierVersion}
          </dd>
        </div>
        <div className="flex gap-2">
          <dt className="text-ink-3">Основа:</dt>
          <dd className="text-ink-2">{provenance.baseProgramId}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="text-ink-3">Происхождение:</dt>
          <dd className="text-ink-2">{STATUS_LABELS[provenance.status]}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="text-ink-3">Ключ сборки:</dt>
          <dd className="text-ink-2 font-mono">{provenance.settingsDigest}</dd>
        </div>
      </dl>
    </div>
  );
}
