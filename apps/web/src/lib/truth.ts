import { readRegistry } from "@shveyka/core/registry/registry";
import { FREESEWING_TEMPLATES } from "@shveyka/pattern/supplier/freesewing";
import { coverageVerdict, type CoverageVerdict } from "./coverage";

/**
 * Живые числа для витрины правды.
 *
 * Всё, что здесь отдаётся, прочитано из реестров: измерены — значит измерено,
 * не измерено — значит так и написано. Ничего не досочиняется и не
 * округляется «в красивую сторону»: пустое место в таблице означает, что
 * прогона не было.
 *
 * Реестры лежат на диске, поэтому читать их можно только на сервере. Страница
 * `/truth` — серверный компонент, и читает их прямо отсюда.
 */

/* ── Гейты качества ───────────────────────────────────────────────────────── */

/** Гейт из манифеста: имя и уровень нужны, чтобы строка была понятна. */
type ManifestGate = {
  id: number;
  name: string;
  level: string;
  bearing: boolean;
  status: string;
};

/** Манифест: названия гейтов и их уровни. */
type ManifestRegistry = {
  version?: string;
  gates: ManifestGate[];
};

/** Замер одного гейта. */
type MeasuredGate = {
  dr: number | null;
  fpr: number | null;
  n: number;
  level: string;
  status?: string;
  demoted?: boolean;
  note?: string;
};

/** Реестр эффективности гейтов. */
type EfficacyRegistry = {
  version: string;
  measuredAt: string;
  method?: {
    description?: string;
    limitations?: string;
    blindSpots?: string[];
  };
  gates: Record<string, MeasuredGate>;
};

/** Гейт качества: измеренные числа или честное «не измерено». */
export type GateMeasurement = {
  id: number;
  name: string;
  level: string;
  /** Доля найденных поломок: `null` — замера не было. */
  dr: number | null;
  /** Доля зря забракованных исправных выкроек: `null` — замера не было. */
  fpr: number | null;
  /** Сколько примеров прогнали. */
  n: number;
  /** Статус прогона: `measured`, `provisional` или `not-measured`. */
  status: string;
  /** Гейт понижен по уровню после замера. */
  demoted: boolean;
  /** Почему замер предварительный или почему гейт не измерен. */
  note: string | null;
};

/** Реестр бюджетов: норма, по которой гейт понижают после замера. */
type BudgetsRegistry = {
  settings: Record<string, Record<string, unknown>>;
};

/** Свод по гейтам. */
export type GatesSnapshot = {
  version: string;
  measuredAt: string;
  method: string | null;
  limitations: string | null;
  /** DR, ниже которого гейт понижают до метрики: из бюджетов. */
  demoteBelowDr: number | null;
  gates: GateMeasurement[];
  /** Сколько гейтов измерено. */
  measuredCount: number;
  /** Сколько гейтов всего. */
  totalCount: number;
};

/** Свод по гейтам качества. */
export function gatesSnapshot(): GatesSnapshot {
  const manifest = readRegistry<ManifestRegistry>("manifest.json");
  const efficacy = readRegistry<EfficacyRegistry>("gate-efficacy.json");
  const budgets = readRegistry<BudgetsRegistry>("budgets.json");
  const demoteBelowDr = budgets.settings.gateEfficacy?.demoteBelowDr;
  const gates = manifest.gates.map((gate) => {
    const measured = efficacy.gates[String(gate.id)];
    return {
      id: gate.id,
      name: gate.name,
      level: gate.level,
      dr: measured?.dr ?? null,
      fpr: measured?.fpr ?? null,
      n: measured?.n ?? 0,
      status: measured?.status ?? "not-measured",
      demoted: measured?.demoted ?? false,
      note: measured?.note ?? null,
    };
  });
  return {
    version: efficacy.version,
    measuredAt: efficacy.measuredAt,
    method: efficacy.method?.description ?? null,
    limitations: efficacy.method?.limitations ?? null,
    demoteBelowDr: typeof demoteBelowDr === "number" ? demoteBelowDr : null,
    gates,
    measuredCount: gates.filter((gate) => gate.n > 0).length,
    totalCount: gates.length,
  };
}

/* ── Покрытие графом швов ────────────────────────────────────────────────── */

/** Запись реестра покрытия. */
type CoverageEntry = {
  coverage: number;
  status: string;
  note: string;
  pieces: number;
  attached: number;
};

/** Реестр покрытия графом швов. */
type CoverageRegistry = {
  version: string;
  updatedAt: string;
  generator: string;
  generatorStatus: string;
  note: string;
  garments: Record<string, CoverageEntry>;
};

/** Строка покрытия по одной форме поставщика. */
export type CoverageRow = {
  /** Ключ в реестре: «freesewing:brian». */
  key: string;
  /** Название формы для человека. */
  label: string;
  /** Доля деталей, пришитых к чему-то. */
  coverage: number;
  /** Деталей в изделии всего. */
  pieces: number;
  /** Сколько деталей связано швами. */
  attached: number;
  /** Итог: проверено, проверено частично или проверить нечем. */
  verdict: CoverageVerdict;
  /** Словами прогона: что именно измерено. */
  note: string;
};

/** Свод по покрытию. */
export type CoverageSnapshot = {
  version: string;
  updatedAt: string;
  generator: string;
  note: string;
  rows: CoverageRow[];
  /** Сколько форм проверено полностью. */
  verifiedCount: number;
  /** Сколько форм проверить нечем. */
  unverifiedCount: number;
};

/** Название формы по идентификатору шаблона. */
function templateLabel(templateId: string): string {
  return FREESEWING_TEMPLATES.find((item) => item.id === templateId)?.label ?? templateId;
}

/** Свод по покрытию графом швов. */
export function coverageSnapshot(): CoverageSnapshot {
  const registry = readRegistry<CoverageRegistry>("graph-coverage.json");
  const rows = Object.entries(registry.garments).map(([key, entry]) => {
    const separator = key.indexOf(":");
    const templateId = separator < 0 ? key : key.slice(separator + 1);
    return {
      key,
      label: templateLabel(templateId),
      coverage: entry.coverage,
      pieces: entry.pieces,
      attached: entry.attached,
      verdict: coverageVerdict(entry.coverage),
      note: entry.note,
    };
  });
  return {
    version: registry.version,
    updatedAt: registry.updatedAt,
    generator: registry.generator,
    note: registry.note,
    rows,
    verifiedCount: rows.filter((row) => row.verdict === "verified").length,
    unverifiedCount: rows.filter((row) => row.verdict === "unverified").length,
  };
}

/* ── Визуальный контроль ─────────────────────────────────────────────────── */

/** Реестр визуального контроля. */
type EyeRegistry = {
  model: string;
  calibratedAt: string;
  status: string;
  protocol: string;
  fpr: number;
  fprThreshold: number;
  excludedFromReleaseGate: boolean;
  reason: string;
  visualGateEfficacySummary: Record<string, { n: number; dr: number; fpr: number }>;
  codeOraclesActivated: string[];
  vlmScope: string[];
};

/** Реестр визуальной сверки деталей. */
type ReviewRegistry = {
  generatedAt: string;
  garmentId: string;
  pieces: Array<{ pieceId: string; pieceName: string; pieceNumber: number; allMatch: boolean }>;
  summary: {
    total: number;
    fullyCorrect: number;
    dr: Record<string, number>;
    fpr: Record<string, number>;
  };
};

/** Признак детали — по-человечески. */
export const REVIEW_CHECK_LABELS: Record<string, string> = {
  closedContours: "замкнутость контура",
  hasCrossingLine: "пересечения линий",
  dartCount: "вытачки",
  dashedOutsideSolid: "штриховка не выходит за контур",
  labelOverlaps: "наложение подписей",
  pieceClass: "класс детали",
};

/** Что проверяла модель — по-человечески. */
export const VISUAL_CLASS_LABELS: Record<string, string> = {
  "triangle-notches": "треугольные надсечки",
  "no-darts": "отсутствие вытачек",
  "mirrored-piece": "зеркальная деталь",
  "chord-instead-curve": "хорда вместо кривой",
  "label-overlap": "наложение подписей",
};

/** Изделие, которое сверяли с эталоном. */
export const REVIEW_GARMENT_LABELS: Record<string, string> = {
  nightgown: "ночная рубашка",
};

/** Класс детали, который проверяла модель. */
export type VisualClass = {
  id: string;
  /** Что это за проверка — по-человечески. */
  label: string;
  n: number;
  dr: number;
  fpr: number;
};

/** Последняя визуальная сверка деталей. */
export type VisualReview = {
  generatedAt: string;
  garmentId: string;
  /** Изделие по-человечески. */
  garmentLabel: string;
  /** Сколько деталей сверяли. */
  pieces: number;
  /** Сколько деталей совпали с эталоном целиком. */
  fullyCorrect: number;
  /** Признаки и доля верно найденных по каждому. */
  checks: { id: string; label: string; dr: number }[];
};

/** Свод по визуальному контролю. */
export type VisualSnapshot = {
  model: string;
  calibratedAt: string;
  /** Статус модели в реестре: `decorative` — в релиз она не входит. */
  status: string;
  protocol: string;
  fpr: number;
  fprThreshold: number;
  excludedFromReleaseGate: boolean;
  reason: string;
  classes: VisualClass[];
  review: VisualReview | null;
};

/** Свод по визуальному контролю. */
export function visualSnapshot(): VisualSnapshot {
  const eye = readRegistry<EyeRegistry>("vlm-eye-status.json");
  let review: VisualReview | null = null;
  try {
    const registry = readRegistry<ReviewRegistry>("visual-review.json");
    review = {
      generatedAt: registry.generatedAt,
      garmentId: registry.garmentId,
      garmentLabel: REVIEW_GARMENT_LABELS[registry.garmentId] ?? registry.garmentId,
      pieces: registry.pieces.length,
      fullyCorrect: registry.summary.fullyCorrect,
      checks: Object.entries(registry.summary.dr).map(([id, dr]) => ({
        id,
        label: REVIEW_CHECK_LABELS[id] ?? id,
        dr,
      })),
    };
  } catch {
    // Файла сверки нет — раздела о сверке деталей не будет. Выдумывать его
    // нельзя: отсутствие записи само по себе ничего не доказывает.
    review = null;
  }
  return {
    model: eye.model,
    calibratedAt: eye.calibratedAt,
    status: eye.status,
    protocol: eye.protocol,
    fpr: eye.fpr,
    fprThreshold: eye.fprThreshold,
    excludedFromReleaseGate: eye.excludedFromReleaseGate,
    reason: eye.reason,
    classes: Object.entries(eye.visualGateEfficacySummary).map(([id, value]) => ({
      id,
      label: VISUAL_CLASS_LABELS[id] ?? id,
      n: value.n,
      dr: value.dr,
      fpr: value.fpr,
    })),
    review,
  };
}
