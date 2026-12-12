"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { DesignSpec, PatternPiece, QcReport } from "@shveyka/core/pattern/contracts";
import type { Provenance } from "@shveyka/core/pattern/provenance";
import { btnCls, btnGhostCls, Card, NumberField, SelectField } from "@/components/ui";
import type { CoverageInfo } from "@/lib/coverage";
import { type DimensionLevel } from "./canvas-legibility";
import { CoverageStatus, coverageMarker } from "./coverage-status";
import { PatternCanvas } from "./PatternCanvas";
import { ProvenanceBadge } from "./supplier-badge";

/**
 * Выкройка на форме поставщика: словарь мерок поставщика вместо нашего.
 *
 * Форма спрашивает ровно те мерки, которые объявил шаблон поставщика, и в том
 * смысле, в котором их понимает поставщик: обхваты, вертикали и угол наклона
 * плеча. Перевод наших мерок в словарь поставщика покрывает лишь часть, а
 * молчаливая подмена дала бы выкройку, проходящую все проверки и не сшивающуюся.
 *
 * Сборка идёт на сервере: драфт поставщика тяжёлый и синхронный, в браузере
 * его строить нельзя. Бейдж происхождения показывается рядом с чертежом и
 * печатается в PDF.
 *
 * Перед сборкой человек видит, что измерено про проверку этой формы: у формы
 * без швов между деталями проверять нечем, и сказать об этом надо до работы,
 * а не после неё.
 */

/** Поле формы поставщика — как его прислал сервер. */
type SupplierField = {
  key: string;
  label: string;
  hint?: string;
  unit: "mm" | "degree";
  direction: string;
  required: boolean;
};

/** Основа, доступная в студии. */
type SupplierBase = {
  supplierId: string;
  templateId: string;
  templateLabel: string;
  garmentLabel: string;
  garmentClass: string;
  attribution: string;
  fields: SupplierField[];
  derived: string[];
  source: string;
  /** Что измерено про проверку этой формы: ноль означает «проверить нечем». */
  coverage: CoverageInfo | null;
  /** Спецификация, собранная сервером: клиент её не выдумывает. */
  spec: DesignSpec;
};

/** Ответ сервера со сборкой. */
type BuildResponse = {
  spec?: DesignSpec;
  pieces?: PatternPiece[] | null;
  qc?: QcReport | null;
  provenance?: Provenance | null;
  warnings?: string[] | null;
  error?: string;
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

export function SupplierStudio() {
  const [bases, setBases] = useState<SupplierBase[] | null>(null);
  const [templateId, setTemplateId] = useState<string>("");
  const [values, setValues] = useState<Record<string, number>>({});
  const [allowanceMm, setAllowanceMm] = useState(10);
  const [pieces, setPieces] = useState<PatternPiece[]>([]);
  const [qc, setQc] = useState<QcReport | null>(null);
  const [provenance, setProvenance] = useState<Provenance | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dimensionLevel, setDimensionLevel] = useState<DimensionLevel>("bounds");

  // Каталог основ: список приходит с сервера, потому что основа считается
  // годной только там, где есть измеренная матрица возможностей.
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const response = await fetch("/api/studio/supplier");
        if (!response.ok) return;
        const data = (await response.json()) as { bases?: SupplierBase[] };
        if (cancelled) return;
        const list = data.bases ?? [];
        setBases(list);
        if (list.length > 0) setTemplateId(list[0].templateId);
      } catch {
        if (!cancelled) setBases([]);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const base = useMemo(
    () => bases?.find((item) => item.templateId === templateId) ?? null,
    [bases, templateId]
  );

  /** Смена основы: мерки другой основы — другие мерки. */
  const changeBase = useCallback((value: string) => {
    setTemplateId(value);
    setValues({});
    setPieces([]);
    setQc(null);
    setProvenance(null);
    setWarnings([]);
    setError(null);
  }, []);

  /** Правка мерки: значение приходит из формы, хранится в словаре поставщика. */
  const setMeasure = useCallback((key: string, unit: "mm" | "degree", value: number) => {
    setValues((current) => ({ ...current, [key]: fromDisplay(unit, value) }));
  }, []);

  /** Мерки, которые ещё не заполнены: без них сборка невозможна. */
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

  /** Спецификация с текущим припуском: она уходит и на сборку, и на выгрузку. */
  const spec = useMemo<DesignSpec | null>(() => {
    if (!base) return null;
    return { ...base.spec, seamAllowanceMm: allowanceMm };
  }, [base, allowanceMm]);

  /** Сборка выкройки на сервере. */
  async function build() {
    if (!spec) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/studio/supplier", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ spec, measurements: values }),
      });
      const data = (await response.json().catch(() => null)) as BuildResponse | null;
      if (!response.ok) {
        setError(data?.error ?? "Не удалось собрать выкройку на этой основе.");
        return;
      }
      setPieces(data?.pieces ?? []);
      setQc(data?.qc ?? null);
      setProvenance(data?.provenance ?? null);
      setWarnings(data?.warnings ?? []);
    } catch {
      setError("Сервер недоступен. Проверьте соединение.");
    } finally {
      setBusy(false);
    }
  }

  /**
   * Выгрузка файла.
   *
   * Файл собирает сервер из тех же спецификации и мерок, что и чертёж на
   * экране: иначе картинка и файл разойдутся.
   */
  async function download(target: "pdf" | "svg" | "dxf") {
    if (!spec) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/studio/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ spec, measurements: values, target }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "Не удалось собрать файл.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `vykroyka-${base?.templateId ?? "postavshchik"}.${target}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось собрать файл.");
    } finally {
      setBusy(false);
    }
  }

  const blockers = qc?.issues.filter((issue) => issue.level === "error") ?? [];

  return (
    <Card title="Выкройка на форме поставщика">
      <p className="text-sm text-ink-2">
        Основа берётся из корпуса поставщика: мерки спрашиваются в его словаре, а не в нашем. Форма
        поставщика — это чужая методика, поэтому в бейдже и в PDF видно, чья это форма.
      </p>

      {bases === null && <p className="text-sm text-ink-3">Загружаю основы…</p>}
      {bases !== null && bases.length === 0 && (
        <p className="text-sm text-thread">
          Ни одна основа сейчас не доступна: список берётся из измеренной матрицы возможностей, а
          измеренных шаблонов нет.
        </p>
      )}

      {base && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label="Основа"
              value={templateId}
              onChange={changeBase}
              options={(bases ?? []).map((item) => ({
                value: item.templateId,
                // Пометка о проверке — в самом списке: человек должен видеть
                // честный статус до того, как выбрал форму.
                label: `${item.templateLabel} · ${coverageMarker(item.coverage)}`,
              }))}
              hint={base.attribution}
            />
            <NumberField
              label="Припуск на швы"
              value={allowanceMm}
              onChange={(value) => setAllowanceMm(Math.round(value))}
              suffix="мм"
              step={1}
              min={0}
              hint="Припуск считаем мы: у поставщика его по умолчанию нет. На узких деталях чужой формы большой припуск не помещается — тогда выгрузка будет остановлена."
            />
          </div>

          <CoverageStatus coverage={base.coverage ?? null} />

          <p className="text-sm font-medium text-ink-2">
            {`Мерки для основы: ${base.garmentLabel}`}
          </p>

          <div className="grid gap-4 sm:grid-cols-2">
            {base.fields.map((field) => (
              <NumberField
                key={field.key}
                label={field.label}
                value={toDisplay(field.unit, values[field.key] ?? Number.NaN)}
                onChange={(value) => setMeasure(field.key, field.unit, value)}
                suffix={field.unit === "degree" ? "°" : "см"}
                step={field.unit === "degree" ? 1 : 0.5}
                hint={field.hint}
              />
            ))}
          </div>

          {missing.length > 0 && (
            <p className="text-sm text-ink-3">
              {`Не хватает мерок: ${missing.length}. Заполните их — и выкройка соберётся.`}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button className={btnCls} onClick={build} disabled={busy || missing.length > 0}>
              {busy ? "Собираю…" : "Собрать на этой основе"}
            </button>
            {pieces.length > 0 && (
              <>
                <button
                  className={btnGhostCls}
                  onClick={() => download("pdf")}
                  disabled={busy || blockers.length > 0}
                >
                  Скачать PDF
                </button>
                <button
                  className={btnGhostCls}
                  onClick={() => download("svg")}
                  disabled={busy || blockers.length > 0}
                >
                  SVG
                </button>
                <button
                  className={btnGhostCls}
                  onClick={() => download("dxf")}
                  disabled={busy || blockers.length > 0}
                >
                  DXF
                </button>
              </>
            )}
          </div>

          {blockers.length > 0 && (
            <ul className="space-y-1 text-sm text-thread">
              {blockers.map((issue) => (
                <li key={`${issue.code}-${issue.pieces.join(",")}`}>{issue.human}</li>
              ))}
            </ul>
          )}

          {error && <p className="text-sm text-thread">{error}</p>}
        </>
      )}

      {provenance && (
        <>
          <ProvenanceBadge provenance={provenance} />
          {warnings.length > 0 && (
            <ul className="space-y-1 text-xs text-ink-3">
              {warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          )}
        </>
      )}

      {pieces.length > 0 && (
        <div className="space-y-2">
          <PatternCanvas
            pieces={pieces}
            mode="pieces"
            dimensionLevel={dimensionLevel}
            onDimensionLevelChange={setDimensionLevel}
          />
          <p className="text-xs text-ink-3">
            Печатайте без масштабирования: 100%, без «подгонки под страницу». В PDF есть
            калибровочный квадрат 100×100 мм и строка происхождения — проверьте квадрат линейкой до
            раскроя.
          </p>
        </div>
      )}
    </Card>
  );
}
