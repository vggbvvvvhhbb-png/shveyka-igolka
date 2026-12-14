"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  applyScaleToMeasurements,
  changedPieceIds,
  detectGarmentKey,
  gradeScales,
  measurementFlags,
  measurementFormFor,
  nearestScaleSize,
  sizeFromMeasurement,
  type DesignSpec,
  type DraftingPlan,
  type DraftingProgram,
  type PatternPiece,
  type QcReport,
  type Trace,
  getMeasurementsFromSizeTable,
  HEIGHTS,
  SIZES,
  type Gender,
  type SizeTableKey,
  DEFAULT_SEAM_ALLOWANCE_MM,
} from "@shveyka/core";
import type { Provenance } from "@shveyka/core/pattern/provenance";
import { RECIPES } from "@shveyka/pattern/client";
import { btnCls, btnGhostCls, Card, NumberField, SelectField, Check } from "@/components/ui";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { useStudioExportSettings } from "@/lib/studioExportSettings";
import { useStudioPanels } from "@/lib/useStudioPanels";
import { useStudioTrace } from "@/lib/useStudioTrace";
import { MaterialsPanel } from "./materials-panel";
import { MethodologyPanel } from "./methodology-panel";
import { PatternCanvas } from "./PatternCanvas";
import { opensMethodology, provenanceFromEvents } from "./provenance";
import { SewingPanel, type SeamCatalogEntry } from "./sewing-panel";
import { ProvenanceBadge } from "./supplier-badge";
import { TraceChat } from "./TraceChat";

/**
 * Выкройка по замыслу: человек пишет словами, что хочет сшить, и получает
 * выкройку, посчитанную по его меркам.
 *
 * Здесь всё, что человек делает руками: описывает изделие, проверяет мерки и
 * смотрит результат. Сборка делает сервер — ключи модели в браузере не
 * появляются никогда.
 *
 * Чертёж рисуется тем же канвасом, что и в студии: детали приходят в
 * готовом формате, поэтому на экране и в PDF это одна и та же выкройка.
 *
 * ## Чертёж всегда показывает своё состояние
 *
 * Главный вопрос человека после правки мерок: «обновился чертёж или нет».
 * Ответ здесь явный: пока мерки менялись, а чертёж не перестроен, горит
 * метка «Чертёж устарел» и доступна кнопка «Перестроить чертёж». Само
 * перестроение не вызывает модель: план остаётся тем же, меняются только
 * числа — поэтому оно быстрое и всегда даёт один и тот же результат.
 */

/** Ответ сервера. */
type IntentResponse = {
  trace?: Trace[];
  plan?: DraftingPlan | null;
  program?: DraftingProgram | null;
  qc?: QcReport | null;
  pieces?: PatternPiece[] | null;
  provenance?: Provenance | null;
  failure?: string | null;
  error?: string;
};

/** Ответ перестроения. */
type RebuildResponse = {
  pieces?: PatternPiece[] | null;
  qc?: QcReport | null;
  program?: DraftingProgram | null;
  garmentLabel?: string;
  provenance?: Provenance | null;
  version?: number;
  pdfUrl?: string;
  error?: string;
};

/** Мерки по умолчанию — те же, что и в студии, в сантиметрах. */
const DEFAULTS: Record<string, number> = {
  waist: 70,
  hip: 98,
  bust: 90,
  waistToKnee: 45,
};

/** Время в подписи версии: час и минута. */
function timeLabel(): string {
  return new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
}

export function IntentClient() {
  const [intent, setIntent] = useState("");

  // Таблица размеров: пол, рост, размер — вместо ручных замеров.
  const [gender, setGender] = useState<Gender>("men");
  const [heightCm, setHeightCm] = useState<number>(176);
  const [size, setSize] = useState<number>(50);

  // Мерки в миллиметрах: так их считает рецепт и так их видит контролёр.
  const [measurements, setMeasurements] = useState<Record<string, number>>(() => ({
    waist: DEFAULTS.waist * 10,
    hip: DEFAULTS.hip * 10,
    bust: DEFAULTS.bust * 10,
    waistToKnee: DEFAULTS.waistToKnee * 10,
  }));
  const [easeProfile, setEaseProfile] = useState<DesignSpec["easeProfile"]>("classic");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Ход работы агентов и детали, к которым относится выбранное событие.
  const {
    events,
    pushEvent: tracePushEvent,
    clearEvents,
    selectedIndex,
    selectEvent: traceSelectEvent,
    highlight: traceHighlight,
  } = useStudioTrace();

  const [pieces, setPieces] = useState<PatternPiece[]>([]);
  const [qc, setQc] = useState<QcReport | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  // Откуда взялась выкройка: показывается бейджем рядом с чертежом (§3.3).
  // Имя отличается от `provenance` методики: это разные provenance — происхождение
  // формы и происхождение методики.
  const [patternProvenance, setPatternProvenance] = useState<Provenance | null>(null);

  // План постройки: он нужен, чтобы перестроить чертёж без обращения к модели.
  const [plan, setPlan] = useState<DraftingPlan | null>(null);
  // Версия чертежа и время её сборки.
  const [version, setVersion] = useState<number | null>(null);
  const [builtAt, setBuiltAt] = useState<string | null>(null);
  // Чертёж устарел: мерки или посадка изменились после сборки.
  const [dirty, setDirty] = useState(false);

  // Панели и размерные подписи — используем общий хук.
  const {
    studioTab,
    setStudioTab,
    dimensionLevel,
    setDimensionLevel,
    focusPieceId,
    setFocusPieceId,
    highlight: panelHighlight,
    setHighlight: setPanelHighlight,
  } = useStudioPanels();

  // Комбинированная подсветка: локальная (от панелей) + от трассы.
  const combinedHighlight = useMemo(
    () => [...new Set([...panelHighlight, ...traceHighlight])],
    [panelHighlight, traceHighlight]
  );

  // Настройки экспорта (формат, зеркалирование) — сохраняются в localStorage.
  const [exportSettings, setExportSettings] = useStudioExportSettings();

  // Синхронизируем mirror с настройками экспорта (как в StudioClient).
  const [mirror, setMirror] = useState(false);
  useEffect(() => {
    setMirror(exportSettings.mirror);
  }, [exportSettings.mirror]);
  useEffect(() => {
    setExportSettings({ mirror });
  }, [mirror, setExportSettings]);

  /**
   * Названия швов каталога.
   *
   * Показывать шов нужно настоящим: человек откроет страницу шва и сверяет.
   * Каталог лежит в базе, поэтому названия приходят с сервера.
   */
  const [seamCatalog, setSeamCatalog] = useState<SeamCatalogEntry[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadSeams() {
      try {
        const response = await fetch("/api/studio/pattern");
        if (!response.ok) return;
        const data = (await response.json()) as { seams?: SeamCatalogEntry[] };
        if (!cancelled) setSeamCatalog(data.seams ?? []);
      } catch {
        // Каталог швов недоступен: панель «Пошив» покажет это честно.
        if (!cancelled) setSeamCatalog(null);
      }
    }
    void loadSeams();
    return () => {
      cancelled = true;
    };
  }, []);

  // Источники построения: из трассы, без отдельного запроса.
  const provenance = useMemo(() => provenanceFromEvents(events), [events]);

  /**
   * Изделие, о котором говорит замысел.
   *
   * Пока плана нет, изделие определяется по словам: человек описал брюки —
   * значит, спрашиваем брючные мерки, а не обхват груди.
   */
  const garmentKey = plan?.garmentKey ?? detectGarmentKey(intent);
  const form = useMemo(() => measurementFormFor(garmentKey), [garmentKey]);

  // Дефолтные мерки для брюк: подставляются при первом появлении слова «брюки»
  // в замысле, чтобы поля не были пустыми. Значения в мм (реалистичные для мужчин).
  useEffect(() => {
    if (garmentKey === "trousers") {
      setMeasurements((current) => {
        const hasTrouserMeasures =
          typeof current.trouserFrontLength === "number" &&
          typeof current.trouserKneeLength === "number" &&
          typeof current.trouserBottomWidth === "number" &&
          typeof current.trouserCrotchDepth === "number";
        if (hasTrouserMeasures) return current;
        return {
          ...current,
          trouserFrontLength: 1050, // 105 см — длина переда
          trouserKneeLength: 520, // 52 см — длина до колена
          trouserBottomWidth: 580, // 58 см — ширина низа в сложенном виде
          trouserCrotchDepth: 270, // 27 см — глубина сидения
        };
      });
    }
  }, [garmentKey]);

  // Автозаполнение мерок из таблицы размеров при смене пола/роста/размера.
  // Срабатывает для брюк: заполняет пустые И нереалистичные значения.
  useEffect(() => {
    if (garmentKey !== "trousers") return;
    const tableKey = "trousers" as SizeTableKey;
    const preset = getMeasurementsFromSizeTable(tableKey, gender, heightCm, size);
    if (!preset) return;
    setMeasurements((current) => ({
      ...current,
      // Перезаписываем, если значения нет ИЛИ оно нереалистично (ниже минимума архетипа)
      ...Object.fromEntries(
        Object.entries(preset).filter(([key]) => {
          const currentVal = current[key];
          if (typeof currentVal !== "number" || !Number.isFinite(currentVal)) return true;
          // Минимумы архетипов (в мм)
          const minima: Record<string, number> = {
            trouserFrontLength: 300,
            trouserKneeLength: 200,
            trouserCrotchDepth: 100,
            trouserBottomWidth: 100,
          };
          return currentVal < (minima[key] ?? 0);
        })
      ),
    }));
  }, [garmentKey, gender, heightCm, size]);

  /**
   * Шаги пошива.
   *
   * Их знает рецепт изделия: у брюк порядок сборки описан, у изделия «по
   * замыслу» без рецепта — нет. Тогда панель «Пошив» говорит об этом прямо.
   */
  const recipe = garmentKey ? RECIPES[garmentKey] : undefined;
  const sewingSteps = useMemo(() => recipe?.steps ?? [], [recipe]);

  /** Мерки, которые уходят на сервер: только заполненные. */
  const measured = useMemo(() => {
    const result: Record<string, number> = {};
    for (const [key, value] of Object.entries(measurements)) {
      if (typeof value === "number" && Number.isFinite(value)) result[key] = value;
    }
    return result;
  }, [measurements]);

  /** Мягкие подсказки по меркам: они не мешают сборке, а предупреждают. */
  const flags = useMemo(() => measurementFlags(measured, garmentKey), [measured, garmentKey]);

  /** Предупреждения для брючных мерок: нереалистичные значения в см. */
  const trouserWarning = useCallback((key: string, cmValue: number): string | undefined => {
    if (!Number.isFinite(cmValue)) return undefined;
    switch (key) {
      case "trouserFrontLength":
        if (cmValue < 80)
          return "Длина переда меньше 80 см — это очень короткие брюки. Проверьте мерку.";
        if (cmValue > 130)
          return "Длина переда больше 130 см — это очень длинные брюки. Проверьте мерку.";
        break;
      case "trouserKneeLength":
        if (cmValue < 35) return "Длина до колена меньше 35 см — мерку сняли выше колена?";
        if (cmValue > 70) return "Длина до колена больше 70 см — проверьте мерку.";
        break;
      case "trouserBackLength":
        if (cmValue < 80) return "Длина центра спинки меньше 80 см — проверьте мерку.";
        if (cmValue > 135) return "Длина центра спинки больше 135 см — проверьте мерку.";
        break;
      case "trouserCrotchDepth":
        if (cmValue < 18) return "Глубина сидения меньше 18 см — слишком мало, проверьте мерку.";
        if (cmValue > 40) return "Глубина сидения больше 40 см — слишком много, проверьте мерку.";
        break;
      case "trouserBottomWidth":
        if (cmValue < 30) return "Ширина низа меньше 30 см — слишком узко для классических брюк.";
        if (cmValue > 90) return "Ширина низа больше 90 см — слишком широко, проверьте мерку.";
        break;
      case "trouserInseamLength":
        if (cmValue < 35) return "Внутренний шаг меньше 35 см — проверьте мерку.";
        if (cmValue > 110) return "Внутренний шаг больше 110 см — проверьте мерку.";
        break;
    }
    return undefined;
  }, []);

  /** Жёсткая валидация мерок брюк: блокирует отправку, если значения ниже минимумов архетипов. */
  const validateTrouserMeasurements = useCallback((m: Record<string, number>): string | null => {
    const checks: Array<{ key: string; minMm: number; label: string }> = [
      { key: "trouserFrontLength", minMm: 300, label: "Длина переда" },
      { key: "trouserKneeLength", minMm: 200, label: "Длина до колена" },
      { key: "trouserCrotchDepth", minMm: 100, label: "Глубина сидения" },
      { key: "trouserBottomWidth", minMm: 100, label: "Ширина низа" },
    ];
    for (const { key, minMm, label } of checks) {
      const val = m[key];
      if (typeof val !== "number" || !Number.isFinite(val)) {
        return `${label} не указана. Выберите пол/рост/размер или введите вручную.`;
      }
      if (val < minMm) {
        return `${label}: ${Math.round(val / 10)} см — меньше минимума ${minMm / 10} см. Исправьте или выберите из таблицы размеров.`;
      }
    }
    // backLengthMm считается автоматически из frontLengthMm + 38 мм, но проверим если передали
    const backVal = m.trouserBackLength;
    if (typeof backVal === "number" && Number.isFinite(backVal) && backVal < 300) {
      return `Длина центра спинки: ${Math.round(backVal / 10)} см — меньше минимума 30 см.`;
    }
    return null;
  }, []);

  /** Чертёж устарел по-настоящему: мерки менялись, а перестроения не было. */
  const stale = dirty && plan !== null && pieces.length > 0;

  /** Правка мерки: значение приходит в сантиметрах, храним в миллиметрах. */
  const setMeasure = useCallback((key: string, cmValue: number) => {
    setMeasurements((current) => ({
      ...current,
      [key]: Number.isFinite(cmValue) ? Math.round(cmValue * 10) : Number.NaN,
    }));
    setDirty(true);
  }, []);

  /** Смена посадки — тоже меняет чертёж. */
  const changeEase = useCallback((value: DesignSpec["easeProfile"]) => {
    setEaseProfile(value);
    setDirty(true);
  }, []);

  // Тост живёт несколько секунд: он здоровается и уходит, а не висит.
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  /** Клик по событию трассы: подсветить детали, о которых оно говорит. */
  const selectEvent = useCallback(
    (index: number) => {
      traceSelectEvent(index);
      const event = events[index];
      if (!event) return;
      // Событие с источниками открывает методику: человек спросил «на чём
      // построено», и ответ должен быть на экране.
      if (opensMethodology(event)) setStudioTab("methodology");
    },
    [events, traceSelectEvent]
  );

  /** Сборка выкройки по замыслу: здесь работает модель. */
  async function build() {
    if (intent.trim().length === 0) {
      setError("Напишите, что хотите сшить: например «юбка в пол с оборками».");
      return;
    }

    // Жёсткая валидация мерок брюк ДО отправки на сервер.
    // Архетипы требуют: frontLengthMm >= 300, kneeLengthMm >= 200, backLengthMm >= 300.
    if (garmentKey === "trousers") {
      const validationError = validateTrouserMeasurements(measured);
      if (validationError) {
        setError(validationError);
        return;
      }
    }

    setBusy(true);
    setError(null);
    setFailure(null);
    clearEvents();
    setPieces([]);
    setQc(null);
    setPdfUrl(null);
    setPatternProvenance(null);

    try {
      const response = await fetch("/api/studio/intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent, measurements: measured, easeProfile }),
      });
      const data = (await response.json().catch(() => null)) as IntentResponse | null;
      if (!response.ok) {
        setError(data?.error ?? "Не удалось собрать выкройку по замыслу.");
        return;
      }
      // Используем pushEvent для каждого события, чтобы трасса накопилась
      for (const event of data?.trace ?? []) {
        tracePushEvent(event);
      }
      setPieces(data?.pieces ?? []);
      setQc(data?.qc ?? null);
      setPatternProvenance(data?.provenance ?? null);
      setFailure(data?.failure ?? null);
      setPlan(data?.plan ?? null);
      setVersion(1);
      setBuiltAt(timeLabel());
      setDirty(false);
      const done = (data?.trace ?? []).find((event) => event.t === "done");
      setPdfUrl(done && done.t === "done" && done.pdfUrl ? done.pdfUrl : null);
    } catch {
      setError("Сервер недоступен. Проверьте соединение.");
    } finally {
      setBusy(false);
    }
  }

  /**
   * Перестроить чертёж по новым меркам.
   *
   * Модель здесь не участвует: план тот же, меняются только числа. Поэтому
   * перестроение быстрое, бесплатное и даёт ровно тот же результат, который
   * дала бы повторная сборка с нуля.
   */
  async function rebuild() {
    if (!plan) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/studio/intent/rebuild", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan,
          measurements: measured,
          easeProfile,
          version: version ?? 1,
        }),
      });
      const data = (await response.json().catch(() => null)) as RebuildResponse | null;
      if (!response.ok) {
        setError(data?.error ?? "Не удалось перестроить чертёж по новым меркам.");
        return;
      }
      const nextPieces = data?.pieces ?? [];
      // Что именно изменилось: человек должен увидеть, какие детали другие.
      const changed = changedPieceIds(pieces, nextPieces);
      setPieces(nextPieces);
      setQc(data?.qc ?? null);
      setPatternProvenance(data?.provenance ?? patternProvenance);
      const nextVersion = data?.version ?? (version ?? 1) + 1;
      setVersion(nextVersion);
      setBuiltAt(timeLabel());
      setPdfUrl(data?.pdfUrl ? data.pdfUrl : null);
      setPanelHighlight(changed);
      setDirty(false);
      setToast(`Чертёж перестроен: версия ${nextVersion}`);
    } catch {
      setError("Сервер недоступен. Проверьте соединение.");
    } finally {
      setBusy(false);
    }
  }

  /**
   * Спецификация для экспорта: собираем из текущих значений формы.
   */
  const exportSpec = useMemo<DesignSpec | null>(() => {
    if (!garmentKey) return null;
    // Силуэт под изделие: он следует из самого изделия.
    const SILHOUETTE: Record<string, DesignSpec["silhouette"]> = {
      "circle-skirt": "circle",
      "half-circle-skirt": "half-circle",
      "quarter-circle-skirt": "quarter-circle",
      "gored-skirt": "gored-6",
      slip: "straight",
      waist: "straight",
      jacket: "straight",
      nightgown: "aline",
      trousers: "straight",
    };
    // Длина изделия: берем из измеренных мерок (в мм) или дефолт.
    const lengthMm = measured.lengthMm ?? measured.length ?? 600;
    return {
      garment: garmentKey as DesignSpec["garment"],
      silhouette: SILHOUETTE[garmentKey] ?? "straight",
      waistFinish: "band" as DesignSpec["waistFinish"],
      dartPlacement: garmentKey === "slip" ? ("gathered" as DesignSpec["dartPlacement"]) : ("none" as DesignSpec["dartPlacement"]),
      sleeve: "none" as DesignSpec["sleeve"],
      collar: "none" as DesignSpec["collar"],
      closure: "none" as DesignSpec["closure"],
      lengthMm,
      easeProfile: exportSettings.format === "projector" ? "classic" : easeProfile,
      seamAllowanceMm: DEFAULT_SEAM_ALLOWANCE_MM,
    };
  }, [garmentKey, measured, easeProfile, exportSettings.format]);

  /** Выгрузка файла через серверный экспорт. */
  async function downloadFile(
    format: "a4-butt" | "a4-bleed" | "a0" | "projector",
    target: "pdf" | "svg" | "dxf"
  ) {
    if (!exportSpec || pieces.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/studio/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          spec: exportSpec,
          measurements: measured,
          format,
          target,
          mirror: exportSettings.mirror,
          projectorCalibrationFactor: exportSettings.projectorCalibrationFactor,
        }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "Не удалось собрать файл.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `vykroyka-${exportSpec.garment}.${target}`;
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

  return (
    <div className="space-y-6">
      <Card title="Своя выкройка по замыслу">
        <p className="text-sm text-ink-2">
          Опишите изделие своими словами и проверьте мерки: выкройка соберётся по ним, без готовых
          размеров из каталога.
        </p>

        <label className="block space-y-1">
          <span className="text-sm font-medium text-ink-2">Что вы хотите сшить?</span>
          <textarea
            className="w-full rounded-plate border border-hair-2 bg-paper px-3 py-2 text-ink"
            value={intent}
            onChange={(event) => setIntent(event.target.value)}
            placeholder="например: юбка чуть ниже колена, с расклешем и поясом"
            rows={3}
            maxLength={2000}
          />
        </label>

        {/* Таблица размеров: для брюк — выбор пола/роста/размера вместо ручных замеров. */}
        {garmentKey === "trousers" && (
          <div className="space-y-3 p-3 rounded-plate border border-hair-2 bg-paper">
            <p className="text-sm font-medium text-ink-2">
              Не хотите замеряться? Выберите пол, рост и размер — мерки подставятся автоматически.
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <SelectField
                label="Пол"
                value={gender}
                onChange={setGender}
                options={[
                  { value: "men", label: "Мужчины" },
                  { value: "women", label: "Женщины" },
                ]}
              />
              <SelectField
                label="Рост (см)"
                value={String(heightCm)}
                onChange={(v) => setHeightCm(Number(v))}
                options={HEIGHTS.map((h) => ({ value: String(h), label: `${h} см` }))}
              />
              <SelectField
                label="Размер"
                value={String(size)}
                onChange={(v) => setSize(Number(v))}
                options={SIZES.map((s) => ({ value: String(s), label: `${s}` }))}
              />
            </div>
            <p className="text-xs text-ink-3">
              Таблица по ГОСТ 23433-79 для среднего телосложения. Можно поправить любое поле вручную
              ниже.
            </p>
          </div>
        )}

        {/*
          Форма спрашивает ровно те мерки, которые нужны изделию: для брюк это
          восемь мерок главы XX, а обхват груди не спрашивается вовсе.
        */}
        <p className="text-sm font-medium text-ink-2">{`Мерки для изделия: ${form.label}`}</p>

        <div className="grid gap-4 sm:grid-cols-2">
          {form.fields.map((field) => {
            const cmValue = Number.isFinite(measurements[field.key])
              ? measurements[field.key] / 10
              : NaN;
            return (
              <NumberField
                key={field.key}
                label={field.label}
                value={cmValue}
                onChange={(value) => setMeasure(field.key, value)}
                suffix="см"
                step={1}
                hint={field.hint}
                warning={Number.isFinite(cmValue) ? trouserWarning(field.key, cmValue) : undefined}
              />
            );
          })}
          <SelectField
            label="Посадка"
            value={easeProfile}
            onChange={(value) => changeEase(value as DesignSpec["easeProfile"])}
            options={[
              { value: "fitted", label: "Приталенная" },
              { value: "classic", label: "Обычная" },
              { value: "loose", label: "Свободная" },
              { value: "knit", label: "Трикотаж" },
            ]}
          />
        </div>

        {flags.length > 0 && (
          <ul className="space-y-1 text-sm text-ink-3">
            {flags.map((flag) => (
              <li key={flag}>{flag}</li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button className={btnCls} onClick={build} disabled={busy}>
            {busy ? "Собираю…" : "Собрать по замыслу"}
          </button>
          {plan && (
            <button
              className={stale ? btnCls : btnGhostCls}
              onClick={rebuild}
              disabled={busy || !stale}
            >
              {busy ? "Перестраиваю…" : "Перестроить чертёж"}
            </button>
          )}
          {pieces.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 mt-2">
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
                disabled={busy}
                onClick={() => downloadFile(exportSettings.format, "pdf")}
              >
                Скачать PDF
              </button>
              <button
                className={btnGhostCls}
                disabled={busy}
                onClick={() => downloadFile(exportSettings.format, "svg")}
              >
                SVG
              </button>
              <button
                className={btnGhostCls}
                disabled={busy}
                onClick={() => downloadFile(exportSettings.format, "dxf")}
              >
                DXF
              </button>
              <Check
                label="Отразить (проектор)"
                checked={exportSettings.mirror}
                onChange={(value) => setExportSettings({ mirror: value })}
              />
            </div>
          )}
          {pdfUrl && !pieces.length && (
            <a className={btnGhostCls} href={pdfUrl} download>
              Скачать PDF
            </a>
          )}
        </div>

        {stale && (
          <p className="text-sm text-thread">
            Чертёж устарел: мерки изменились, а чертёж ещё старый. Нажмите «Перестроить чертёж».
          </p>
        )}

        {error && <p className="text-sm text-thread">{error}</p>}
        {failure && <p className="text-sm text-thread">{failure}</p>}
      </Card>

      {/*
        Связь с градацией: размер по шкале меняет мерки, а дальше — тот же
        явный путь «мерки изменились → чертёж устарел → перестроить».
      */}
      <GradingCard
        measurements={measured}
        onApply={(next) => {
          setMeasurements((current) => ({ ...current, ...next }));
          setDirty(true);
        }}
      />

      {pieces.length > 0 && (
        <Card title="Чертёж по вашему замыслу">
          {version !== null && (
            <p className="mb-2 text-sm text-ink-2">
              {`Версия ${version}${builtAt ? ` · ${builtAt}` : ""} · талия ${Math.round(
                measured.waist ?? 0
              )} / бёдра ${Math.round(measured.hip ?? 0)}`}
            </p>
          )}
          {/* Бейдж происхождения: чья это форма и по чему она построена (гейт 26). */}
          {patternProvenance && <ProvenanceBadge provenance={patternProvenance} className="mb-3" />}
          <div className={stale ? "opacity-60" : undefined}>
            <ErrorBoundary
              errorTitle="Чертёж не загрузился"
              errorMessage="Попробуйте перестроить выкройку или обновить страницу."
            >
              <PatternCanvas
                pieces={pieces}
                highlightPieces={combinedHighlight}
                mode="pieces"
                dimensionLevel={dimensionLevel}
                onDimensionLevelChange={setDimensionLevel}
                focusPieceId={focusPieceId ?? undefined}
              />
            </ErrorBoundary>
          </div>
          <p className="text-xs text-ink-3">
            Печатайте без масштабирования: 100%, без «подгонки под страницу». В PDF есть
            калибровочный квадрат 100×100 мм — проверьте его линейкой до раскроя.
          </p>
        </Card>
      )}

      {pieces.length > 0 && (
        <Card title="Лекала, пошив и методика">
          <div className="flex flex-wrap gap-2">
            <button
              className={studioTab === "materials" ? btnCls : btnGhostCls}
              onClick={() => setStudioTab("materials")}
            >
              Лекала по материалам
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
              Методика построения
            </button>
          </div>

          {studioTab === "materials" && (
            <MaterialsPanel
              pieces={pieces}
              selectedPieceId={focusPieceId}
              onSelectPiece={(pieceId) => setPanelHighlight([pieceId])}
              onFocusPiece={setFocusPieceId}
            />
          )}

          {studioTab === "sewing" && (
            <SewingPanel
              steps={sewingSteps}
              pieces={pieces}
              seams={seamCatalog ?? undefined}
              issues={qc?.issues ?? []}
              onSelectPiece={(pieceId) => setPanelHighlight([pieceId])}
            />
          )}

          {studioTab === "methodology" && (
            <MethodologyPanel
              pieces={pieces}
              sources={provenance.sources}
              citations={provenance.citations}
              notes={plan?.notes ?? null}
            />
          )}
        </Card>
      )}

      <Card title="Ход работы">
        <TraceChat
          events={events}
          selectedIndex={selectedIndex}
          onSelect={selectEvent}
          busy={busy}
          emptyHint="Опишите изделие и нажмите «Собрать по замыслу» — здесь появится ход работы."
        />
      </Card>

      {qc && qc.issues.length > 0 && (
        <Card
          title="Проверка контролёра"
          accent={qc.issues.some((issue) => issue.level === "error")}
        >
          <ul className="space-y-2 text-sm">
            {qc.issues.map((issue, index) => (
              <li key={`${issue.code}-${index}`}>
                <b>
                  {issue.level === "error"
                    ? "Ошибка"
                    : issue.level === "warn"
                      ? "Внимание"
                      : "Заметка"}
                  :
                </b>{" "}
                {issue.human}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="sticky bottom-3 rounded-plate border border-hair bg-paper px-3 py-2 text-sm text-ink shadow-sm"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

/**
 * Карточка градации: размер по шкале пересчитывает мерки.
 *
 * Шкала меняет только те мерки, которые в ней есть: талию и бёдра. Остальные
 * мерки человека остаются его собственными — иначе градация подменяла бы то,
 * что человек измерил, выдумкой.
 */
function GradingCard({
  measurements,
  onApply,
}: {
  measurements: Record<string, number>;
  onApply: (next: Record<string, number>) => void;
}) {
  // Шкалы с правилами: остальные — ссылки на таблицы без градации.
  const scales = useMemo(
    () => gradeScales().scales.filter((scale) => scale.rules.length > 0 && scale.sizes.length > 0),
    []
  );
  const [scaleId, setScaleId] = useState<string>(scales[0]?.id ?? "");
  const scale = scales.find((item) => item.id === scaleId) ?? null;

  // Текущий размер человека: по талии, а если её нет — по бёдрам.
  const currentSize = useMemo(() => {
    if (!scale) return null;
    const byWaist = sizeFromMeasurement(scale, measurements, "waist");
    const byHip = sizeFromMeasurement(scale, measurements, "hip");
    const size = byWaist ?? byHip;
    if (size === null) return null;
    return nearestScaleSize(scale, size)?.size ?? null;
  }, [measurements, scale]);

  if (!scale) {
    return (
      <Card title="Размер по шкале градации">
        <p className="text-sm text-ink-3">
          В системе нет шкалы с правилами градации: пересчитать мерки по размеру нечем.
        </p>
      </Card>
    );
  }

  return (
    <Card title="Размер по шкале градации">
      <p className="text-sm text-ink-2">
        {`Шкала «${scale.label}». Мерки пересчитываются по правилам шкалы — меняются талия и бёдра,` +
          " остальные мерки остаются вашими."}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="Шкала"
          value={scaleId}
          onChange={setScaleId}
          options={scales.map((item) => ({ value: item.id, label: item.label }))}
        />
        <SelectField
          label="Размер"
          value={String(currentSize ?? "")}
          onChange={(value) => {
            const target = Number(value);
            if (!Number.isFinite(target) || currentSize === null) return;
            onApply(applyScaleToMeasurements(scale, currentSize, target, measurements));
          }}
          options={scale.sizes.map((item) => ({ value: String(item.size), label: item.label }))}
          hint={
            currentSize === null
              ? "Сначала введите талию или бёдра — по ним определяется ваш размер"
              : `Ваш размер по этой шкале: ${currentSize}`
          }
        />
      </div>
    </Card>
  );
}
