import { z } from "zod";
import { MEASUREMENT_KEYS } from "./measurements";
import scaleData from "./data/grade-scales.json";

/**
 * Градация выкроек: правила перехода от размера к размеру.
 *
 * Градация — это не «растянуть чертёж», а пересчитать его по правилам: те же
 * пропорции, другие мерки. Поэтому здесь нет точек и кривых, а есть шкалы:
 * сколько миллиметров прибавляется к мерке при переходе на размер больше.
 *
 * Числа в шкалах — данные, а не формулы: их можно проверить, исправить и
 * заменить, когда появятся сканы книг (Zeisler 1917, Pivnick 1949). Пока
 * сканов нет, в шкалах лежит современная практика, и это прямо написано в
 * поле `source`.
 */

/** Размер шкалы. */
export const GradeSizeSchema = z.object({
  /** Номер размера: 40, 42, 44… */
  size: z.number().int().positive(),
  /** Подпись для человека: «44», «M». */
  label: z.string().min(1).max(20),
});

export type GradeSize = z.infer<typeof GradeSizeSchema>;

/** Правило градации: одна мерка и её шаг по размерам. */
export const GradeRuleSchema = z.object({
  /** Ключ мерки: «waist», «hip», «bust»… */
  target: z.string().min(1),
  /**
   * На сколько миллиметров мерка меняется при переходе на один номер
   * размера.
   *
   * Единица — номер размера, а не «размер»: в сетке 44 → 46 это два номера,
   * и шаг приходится делить. Так правило можно проверить по таблице, не
   * считая в уме.
   */
  perSizeMm: z.number(),
});

export type GradeRule = z.infer<typeof GradeRuleSchema>;

/** Шкала градации: набор размеров и правила перехода между ними. */
export const GradeScaleSchema = z.object({
  id: z.string().min(1).max(60),
  /** Название шкалы для человека. */
  label: z.string().min(1).max(120),
  /** Пояснение: откуда данные и чего в них нет. */
  note: z.string().max(600).optional(),
  /** Размер, на котором шкала определена. */
  baseSize: z.number().int().positive(),
  /** Мерки базового размера: на них шкала и держится. */
  base: z.record(z.string(), z.number()),
  /** Размеры шкалы по возрастанию. */
  sizes: z.array(GradeSizeSchema).min(2).max(80),
  /** Правила перехода между размерами. */
  rules: z.array(GradeRuleSchema).min(1).max(40),
  /** Откуда данные шкалы. */
  source: z.object({
    book: z.string().min(1).max(120),
    note: z.string().max(400),
  }),
});

export type GradeScale = z.infer<typeof GradeScaleSchema>;

/** Книга, шкала которой ждёт скан. */
export const PendingBookScaleSchema = z.object({
  id: z.string().min(1).max(60),
  label: z.string().min(1).max(160),
  note: z.string().max(400),
});

export type PendingBookScale = z.infer<typeof PendingBookScaleSchema>;

/** Книга шкал целиком: готовые шкалы и места под книжные. */
export const GradeScaleBookSchema = z.object({
  scales: z.array(GradeScaleSchema),
  pending: z.array(PendingBookScaleSchema),
});

export type GradeScaleBook = z.infer<typeof GradeScaleBookSchema>;

/** Известные ключи мерок — строкой, чтобы сравнивать без приведения типов. */
const KNOWN_MEASUREMENTS = new Set<string>(MEASUREMENT_KEYS);

/**
 * Разбирает книгу шкал.
 *
 * Ошибка — понятная строка по-русски: битая шкала не должна выглядеть как
 * пустая. Неизвестная мерка в правиле — тоже ошибка: правило, которое
 * ничего не меняет, хуже, чем его отсутствие.
 */
export function parseGradeScales(raw: unknown): GradeScaleBook {
  const parsed = GradeScaleBookSchema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const path = first.path.join(".");
    throw new Error(
      `Шкалы градации читаются с ошибкой (${path}: ${first.message}). Файл шкал нужно поправить.`
    );
  }
  for (const scale of parsed.data.scales) {
    for (const rule of scale.rules) {
      if (!KNOWN_MEASUREMENTS.has(rule.target)) {
        throw new Error(
          `В шкале «${scale.label}» правило ссылается на неизвестную мерку «${rule.target}».`
        );
      }
    }
  }
  return parsed.data;
}

/**
 * Книга шкал, вшитая в код.
 *
 * Файл `data/grade-scales.json` импортируется прямо в сборку: ядро работает и
 * в браузере, где доступа к файловой системе нет. Проверка файла идёт при
 * первом обращении, а не при импорте: битые данные не должны ронять
 * приложение на старте.
 */
let cached: GradeScaleBook | null = null;

/** Книга шкал. */
export function gradeScales(): GradeScaleBook {
  if (!cached) {
    cached = parseGradeScales(scaleData);
  }
  return cached;
}

/** Шкала по идентификатору. */
export function gradeScaleById(id: string): GradeScale | null {
  return gradeScales().scales.find((scale) => scale.id === id) ?? null;
}

/** Правило шкалы для мерки. */
export function gradeRuleFor(scale: GradeScale, measurement: string): GradeRule | null {
  return scale.rules.find((rule) => rule.target === measurement) ?? null;
}

/**
 * Пересчитывает мерки под другой размер.
 *
 * `fromSize` — размер, в котором мерки сняты; `toSize` — нужный размер.
 * Мерки, которых нет в наборе, остаются как есть: недостающую мерку
 * градация не заменяет.
 */
export function applyScaleToMeasurements(
  scale: GradeScale,
  fromSize: number,
  toSize: number,
  measurements: Record<string, number>
): Record<string, number> {
  const step = toSize - fromSize;
  const result: Record<string, number> = { ...measurements };
  for (const rule of scale.rules) {
    const value = result[rule.target];
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    result[rule.target] = value + rule.perSizeMm * step;
  }
  return result;
}

/**
 * Размер по мерке: обратная задача градации.
 *
 * Возвращает номер размера — дробный, если мерка попадает между размерами.
 * Это честнее, чем округление: человек виден точнее, чем ряд размеров.
 */
export function sizeFromMeasurement(
  scale: GradeScale,
  measurements: Record<string, number>,
  measurement: string
): number | null {
  const rule = gradeRuleFor(scale, measurement);
  const baseValue = scale.base[measurement];
  const value = measurements[measurement];
  if (!rule || typeof baseValue !== "number" || typeof value !== "number") return null;
  if (!Number.isFinite(value) || rule.perSizeMm === 0) return null;
  return scale.baseSize + (value - baseValue) / rule.perSizeMm;
}

/** Ближайший размер шкалы к заданному номеру. */
export function nearestScaleSize(scale: GradeScale, size: number): GradeSize | null {
  if (scale.sizes.length === 0) return null;
  let best = scale.sizes[0];
  for (const candidate of scale.sizes) {
    if (Math.abs(candidate.size - size) < Math.abs(best.size - size)) {
      best = candidate;
    }
  }
  return best;
}

/**
 * Мерки для размера.
 *
 * Если базовый размер не указан, он берётся у шкалы: считать градацию «от
 * себя» без указания размера нельзя — иначе результат невоспроизводим.
 */
export function gradeMeasurements(
  scale: GradeScale,
  targetSize: number,
  measurements: Record<string, number>,
  fromSize: number = scale.baseSize
): Record<string, number> {
  return applyScaleToMeasurements(scale, fromSize, targetSize, measurements);
}
