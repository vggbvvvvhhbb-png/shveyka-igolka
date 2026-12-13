"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  GarmentIdSchema,
  type GarmentId,
  type PatternPiece,
  type QcIssue,
  type SeamInterface,
} from "@shveyka/core/pattern/contracts";
import type { MockupPlan } from "@shveyka/core/mockup/contracts";
import { DEFAULT_SEAM_ALLOWANCE_MM } from "@shveyka/core/registry/norms";
import { btnCls, btnGhostCls, Card, NumberField, SelectField } from "@/components/ui";
import { PatternCanvas } from "../PatternCanvas";
import { SeamGraphInspector } from "../SeamGraphInspector";

/**
 * Комплект макета: три выбранных изделия, протокол проверок и журнал.
 *
 * Страница отвечает на вопрос «что мне делать с макетом» и держит три вещи
 * рядом: измерение (что получилось), протокол (что проверять) и журнал (что
 * оказалось не так). Всё, что не измерено, показано как «не измерено», а не
 * как «всё в порядке».
 *
 * Сборка идёт на сервере: драфт FreeSewing тяжёлый, а PDF с русскими
 * подписями требует серверного шрифта.
 */

/**
 * Ключ изделия для спецификации инспектора.
 *
 * Каталоговое изделие («jacket», «trousers») идёт как есть; шаблон поставщика
 * (FreeSewing: brian, jaeger) своего рецепта в каталоге не имеет, поэтому для
 * него ключ — «custom».
 */
function garmentForSpec(designId: string): GarmentId | "custom" {
  const key = designId.split(":").pop() ?? designId;
  const parsed = GarmentIdSchema.safeParse(key);
  return parsed.success ? parsed.data : "custom";
}

/** Что приходит с `/api/mockup`. */
type DesignRecord = {
  id: string;
  label: string;
  source: string;
  attribution: string;
  pieces: number;
  assemblySteps: number;
  assemblySource: "seam-graph" | "not-derived";
  cutMaterials: number;
  fabricLengthMm: number;
  patternPages: number;
  kitPages: number;
  totalPages: number;
  checklistItems: number;
  blockers: string[];
  warnings: string[];
  ready: boolean;
};

/** Проверка протокола. */
type Check = {
  id: string;
  stage: string;
  title: string;
  how: string;
  expected: string;
  blocking: boolean;
};

/** Каталог комплектов и протокола. */
type Catalog = {
  selection: { decidedBy: string; decidedAt: string; note: string };
  designs: DesignRecord[];
  protocol: Check[];
  stageLabels: Record<string, string>;
};

/** Поле формы мерок поставщика. */
type SupplierField = {
  key: string;
  label: string;
  hint?: string;
  unit: "mm" | "degree";
  required: boolean;
};

/** Основа из `/api/studio/supplier`. */
type SupplierBase = {
  templateId: string;
  templateLabel: string;
  garmentLabel: string;
  attribution: string;
  fields: SupplierField[];
};

/** Запись журнала. */
type JournalEvent = {
  id: string;
  stage: string;
  verdict: string;
  note: string;
  measured: Record<string, number>;
  delta: Record<string, number>;
  createdAt: string;
};

/** Свод по журналу. */
type JournalReport = {
  observations: number;
  passed: number;
  issues: number;
  blocked: number;
  issuesByStage: Record<string, number>;
};

/** Ответ сборки комплекта. */
type KitResponse = {
  plan?: MockupPlan;
  pieces?: PatternPiece[];
  seams?: SeamInterface[];
  pages?: number;
  kitPages?: number;
  error?: string;
  missing?: string[];
};

/** Мерка в градусах показывается как есть, миллиметры — в сантиметрах. */
function toDisplay(unit: "mm" | "degree", value: number): number {
  if (!Number.isFinite(value)) return Number.NaN;
  return unit === "degree" ? value : value / 10;
}

/** Обратное преобразование: из формы в словарь поставщика. */
function fromDisplay(unit: "mm" | "degree", value: number): number {
  if (!Number.isFinite(value)) return Number.NaN;
  return unit === "degree" ? value : Math.round(value * 10);
}

/** Подпись вердикта. */
const VERDICT_LABELS: Record<string, string> = {
  ok: "прошло",
  issue: "есть проблема",
  blocked: "мешает",
};

/** Преобразует статус макета в замечания QC для графа швов. */
function planStatusToQcIssues(plan: MockupPlan): QcIssue[] {
  const issues: QcIssue[] = [];

  // Помехи макета — как ошибка конструкции.
  for (const item of plan.status.blockers) {
    issues.push({
      level: "error",
      code: "SEAM_MISMATCH",
      human: item,
      pieces: [],
    });
  }

  // Предупреждения макета — как предупреждения конструкции.
  for (const item of plan.status.warnings) {
    issues.push({
      level: "warn",
      code: "SEAM_GRAPH_INCOMPLETE",
      human: item,
      pieces: [],
    });
  }

  // Непроверяемое — как «проверить нечем»: предупреждение без ошибки.
  for (const item of plan.status.unverifiable) {
    issues.push({
      level: "warn",
      code: "SEAM_UNVERIFIABLE",
      human: item,
      pieces: [],
    });
  }

  return issues;
}

export function MockupStudio() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [bases, setBases] = useState<SupplierBase[]>([]);
  const [designId, setDesignId] = useState("");
  const [values, setValues] = useState<Record<string, number>>({});
  const [kit, setKit] = useState<KitResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [events, setEvents] = useState<JournalEvent[]>([]);
  const [report, setReport] = useState<JournalReport | null>(null);
  const [journalStage, setJournalStage] = useState("fit");
  const [journalVerdict, setJournalVerdict] = useState("issue");
  const [journalNote, setJournalNote] = useState("");

  /** Каталог комплектов и формы мерок. */
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [catalogResponse, basesResponse] = await Promise.all([
          fetch("/api/mockup"),
          fetch("/api/studio/supplier"),
        ]);
        const catalogData = (await catalogResponse.json().catch(() => null)) as Catalog | null;
        const basesData = (await basesResponse.json().catch(() => null)) as {
          bases?: SupplierBase[];
        } | null;
        if (cancelled) return;
        setCatalog(catalogData);
        const list = basesData?.bases ?? [];
        setBases(list);
        const first = catalogData?.designs?.[0]?.id ?? "";
        if (first) setDesignId(first);
      } catch {
        if (!cancelled) setCatalog(null);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  /** Журнал макета по выбранному изделию. */
  const loadJournal = useCallback(async (id: string) => {
    if (!id) return;
    try {
      const response = await fetch(`/api/mockup/journal?design=${encodeURIComponent(id)}`);
      const data = (await response.json().catch(() => null)) as {
        events?: JournalEvent[];
        report?: JournalReport | null;
      } | null;
      setEvents(data?.events ?? []);
      setReport(data?.report ?? null);
    } catch {
      setEvents([]);
      setReport(null);
    }
  }, []);

  useEffect(() => {
    void loadJournal(designId);
  }, [designId, loadJournal]);

  /** Форма мерок выбранного изделия. */
  const base = useMemo(
    () => bases.find((item) => item.templateId === designId.split(":")[1]) ?? null,
    [bases, designId]
  );

  /** Мерки, которых не хватает: без них комплект не собрать. */
  const missing = useMemo(() => {
    if (!base) return [] as string[];
    return base.fields
      .filter((field) => field.required)
      .filter((field) => {
        const value = values[field.key];
        return typeof value !== "number" || !Number.isFinite(value);
      })
      .map((field) => field.key);
  }, [base, values]);

  /** Смена изделия: мерки и комплект от прошлого изделия не подходят. */
  const changeDesign = useCallback((value: string) => {
    setDesignId(value);
    setValues({});
    setKit(null);
    setError(null);
  }, []);

  /** Сборка комплекта. */
  async function build() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/mockup/kit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ designId, measurements: values }),
      });
      const data = (await response.json().catch(() => null)) as KitResponse | null;
      if (!response.ok) {
        setError(data?.error ?? "Не удалось собрать комплект макета.");
        return;
      }
      setKit(data);
    } catch {
      setError("Сервер недоступен. Проверьте соединение.");
    } finally {
      setBusy(false);
    }
  }

  /** Файл комплекта: чертёж, протокол, журнал и калибровочный квадрат. */
  async function download() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/mockup/kit/pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ designId, measurements: values }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "Не удалось собрать файл комплекта.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `maket-${designId.replace(/[^a-z0-9-]/gi, "-")}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось собрать файл комплекта.");
    } finally {
      setBusy(false);
    }
  }

  /** Запись в журнал: что не село и что человек собирается поменять. */
  async function addObservation() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/mockup/journal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          designId,
          stage: journalStage,
          verdict: journalVerdict,
          note: journalNote,
        }),
      });
      const data = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(data?.error ?? "Не удалось записать наблюдение.");
        return;
      }
      setJournalNote("");
      await loadJournal(designId);
    } catch {
      setError("Сервер недоступен. Проверьте соединение.");
    } finally {
      setBusy(false);
    }
  }

  const plan = kit?.plan ?? null;
  const design = catalog?.designs.find((item) => item.id === designId) ?? null;
  const stages = useMemo(() => {
    const labels = catalog?.stageLabels ?? {};
    return Object.keys(labels);
  }, [catalog]);

  return (
    <div className="space-y-6">
      <Card title="Что под макетом">
        <p className="text-sm text-ink-2">
          Макет — единственный судья «село или не село»: зелёная сборка и живая выкройка могут
          расходиться, и проверить это может только тело. Поэтому у изделия под макетом есть
          протокол проверок и журнал: что не село и что вы поменяли.
        </p>
        {catalog?.selection && (
          <p className="text-xs text-ink-3">
            {`Выбор владельца от ${catalog.selection.decidedAt}: ${catalog.selection.note}`}
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          {(catalog?.designs ?? []).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => changeDesign(item.id)}
              className={[
                "rounded-plate border p-4 text-left transition-colors",
                item.id === designId
                  ? "border-thread bg-wash"
                  : "border-hair-2 bg-paper-hi hover:bg-wash",
              ].join(" ")}
            >
              <p className="font-semibold text-ink">{item.label}</p>
              <p className="mt-1 text-xs text-ink-3">
                {`деталей ${item.pieces} · страниц ${item.totalPages} · протокол ${item.checklistItems}`}
              </p>
              <p className="mt-1 text-xs text-ink-3">
                {item.assemblySource === "seam-graph"
                  ? "порядок сборки выведен из графа швов"
                  : "порядок сборки не выведен — по инструкции дизайна"}
              </p>
              {item.blockers.length > 0 && (
                <p className="mt-1 text-xs text-thread">мешает: {item.blockers.length}</p>
              )}
            </button>
          ))}
        </div>
      </Card>

      {base && (
        <Card title="Мерки">
          <p className="text-sm text-ink-2">
            {`Мерки для «${base.garmentLabel}» спрашиваются в словаре поставщика: перевод наших мерок ` +
              `покрывает лишь часть, а подмена дала бы выкройку, которая не сойдётся.`}
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            {base.fields.map((field) => (
              <NumberField
                key={field.key}
                label={field.label}
                value={toDisplay(field.unit, values[field.key] ?? Number.NaN)}
                onChange={(value) =>
                  setValues((current) => ({
                    ...current,
                    [field.key]: fromDisplay(field.unit, value),
                  }))
                }
                suffix={field.unit === "degree" ? "°" : "см"}
                step={field.unit === "degree" ? 1 : 0.5}
                hint={field.hint}
              />
            ))}
          </div>
          {missing.length > 0 && (
            <p className="text-sm text-ink-3">{`Не хватает мерок: ${missing.length}.`}</p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <button className={btnCls} onClick={build} disabled={busy || missing.length > 0}>
              {busy ? "Собираю…" : "Собрать комплект"}
            </button>
            <button
              className={btnGhostCls}
              onClick={download}
              disabled={busy || missing.length > 0}
            >
              Скачать комплект (PDF)
            </button>
          </div>
          {error && <p className="text-sm text-thread">{error}</p>}
        </Card>
      )}

      {plan && (
        <>
          <Card title="Изделие">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-plate border border-hair p-3">
                <p className="text-xs text-ink-3">Деталей</p>
                <p className="text-xl font-semibold text-ink">{plan.pieces.length}</p>
              </div>
              <div className="rounded-plate border border-hair p-3">
                <p className="text-xs text-ink-3">Страниц в файле</p>
                <p className="text-xl font-semibold text-ink">{kit?.pages ?? "—"}</p>
              </div>
              <div className="rounded-plate border border-hair p-3">
                <p className="text-xs text-ink-3">Расход основной ткани</p>
                <p className="text-xl font-semibold text-ink">
                  {`${(
                    (plan.cutPlan.find((item) => item.material === "main")?.lengthMm ?? 0) / 1000
                  ).toFixed(2)} м`}
                </p>
              </div>
            </div>
            <p className="text-xs text-ink-3">{plan.attribution}</p>
            {plan.status.blockers.length > 0 && (
              <ul className="space-y-1 text-sm text-thread">
                {plan.status.blockers.map((item) => (
                  <li key={item}>{`Мешает: ${item}`}</li>
                ))}
              </ul>
            )}
            {plan.status.unverifiable.length > 0 && (
              <ul className="space-y-1 text-xs text-ink-3">
                {plan.status.unverifiable.slice(0, 4).map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
            {kit?.pieces && kit.pieces.length > 0 && (
              <PatternCanvas pieces={kit.pieces} mode="pieces" showDimensions={false} />
            )}
          </Card>

          <Card title="Раскрой">
            <ul className="space-y-2 text-sm text-ink-2">
              {plan.cutPlan.map((item) => (
                <li key={item.material}>
                  {`${item.label}: детали ${item.pieceNumbers.join(", ")} — расход ${(
                    item.lengthMm / 1000
                  ).toFixed(2)} м при ширине ${Math.round(item.fabricWidthMm / 10)} см.`}
                </li>
              ))}
            </ul>
            <table className="w-full text-left text-xs">
              <thead className="text-ink-3">
                <tr>
                  <th className="py-1">Деталь</th>
                  <th className="py-1">Резать</th>
                  <th className="py-1">Размер, мм</th>
                  <th className="py-1">Припуск</th>
                  <th className="py-1">Надсечек</th>
                </tr>
              </thead>
              <tbody>
                {plan.pieces.map((piece) => (
                  <tr key={piece.pieceNumber} className="border-t border-hair">
                    <td className="py-1 text-ink-2">{`${piece.pieceNumber}. ${piece.name}`}</td>
                    <td className="py-1 text-ink-2">
                      {piece.onFold ? "1 по сгибу" : piece.cutCount}
                    </td>
                    <td className="py-1 text-ink-2">{`${piece.widthMm} × ${piece.heightMm}`}</td>
                    <td className="py-1 text-ink-2">{`${piece.seamAllowanceMm} мм`}</td>
                    <td className="py-1 text-ink-2">{piece.notches}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          <Card title="Порядок сборки">
            {plan.assembly.length === 0 ? (
              <p className="text-sm text-ink-3">
                {`Граф швов у этой формы пуст: порядок сборки мы не утверждаем. Шейте по инструкции ` +
                  `дизайна, а свои наблюдения записывайте в журнал ниже.`}
              </p>
            ) : (
              <ol className="space-y-2 text-sm text-ink-2">
                {plan.assembly.map((step) => (
                  <li key={step.order}>
                    {`${step.order}. ${step.title} — детали ${step.pieceNumbers.join(", ")}.`}
                    {step.note && <span className="block text-xs text-ink-3">{step.note}</span>}
                  </li>
                ))}
              </ol>
            )}
          </Card>

          {kit && kit.pieces && kit.pieces.length > 0 && (
            <Card title="Граф швов">
              <SeamGraphInspector
                spec={{
                  garment: garmentForSpec(plan.designId),
                  // Швы берём из комплекта (на сервере с графом швов), иначе
                  // инспектор выведет их сам из seamEdges деталей.
                  seams: kit.seams,
                  silhouette: "straight" as const,
                  waistFinish: "none" as const,
                  dartPlacement: "none" as const,
                  sleeve: "none" as const,
                  collar: "none" as const,
                  closure: "none" as const,
                  lengthMm: 600,
                  easeProfile: "classic" as const,
                  seamAllowanceMm: DEFAULT_SEAM_ALLOWANCE_MM,
                }}
                pieces={kit.pieces}
                qcIssues={planStatusToQcIssues(plan)}
              />
            </Card>
          )}

          <Card title="Протокол макета">
            {stages.map((stage) => (
              <div key={stage} className="space-y-2">
                <p className="text-sm font-semibold text-ink">
                  {catalog?.stageLabels?.[stage] ?? stage}
                </p>
                <ul className="space-y-2">
                  {plan.checklist
                    .filter((check) => check.stage === stage)
                    .map((check) => (
                      <li key={check.id} className="rounded-plate border border-hair p-3">
                        <p className="text-sm text-ink">
                          {`${check.blocking ? "Важно" : "Проверить"}: ${check.title}`}
                        </p>
                        <p className="text-xs text-ink-3">{`Как: ${check.how}`}</p>
                        <p className="text-xs text-ink-3">{`Ожидание: ${check.expected}`}</p>
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </Card>
        </>
      )}

      <Card title="Журнал макета">
        <p className="text-sm text-ink-2">
          {`Записывайте сюда, что не село. Каждая запись — это правка, которую потом можно перенести ` +
            `в профиль.`}
        </p>
        {report && (
          <p className="text-xs text-ink-3">
            {`Записей: ${report.observations}. Прошло: ${report.passed}. Проблем: ${report.issues}. ` +
              `Мешает: ${report.blocked}.`}
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label="Стадия"
            value={journalStage}
            onChange={setJournalStage}
            options={stages.map((stage) => ({
              value: stage,
              label: catalog?.stageLabels?.[stage] ?? stage,
            }))}
          />
          <SelectField
            label="Вердикт"
            value={journalVerdict}
            onChange={setJournalVerdict}
            options={[
              { value: "ok", label: "прошло" },
              { value: "issue", label: "есть проблема" },
              { value: "blocked", label: "мешает" },
            ]}
          />
        </div>
        <label className="block space-y-1">
          <span className="text-sm font-medium text-ink-2">Что не так и что меняете</span>
          <textarea
            className="w-full rounded-plate border border-hair-2 bg-paper px-3 py-2 text-ink"
            rows={3}
            value={journalNote}
            onChange={(event) => setJournalNote(event.target.value)}
          />
        </label>
        <button className={btnCls} onClick={addObservation} disabled={busy}>
          {busy ? "Записываю…" : "Записать в журнал"}
        </button>
        {events.length > 0 ? (
          <ul className="divide-y divide-hair">
            {events.map((event) => (
              <li key={event.id} className="py-2">
                <p className="text-sm text-ink">
                  {`${catalog?.stageLabels?.[event.stage] ?? event.stage}: ${
                    VERDICT_LABELS[event.verdict] ?? event.verdict
                  }`}
                </p>
                {event.note && <p className="text-xs text-ink-2">{event.note}</p>}
                <p className="text-xs text-ink-3">
                  {new Date(event.createdAt).toLocaleString("ru-RU")}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-ink-3">
            {design ? `Записей по «${design.label}» пока нет.` : "Записей пока нет."}
          </p>
        )}
      </Card>
    </div>
  );
}
