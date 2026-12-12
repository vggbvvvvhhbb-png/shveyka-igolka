import { COVERAGE_VERDICT_LABELS, type CoverageInfo, type CoverageVerdict } from "@/lib/coverage";

/**
 * Статус покрытия графом швов.
 *
 * Показывает, что известно о проверке выбранной формы — до того, как человек
 * потратит время на сборку. Зелёного «проверено» здесь не бывает: у формы,
 * у которой швов между деталями нет, проверять нечего, и называть её
 * проверенной было бы враньём.
 *
 * Панель ничего не знает про студию: числа приходят пропсом из реестра.
 */

/** Короткая пометка для списка основ: «проверить нечем». */
export function coverageMarker(coverage: CoverageInfo | null | undefined): string {
  if (!coverage) return "не измерено";
  return COVERAGE_VERDICT_LABELS[coverage.verdict];
}

/** Процент по-русски: «17,6 %», «100 %». */
export function percentText(value: number): string {
  const scaled = value * 100;
  const text = Number.isInteger(scaled) ? String(scaled) : scaled.toFixed(1).replace(".", ",");
  return `${text}\u00a0%`;
}

/** Что измерено о форме — одной строкой. */
function measuredLine(coverage: CoverageInfo): string {
  // После «из N» счёт идёт родительным падежом: «3 из 4 деталей».
  return `Швами связано ${coverage.attached} из ${coverage.pieces} деталей (${percentText(
    coverage.coverage
  )}).`;
}

/** Что из этого следует для человека — по-человечески, без уменьшительных. */
const VERDICT_EXPLANATIONS: Record<CoverageVerdict, string> = {
  verified: "Все детали пришиты к чему-то: граф швов полный, сборку изделия проверить можно.",
  partial:
    "Часть деталей ни к чему не пришита: граф швов неполный, у остальных деталей сборку проверить нечем.",
  unverified:
    "Швов между деталями нет: проверить, сойдётся ли вещь, нечем. Чертёж построен, но гарантии, что изделие соберётся, нет.",
};

/** Панель «Проверка сборки». */
export function CoverageStatus({ coverage }: { coverage: CoverageInfo | null }) {
  if (!coverage) {
    return (
      <div className="rounded-plate border border-hair bg-wash px-4 py-3">
        <p className="text-sm font-medium text-ink">Проверка сборки: не измерено</p>
        <p className="mt-1 text-sm text-ink-2">
          В реестре нет записи об этой форме, поэтому назвать её проверенной мы не можем. Чертёж
          будет построен, но гарантии, что изделие соберётся, не будет.
        </p>
      </div>
    );
  }

  const verdict = coverage.verdict;
  const downgraded = verdict !== "verified";

  return (
    <div
      className={[
        "rounded-plate border px-4 py-3",
        downgraded ? "border-hair-2 bg-wash" : "border-hair bg-paper-hi",
      ].join(" ")}
    >
      <p className="text-sm font-medium text-ink">
        {`Проверка сборки: ${COVERAGE_VERDICT_LABELS[verdict]}`}
      </p>
      <p className="mt-1 text-sm text-ink-2">{measuredLine(coverage)}</p>
      <p className="mt-1 text-sm text-ink-2">{VERDICT_EXPLANATIONS[verdict]}</p>
      <p className="mt-1 text-xs text-ink-3">{`Замер: ${coverage.note}`}</p>
    </div>
  );
}
