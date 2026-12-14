"use client";

import { useReducer, useMemo } from "react";
import type {
  GarmentId,
  DesignSpec,
  PatternPiece,
  PatternSet,
  Trace,
} from "@shveyka/core";
import type { SeamCatalogEntry } from "@/app/studio/sewing-panel";
import type { SavedProfile } from "@/app/studio/studio-spec";
import {
  SLIP_GARMENTS,
  SLOPER_GARMENTS,
  TORSO_GARMENTS,
  TROUSERS_GARMENTS,
  TORSO_DEFAULTS,
  SLIP_DEFAULT_LENGTH_CM,
  LENGTH_FROM_MEASURES,
  DRAWERS,
  NO_WAISTBAND,
  PIVNICK_FORM_MEASUREMENTS,
} from "@/app/studio/studio-spec";
import {
  studioSpec,
  studioMeasurements,
  studioSloperMeasurements,
} from "@/app/studio/studio-spec";

/**
 * Объединенный редюсер для состояния студии.
 * Объединяет ~40 useState в одно состояние с предсказуемыми переходами.
 */

// --- Типы состояния ---

export interface MeasurementsState {
  waistCm: number;
  hipCm: number;
  lengthCm: number;
  waistToKneeCm: number;
  neckCm: number;
  bustCm: number;
  backLengthCm: number;
  backWidthCm: number;
  shoulderCm: number;
  armholeCm: number;
  underarmToDartCm: number;
  trouserFrontLengthCm: number;
  trouserKneeLengthCm: number;
  trouserBottomWidthCm: number;
  trouserCrotchDepthCm: number;
  sloperInches: Record<string, number>;
}

export interface SpecState {
  easeProfile: DesignSpec["easeProfile"];
  waistFinish: DesignSpec["waistFinish"];
  showAllowance: boolean;
  showDimensions: boolean;
  showTileOverlay: boolean;
  canvasMode: "pieces" | "sheets";
  mirror: boolean;
}

export interface UIState {
  busy: boolean;
  error: string | null;
  pdfUrl: string | null;
  profile: SavedProfile | null;
  profileNote: string | null;
  pattern: PatternSet | { error: string } | null;
  previousPieces: PatternPiece[];
  showComparison: boolean;
  showPrintPreview: boolean;
  showProjectorCalibration: boolean;
  seamCatalog: SeamCatalogEntry[] | null;
  patternId: string | null;
  version: number | null;
  correctedSpec: DesignSpec | null;
  builtInputs: { measurements: Record<string, number>; easeProfile: string; lengthCm: number } | null;
  sloperInches: Record<string, number>;
}

export interface TraceState {
  events: Trace[];
  selectedIndex: number | null;
  highlight: string[];
  traceHighlight: string[];
}

export interface PanelsState {
  dimensionLevel: "bounds" | "edges" | "all";
  focusPieceId: string | null;
  studioTab: "materials" | "sewing" | "methodology" | "seam-graph";
}

export interface StudioState {
  garment: GarmentId;
  measurements: MeasurementsState;
  spec: SpecState;
  ui: UIState;
  trace: TraceState;
  panels: PanelsState;
}

// --- Начальное состояние ---

const initialMeasurements: MeasurementsState = {
  waistCm: 70,
  hipCm: 98,
  lengthCm: 60,
  waistToKneeCm: 45,
  neckCm: 36,
  bustCm: 86,
  backLengthCm: 40,
  backWidthCm: 29,
  shoulderCm: 14,
  armholeCm: 21,
  underarmToDartCm: 36,
  trouserFrontLengthCm: 78,
  trouserKneeLengthCm: 50,
  trouserBottomWidthCm: 60,
  trouserCrotchDepthCm: 27,
  sloperInches: {},
};

const initialSpec: SpecState = {
  easeProfile: "classic",
  waistFinish: "band",
  showAllowance: true,
  showDimensions: true,
  showTileOverlay: false,
  canvasMode: "pieces",
  mirror: false,
};

const initialUI: UIState = {
  busy: false,
  error: null,
  pdfUrl: null,
  profile: null,
  profileNote: null,
  pattern: null,
  previousPieces: [],
  showComparison: false,
  showPrintPreview: false,
  showProjectorCalibration: false,
  seamCatalog: null,
  patternId: null,
  version: null,
  correctedSpec: null,
  builtInputs: null,
  sloperInches: {},
};

const initialTrace: TraceState = {
  events: [],
  selectedIndex: null,
  highlight: [],
  traceHighlight: [],
};

const initialPanels: PanelsState = {
  dimensionLevel: "bounds",
  focusPieceId: null,
  studioTab: "materials",
};

const initialState: StudioState = {
  garment: "circle-skirt",
  measurements: initialMeasurements,
  spec: initialSpec,
  ui: initialUI,
  trace: initialTrace,
  panels: initialPanels,
};

// --- Типы действий ---

type Action =
  | { type: "SET_GARMENT"; payload: GarmentId }
  | { type: "SET_MEASUREMENT"; payload: { key: keyof MeasurementsState; value: number } }
  | { type: "SET_SLOPER_INCHES"; payload: Record<string, number> }
  | { type: "SET_EASE_PROFILE"; payload: DesignSpec["easeProfile"] }
  | { type: "SET_WAIST_FINISH"; payload: DesignSpec["waistFinish"] }
  | { type: "SET_SHOW_ALLOWANCE"; payload: boolean }
  | { type: "SET_SHOW_DIMENSIONS"; payload: boolean }
  | { type: "SET_SHOW_TILE_OVERLAY"; payload: boolean }
  | { type: "SET_CANVAS_MODE"; payload: "pieces" | "sheets" }
  | { type: "SET_MIRROR"; payload: boolean }
  | { type: "SET_BUSY"; payload: boolean }
  | { type: "SET_ERROR"; payload: string | null }
  | { type: "SET_PDF_URL"; payload: string | null }
  | { type: "SET_PROFILE"; payload: SavedProfile | null }
  | { type: "SET_PROFILE_NOTE"; payload: string | null }
  | { type: "SET_PATTERN"; payload: PatternSet | { error: string } | null }
  | { type: "SET_PREVIOUS_PIECES"; payload: PatternPiece[] }
  | { type: "SET_SHOW_COMPARISON"; payload: boolean }
  | { type: "SET_SHOW_PRINT_PREVIEW"; payload: boolean }
  | { type: "SET_SHOW_PROJECTOR_CALIBRATION"; payload: boolean }
  | { type: "SET_SEAM_CATALOG"; payload: SeamCatalogEntry[] | null }
  | { type: "SET_PATTERN_ID"; payload: string | null }
  | { type: "SET_VERSION"; payload: number | null }
  | { type: "SET_CORRECTED_SPEC"; payload: DesignSpec | null }
  | { type: "SET_BUILT_INPUTS"; payload: UIState["builtInputs"] }
  | { type: "SET_EVENTS"; payload: Trace[] }
  | { type: "PUSH_EVENT"; payload: Trace }
  | { type: "CLEAR_EVENTS" }
  | { type: "SET_SELECTED_INDEX"; payload: number | null }
  | { type: "SET_HIGHLIGHT"; payload: string[] }
  | { type: "SET_TRACE_HIGHLIGHT"; payload: string[] }
  | { type: "CLEAR_EVENTS_AND_SELECTION" }
  | { type: "SET_DIMENSION_LEVEL"; payload: "bounds" | "edges" | "all" }
  | { type: "SET_FOCUS_PIECE_ID"; payload: string | null }
  | { type: "SET_STUDIO_TAB"; payload: "materials" | "sewing" | "methodology" | "seam-graph" }
  | { type: "RESET_PATTERN_ID_AND_VERSION" }
  | { type: "RESET_CORRECTED_SPEC" };

// --- Reducer ---

function studioReducer(state: StudioState, action: Action): StudioState {
  switch (action.type) {
    case "SET_GARMENT": {
      return {
        ...state,
        garment: action.payload,
        ui: { ...state.ui, patternId: null, version: null },
      };
    }

    case "SET_MEASUREMENT": {
      return {
        ...state,
        measurements: { ...state.measurements, [action.payload.key]: action.payload.value },
      };
    }

    case "SET_SLOPER_INCHES": {
      return {
        ...state,
        measurements: { ...state.measurements, sloperInches: action.payload },
      };
    }

    case "SET_EASE_PROFILE": {
      return {
        ...state,
        spec: { ...state.spec, easeProfile: action.payload },
        ui: { ...state.ui, correctedSpec: null },
      };
    }

    case "SET_WAIST_FINISH": {
      return {
        ...state,
        spec: { ...state.spec, waistFinish: action.payload },
        ui: { ...state.ui, correctedSpec: null },
      };
    }

    case "SET_SHOW_ALLOWANCE":
      return { ...state, spec: { ...state.spec, showAllowance: action.payload } };

    case "SET_SHOW_DIMENSIONS":
      return { ...state, spec: { ...state.spec, showDimensions: action.payload } };

    case "SET_SHOW_TILE_OVERLAY":
      return { ...state, spec: { ...state.spec, showTileOverlay: action.payload } };

    case "SET_CANVAS_MODE":
      return { ...state, spec: { ...state.spec, canvasMode: action.payload } };

    case "SET_MIRROR":
      return { ...state, spec: { ...state.spec, mirror: action.payload } };

    case "SET_BUSY":
      return { ...state, ui: { ...state.ui, busy: action.payload } };

    case "SET_ERROR":
      return { ...state, ui: { ...state.ui, error: action.payload } };

    case "SET_PDF_URL":
      return { ...state, ui: { ...state.ui, pdfUrl: action.payload } };

    case "SET_PROFILE":
      return { ...state, ui: { ...state.ui, profile: action.payload } };

    case "SET_PROFILE_NOTE":
      return { ...state, ui: { ...state.ui, profileNote: action.payload } };

    case "SET_PATTERN": {
      const pattern = action.payload;
      let newBuiltInputs = state.ui.builtInputs;
      if (pattern && "pieces" in pattern) {
        newBuiltInputs = {
          measurements: state.measurements as unknown as Record<string, number>,
          easeProfile: state.spec.easeProfile,
          lengthCm: state.measurements.lengthCm,
        };
      }
      return {
        ...state,
        ui: { ...state.ui, pattern, builtInputs: newBuiltInputs },
      };
    }

    case "SET_PREVIOUS_PIECES":
      return { ...state, ui: { ...state.ui, previousPieces: action.payload } };

    case "SET_SHOW_COMPARISON":
      return { ...state, ui: { ...state.ui, showComparison: action.payload } };

    case "SET_SHOW_PRINT_PREVIEW":
      return { ...state, ui: { ...state.ui, showPrintPreview: action.payload } };

    case "SET_SHOW_PROJECTOR_CALIBRATION":
      return { ...state, ui: { ...state.ui, showProjectorCalibration: action.payload } };

    case "SET_SEAM_CATALOG":
      return { ...state, ui: { ...state.ui, seamCatalog: action.payload } };

    case "SET_PATTERN_ID":
      return { ...state, ui: { ...state.ui, patternId: action.payload } };

    case "SET_VERSION":
      return { ...state, ui: { ...state.ui, version: action.payload } };

    case "SET_CORRECTED_SPEC":
      return { ...state, ui: { ...state.ui, correctedSpec: action.payload } };

    case "SET_BUILT_INPUTS":
      return { ...state, ui: { ...state.ui, builtInputs: action.payload } };

    case "SET_EVENTS":
      return { ...state, trace: { ...state.trace, events: action.payload } };

    case "PUSH_EVENT":
      return { ...state, trace: { ...state.trace, events: [...state.trace.events, action.payload] } };

    case "CLEAR_EVENTS":
      return { ...state, trace: { ...state.trace, events: [] } };

    case "SET_SELECTED_INDEX":
      return { ...state, trace: { ...state.trace, selectedIndex: action.payload } };

    case "SET_HIGHLIGHT":
      return { ...state, trace: { ...state.trace, highlight: action.payload } };

    case "SET_TRACE_HIGHLIGHT":
      return { ...state, trace: { ...state.trace, traceHighlight: action.payload } };

    case "CLEAR_EVENTS_AND_SELECTION":
      return {
        ...state,
        trace: { events: [], selectedIndex: null, highlight: [], traceHighlight: [] },
      };

    case "SET_DIMENSION_LEVEL":
      return { ...state, panels: { ...state.panels, dimensionLevel: action.payload } };

    case "SET_FOCUS_PIECE_ID":
      return { ...state, panels: { ...state.panels, focusPieceId: action.payload } };

    case "SET_STUDIO_TAB":
      return { ...state, panels: { ...state.panels, studioTab: action.payload } };

    case "RESET_PATTERN_ID_AND_VERSION":
      return { ...state, ui: { ...state.ui, patternId: null, version: null } };

    case "RESET_CORRECTED_SPEC":
      return { ...state, ui: { ...state.ui, correctedSpec: null } };

    default:
      return state;
  }
}

// --- Селекторы ---

export function selectGarment(state: StudioState): GarmentId {
  return state.garment;
}

export function selectMeasurements(state: StudioState): MeasurementsState {
  return state.measurements;
}

export function selectSpecState(state: StudioState): SpecState {
  return state.spec;
}

export function selectUI(state: StudioState): UIState {
  return state.ui;
}

export function selectTrace(state: StudioState): TraceState {
  return state.trace;
}

export function selectPanels(state: StudioState): PanelsState {
  return state.panels;
}

// Вычисляемые значения
export function selectDirty(state: StudioState): boolean {
  if (!state.ui.builtInputs) return false;
  if (state.spec.easeProfile !== state.ui.builtInputs?.easeProfile) return true;
  if (state.measurements.lengthCm !== state.ui.builtInputs?.lengthCm) return true;
  const keys = new Set([
    ...Object.keys(state.ui.builtInputs?.measurements ?? {}),
    ...Object.keys(state.measurements),
  ]);
  for (const key of keys) {
    const builtVal = state.ui.builtInputs?.measurements[key];
    const currentVal = state.measurements[key as keyof MeasurementsState];
    if (builtVal !== currentVal) return true;
  }
  return false;
}

export function selectExportBlocked(state: StudioState): boolean {
  if (!state.ui.pattern || "error" in state.ui.pattern) return false;
  const issues = state.ui.pattern.qc.issues;
  return issues.some((issue) => issue.level === "error");
}

export function selectExportBlockReason(state: StudioState): string {
  if (!state.ui.pattern || "error" in state.ui.pattern) return "";
  const issues = state.ui.pattern.qc.issues;
  const error = issues.find((issue) => issue.level === "error");
  return error?.human ?? "";
}

export function selectMeasurementsMm(state: StudioState): Record<string, number> {
  const m = state.measurements;
  const isSloper = SLOPER_GARMENTS.has(state.garment);
  if (isSloper) {
    return studioSloperMeasurements(m.sloperInches);
  }
  return studioMeasurements({
    waistMm: Math.round(m.waistCm * 10),
    hipMm: Math.round(m.hipCm * 10),
    waistToKneeMm: Math.round(m.waistToKneeCm * 10),
    neckMm: Math.round(m.neckCm * 10),
    bustMm: Math.round(m.bustCm * 10),
    backLengthMm: Math.round(m.backLengthCm * 10),
    backWidthMm: Math.round(m.backWidthCm * 10),
    shoulderMm: Math.round(m.shoulderCm * 10),
    armholeMm: Math.round(m.armholeCm * 10),
    underarmToDartMm: Math.round(m.underarmToDartCm * 10),
    trouserFrontLengthMm: Math.round(m.trouserFrontLengthCm * 10),
    trouserKneeLengthMm: Math.round(m.trouserKneeLengthCm * 10),
    trouserBottomWidthMm: Math.round(m.trouserBottomWidthCm * 10),
    trouserCrotchDepthMm: Math.round(m.trouserCrotchDepthCm * 10),
  });
}

export function selectSpec(state: StudioState): DesignSpec {
  return studioSpec({
    garment: state.garment,
    lengthMm: Math.round(state.measurements.lengthCm * 10),
    waistFinish: state.spec.waistFinish,
    easeProfile: state.spec.easeProfile,
  });
}

export function selectIsSloper(state: StudioState): boolean {
  return SLOPER_GARMENTS.has(state.garment);
}

export function selectNeedsLength(state: StudioState): boolean {
  const g = state.garment;
  return !SLOPER_GARMENTS.has(g) && !DRAWERS.has(g) && !LENGTH_FROM_MEASURES.has(g);
}

export function selectIsSloperGarment(state: StudioState): boolean {
  return SLOPER_GARMENTS.has(state.garment);
}

export function selectIsTorsoGarment(state: StudioState): boolean {
  return TORSO_GARMENTS.has(state.garment);
}

export function selectIsTrousersGarment(state: StudioState): boolean {
  return TROUSERS_GARMENTS.has(state.garment);
}

export function selectIsSlipGarment(state: StudioState): boolean {
  return SLIP_GARMENTS.has(state.garment);
}

export function selectIsDrawersGarment(state: StudioState): boolean {
  return DRAWERS.has(state.garment);
}

export function selectShowLengthInput(state: StudioState): boolean {
  const g = state.garment;
  return !SLOPER_GARMENTS.has(g) && !DRAWERS.has(g) && !LENGTH_FROM_MEASURES.has(g);
}

export function selectShowWaistFinish(state: StudioState): boolean {
  return !SLOPER_GARMENTS.has(state.garment) && !DRAWERS.has(state.garment) && !NO_WAISTBAND.has(state.garment);
}

export function selectSlipDefaultLength(_state: StudioState): number {
  return SLIP_DEFAULT_LENGTH_CM;
}

export function selectTorsoDefaults(_state: StudioState): typeof TORSO_DEFAULTS {
  return TORSO_DEFAULTS;
}

export function selectPivnickMeasurements(_state: StudioState): typeof PIVNICK_FORM_MEASUREMENTS {
  return PIVNICK_FORM_MEASUREMENTS;
}

// --- Хук ---

export function useStudioReducer() {
  const [state, dispatch] = useReducer(studioReducer, initialState);

  // Удобные action creators
  const actions = useMemo(
    () => ({
      setGarment: (garment: GarmentId) => dispatch({ type: "SET_GARMENT", payload: garment }),
      setMeasurement: (key: keyof typeof initialState.measurements, value: number) =>
        dispatch({ type: "SET_MEASUREMENT", payload: { key, value } }),
      setSloperInches: (inches: Record<string, number>) =>
        dispatch({ type: "SET_SLOPER_INCHES", payload: inches }),
      setEaseProfile: (easeProfile: DesignSpec["easeProfile"]) =>
        dispatch({ type: "SET_EASE_PROFILE", payload: easeProfile }),
      setWaistFinish: (waistFinish: DesignSpec["waistFinish"]) =>
        dispatch({ type: "SET_WAIST_FINISH", payload: waistFinish }),
      setShowAllowance: (show: boolean) =>
        dispatch({ type: "SET_SHOW_ALLOWANCE", payload: show }),
      setShowDimensions: (show: boolean) =>
        dispatch({ type: "SET_SHOW_DIMENSIONS", payload: show }),
      setShowTileOverlay: (show: boolean) =>
        dispatch({ type: "SET_SHOW_TILE_OVERLAY", payload: show }),
      setCanvasMode: (mode: "pieces" | "sheets") =>
        dispatch({ type: "SET_CANVAS_MODE", payload: mode }),
      setMirror: (mirror: boolean) =>
        dispatch({ type: "SET_MIRROR", payload: mirror }),
      setBusy: (busy: boolean) => dispatch({ type: "SET_BUSY", payload: busy }),
      setError: (error: string | null) => dispatch({ type: "SET_ERROR", payload: error }),
      setPdfUrl: (url: string | null) => dispatch({ type: "SET_PDF_URL", payload: url }),
      setProfile: (profile: SavedProfile | null) =>
        dispatch({ type: "SET_PROFILE", payload: profile }),
      setProfileNote: (note: string | null) => dispatch({ type: "SET_PROFILE_NOTE", payload: note }),
      setPattern: (pattern: PatternSet | { error: string } | null) =>
        dispatch({ type: "SET_PATTERN", payload: pattern }),
      setPreviousPieces: (pieces: PatternPiece[]) =>
        dispatch({ type: "SET_PREVIOUS_PIECES", payload: pieces }),
      setShowComparison: (show: boolean) =>
        dispatch({ type: "SET_SHOW_COMPARISON", payload: show }),
      setShowPrintPreview: (show: boolean) =>
        dispatch({ type: "SET_SHOW_PRINT_PREVIEW", payload: show }),
      setShowProjectorCalibration: (show: boolean) =>
        dispatch({ type: "SET_SHOW_PROJECTOR_CALIBRATION", payload: show }),
      setSeamCatalog: (catalog: SeamCatalogEntry[] | null) =>
        dispatch({ type: "SET_SEAM_CATALOG", payload: catalog }),
      setPatternId: (id: string | null) => dispatch({ type: "SET_PATTERN_ID", payload: id }),
      setVersion: (version: number | null) => dispatch({ type: "SET_VERSION", payload: version }),
      setCorrectedSpec: (spec: DesignSpec | null) =>
        dispatch({ type: "SET_CORRECTED_SPEC", payload: spec }),
      setBuiltInputs: (inputs: UIState["builtInputs"]) =>
        dispatch({ type: "SET_BUILT_INPUTS", payload: inputs }),
      setEvents: (events: Trace[]) => dispatch({ type: "SET_EVENTS", payload: events }),
      pushEvent: (event: Trace) => dispatch({ type: "PUSH_EVENT", payload: event }),
      clearEvents: () => dispatch({ type: "CLEAR_EVENTS" }),
      setSelectedIndex: (index: number | null) =>
        dispatch({ type: "SET_SELECTED_INDEX", payload: index }),
      setHighlight: (ids: string[]) => dispatch({ type: "SET_HIGHLIGHT", payload: ids }),
      setTraceHighlight: (ids: string[]) =>
        dispatch({ type: "SET_TRACE_HIGHLIGHT", payload: ids }),
      clearEventsAndSelection: () => dispatch({ type: "CLEAR_EVENTS_AND_SELECTION" }),
      setDimensionLevel: (level: "bounds" | "edges" | "all") =>
        dispatch({ type: "SET_DIMENSION_LEVEL", payload: level }),
      setFocusPieceId: (id: string | null) =>
        dispatch({ type: "SET_FOCUS_PIECE_ID", payload: id }),
      setStudioTab: (tab: "materials" | "sewing" | "methodology" | "seam-graph") =>
        dispatch({ type: "SET_STUDIO_TAB", payload: tab }),
      resetPatternIdAndVersion: () => dispatch({ type: "RESET_PATTERN_ID_AND_VERSION" }),
      resetCorrectedSpec: () => dispatch({ type: "RESET_CORRECTED_SPEC" }),
    }),
    []
  );

  return { state, dispatch, actions };
}

export type { Action };