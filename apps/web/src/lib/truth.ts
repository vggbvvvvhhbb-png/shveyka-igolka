import { readRegistry } from "@shveyka/core/registry/registry";
import { FREESEWING_TEMPLATES } from "@shveyka/pattern/supplier/freesewing";
import { buildPassport, type VerificationPassport } from "@shveyka/pattern/qc/passport";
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
    /** Законные изменения: изделие осталось годным, гейт молчал правильно. */
    legalVariants?: { id: string; count: number; witness: string }[];
    /** Пробелы покрытия: дефект есть, а заявленное свойство его не видит. */
    coverageGaps?: { id: string; count: number; witness: string }[];
    /** Покрытие предметом: сколько изделий гейту есть что проверять. */
    coverage?: { anchors: number; anchorsWithDeclaredPairs: number; declaredPairs: number };
    /**
     * Каталог мутаций целиком — с признаком «измерить нечем».
     *
     * Нужен ради одного класса: мутации, у которой нет измеримого гейта
     * или которая не дефект вменяемости. Такая мутация не попадает ни в
     * знаменатель DR, ни в слепые пятна — и без отдельного списка витрина
     * сказала бы «слепых пятен нет», а на деле часть дефектов не проверяется
     * вовсе. Причина не измеримости лежит в `note` и обязана быть видна.
     */
    mutations?: {
      id: string;
      label: string;
      gate?: number | null;
      measured?: boolean;
      note?: string;
    }[];
  };
  gates: Record<string, MeasuredGate>;
};

/** Гейт качества: измеренные числа или честное «не измерено». */
export type GateMeasurement = {
  id: number;
  name: string;
  level: string;
  /** Несущий гейт: его результат входит в решение о выдаче. */
  bearing: boolean;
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
  /** Держит норматив §8.6: DR не ниже нормы и FPR не выше. */
  holdsNorm: boolean;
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
  /** Норматив DR для error-гейта: ниже — гейт понижают до метрики. */
  drMin: number | null;
  /** Норматив FPR для error-гейта: выше — гейт понижают до метрики. */
  fprMax: number | null;
  gates: GateMeasurement[];
  /** Сколько гейтов измерено. */
  measuredCount: number;
  /** Сколько гейтов всего. */
  totalCount: number;
  /** Сколько несущих гейтов держат норматив. */
  holdsNormCount: number;
  /** Сколько несущих гейтов всего. */
  bearingCount: number;
  /** Дефекты, которые никто не поймал. */
  blindSpots: string[];
  /** Законные изменения: гейт молчал правильно. */
  legalVariants: { id: string; count: number; witness: string }[];
  /** Пробелы покрытия: дефект есть, а свойство его не видит. */
  coverageGaps: { id: string; count: number; witness: string }[];
  /**
   * Классы дефектов, для которых замера нет: измерить нечем.
   *
   * Отдельный список, а не сноска: «слепых пятен нет» читается как «мы всё
   * проверяем», и это неправда, пока часть классов дефектов не измерена
   * вовсе. У каждой записи есть причина — почему замера нет.
   */
  unmeasuredMutations: { id: string; label: string; gate: number | null; note: string }[];
  /** Покрытие предметом: сколько изделий гейту есть что проверять. */
  coverage: { anchors: number; anchorsWithDeclaredPairs: number; declaredPairs: number } | null;
};

/**
 * Держит ли гейт норматив §8.6.
 *
 * Гейт без замера норматив не держит: неизвестное — не «проверено». Гейт с
 * малой выборкой — тоже: при n < 139 решение об уровне не принимается.
 */
function gateHoldsNorm(
  gate: { dr: number | null; fpr: number | null; status: string },
  drMin: number | null,
  fprMax: number | null
): boolean {
  if (gate.dr === null || gate.status === "not-measured") return false;
  if (gate.status === "provisional") return false;
  if (drMin !== null && gate.dr < drMin) return false;
  if (fprMax !== null && gate.fpr !== null && gate.fpr > fprMax) return false;
  return true;
}

/** Свод по гейтам качества. */
export function gatesSnapshot(): GatesSnapshot {
  const manifest = readRegistry<ManifestRegistry>("manifest.json");
  const efficacy = readRegistry<EfficacyRegistry>("gate-efficacy.json");
  const budgets = readRegistry<BudgetsRegistry>("budgets.json");
  const drMin = budgets.settings.gateEfficacy?.drMin;
  const fprMax = budgets.settings.gateEfficacy?.fprMax;
  const gates = manifest.gates.map((gate) => {
    const measured = efficacy.gates[String(gate.id)];
    const row = {
      id: gate.id,
      name: gate.name,
      level: gate.level,
      bearing: gate.bearing,
      dr: measured?.dr ?? null,
      fpr: measured?.fpr ?? null,
      n: measured?.n ?? 0,
      status: measured?.status ?? "not-measured",
      demoted: measured?.demoted ?? false,
      note: measured?.note ?? null,
    };
    return {
      ...row,
      holdsNorm: gateHoldsNorm(
        row,
        typeof drMin === "number" ? drMin : null,
        typeof fprMax === "number" ? fprMax : null
      ),
    };
  });
  const bearing = gates.filter((gate) => gate.bearing);
  return {
    version: efficacy.version,
    measuredAt: efficacy.measuredAt,
    method: efficacy.method?.description ?? null,
    limitations: efficacy.method?.limitations ?? null,
    drMin: typeof drMin === "number" ? drMin : null,
    fprMax: typeof fprMax === "number" ? fprMax : null,
    gates,
    measuredCount: gates.filter((gate) => gate.n > 0).length,
    totalCount: gates.length,
    holdsNormCount: bearing.filter((gate) => gate.holdsNorm).length,
    bearingCount: bearing.length,
    blindSpots: efficacy.method?.blindSpots ?? [],
    legalVariants: efficacy.method?.legalVariants ?? [],
    coverageGaps: efficacy.method?.coverageGaps ?? [],
    unmeasuredMutations: (efficacy.method?.mutations ?? [])
      .filter((mutation) => mutation.measured === false)
      .map((mutation) => ({
        id: mutation.id,
        label: mutation.label,
        gate: mutation.gate ?? null,
        note: mutation.note ?? "причина не измеримости не записана",
      })),
    coverage: efficacy.method?.coverage ?? null,
  };
}

/* ── Паспорт проверок ──────────────────────────────────────────────────────── */

/**
 * Паспорт проверок изделия: что проверено, что проверено слабо, что не
 * проверено вовсе.
 *
 * Считается из тех же реестров, что и витрина правды, и по тому же
 * нормативу §8.6. Функция живёт на сервере: реестры лежат на диске, а
 * браузерный бандл не должен тянуть за собой файловую систему.
 */
export function passportSnapshot(): VerificationPassport {
  const gates = gatesSnapshot();
  return buildPassport(
    gates.gates.map((gate) => ({
      id: gate.id,
      name: gate.name,
      level: gate.level,
      bearing: gate.bearing,
      dr: gate.dr,
      fpr: gate.fpr,
      n: gate.n,
      status: gate.status,
      ...(gate.note ? { note: gate.note } : {}),
    })),
    {
      drMin: gates.drMin ?? 0.9,
      fprMax: gates.fprMax ?? 0.02,
    }
  );
}

/* ── Тренд DR ─────────────────────────────────────────────────────────────── */

/** Реестр истории измерений гейтов. */
type EfficacyHistoryRegistry = {
  version: string;
  note: string;
  maxEntries: number;
  measurements: {
    measuredAt: string;
    gates: Record<string, { dr: number | null; fpr: number | null; n: number; level: string }>;
  }[];
};

/** Одна точка тренда. */
export type TrendPoint = {
  /** Дата замера. */
  measuredAt: string;
  /** Доля пойманных поломок. */
  dr: number | null;
  /** Доля зря забракованных исправных выкроек. */
  fpr: number | null;
  /** Сколько примеров прогнали. */
  n: number;
};

/** Тренд одного гейта. */
export type GateTrend = {
  /** Номер гейта. */
  id: number;
  /** Название гейта. */
  name: string;
  /** Точки по времени, от ранней к поздней. */
  points: TrendPoint[];
  /** На сколько DR поднялся (или упал) от первой точки к последней. */
  delta: number | null;
};

/** Свод по тренду. */
export type TrendSnapshot = {
  version: string;
  note: string;
  /** Сколько измерений в истории. */
  measurements: number;
  /** Ряды тренда по гейтам. */
  rows: GateTrend[];
  /** Измерений не было: тренда нет. */
  empty: boolean;
};

/**
 * Тренд DR по гейтам.
 *
 * История пишет ночной стенд (`scripts/gate-efficacy-trend.ts`): по одному
 * прогону на запись. Тренд — это не украшение витрины, а способ увидеть,
 * что правда движется: гейт, чей DR падает ночь за ночью, не «работает
 * стабильно», а разваливается.
 */
export function efficacyTrendSnapshot(): TrendSnapshot {
  const empty: TrendSnapshot = {
    version: "",
    note: "",
    measurements: 0,
    rows: [],
    empty: true,
  };
  let history: EfficacyHistoryRegistry;
  try {
    history = readRegistry<EfficacyHistoryRegistry>("gate-efficacy-history.json");
  } catch {
    // Истории ещё нет: первый ночной прогон её напишет. Тренда нет — и это
    // надо сказать честно, а не показать пустую таблицу «всё стабильно».
    return empty;
  }
  const manifest = readRegistry<ManifestRegistry>("manifest.json");
  const measurements = history.measurements ?? [];
  const rows: GateTrend[] = [];
  for (const gate of manifest.gates) {
    const points = measurements
      .map((measurement) => {
        const value = measurement.gates?.[String(gate.id)];
        if (!value) return null;
        return {
          measuredAt: measurement.measuredAt,
          dr: value.dr,
          fpr: value.fpr,
          n: value.n,
        };
      })
      .filter((point): point is TrendPoint => point !== null);
    if (points.length < 2) continue;
    const first = points[0].dr;
    const last = points[points.length - 1].dr;
    rows.push({
      id: gate.id,
      name: gate.name,
      points,
      delta: first === null || last === null ? null : last - first,
    });
  }
  return {
    version: history.version ?? "",
    note: history.note ?? "",
    measurements: measurements.length,
    rows,
    empty: rows.length === 0,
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
  /** Был ли визуальный контроль измерен вообще. */
  measured: boolean;
  model: string;
  calibratedAt: string;
  /** Статус модели в реестре: `decorative` — в релиз она не входит. */
  status: string;
  protocol: string;
  fpr: number | null;
  fprThreshold: number | null;
  excludedFromReleaseGate: boolean;
  reason: string;
  classes: VisualClass[];
  review: VisualReview | null;
};

/**
 * Свод по визуальному контролю.
 *
 * Реестра визуального контроля может не быть: это отсутствие замера, а не
 * поломка страницы. Показываем честную пустоту, а не выдуманные нули.
 */
export function visualSnapshot(): VisualSnapshot {
  let eye: EyeRegistry;
  try {
    eye = readRegistry<EyeRegistry>("vlm-eye-status.json");
  } catch {
    return {
      measured: false,
      model: "—",
      calibratedAt: "",
      status: "not-measured",
      protocol: "—",
      fpr: null,
      fprThreshold: null,
      excludedFromReleaseGate: false,
      reason: "визуальный контроль не измерялся: нет реестра registry/vlm-eye-status.json",
      classes: [],
      review: null,
    };
  }
  let review: VisualReview | null = null;
  try {
    const registry = readRegistry<ReviewRegistry>("visual-review.json");
    // Пустая сверка (ни одной проверенной детали) — это не замер: показывать
    // её как «0 % верно найдено» значило бы выдать отсутствие данных за провал.
    if (registry.summary.total > 0) {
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
    }
  } catch {
    // Файла сверки нет — раздела о сверке деталей не будет. Выдумывать его
    // нельзя: отсутствие записи само по себе ничего не доказывает.
    review = null;
  }
  return {
    measured: true,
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
