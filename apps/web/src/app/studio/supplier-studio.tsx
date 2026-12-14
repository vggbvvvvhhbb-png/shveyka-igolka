"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { DesignSpec, PatternPiece, QcReport, GarmentId } from "@shveyka/core/pattern/contracts";
import type { Provenance } from "@shveyka/core/pattern/provenance";
import { btnCls, btnGhostCls, Card, NumberField, SelectField, Check } from "@/components/ui";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { useStudioExportSettings } from "@/lib/studioExportSettings";
import { useStudioDraft } from "@/lib/studioDraft";
import { useStudioShare } from "@/lib/studioShare";
import { useMeasurementValidation } from "@/lib/measurementValidation";
import { useHandleHistory } from "@/lib/useHandleHistory";
import { useStudioPanels } from "@/lib/useStudioPanels";
import { useStudioTrace } from "@/lib/useStudioTrace";
import type { CoverageInfo } from "@/lib/coverage";
import { CoverageStatus, coverageMarker } from "./coverage-status";
import { PatternCanvas } from "./PatternCanvas";
import { ProvenanceBadge } from "./supplier-badge";
import { TraceChat } from "./TraceChat";
import { PrintPreview } from "@/lib/studioPrintPreview";
import { ProjectorCalibration } from "@/lib/projectorCalibration";
import { MethodologyPanel } from "./methodology-panel";
import { SeamGraphInspector } from "./SeamGraphInspector";
import { PatternComparison } from "@/components/PatternComparison";
import { MaterialsPanel } from "./materials-panel";
import { SewingPanel } from "./sewing-panel";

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
  templateId: GarmentId;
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

/** Клавиатурные сокращения для SupplierStudio. */
function useSupplierStudioKeyboardShortcuts(
  handleHistory: ReturnType<typeof import("@/lib/useHandleHistory").useHandleHistory>,
  busy: boolean
) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable) {
        return;
      }
      const isMac = navigator.platform.toUpperCase().includes("MAC");
      const modifier = isMac ? event.metaKey : event.ctrlKey;

      if (modifier && event.key === "z" && !event.shiftKey) {
        event.preventDefault();
        if (handleHistory.canUndo && !busy) {
          handleHistory.undo();
        }
      } else if (modifier && (event.key === "y" || (event.key === "z" && event.shiftKey))) {
        event.preventDefault();
        if (handleHistory.canRedo && !busy) {
          handleHistory.redo();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleHistory, busy]);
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
  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const [showProjectorCalibration, setShowProjectorCalibration] = useState(false);
  const [showComparison, setShowComparison] = useState(false); // eslint-disable-line @typescript-eslint/no-unused-vars
  const [previousPieces, setPreviousPieces] = useState<PatternPiece[]>([]);

  // Панели и размерные подписи — используем общий хук.
  const {
    studioTab,
    setStudioTab,
    dimensionLevel,
    setDimensionLevel,
    focusPieceId,
    setFocusPieceId,
    highlight,
    setHighlight,
  } = useStudioPanels();

  // Трасса работы агентов — используем общий хук.
  const {
    events,
    clearEvents,
    selectedIndex,
    selectEvent,
    highlight: traceHighlight,
  } = useStudioTrace();

  // Комбинированная подсветка: локальная (от панелей) + от трассы.
  const combinedHighlight = useMemo(() => [...new Set([...highlight, ...traceHighlight])], [highlight, traceHighlight]);

  // Настройки экспорта (формат, зеркалирование) — сохраняются в localStorage.
  const [exportSettings, setExportSettings] = useStudioExportSettings();

  // История изменений ручек (undo/redo).
  const handleHistory = useHandleHistory();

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

  // Клавиатурные сокрации: Undo (Ctrl+Z) / Redo (Ctrl+Y) для ручек.
  useSupplierStudioKeyboardShortcuts(handleHistory, busy);

  // Валидация мерок поставщика.
  const { validate: validateSupplierMeasurements, warnings: supplierWarnings } =
    useMeasurementValidation(templateId, values);

  /** Сборка выкройки на сервере. */
  async function build() {
    if (!spec) return;
    // Жёсткая валидация мерок ДО отправки на сервер.
    const validationError = validateSupplierMeasurements();
    if (validationError) {
      setError(validationError);
      return;
    }

    // Если это перестройка (dirty), сохраняем текущие детали для сравнения.
    const isRebuild = pieces.length > 0;
    if (isRebuild) {
      setPreviousPieces(pieces);
    }

    setBusy(true);
    setError(null);
    clearEvents();
    setShowComparison(false);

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

      // Если это была перестройка, показываем сравнение версий.
      if (isRebuild && previousPieces.length > 0 && pieces.length > 0) {
        const changed = pieces.filter(
          (newPiece) => !previousPieces.some((old) => old.id === newPiece.id)
        );
        if (changed.length > 0) {
          setShowComparison(true);
          setHighlight(changed.map((p) => p.id));
        }
      }
    } catch {
      setError("Сервер недоступен. Проверьте соединение.");
    } finally {
      setBusy(false);
    }
  }

  /** Под-компонент для работы с черновиком и шарингом (требует валидный spec). */
  function DraftSharePanel({
    templateId,
    spec,
    values,
    busy,
  }: {
    templateId: GarmentId;
    spec: DesignSpec;
    values: Record<string, number>;
    busy: boolean;
  }) {
    const [draft, saveDraft, clearDraft] = useStudioDraft(templateId, spec, values);
    const [, copyShareUrl] = useStudioShare(templateId, spec, values);

    return (
      <>
        {draft && (
          <div className="mt-3 p-3 rounded-plate border border-gold bg-gold-wash">
            <p className="text-sm font-semibold text-ink">Найден черновик выкройки</p>
            <p className="text-xs text-ink-2">
              {`Сохранён ${new Date(draft.savedAt).toLocaleString("ru-RU")} · основа: ${draft.garment}`}
            </p>
            <div className="flex flex-wrap gap-2 mt-2">
              <button
                className={btnCls}
                onClick={() => {
                  Object.entries(draft.measurements).forEach(([key, value]) => {
                    if (typeof value === "number" && Number.isFinite(value)) {
                      setValues((current) => ({ ...current, [key]: value }));
                    }
                  });
                  if (draft.spec?.seamAllowanceMm) {
                    setAllowanceMm(draft.spec.seamAllowanceMm);
                  }
                  saveDraft({
                    ...draft,
                    savedAt: new Date().toISOString(),
                  });
                }}
                disabled={busy}
              >
                Восстановить
              </button>
              <button className={btnGhostCls} onClick={clearDraft} disabled={busy}>
                Отменить
              </button>
            </div>
          </div>
        )}
        <button
          className={btnGhostCls}
          disabled={busy}
          onClick={copyShareUrl}
          title="Скопировать ссылку на эту выкройку"
        >
          Поделиться
        </button>
      </>
    );
  }

  /**
   * Выгрузка файла.
   *
   * Файл собирает сервер из тех же спецификации и мерок, что и чертёж на
   * экране: иначе картинка и файл разойдутся.
   */
  async function download(format: "a4-butt" | "a4-bleed" | "a0" | "projector", target: "pdf" | "svg" | "dxf" = "pdf") {
    if (!spec) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/studio/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ spec, measurements: values, format, target, mirror: exportSettings.mirror, projectorCalibrationFactor: exportSettings.projectorCalibrationFactor }),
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

  async function downloadFile(format: "a4-butt" | "a4-bleed" | "a0" | "projector", target: "svg" | "dxf") {
    return download(format, target);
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
                <SelectField
                  label="Формат"
                  value={exportSettings.format}
                  onChange={(value) => setExportSettings({ format: value as "a4-butt" | "a4-bleed" | "a0" | "projector" })}
                  options={[
                    { value: "a4-butt", label: "A4, листы встык" },
                    { value: "a4-bleed", label: "A4, в обрез" },
                    { value: "a0", label: "A0" },
                    { value: "projector", label: "Проектор" },
                  ]}
                />
                <button
                  className={btnCls}
                  onClick={() => download(exportSettings.format)}
                  disabled={busy || blockers.length > 0}
                >
                  Скачать PDF
                </button>
                <button
                  className={btnGhostCls}
                  onClick={() => downloadFile(exportSettings.format, "svg")}
                  disabled={busy || blockers.length > 0}
                >
                  SVG
                </button>
                <button
                  className={btnGhostCls}
                  onClick={() => downloadFile(exportSettings.format, "dxf")}
                  disabled={busy || blockers.length > 0}
                >
                  DXF
                </button>
                <Check
                  label="Отразить (проектор)"
                  checked={exportSettings.mirror}
                  onChange={(value) => setExportSettings({ mirror: value })}
                />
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
        {supplierWarnings.length > 0 && (
          <ul className="mt-2 space-y-1 text-xs text-thread">
            {supplierWarnings.map((warning, i) => (
              <li key={i}>{warning}</li>
            ))}
          </ul>
        )}
        {spec && templateId && (
          <DraftSharePanel
            templateId={templateId as GarmentId}
            spec={spec}
            values={values}
            busy={busy}
          />
        )}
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
        <>
          <div className="space-y-2">
            <ErrorBoundary
              errorTitle="Чертёж не загрузился"
              errorMessage="Попробуйте собрать выкройку заново или обновить страницу."
            >
              <PatternCanvas
                pieces={pieces}
                mode="pieces"
                dimensionLevel={dimensionLevel}
                onDimensionLevelChange={setDimensionLevel}
                focusPieceId={focusPieceId ?? undefined}
                highlightPieces={combinedHighlight}
              />
            </ErrorBoundary>
            <p className="text-xs text-ink-3">
              Печатайте без масштабирования: 100%, без «подгонки под страницу». В PDF есть
              калибровочный квадрат 100×100 мм и строка происхождения — проверьте квадрат линейкой до
              раскроя.
            </p>
          </div>

          {/* Экспорт и управление чертежом. */}
          <div className="flex flex-wrap items-center gap-4 mt-4">
            <SelectField
              label="Формат"
              value={exportSettings.format}
              onChange={(value) => setExportSettings({ format: value as "a4-butt" | "a4-bleed" | "a0" | "projector" })}
              options={[
                { value: "a4-butt", label: "A4, листы встык" },
                { value: "a4-bleed", label: "A4, в обрез" },
                { value: "a0", label: "A0" },
                { value: "projector", label: "Проектор" },
              ]}
            />
            <button
              className={btnCls}
              disabled={busy || blockers.length > 0}
              onClick={() => download(exportSettings.format)}
            >
              Скачать PDF
            </button>
            <button
              className={btnGhostCls}
              disabled={busy || blockers.length > 0}
              onClick={() => downloadFile(exportSettings.format, "svg")}
            >
              SVG
            </button>
            <button
              className={btnGhostCls}
              disabled={busy || blockers.length > 0}
              onClick={() => downloadFile(exportSettings.format, "dxf")}
            >
              DXF
            </button>
            <Check
              label="Отразить (проектор)"
              checked={exportSettings.mirror}
              onChange={(value) => setExportSettings({ mirror: value })}
            />
            <button
              className={btnGhostCls}
              disabled={busy || blockers.length > 0 || !pieces.length}
              onClick={() => setShowPrintPreview(true)}
              title="Предпросмотр листов печати"
            >
              Предпросмотр печати
            </button>
            {exportSettings.format === "projector" && (
              <button
                className={btnGhostCls}
                disabled={busy}
                onClick={() => setShowProjectorCalibration(true)}
                title="Калибровка проектора"
              >
                Калибровка проектора
              </button>
            )}
            {/* Undo/Redo для ручек. */}
            {handleHistory.canUndo || handleHistory.canRedo ? (
              <div className="flex items-center gap-1 ml-2 border-l border-hair pl-2">
                <button
                  className={btnGhostCls}
                  disabled={busy || !handleHistory.canUndo}
                  onClick={() => {
                    const entry = handleHistory.undo();
                    if (entry) {
                      // Применяем отмену — обновляем спецификацию
                      console.log("Undo handle:", entry);
                    }
                  }}
                  title="Отменить (Ctrl+Z)"
                >
                  ↶
                </button>
                <button
                  className={btnGhostCls}
                  disabled={busy || !handleHistory.canRedo}
                  onClick={() => {
                    const entry = handleHistory.redo();
                    if (entry) {
                      console.log("Redo handle:", entry);
                    }
                  }}
                  title="Повторить (Ctrl+Y)"
                >
                  ↷
                </button>
                <span className="text-xs text-ink-3">
                  {handleHistory.past.length} / {handleHistory.past.length + handleHistory.future.length}
                </span>
              </div>
            ) : null}
          </div>

          {blockers.length > 0 && (
            <p className="text-sm text-thread">
              Выгрузка заблокирована: {blockers.map((b) => b.human).join(", ")}. Исправьте построение.
            </p>
          )}

          <TraceChat
            events={events}
            selectedIndex={selectedIndex}
            onSelect={selectEvent}
            busy={busy}
            emptyHint="Соберите выкройку — здесь появится ход работы."
          />
        </>
        )}

        {showComparison && previousPieces.length > 0 && (
          <PatternComparison
            beforePieces={previousPieces}
            afterPieces={pieces}
            highlightPieces={combinedHighlight}
            mode="pieces"
            showDimensions={true}
            dimensionLevel={dimensionLevel}
            onDimensionLevelChange={setDimensionLevel}
            showAllowance={true}
            beforeLabel="До перестройки"
            afterLabel="После перестройки"
          />
        )}

        {/* Панели: Лекала, Пошив, Методика, Граф швов. */}
        <Card title="Лекала, пошив, методика и швы">
          <div className="flex flex-wrap gap-2">
            <button
              className={studioTab === "materials" ? btnCls : btnGhostCls}
              onClick={() => setStudioTab("materials")}
            >
              Лекала
            </button>
            <button
              className={studioTab === "sewing" ? btnCls : btnGhostCls}
              onClick={() => setStudioTab("sewing")}
            >
              Пошив
            </button>
            <button
              className={studioTab === "methodology" ? btnCls : btnGhostCls}
              onClick={() => setStudioTab("methodology")}
            >
              Методика
            </button>
            <button
              className={studioTab === "seam-graph" ? btnCls : btnGhostCls}
              onClick={() => setStudioTab("seam-graph")}
            >
              Граф швов
            </button>
          </div>

          {studioTab === "materials" && (
            <MaterialsPanel
              pieces={pieces}
              selectedPieceId={focusPieceId}
              onSelectPiece={(pieceId) => setHighlight([pieceId])}
              onFocusPiece={setFocusPieceId}
            />
          )}

          {studioTab === "sewing" && (
            <SewingPanel
              steps={[]}
              pieces={pieces}
              seams={undefined}
              issues={qc?.issues ?? []}
              onSelectPiece={(pieceId) => setHighlight([pieceId])}
            />
          )}

          {studioTab === "methodology" && (
            <MethodologyPanel pieces={pieces} garmentSource={base?.source ? { book: base.source, chapter: "", page: 0 } : null} />
          )}

          {studioTab === "seam-graph" && spec && (
            <SeamGraphInspector
              spec={spec}
              pieces={pieces}
              qcIssues={qc?.issues ?? []}
            />
          )}
        </Card>

        {/* Предпросмотр печати. */}
        {showPrintPreview && (
          <PrintPreview
            pieces={pieces}
            format={exportSettings.format}
            mirror={exportSettings.mirror}
            title="Предпросмотр печати"
            onClose={() => setShowPrintPreview(false)}
          />
        )}

        {/* Калибровка проектора. */}
        {showProjectorCalibration && (
          <ProjectorCalibration
            onClose={() => setShowProjectorCalibration(false)}
            onCalibrated={(factor) => {
              setExportSettings({ projectorCalibrationFactor: factor });
            }}
          />
        )}
    </Card>
  );
}
