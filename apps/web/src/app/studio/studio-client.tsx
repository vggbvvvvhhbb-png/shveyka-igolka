"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  GARMENT_CATALOG,
  checkProfile,
  recipeMeasurementsFromProfile,
  toMillimeterProfile,
  type DesignSpec,
  type GarmentId,
  type PatternFormat,
  type QcIssue,
  type Trace,
} from "@shveyka/core";
import {
  RECIPES,
  buildHandles,
  buildPatternSetClient,
  MissingMeasurementsError,
  type PatternSet,
} from "@shveyka/pattern/client";
import { btnCls, btnGhostCls, Card, Check, NumberField, SelectField } from "@/components/ui";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { readTraceStream } from "@/lib/traceStream";
import { useStudioExportSettings } from "@/lib/studioExportSettings";
import { useStudioDraft } from "@/lib/studioDraft";
import { useStudioShare } from "@/lib/studioShare";
import { useMeasurementValidation } from "@/lib/measurementValidation";
import { useHandleHistory } from "@/lib/useHandleHistory";
import { useStudioPanels } from "@/lib/useStudioPanels";
import { useStudioTrace } from "@/lib/useStudioTrace";
import { PrintPreview } from "@/lib/studioPrintPreview";
import { ProjectorCalibration } from "@/lib/projectorCalibration";
import { IntentClient } from "./intent-client";
import { MaterialsPanel } from "./materials-panel";
import { MethodologyPanel } from "./methodology-panel";
import { PatternCanvas, type CanvasMode } from "./PatternCanvas";
import { SecondOpinionBadge } from "./SecondOpinionBadge";
import {
  sloperInchesFromProfile,
  studioMeasurements,
  studioSloperMeasurements,
  studioSpec,
  SLIP_GARMENTS,
  SLOPER_GARMENTS,
  TORSO_GARMENTS,
  TROUSERS_GARMENTS,
  PIVNICK_FORM_MEASUREMENTS,
} from "./studio-spec";
import type { PatternPiece } from "@shveyka/core";
import { SewingPanel, type SeamCatalogEntry } from "./sewing-panel";
import { ProvenanceBadge } from "./supplier-badge";
import { TraceChat } from "./TraceChat";
import { SeamGraphInspector } from "./SeamGraphInspector";
import {
  MaterialsPanelSkeleton,
  SewingPanelSkeleton,
  MethodologyPanelSkeleton,
  SeamGraphInspectorSkeleton,
} from "@/components/PanelSkeleton";
import { PatternComparison } from "@/components/PatternComparison";

/**
 * Студия выкроек: мерки → чертёж → PDF 1:1.
 *
 * Чертёж считается прямо в браузере — геометрия чистая и мгновенная, так
 * что видно результат без ожидания ответа сервера. PDF собирается на
 * сервере: там лежат шрифты с кириллицей.
 *
 * «Запустить студию» поднимает агентов: они собирают выкройку, проверяют её
 * и объясняют замечания. Ход работы виден в чате, и по клику на замечание
 * подсвечивается деталь на чертеже.
 */

/** Готовые к печати изделия: те, для которых есть построение. */
const READY = GARMENT_CATALOG.filter((item) => item.status === "ready");

/**
 * Изделия, у которых длину задают мерки, а не человек.
 *
 * У лифа и жакета длина корпуса считается из мерок спины, поэтому вопрос про
 * длину в форме лишний. У брюк длина — это длина переда: она и есть мерка.
 */
const LENGTH_FROM_MEASURES = new Set<string>(["waist", "jacket", "trousers"]);

/**
 * Панталоны: у них своя вторая мерка — от талии через бедро до колена, —
 * и своя обработка пояса. В форме это другие поля, поэтому список отдельный.
 */
const DRAWERS = new Set<string>(["drawers-child", "drawers-adult"]);

/**
 * Изделия без пояса: у комбинации его нет вовсе, спрашивать нечего.
 */
const NO_WAISTBAND = new Set<string>(["slip"]);

/** Длина комбинации по умолчанию: 40 дюймов — пример из книги (ICS 1926, стр. 5). */
const SLIP_DEFAULT_LENGTH_CM = 102;

/**
 * Мерки корпуса: лифу, жакету и ночной рубашке.
 *
 * Значения по умолчанию — книжная фигура Blair (горловина 12″, грудь 34″,
 * спина 16″, ширина спины 11½″, плечо 5½″, пройма 8½″). Человек правит
 * их под себя.
 */
const TORSO_DEFAULTS = {
  neck: 36,
  bust: 86,
  backLength: 40,
  backWidth: 29,
  shoulder: 14,
  armhole: 21,
};

/** Формат выгрузки. */
type ExportFormat = PatternFormat;

/**
 * Панели рядом с чертежом.
 *
 * Четыре панели отвечают на вопросы: что и из чего резать (лекала по
 * материалам), в каком порядке собирать (пошив), по чему построено
 * (методика построения) и каков граф швов (проверка парности).
 */

/** Профиль мерок, сохранённый в базе. */
type SavedProfile = {
  units: "mm" | "cm" | "inch";
  values: Record<string, number>;
  source: string;
  flags: string[];
  shape?: {
    type: "hourglass" | "pear" | "apple" | "rectangle" | "triangle";
    hipProjection: "high" | "normal" | "low";
    pelvisWidth: "wide" | "medium" | "narrow";
  };
};

export function StudioClient() {
  const [garment, setGarment] = useState<GarmentId>("circle-skirt");
  const [waistCm, setWaistCm] = useState(70);
  const [hipCm, setHipCm] = useState(98);
  const [lengthCm, setLengthCm] = useState(60);
  // Длина ноги от талии через бедро до колена — вторая мерка книжного кроя
  // панталон (Blair 1897, стр. 15 и 31).
  const [waistToKneeCm, setWaistToKneeCm] = useState(45);
  // Мерки корпуса: нужны лифу, жакету и ночной рубашке (Blair 1897, стр. 57).
  const [neckCm, setNeckCm] = useState(TORSO_DEFAULTS.neck);
  const [bustCm, setBustCm] = useState(TORSO_DEFAULTS.bust);
  const [backLengthCm, setBackLengthCm] = useState(TORSO_DEFAULTS.backLength);
  const [backWidthCm, setBackWidthCm] = useState(TORSO_DEFAULTS.backWidth);
  const [shoulderCm, setShoulderCm] = useState(TORSO_DEFAULTS.shoulder);
  const [armholeCm, setArmholeCm] = useState(TORSO_DEFAULTS.armhole);
  // Подмышечная мерка комбинации: от подмышки до положения боковых вытачек
  // (ICS 1926, стр. 3–4). Это не боковая длина до талии: у книги в примере
  // 14 дюймов, поэтому мерку спрашивают отдельно.
  const [underarmToDartCm, setUnderarmToDartCm] = useState(36);
  /**
   * Мерки брюк, сантиметры (Pivnick 1949, гл. XX, стр. 261–262).
   *
   * Брюкам нужен свой набор: длина переда, длина до колена, ширина низа и
   * глубина сидения. Обхват груди брюкам не нужен, поэтому его и не спрашивают.
   */
  const [trouserFrontLengthCm, setTrouserFrontLengthCm] = useState(78);
  const [trouserKneeLengthCm, setTrouserKneeLengthCm] = useState(50);
  const [trouserBottomWidthCm, setTrouserBottomWidthCm] = useState(60);
  const [trouserCrotchDepthCm, setTrouserCrotchDepthCm] = useState(27);
  /**
   * Мерки основа лифа, дюймы.
   *
   * Так их снимает книга («1½ дюйма ниже проймы»), и шаг ¼″ совпадает с
   * книжной точностью. Поля пустые: книжные числа таблицы — это размеры
   * одежды, а не мерки человека, подставлять их вместо замера нельзя.
   */
  const [sloperInches, setSloperInches] = useState<Record<string, number>>({});
  const [easeProfile, setEaseProfile] = useState<DesignSpec["easeProfile"]>("classic");
  const [waistFinish, setWaistFinish] = useState<DesignSpec["waistFinish"]>("band");
  const [showAllowance, setShowAllowance] = useState(true);
  // Показывать размерные подписи: длины, ширины, радиусы дуг, углы.
  const [showDimensions, setShowDimensions] = useState(true);
  // Входы, по которым собран текущий чертёж: по ним видно, что форма ушла вперёд.
  const [builtInputs, setBuiltInputs] = useState<{
    measurements: Record<string, number>;
    easeProfile: string;
    lengthCm: number;
  } | null>(null);
  // Границы листов печати поверх чертежа: видно, где чертёж уйдёт на другой лист.
  const [showTileOverlay, setShowTileOverlay] = useState(false);
  // Режим показа: детали по отдельности или собранное из листов полотно.
  // По умолчанию — детали: по листам чертёж читается плохо, а человек
  // сначала хочет увидеть сами лекала.
  const [canvasMode, setCanvasMode] = useState<CanvasMode>("pieces");
  // Проектор переворачивает изображение: без отражения деталь пришлось бы
  // вырезать зеркально.
  const [mirror, setMirror] = useState(false);
  // Настройки экспорта (формат, зеркалирование) — сохраняются в localStorage.
  const [exportSettings, setExportSettings] = useStudioExportSettings();
  // Синхронизируем mirror с настройками экспорта.
  useEffect(() => {
    setMirror(exportSettings.mirror);
  }, [exportSettings.mirror]);
  useEffect(() => {
    setExportSettings({ mirror });
  }, [mirror, setExportSettings]);
  // Какая панель открыта рядом с чертежом: лекала, пошив или методика.
  // Используем общий хук для панелей.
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
    pushEvent,
    clearEvents,
    selectedIndex,
    selectEvent,
    highlight: traceHighlight,
  } = useStudioTrace();

  // Комбинированная подсветка: локальная (от панелей) + от трассы.
  const combinedHighlight = useMemo(() => [...new Set([...highlight, ...traceHighlight])], [highlight, traceHighlight]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);

  // Профиль мерок из базы.
  const [profile, setProfile] = useState<SavedProfile | null>(null);
  const [profileNote, setProfileNote] = useState<string | null>(null);

  const spec = useMemo<DesignSpec>(
    () =>
      studioSpec({
        garment,
        lengthMm: Math.round(lengthCm * 10),
        waistFinish,
        easeProfile,
      }),
    [garment, waistFinish, lengthCm, easeProfile]
  );

  /**
   * Спецификация после правки контролёра.
   *
   * Контролёр может поменять параметр (длину, посадку, припуск). Тогда PDF
   * собирается по исправленной спецификации — и чертёж должен показывать то же
   * самое, иначе картинка и файл разойдутся. Пустое значение означает: правок
   * не было, чертёж строится по форме.
   */
  const [correctedSpec, setCorrectedSpec] = useState<DesignSpec | null>(null);

  // Человек поменял изделие или параметры — прежняя правка контролёра
  // больше не про это, чертёж снова строится по форме.
  useEffect(() => {
    setCorrectedSpec(null);
  }, [garment, lengthCm, waistFinish, easeProfile, sloperInches]);

  const measurements = useMemo(
    () =>
      SLOPER_GARMENTS.has(garment)
        ? studioSloperMeasurements(sloperInches)
        : studioMeasurements({
            waistMm: Math.round(waistCm * 10),
            hipMm: Math.round(hipCm * 10),
            waistToKneeMm: Math.round(waistToKneeCm * 10),
            neckMm: Math.round(neckCm * 10),
            bustMm: Math.round(bustCm * 10),
            backLengthMm: Math.round(backLengthCm * 10),
            backWidthMm: Math.round(backWidthCm * 10),
            shoulderMm: Math.round(shoulderCm * 10),
            armholeMm: Math.round(armholeCm * 10),
            underarmToDartMm: Math.round(underarmToDartCm * 10),
            trouserFrontLengthMm: Math.round(trouserFrontLengthCm * 10),
            trouserKneeLengthMm: Math.round(trouserKneeLengthCm * 10),
            trouserBottomWidthMm: Math.round(trouserBottomWidthCm * 10),
            trouserCrotchDepthMm: Math.round(trouserCrotchDepthCm * 10),
          }),
    [
      garment,
      sloperInches,
      waistCm,
      hipCm,
      waistToKneeCm,
      neckCm,
      bustCm,
      backLengthCm,
      backWidthCm,
      shoulderCm,
      armholeCm,
      underarmToDartCm,
      trouserFrontLengthCm,
      trouserKneeLengthCm,
      trouserBottomWidthCm,
      trouserCrotchDepthCm,
    ]
  );

  // Автосохранение и восстановление черновика выкройки.
  const [draft, saveDraft, clearDraft] = useStudioDraft(garment, spec, measurements);

  // Шаринг выкройки через URL.
  const [, copyShareUrl] = useStudioShare(garment, spec, measurements);

  // Валидация мерок: мягкие предупреждения и жёсткая проверка перед отправкой.
  const { getWarning, validate: validateMeasurements, warnings: measurementWarnings } =
    useMeasurementValidation(garment, measurements);

  const [pattern, setPattern] = useState<PatternSet | { error: string } | null>(null);
  // Предыдущие детали для сравнения после перестройки.
  const [previousPieces, setPreviousPieces] = useState<PatternPiece[]>([]);
  // Показывать сравнение версий.
  const [showComparison, setShowComparison] = useState(false);
  // Показать предпросмотр печати.
  const [showPrintPreview, setShowPrintPreview] = useState(false);
  // Показать калибровку проектора.
  const [showProjectorCalibration, setShowProjectorCalibration] = useState(false);

  // История изменений ручек (undo/redo).
  const handleHistory = useHandleHistory();

  useEffect(() => {
    let cancelled = false;
    try {
      const result = buildPatternSetClient({
        spec: correctedSpec ?? spec,
        measurements,
        id: "studio",
      });
      if (!cancelled) {
        setPattern(result);
        if ("pieces" in result) {
          setBuiltInputs({
            measurements,
            easeProfile,
            lengthCm,
          });
        }
      }
    } catch (cause) {
      if (!cancelled) {
        if (cause instanceof MissingMeasurementsError) {
          setPattern({ error: cause.message } as const);
        } else {
          setPattern({ error: "Не удалось построить выкройку. Проверьте мерки." } as const);
        }
      }
    }
    return () => {
      cancelled = true;
    };
  }, [correctedSpec, spec, measurements, easeProfile, lengthCm]);

  const issues = pattern && "qc" in pattern ? (pattern.qc.issues as QcIssue[]) : [];
  const pieces = pattern && "pieces" in pattern ? pattern.pieces : [];

  /**
   * Чертёж устарел: форма изменилась после сборки.
   *
   * Сравнение идёт по факту, а не по флажку: человек мог поменять мерку,
   * посадку или длину — и в любом случае чертёж на экране уже не тот.
   */
  const dirty = useMemo(() => {
    if (!builtInputs) return false;
    if (builtInputs.easeProfile !== easeProfile) return true;
    if (builtInputs.lengthCm !== lengthCm) return true;
    const keys = new Set([...Object.keys(builtInputs.measurements), ...Object.keys(measurements)]);
    for (const key of keys) {
      if (builtInputs.measurements[key] !== measurements[key]) return true;
    }
    return false;
  }, [builtInputs, easeProfile, lengthCm, measurements]);
  /**
   * Ошибка контролёра блокирует выгрузку.
   *
   * Крой по поперечной долевой убивает изделие, а несовпадающие швы не
   * сойдутся: такой файл отдавать нельзя. Пока ошибка не исправлена,
   * кнопки выгрузки неактивны, а человек видит, что именно чинить.
   */
  const exportBlocked = issues.some((issue) => issue.level === "error");
  const exportBlockReason = issues.find((issue) => issue.level === "error")?.human ?? "";

  /**
   * Основа лифа — отдельный случай: у неё свои мерки (плоские ширины по
   * Пивник), и общие поля формы ей не нужны.
   */
  const isSloper = SLOPER_GARMENTS.has(garment);
  const needsLength = !isSloper && !DRAWERS.has(garment) && !LENGTH_FROM_MEASURES.has(garment);

  /**
   * Рецепт изделия: из него берутся шаги пошива и источник методики.
   *
   * Рецепт — это данные, а не текст: шаги сборки и книжный источник лежат
   * в нём же, поэтому панели «Пошив» и «Методика построения» показывают
   * ровно то, чем выкройка построена.
   */
  const recipe = RECIPES[garment];
  const sewingSteps = recipe?.steps ?? [];

  /**
   * Названия швов каталога.
   *
   * Показывать название шва нужно настоящее — из каталога, а не придуманное:
   * человек откроет страницу шва и сверяет. Каталог лежит в базе, поэтому
   * названия приходят с сервера; если базы нет, панель скажет об этом.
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

  /**
   * «Ручки» — точки, за которые можно тянуть мышью.
   *
   * Их объявляет рецепт: он знает, где на его геометрии лежит длина юбки и
   * где расклешение. Точки считаются из той же геометрии, что на экране.
   */
  const handles = useMemo(() => {
    if (!pattern || !("pieces" in pattern)) return [];
    try {
      return buildHandles({
        spec: correctedSpec ?? spec,
        measurements,
        pieces: pattern.pieces,
      });
    } catch {
      return [];
    }
  }, [pattern, correctedSpec, spec, measurements]);

  /**
   * Сохранённая выкройка и её версия.
   *
   * Пока выкройка не сохранена, тянуть ручку некуда: правка идёт через
   * сервер, а серверу нужен идентификатор выкройки. Пустое значение — правки
   * ещё не было.
   */
  const [patternId, setPatternId] = useState<string | null>(null);
  const [version, setVersion] = useState<number | null>(null);

  // Человек поменял изделие или параметры — сохранённая выкройка больше не про
  // это, и править её ручкой уже нельзя.
  useEffect(() => {
    setPatternId(null);
    setVersion(null);
  }, [garment, lengthCm, waistFinish, easeProfile, waistCm, hipCm, sloperInches]);

  // Клавиатурные сокращения: Undo (Ctrl+Z) / Redo (Ctrl+Y).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Не перехватываем ввод в полях.
      const target = event.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable) {
        return;
      }
      const isMac = navigator.platform.toUpperCase().includes("MAC");
      const modifier = isMac ? event.metaKey : event.ctrlKey;

      if (modifier && event.key === "z" && !event.shiftKey) {
        event.preventDefault();
        if (handleHistory.canUndo) {
          const entry = handleHistory.undo();
          if (entry) {
            setCorrectedSpec(entry.spec);
            setVersion(entry.version);
            setPatternId(entry.patternId ?? null);
          }
        }
      } else if (modifier && (event.key === "y" || (event.key === "z" && event.shiftKey))) {
        event.preventDefault();
        if (handleHistory.canRedo) {
          const entry = handleHistory.redo();
          if (entry) {
            setCorrectedSpec(entry.spec);
            setVersion(entry.version);
            setPatternId(entry.patternId ?? null);
          }
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleHistory]);

  /**
   * Человек отпустил ручку.
   *
   * Правку считает сервер: он знает текущую геометрию, коэффициент и границы
   * параметра. Клиент отправляет, куда перетащили точку, и получает новую
   * спецификацию и новую версию выкройки — чертёж перерисовывается по ней.
   */
  const applyHandleDrag = useCallback(
    async (handleId: string, point: { x: number; y: number }) => {
      setBusy(true);
      setError(null);
      try {
        let id = patternId;
        if (!id) {
          // Первой правке нужна сохранённая выкройка: без неё сервер не знает,
          // что перестраивать и куда класть новую версию.
          const created = await fetch("/api/studio/pattern", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ spec: correctedSpec ?? spec, measurements }),
          });
          if (!created.ok) {
            const data = (await created.json().catch(() => null)) as { error?: string } | null;
            throw new Error(data?.error ?? "Не удалось сохранить выкройку.");
          }
          const createdData = (await created.json()) as { patternId: string; version: number };
          id = createdData.patternId;
          setPatternId(id);
          setVersion(createdData.version);
        }

        const response = await fetch(`/api/studio/pattern/${id}/fix`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            handle: { id: handleId, point },
            spec: correctedSpec ?? spec,
            createdBy: "user",
          }),
        });
        if (!response.ok) {
          const data = (await response.json().catch(() => null)) as { error?: string } | null;
          throw new Error(data?.error ?? "Не удалось применить правку.");
        }
        const data = (await response.json()) as { spec: DesignSpec; version: number };
        setCorrectedSpec(data.spec);
        setVersion(data.version);
        // Добавляем в историю для undo/redo.
        handleHistory.push({
          spec: data.spec,
          version: data.version,
          patternId: patternId,
          handleId,
          point,
          timestamp: Date.now(),
        });
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Не удалось применить правку.");
      } finally {
        setBusy(false);
      }
    },
    [correctedSpec, measurements, patternId, spec, handleHistory]
  );

  /** Рендеринг содержимого карточки «Чертёж». */
  function renderPatternContent() {
    if (!pattern) return null;
    if ("error" in pattern) return <p className="text-sm text-thread">{pattern.error}</p>;
    if (!("pieces" in pattern)) return null;

    const showVersion = version !== null;
    const provenance = "qc" in pattern ? pattern.provenance : undefined;
    const showCorrected = correctedSpec;

    return (
      <div>
        <ErrorBoundary
          errorTitle="Чертёж не загрузился"
          errorMessage="Попробуйте перестроить выкройку или обновить страницу."
        >
          <PatternCanvas
            pieces={pieces}
            showAllowance={showAllowance}
            highlightPieces={combinedHighlight}
            mode={canvasMode}
            showDimensions={showDimensions}
            dimensionLevel={dimensionLevel}
            onDimensionLevelChange={setDimensionLevel}
            focusPieceId={focusPieceId ?? undefined}
            showTileOverlay={showTileOverlay}
            handles={handles}
            onHandleDrag={applyHandleDrag}
          />
        </ErrorBoundary>
        {showVersion && (
          <p className="mt-2 text-xs text-ink-3">
            {`Версия выкройки: ${version}. Точки на чертеже — ручки: потяните их, чтобы изменить параметр.`}
          </p>
        )}
        {provenance && <ProvenanceBadge provenance={provenance} className="mt-3" />}
        {showCorrected && (
          <p className="mt-2 text-xs text-thread">
            Контролёр поправил параметры изделия: чертёж на экране и PDF собраны по исправленной
            спецификации. Измените параметры в форме, чтобы вернуться к своей версии.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-4">
          <Check label="Показывать припуски" checked={showAllowance} onChange={setShowAllowance} />
          <Check label="Показывать размеры" checked={showDimensions} onChange={setShowDimensions} />
          <Check
            label="Границы листов печати"
            checked={showTileOverlay}
            onChange={setShowTileOverlay}
          />
          <Check label="Отразить детали (для проектора)" checked={mirror} onChange={setMirror} />
          <div className="flex flex-wrap gap-2">
            <button
              className={canvasMode === "sheets" ? btnCls : btnGhostCls}
              onClick={() => setCanvasMode("sheets")}
            >
              Листы: встык, без наложений
            </button>
            <button
              className={canvasMode === "pieces" ? btnCls : btnGhostCls}
              onClick={() => setCanvasMode("pieces")}
            >
              Детали отдельно
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SelectField
            label="Формат"
            value={exportSettings.format}
            onChange={(value) => setExportSettings({ format: value as PatternFormat })}
            options={[
              { value: "a4-butt", label: "A4, листы встык" },
              { value: "a4-bleed", label: "A4, в обрез" },
              { value: "a0", label: "A0" },
              { value: "projector", label: "Проектор" },
            ]}
          />
          <button
            className={btnCls}
            disabled={busy || exportBlocked}
            onClick={() => download(exportSettings.format)}
          >
            Скачать PDF
          </button>
          <button
            className={btnGhostCls}
            disabled={busy || exportBlocked}
            onClick={() => downloadFile(exportSettings.format, "svg")}
          >
            SVG
          </button>
          <button
            className={btnGhostCls}
            disabled={busy || exportBlocked}
            onClick={() => downloadFile(exportSettings.format, "dxf")}
          >
            DXF
          </button>
          <button
            className={btnGhostCls}
            disabled={busy}
            onClick={copyShareUrl}
            title="Скопировать ссылку на эту выкройку"
          >
            Поделиться
          </button>
          <Check
            label="Отразить (проектор)"
            checked={exportSettings.mirror}
            onChange={(value) => setExportSettings({ mirror: value })}
          />
          <button
            className={btnGhostCls}
            disabled={busy || exportBlocked || !pieces.length}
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
                    setCorrectedSpec(entry.spec);
                    setVersion(entry.version);
                    setPatternId(entry.patternId ?? null);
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
                    setCorrectedSpec(entry.spec);
                    setVersion(entry.version);
                    setPatternId(entry.patternId ?? null);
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
        {exportBlocked && (
          <p className="text-sm text-thread">
            Выгрузка заблокирована: {exportBlockReason} Исправьте построение — и файл снова станет
            доступен.
          </p>
        )}
        <p className="text-xs text-ink-3">
          Печатайте без масштабирования: 100%, без «подгонки под страницу». В PDF есть калибровочный
          квадрат 100×100 мм — проверьте его линейкой до раскроя.
        </p>
        <p className="text-xs text-ink-3">
          Режим «в обрез»: чертёж доходит до самого края листа, пунктирная линия идёт по краю
          бумаги, и лист обрезать не нужно — стопка стыкуется физическими краями. Такой режим
          требует печати без полей (borderless): если принтер печатает с полями, берите режим «листы
          встык».
        </p>
        <p className="text-xs text-ink-3">
          Листы встык: наложений нет, щели нет, чертёж через стык сплошной. Обрежьте листы по
          пунктирной линии среза — белое поле уйдёт, и чертёж упрется в край бумаги; соедините листы
          краями. На листах с чертежом есть миллиметровка 5 мм, в углу каждого листа — трёхзначный
          код и подсказка, какой лист примыкает с какой стороны. Отдельная страница «Схема листов»
          показывает всю стопку: как листы стоят рядом и где через стык проходит контур детали.
        </p>
        <p className="text-xs text-ink-3">
          Режим проектора: тёмный фон, светлые толстые линии, без припусков. Масштаб проектора
          калибруется на самом проекторе — выведите на него калибровочный квадрат и сверьте сторону
          линейкой.
        </p>
      </div>
    );
  }

  const patternContent = renderPatternContent();

  /** Запуск студии: агенты собирают выкройку и объясняют замечания. */
  async function runStudio() {
    // Жёсткая валидация мерок ДО отправки на сервер.
    const validationError = validateMeasurements();
    if (validationError) {
      setError(validationError);
      return;
    }

    // Если это перестройка (dirty), сохраняем текущие детали для сравнения.
    const isRebuild = dirty && pieces.length > 0;
    if (isRebuild) {
      setPreviousPieces(pieces);
    }

    setBusy(true);
    setError(null);
    clearEvents();
    setPdfUrl(null);
    setShowComparison(false);

    try {
      const response = await fetch("/api/studio/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ spec, measurements, format: "a4-butt", mirror }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "Не удалось запустить студию.");
      }

      const collected: Trace[] = [];
      await readTraceStream(response, (event) => {
        collected.push(event);
        pushEvent(event);
        if (event.t === "done") {
          setPdfUrl(event.pdfUrl);
          // Контролёр мог поправить параметр: чертёж должен совпадать с PDF.
          if (event.spec) setCorrectedSpec(event.spec);
        }
      });

      const failure = collected.find((event) => event.t === "error");
      if (failure && failure.t === "error") setError(failure.message);

      // Если это была перестройка, показываем сравнение версий.
      if (isRebuild && previousPieces.length > 0 && pattern && "pieces" in pattern) {
        const changed = pattern.pieces.filter(
          (newPiece) => !previousPieces.some((old) => old.id === newPiece.id)
        );
        if (changed.length > 0) {
          setShowComparison(true);
          setHighlight(changed.map((p) => p.id));
        }
      }

      // Запомнили, по чему собрали: дальше форма может уйти вперёд, и тогда
      // чертёж честно покажет, что он устарел.
      setBuiltInputs({ measurements, easeProfile, lengthCm });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось запустить студию.");
    } finally {
      setBusy(false);
    }
  }

  /** Загрузка профиля мерок из базы. */
  async function loadProfile() {
    setProfileNote(null);
    try {
      const response = await fetch("/api/measurements");
      if (!response.ok) throw new Error("Не удалось прочитать мерки.");
      const data = (await response.json()) as { measurements?: { profile?: SavedProfile | null } };
      const saved = data.measurements?.profile;
      if (!saved) {
        setProfileNote("В базе нет профиля мерок. Заполните форму и сохраните его.");
        return;
      }
      setProfile(saved);

      // Профиль может быть в сантиметрах, миллиметрах или дюймах: в форму
      // идут сантиметры, поэтому приводим через ядро.
      const mm = toMillimeterProfile(saved.values, saved.units);
      const recipe = recipeMeasurementsFromProfile(mm);
      if (typeof recipe.waist === "number") setWaistCm(Math.round(recipe.waist / 10));
      if (typeof recipe.hip === "number") setHipCm(Math.round(recipe.hip / 10));
      if (typeof recipe.waistToKnee === "number") {
        setWaistToKneeCm(Math.round(recipe.waistToKnee / 10));
      }

      // Мерки основа лифа лежат в профиле своими ключами: в форме они в
      // дюймах, в профиле — в миллиметрах.
      const sloper = sloperInchesFromProfile(mm);
      if (Object.keys(sloper).length > 0) setSloperInches(sloper);

      const notes = checkProfile(mm);
      setProfileNote(
        notes.length > 0
          ? notes.map((note) => note.human).join(" ")
          : "Профиль загружен: замечаний к меркам нет."
      );
    } catch (cause) {
      setProfileNote(
        cause instanceof Error ? cause.message : "Не удалось прочитать мерки из базы."
      );
    }
  }

  /** Сохранение профиля мерок в базу. */
  async function saveProfile() {
    setProfileNote(null);
    try {
      // У основа лифа в профиле лежат плоские ширины по Пивник — они в
      // миллиметрах, и единицы набора объявляются вместе с ними.
      const isSloper = SLOPER_GARMENTS.has(garment);
      const values = isSloper
        ? studioSloperMeasurements(sloperInches)
        : {
            waistFull: waistCm,
            hipFull: hipCm,
            waistToKnee: waistToKneeCm,
          };
      const response = await fetch("/api/measurements/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          units: isSloper ? "mm" : "cm",
          values,
          source: "manual",
          flags: [],
        }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "Не удалось сохранить мерки.");
      }
      setProfileNote("Мерки сохранены в базе.");
    } catch (cause) {
      setProfileNote(cause instanceof Error ? cause.message : "Не удалось сохранить мерки в базу.");
    }
  }

  async function download(format: ExportFormat) {
    await downloadFile(format, "pdf");
  }

  /**
   * Выгрузка вектора для плоттера и графического редактора.
   *
   * SVG и DXF собираются из тех же деталей, что и PDF: растр не выдаётся
   * никогда, потому что выкройка — это данные.
   */
  async function downloadFile(format: ExportFormat, target: "pdf" | "svg" | "dxf") {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/studio/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          // Спецификация после правки контролёра: файл должен совпадать с
          // чертежом на экране.
          spec: correctedSpec ?? spec,
          measurements,
          format,
          mirror,
          target,
          projectorCalibrationFactor: exportSettings.projectorCalibrationFactor,
        }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "Не удалось собрать выкройку.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `vykroyka-${garment}.${target}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось собрать выкройку.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <IntentClient />

      <Card title="Что шьём">
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label="Изделие"
            value={garment}
            onChange={(value) => {
              const next = value as GarmentId;
              // Длину комбинации человек почти всегда не трогал, а 60 см для
              // неё — неправда: подставляем книжные 40 дюймов.
              if (next === "slip" && lengthCm === 60) setLengthCm(SLIP_DEFAULT_LENGTH_CM);
              setGarment(next);
            }}
            options={READY.map((item) => ({ value: item.id, label: item.label }))}
          />
          {/* У основа лифа посадки нет: это чертёж по фигуре, без свободы. */}
          {!isSloper && (
            <SelectField
              label="Посадка"
              value={easeProfile}
              onChange={(value) => setEaseProfile(value as DesignSpec["easeProfile"])}
              options={[
                { value: "fitted", label: "Приталенная" },
                { value: "classic", label: "Обычная" },
                { value: "loose", label: "Свободная" },
                { value: "knit", label: "Трикотаж" },
              ]}
            />
          )}
          {!isSloper && (
            <>
              <NumberField
                label="Обхват талии"
                value={waistCm}
                onChange={setWaistCm}
                suffix="см"
                step={1}
                hint="Измеряется свободно, по самому узкому месту"
                warning={getWarning("waist", waistCm)}
              />
              <NumberField
                label="Обхват бёдер"
                value={hipCm}
                onChange={setHipCm}
                suffix="см"
                step={1}
                warning={getWarning("hip", hipCm)}
              />
            </>
          )}
          {isSloper && (
            <>
              <p className="text-xs text-ink-3 sm:col-span-2">
                Основа лифа строится по чертежу Пивник (гл. I, печатные стр. 9–14): нужны плоские
                ширины «от бока до бока», а не обхваты. Меряйте в дюймах — так их снимает книга, и
                шаг в ¼ дюйма совпадает с её точностью (1 дюйм = 2,54 см). Поля пустые: числа
                книжной таблицы — это размеры одежды, а не ваши мерки.
              </p>
              {PIVNICK_FORM_MEASUREMENTS.filter((def) => def.required).map((def) => (
                <NumberField
                  key={def.key}
                  label={def.labelRu}
                  value={sloperInches[def.key] ?? 0}
                  onChange={(value) =>
                    setSloperInches((current) => ({ ...current, [def.key]: value }))
                  }
                  suffix="дюйм"
                  step={0.25}
                  hint={def.howToRu}
                />
              ))}
              <p className="text-xs text-ink-3 sm:col-span-2">
                Дополнительные мерки: основание шеи и мерки спинки. Книга снимает их «так же, как
                мерки переда», но числа у спинки свои. Если их не заполнить, основа возьмёт значения
                переда и честно скажет об этом в проверке сходимости.
              </p>
              {PIVNICK_FORM_MEASUREMENTS.filter((def) => !def.required).map((def) => (
                <NumberField
                  key={def.key}
                  label={def.labelRu}
                  value={sloperInches[def.key] ?? 0}
                  onChange={(value) =>
                    setSloperInches((current) => ({ ...current, [def.key]: value }))
                  }
                  suffix="дюйм"
                  step={0.25}
                  hint={def.howToRu}
                />
              ))}
            </>
          )}
          {SLIP_GARMENTS.has(garment) && (
            <>
              <p className="text-xs text-ink-3 sm:col-span-2">
                Комбинация кроится по ICS 1926 (стр. 3–4) прямо на ткани, без лекал: нужны грудь,
                бёдра, расстояние от подмышки до линии вытачки и длина. По умолчанию стоят 86 см
                груди и 36 см расстояния от подмышки до вытачки.
              </p>
              <NumberField
                label="Обхват груди"
                value={bustCm}
                onChange={setBustCm}
                suffix="см"
                step={1}
              />
              <NumberField
                label="От подмышки до вытачки"
                value={underarmToDartCm}
                onChange={setUnderarmToDartCm}
                suffix="см"
                step={1}
                hint="От подмышки вниз до уровня боковых вытачек"
              />
            </>
          )}
          {TROUSERS_GARMENTS.has(garment) && (
            <>
              <p className="text-xs text-ink-3 sm:col-span-2">
                Брюки кроятся по Pivnick 1949, глава XX (печатные стр. 261–268): нужны четыре мерки
                главы и две общие — талия и бёдра. Обхват груди брюкам не нужен.
              </p>
              <NumberField
                label="Длина переда от талии до низа"
                value={trouserFrontLengthCm}
                onChange={setTrouserFrontLengthCm}
                suffix="см"
                step={1}
                hint="От талии вниз по центру переда до низа штанины"
              />
              <NumberField
                label="Длина от талии до колена"
                value={trouserKneeLengthCm}
                onChange={setTrouserKneeLengthCm}
                suffix="см"
                step={1}
                hint="По той же траектории, что длина переда, — до середины колена"
              />
              <NumberField
                label="Ширина низа брюк"
                value={trouserBottomWidthCm}
                onChange={setTrouserBottomWidthCm}
                suffix="см"
                step={1}
                hint="В сложенном виде, обе ноги вместе"
              />
              <NumberField
                label="Глубина сидения"
                value={trouserCrotchDepthCm}
                onChange={setTrouserCrotchDepthCm}
                suffix="см"
                step={1}
                hint="Сидя: от талии через бедро до сиденья стула"
              />
            </>
          )}
          {DRAWERS.has(garment) ? (
            <NumberField
              label="От талии до колена"
              value={waistToKneeCm}
              onChange={setWaistToKneeCm}
              suffix="см"
              step={1}
              hint="Через бедро, по боку"
            />
          ) : needsLength ? (
            <NumberField
              label={
                garment === "nightgown"
                  ? "Длина изделия (от шеи)"
                  : SLIP_GARMENTS.has(garment)
                    ? "Длина комбинации"
                    : "Длина юбки"
              }
              value={lengthCm}
              onChange={setLengthCm}
              suffix="см"
              step={1}
              hint={
                garment === "nightgown"
                  ? "От основания шеи до низа"
                  : SLIP_GARMENTS.has(garment)
                    ? "От плеча до низа, по фигуре"
                    : "От талии до низа, по фигуре"
              }
            />
          ) : null}
          {!isSloper && !DRAWERS.has(garment) && !NO_WAISTBAND.has(garment) && (
            <SelectField
              label="Пояс"
              value={waistFinish}
              onChange={(value) => setWaistFinish(value as DesignSpec["waistFinish"])}
              options={[
                { value: "band", label: "С поясом" },
                { value: "elastic", label: "На резинке" },
                { value: "none", label: "Без пояса" },
              ]}
            />
          )}
          {TORSO_GARMENTS.has(garment) && (
            <>
              <p className="text-xs text-ink-3 sm:col-span-2">
                Лиф, жакет и ночная рубашка строятся по чертежу Blair (стр. 57, 78, 37): нужны мерки
                корпуса. По умолчанию стоит книжная фигура — 12″ шея, 34″ грудь, 16″ спина, 11½″
                ширина спины, 5½″ плечо, 8½″ пройма.
              </p>
              <NumberField
                label="Обхват шеи"
                value={neckCm}
                onChange={setNeckCm}
                suffix="см"
                step={0.5}
                hint="Вкруг основания шеи"
              />
              <NumberField
                label="Обхват груди"
                value={bustCm}
                onChange={setBustCm}
                suffix="см"
                step={1}
              />
              <NumberField
                label="Длина спины"
                value={backLengthCm}
                onChange={setBackLengthCm}
                suffix="см"
                step={0.5}
                hint="От основания шеи до талии"
              />
              <NumberField
                label="Ширина спины"
                value={backWidthCm}
                onChange={setBackWidthCm}
                suffix="см"
                step={0.5}
                hint="Поперёк лопаток"
              />
              <NumberField
                label="Длина плеча"
                value={shoulderCm}
                onChange={setShoulderCm}
                suffix="см"
                step={0.5}
                hint="От шеи до плечевого шва"
              />
              <NumberField
                label="Глубина проймы"
                value={armholeCm}
                onChange={setArmholeCm}
                suffix="см"
                step={0.5}
                hint="От подмышки до талии"
              />
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button className={btnGhostCls} onClick={loadProfile} disabled={busy}>
            Взять мерки из базы
          </button>
          <button className={btnGhostCls} onClick={saveProfile} disabled={busy}>
            Сохранить мерки в базу
          </button>
          <button
            className={btnGhostCls}
            onClick={() => {
              const text = Object.entries(measurements)
                .filter(([, v]) => typeof v === "number" && Number.isFinite(v))
                .map(([k, v]) => `${k}: ${(v / 10).toFixed(1)} см`)
                .join("\n");
              navigator.clipboard.writeText(text);
            }}
            disabled={busy || Object.keys(measurements).length === 0}
            title="Скопировать мерки в буфер обмена"
          >
            Копировать мерки
          </button>
        </div>
        {profileNote && <p className="text-xs text-ink-2">{profileNote}</p>}
        {measurementWarnings.length > 0 && (
          <ul className="mt-2 space-y-1 text-xs text-thread">
            {measurementWarnings.map((warning, i) => (
              <li key={i}>{warning}</li>
            ))}
          </ul>
        )}
        {profile && (
          <p className="text-xs text-ink-3">
            {`В базе мерок: ${Object.keys(profile.values).length} · единицы: ${profile.units}`}
          </p>
        )}
        {draft && (
          <div className="mt-3 p-3 rounded-plate border border-gold bg-gold-wash">
            <p className="text-sm font-semibold text-ink">Найден черновик выкройки</p>
            <p className="text-xs text-ink-2">
              {`Сохранён ${new Date(draft.savedAt).toLocaleString("ru-RU")} · изделие: ${
                GARMENT_CATALOG.find((g) => g.id === draft.garment)?.label ?? draft.garment
              }`}
            </p>
            <div className="flex flex-wrap gap-2 mt-2">
              <button
                className={btnCls}
                onClick={() => {
                  // Маппинг ключей черновика на сеттеры состояния.
                  const measurementMap: Record<string, (value: number) => void> = {
                    waist: (v) => setWaistCm(Math.round(v / 10)),
                    hip: (v) => setHipCm(Math.round(v / 10)),
                    waistToKnee: (v) => setWaistToKneeCm(Math.round(v / 10)),
                    neckGirth: (v) => setNeckCm(Math.round(v / 10)),
                    bust: (v) => setBustCm(Math.round(v / 10)),
                    backLength: (v) => setBackLengthCm(Math.round(v / 10)),
                    backWidth: (v) => setBackWidthCm(Math.round(v / 10)),
                    shoulderLength: (v) => setShoulderCm(Math.round(v / 10)),
                    armholeDepth: (v) => setArmholeCm(Math.round(v / 10)),
                    underarmToDart: (v) => setUnderarmToDartCm(Math.round(v / 10)),
                    trouserFrontLength: (v) => setTrouserFrontLengthCm(Math.round(v / 10)),
                    trouserKneeLength: (v) => setTrouserKneeLengthCm(Math.round(v / 10)),
                    trouserBottomWidth: (v) => setTrouserBottomWidthCm(Math.round(v / 10)),
                    trouserCrotchDepth: (v) => setTrouserCrotchDepthCm(Math.round(v / 10)),
                  };

                  Object.entries(draft.measurements).forEach(([key, value]) => {
                    const setter = measurementMap[key];
                    if (setter && typeof value === "number" && Number.isFinite(value)) {
                      setter(value);
                    }
                  });

                  // Восстанавливаем изделие, если отличается.
                  if (draft.garment !== garment) {
                    setGarment(draft.garment);
                  }

                  // Восстанавливаем посадку.
                  if (draft.spec.easeProfile !== easeProfile) {
                    setEaseProfile(draft.spec.easeProfile);
                  }

                  // Восстанавливаем длину.
                  const draftLengthCm = Math.round((draft.spec.lengthMm ?? 0) / 10);
                  if (draftLengthCm !== lengthCm) {
                    setLengthCm(draftLengthCm);
                  }

                  // Восстанавливаем тип пояса.
                  if (draft.spec.waistFinish !== waistFinish) {
                    setWaistFinish(draft.spec.waistFinish);
                  }

                  // Для основы лифа восстанавливаем дюймы.
                  if (SLOPER_GARMENTS.has(draft.garment)) {
                    const sloperInchesMap: Record<string, number> = {};
                    for (const def of PIVNICK_FORM_MEASUREMENTS) {
                      const mmValue = draft.measurements[def.key];
                      if (typeof mmValue === "number" && Number.isFinite(mmValue)) {
                        sloperInchesMap[def.key] = mmValue / 25.4;
                      }
                    }
                    setSloperInches(sloperInchesMap);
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
      </Card>

      <Card title="Чертёж">{patternContent}</Card>

      {showComparison && previousPieces.length > 0 && pattern && "pieces" in pattern && (
        <PatternComparison
          beforePieces={previousPieces}
          afterPieces={pattern.pieces}
          highlightPieces={combinedHighlight}
          mode={canvasMode}
          showDimensions={showDimensions}
          dimensionLevel={dimensionLevel}
          onDimensionLevelChange={setDimensionLevel}
          showAllowance={showAllowance}
          showTileOverlay={showTileOverlay}
          beforeLabel="До перестройки"
          afterLabel="После перестройки"
        />
      )}

      {/*
        Панели рядом с чертежом: что резать и из чего, в каком порядке
        собирать и по чему построено. Отдельный чертёж отвечает на вопрос
        «как это выглядит», а человек шьёт по этим трём спискам.
      */}
      <Card title="Лекала, пошив, методика и швы">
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
          <button
            className={studioTab === "seam-graph" ? btnCls : btnGhostCls}
            onClick={() => setStudioTab("seam-graph")}
          >
            Граф швов
          </button>
        </div>

        {studioTab === "materials" && (
          <>
            {pieces.length > 0 ? (
              <MaterialsPanel
                pieces={pieces}
                selectedPieceId={focusPieceId}
                onSelectPiece={(pieceId) => setHighlight([pieceId])}
                onFocusPiece={setFocusPieceId}
              />
            ) : pattern && "pieces" in pattern ? (
              <p className="text-sm text-ink-3">Лекал пока нет: выкройка не собрана.</p>
            ) : (
              <MaterialsPanelSkeleton />
            )}
          </>
        )}

        {studioTab === "sewing" && (
          <>
            {pieces.length > 0 ? (
              <SewingPanel
                steps={sewingSteps}
                pieces={pieces}
                seams={seamCatalog ?? undefined}
                issues={issues}
                onSelectPiece={(pieceId) => setHighlight([pieceId])}
              />
            ) : pattern && "pieces" in pattern ? (
              <p className="text-sm text-ink-3">Лекал пока нет: выкройка не собрана.</p>
            ) : (
              <SewingPanelSkeleton />
            )}
          </>
        )}

        {studioTab === "methodology" && (
          <>
            {pieces.length > 0 ? (
              <MethodologyPanel pieces={pieces} garmentSource={recipe?.source ?? null} />
            ) : pattern && "pieces" in pattern ? (
              <p className="text-sm text-ink-3">Лекал пока нет: выкройка не собрана.</p>
            ) : (
              <MethodologyPanelSkeleton />
            )}
          </>
        )}

        {studioTab === "seam-graph" && (
          <>
            {pieces.length > 0 ? (
              <SeamGraphInspector
                spec={pattern && "spec" in pattern ? pattern.spec : (correctedSpec ?? spec)}
                pieces={pieces}
                qcIssues={issues}
              />
            ) : pattern && "pieces" in pattern ? (
              <p className="text-sm text-ink-3">Лекал пока нет: выкройка не собрана.</p>
            ) : (
              <SeamGraphInspectorSkeleton />
            )}
          </>
        )}
      </Card>

      <Card title="Студия: ход работы">
        <div className="flex flex-wrap items-center gap-3">
          <button className={btnCls} disabled={busy} onClick={runStudio}>
            {busy ? "Собираю…" : "Запустить студию"}
          </button>
          {/*
            Перестроение по новым меркам. Путь студии детерминированный: модель
            в нём не участвует, поэтому пересборка — это пересчёт, а не новый
            разговор с машиной.
          */}
          {pieces.length > 0 && (
            <button
              className={dirty ? btnCls : btnGhostCls}
              disabled={busy || !dirty}
              onClick={runStudio}
            >
              {busy ? "Перестраиваю…" : "Перестроить чертёж"}
            </button>
          )}
          {dirty && pieces.length > 0 && (
            <span className="text-sm text-thread">
              Чертёж устарел: мерки изменились, а чертёж ещё старый.
            </span>
          )}
          {pdfUrl && (
            <a className={btnGhostCls} href={pdfUrl} download>
              Скачать PDF из запуска
            </a>
          )}
        </div>
        <TraceChat
          events={events}
          selectedIndex={selectedIndex}
          onSelect={selectEvent}
          busy={busy}
        />
      </Card>

      {issues.length > 0 && (
        <Card title="Проверка контролёра" accent={issues.some((issue) => issue.level === "error")}>
          <ul className="space-y-2 text-sm">
            {issues.map((issue, index) => (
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

      <SecondOpinionBadge
        patternId={patternId}
        spec={correctedSpec ?? spec}
        measurements={measurements}
      />

      {error && (
        <Card accent>
          <p className="text-sm text-thread">{error}</p>
        </Card>
      )}

      {showPrintPreview && pattern && "pieces" in pattern && (
        <PrintPreview
          pieces={pattern.pieces}
          format={exportSettings.format}
          mirror={exportSettings.mirror}
          title="Предпросмотр печати"
          onClose={() => setShowPrintPreview(false)}
        />
      )}

      {showProjectorCalibration && (
        <ProjectorCalibration
          onClose={() => setShowProjectorCalibration(false)}
          onCalibrated={(factor) => {
            setExportSettings({ projectorCalibrationFactor: factor });
          }}
        />
      )}
    </div>
  );
}
