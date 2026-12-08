import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import { baseEdgeName, cutTotal, segmentLength } from "@shveyka/pattern";
import { SECOND_OPINION_DIFF_OK_MM, SECOND_OPINION_DIFF_WARN_MM } from "@shveyka/pattern/norms";

/**
 * Численное сравнение: наша геометрия против их расчёта.
 *
 * Сравниваются **числа**, а не формулы и не контуры. Наше построение — первый
 * источник истины, OpenSloper — второе мнение, и спор решают миллиметры.
 *
 * Сравниваемые величины берутся из наших деталей по тем же правилам, что и
 * наш собственный контролёр (`checkWaistSum`, `checkHemMin`): длина ребра —
 * это длина кривой, а не хорды, а обхват изделия — сумма деталей с учётом
 * «резать 2» и кроя по сгибу.
 */

/** Порог, до которого расхождение не считается расхождением, миллиметры. */
export const DIFF_OK_MM = SECOND_OPINION_DIFF_OK_MM;

/** Порог, за которым расхождение считается серьёзным, миллиметры. */
export const DIFF_WARN_MM = SECOND_OPINION_DIFF_WARN_MM;

/** Как метрика собирается из деталей. */
export type MetricMode =
  /** Сумма по всем деталям с учётом кроя: обхват изделия. */
  | "total"
  /** Самая длинная из деталей: длина шва. */
  | "max";

/** Описание одной сравниваемой величины. */
export type MetricDefinition = {
  /** Ключ метрики: одинаковый у нас и у них. */
  key: string;
  /** Как это называется по-русски. */
  labelRu: string;
  /** Как метрика собирается из деталей. */
  mode: MetricMode;
  /** Имена рёбер, из которых она собирается. */
  edges: string[];
};

/**
 * Сравниваемые величины.
 *
 * Имена рёбер — те же, что в наших рецептах («талия», «бок», «низ», «плечо»,
 * «горловина»), поэтому список работает для любого кроя: чего нет в выкройке,
 * то просто не сравнивается.
 */
export const METRICS: readonly MetricDefinition[] = [
  { key: "waist", labelRu: "обхват талии изделия", mode: "total", edges: ["waist"] },
  { key: "hip", labelRu: "обхват бёдер изделия", mode: "total", edges: ["hip"] },
  { key: "hem", labelRu: "длина низа изделия", mode: "total", edges: ["hem"] },
  { key: "side", labelRu: "длина бокового шва", mode: "max", edges: ["side"] },
  { key: "shoulder", labelRu: "длина плечевого шва", mode: "max", edges: ["shoulder"] },
  { key: "neck", labelRu: "длина горловины", mode: "max", edges: ["neck"] },
];

/**
 * Имена вычисленных значений OpenSloper, которым соответствует наша метрика.
 *
 * Формат ответа `check --json` в документации не зафиксирован, поэтому у
 * каждой метрики несколько возможных имён: берём первое, которое движок
 * действительно прислал. Ничего не угадываем — если имени нет, метрика
 * пропускается и попадает в пояснение.
 *
 * TODO verify: сверить список с реальным ответом `check --json` после
 * установки движка (см. docs/solutions/48-opensloper-second-opinion.md).
 */
export const THEIRS_CANDIDATES: Record<string, string[]> = {
  waist: ["waist", "waist_circumference", "waist_total", "waist_length"],
  hip: ["hip", "hip_circumference", "hip_total", "hip_length"],
  hem: ["hem", "hem_length", "hem_sweep", "sweep"],
  side: ["side", "side_length", "side_seam"],
  shoulder: ["shoulder", "shoulder_length", "shoulder_seam"],
  neck: ["neck", "neck_length", "neck_line"],
};

/** Наша величина в миллиметрах. */
export type OurMetric = {
  /** Ключ метрики. */
  key: string;
  /** Как это называется по-русски. */
  labelRu: string;
  /** Значение в миллиметрах. */
  valueMm: number;
};

/** Расхождение по одной величине. */
export type MetricDiff = {
  /** Ключ метрики. */
  metric: string;
  /** Как это называется по-русски. */
  labelRu: string;
  /** Наше значение, миллиметры. */
  ours: number;
  /** Их значение, миллиметры. */
  theirs: number;
  /** Расхождение: наше минус их, миллиметры. */
  deltaMm: number;
  /** Насколько расхождение серьёзно. */
  level: "ok" | "warn" | "fail";
};

/** Вердикт по всем расхождениям. */
export type Verdict = "ok" | "warn" | "fail" | "unknown";

/** Длина всех рёбер детали с указанными именами, миллиметры. */
export function edgeLength(piece: PatternPiece, edges: string[]): number {
  let sum = 0;
  for (const segment of piece.outline) {
    if (!segment.name) continue;
    if (!edges.includes(baseEdgeName(segment.name))) continue;
    sum += segmentLength(segment);
  }
  return sum;
}

/**
 * Собирает наши величины для сравнения.
 *
 * Метрика, которой в выкройке нет, в список не попадает: сравнивать нечего.
 */
export function ourMetrics(pieces: PatternPiece[]): OurMetric[] {
  const metrics: OurMetric[] = [];
  for (const definition of METRICS) {
    if (definition.mode === "total") {
      const sum = pieces.reduce(
        (total, piece) => total + edgeLength(piece, definition.edges) * cutTotal(piece),
        0
      );
      if (sum <= 0) continue;
      metrics.push({ key: definition.key, labelRu: definition.labelRu, valueMm: sum });
      continue;
    }
    const lengths = pieces.map((piece) => edgeLength(piece, definition.edges));
    const present = lengths.filter((value) => value > 0);
    if (present.length === 0) continue;
    metrics.push({
      key: definition.key,
      labelRu: definition.labelRu,
      valueMm: Math.max(...present),
    });
  }
  return metrics;
}

/** Серьёзность расхождения по его величине. */
export function levelFor(deltaMm: number): "ok" | "warn" | "fail" {
  const absolute = Math.abs(deltaMm);
  if (absolute <= DIFF_OK_MM) return "ok";
  if (absolute <= DIFF_WARN_MM) return "warn";
  return "fail";
}

/** Округление до десятых: миллиметры с точностью до 0,1 мм. */
function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Результат сравнения. */
export type ComparisonResult = {
  /** Расхождения по величинам, которые есть у обеих сторон. */
  diffs: MetricDiff[];
  /** Пояснения для человека: что сравнить не удалось и почему. */
  notes: string[];
};

/**
 * Сравнивает наши величины с их значениями.
 *
 * Величина, которой нет у движка, пропускается с пояснением: отсутствие числа
 * — не расхождение, а нехватка данных.
 */
export function compareMetrics(
  ours: OurMetric[],
  theirs: Record<string, number>
): ComparisonResult {
  const diffs: MetricDiff[] = [];
  const notes: string[] = [];

  for (const metric of ours) {
    const candidates = THEIRS_CANDIDATES[metric.key] ?? [];
    const found = candidates.find(
      (key) => typeof theirs[key] === "number" && Number.isFinite(theirs[key])
    );
    if (!found) {
      notes.push(`Движок не сообщил «${metric.labelRu}» — сравнить нечего.`);
      continue;
    }
    const theirValue = theirs[found];
    const delta = metric.valueMm - theirValue;
    diffs.push({
      metric: metric.key,
      labelRu: metric.labelRu,
      ours: round1(metric.valueMm),
      theirs: round1(theirValue),
      deltaMm: round1(delta),
      level: levelFor(delta),
    });
  }

  return { diffs, notes };
}

/**
 * Вердикт по расхождениям: худшее расхождение определяет вердикт.
 *
 * Если сравнивать было нечего — вердикта нет: это «unknown», а не «ok».
 */
export function verdictFor(diffs: MetricDiff[]): Verdict {
  if (diffs.length === 0) return "unknown";
  if (diffs.some((diff) => diff.level === "fail")) return "fail";
  if (diffs.some((diff) => diff.level === "warn")) return "warn";
  return "ok";
}

/** Человекочитаемое пояснение вердикта. */
export function verdictText(verdict: Verdict): string {
  if (verdict === "ok") return "Расхождений нет: наши числа совпали с расчётом OpenSloper.";
  if (verdict === "warn") {
    return "Расхождения есть, но небольшие — в пределах рабочей погрешности.";
  }
  if (verdict === "fail") {
    return "Расхождение серьёзное: наша геометрия и расчёт OpenSloper заметно разошлись.";
  }
  return "Сравнить было нечего: движок не сообщил ни одной сопоставимой величины.";
}
