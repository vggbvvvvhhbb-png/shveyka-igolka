import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MEASUREMENT_LABELS } from "@shveyka/core";
import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import {
  buildSlmDocument,
  mapMeasurements,
  serializeSlm,
  type SlmMeasurement,
} from "./measurements";
import {
  DEFAULT_ENGINE_TIMEOUT_MS,
  OPENSLOPER_ENGINE_VERSION,
  runOpenSloperCheck,
  type EngineProblem,
} from "./engine";
import {
  compareMetrics,
  ourMetrics,
  verdictFor,
  verdictText,
  type MetricDiff,
  type Verdict,
} from "./compare";

/**
 * Второе мнение: OpenSloper как независимый контролёр качества.
 *
 * Поток один и строгий: наши мерки → файл `.slm` → движок строит **свою**
 * основу из тех же мерок → его собственный `check --json` → численное сравнение
 * с нашей геометрией → отчёт.
 *
 * Чего здесь нет и не должно быть: наша геометрия никуда не конвертируется и
 * ни под что не подгоняется. Мы отдаём мерки и получаем числа; решает
 * сравнение, а не подгонка.
 *
 * Если движка нет в системе — это не поломка студии, а отсутствие второго
 * мнения: отчёт честно говорит «движок недоступен».
 */

/** Статус проверки. */
export type SecondOpinionStatus = "ok" | "problems" | "failed" | "unavailable";

/** Отчёт о втором мнении. */
export type SecondOpinionReport = {
  /** Какой движок дал мнение. */
  engine: "opensloper";
  /** Версия движка. */
  version: string;
  /** Когда запускали. */
  ranAt: string;
  /** Движок ответил и его мнение можно читать. */
  available: boolean;
  /** Что произошло при запуске. */
  status: SecondOpinionStatus;
  /** Вердикт по расхождениям чисел. */
  verdict: Verdict;
  /** Замечания движка по его собственной основе. */
  problems: EngineProblem[];
  /** Расхождения по величинам. */
  diffs: MetricDiff[];
  /** Пояснения для человека. */
  notes: string[];
  /** Что пошло не так, если пошло. */
  detail: string | null;
  /** Мерки, которые ушли движку. */
  measurements: SlmMeasurement[];
};

/** Что нужно для запуска второго мнения. */
export type SecondOpinionInput = {
  /** Наши мерки в миллиметрах. */
  measurements: Record<string, number>;
  /** Наши детали выкройки. */
  pieces: PatternPiece[];
  /** Имя набора мерок — попадает в файл `.slm`. */
  name?: string;
  /** Команда запуска движка; по умолчанию — `OPENSLOPER_CLI` или `opensloper-cli`. */
  command?: string;
  /** Дополнительные аргументы команды. */
  commandArgs?: string[];
  /** Блок `.sloper`; по умолчанию — `OPENSLOPER_BLOCK`. */
  blockPath?: string;
  /** Сколько ждём ответа, миллисекунды. */
  timeoutMs?: number;
  /** Переопределение имён мерок: наш ключ → имена в OpenSloper. */
  measurementKeys?: Record<string, string[]>;
};

/**
 * Запускает второе мнение и собирает отчёт.
 *
 * Функция не бросает: недоступный движок — это результат, а не ошибка.
 */
export async function runSecondOpinion(input: SecondOpinionInput): Promise<SecondOpinionReport> {
  const ranAt = new Date().toISOString();
  const notes: string[] = [];

  const mapped = mapMeasurements(
    input.measurements,
    input.measurementKeys ?? readMeasurementKeys(process.env.OPENSLOPER_MEASUREMENT_KEYS)
  );
  for (const skipped of mapped.skipped) {
    notes.push(`Мерка «${measurementName(skipped.key)}» движку не передана: ${skipped.reason}.`);
  }

  if (mapped.measurements.length === 0) {
    return report({
      ranAt,
      available: false,
      status: "unavailable",
      verdict: "unknown",
      problems: [],
      diffs: [],
      notes,
      detail:
        "Движку нечего передать: ни одна наша мерка не имеет точного соответствия в OpenSloper.",
      measurements: [],
    });
  }

  const command = input.command ?? process.env.OPENSLOPER_CLI ?? "opensloper-cli";
  const commandArgs = input.commandArgs ?? readCommandArgs(process.env.OPENSLOPER_CLI_ARGS);
  const blockPath = input.blockPath ?? process.env.OPENSLOPER_BLOCK ?? "";

  if (!blockPath) {
    notes.push(
      "Блок OpenSloper для проверки не задан: переменная OPENSLOPER_BLOCK должна указывать на файл .sloper."
    );
    return report({
      ranAt,
      available: false,
      status: "unavailable",
      verdict: "unknown",
      problems: [],
      diffs: [],
      notes,
      detail:
        "Не указан блок OpenSloper для проверки: задайте OPENSLOPER_BLOCK (путь к файлу .sloper).",
      measurements: mapped.measurements,
    });
  }

  // Свой каталог на задачу: параллельные проверки не мешают друг другу, и
  // после проверки каталог уносится целиком.
  const workDir = await mkdtemp(join(tmpdir(), "shveyka-opensloper-"));
  try {
    const slmPath = join(workDir, "person.slm");
    const document = buildSlmDocument({
      name: input.name ?? "Shveyka",
      measurements: mapped.measurements,
    });
    await writeFile(slmPath, serializeSlm(document), "utf8");

    const result = await runOpenSloperCheck({
      command,
      commandArgs,
      blockPath,
      slmPath,
      timeoutMs: input.timeoutMs ?? DEFAULT_ENGINE_TIMEOUT_MS,
    });

    if (result.status === "failed" || result.status === "unavailable") {
      return report({
        ranAt,
        available: false,
        status: result.status,
        verdict: "unknown",
        problems: result.problems,
        diffs: [],
        notes,
        detail: result.detail,
        measurements: mapped.measurements,
      });
    }

    const comparison = compareMetrics(ourMetrics(input.pieces), result.values);
    notes.push(...comparison.notes);
    if (result.problems.length > 0) {
      notes.push(
        `Движок нашёл ${result.problems.length} замечаний к своей основе — они не влияют на вердикт по числам.`
      );
    }
    const verdict = verdictFor(comparison.diffs);
    notes.push(verdictText(verdict));

    return report({
      ranAt,
      available: true,
      status: result.status,
      verdict,
      problems: result.problems,
      diffs: comparison.diffs,
      notes,
      detail: null,
      measurements: mapped.measurements,
    });
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

/** Подпись мерки для человека; если ключа нет в словаре — сам ключ. */
function measurementName(key: string): string {
  const labels: Record<string, string> = MEASUREMENT_LABELS;
  const label = labels[key];
  return label ? `${label} (${key})` : key;
}

/** Собирает отчёт с полями по умолчанию. */
function report(input: {
  ranAt: string;
  available: boolean;
  status: SecondOpinionStatus;
  verdict: Verdict;
  problems: EngineProblem[];
  diffs: MetricDiff[];
  notes: string[];
  detail: string | null;
  measurements: SlmMeasurement[];
}): SecondOpinionReport {
  return {
    engine: "opensloper",
    version: OPENSLOPER_ENGINE_VERSION,
    ranAt: input.ranAt,
    available: input.available,
    status: input.status,
    verdict: input.verdict,
    problems: input.problems,
    diffs: input.diffs,
    notes: input.notes,
    detail: input.detail,
    measurements: input.measurements,
  };
}

/**
 * Читает дополнительные аргументы команды из переменной окружения.
 *
 * Формат — JSON-массив: `["--flag"]`. Нужен для случаев вида
 * `OPENSLOPER_CLI=node`, `OPENSLOPER_CLI_ARGS=["/путь/к/скрипту.mjs"]`.
 * Кривое значение — не повод падать: аргументы просто не добавляются.
 */
export function readCommandArgs(value: string | undefined): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

/**
 * Читает переопределение имён мерок из переменной окружения.
 *
 * Формат — JSON-объект: `{"waist": ["waist"]}`. Нужен, когда блок OpenSloper
 * ждёт не каталожное имя мерки.
 */
export function readMeasurementKeys(
  value: string | undefined
): Record<string, string[]> | undefined {
  if (!value) return undefined;
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
    const result: Record<string, string[]> = {};
    for (const [key, item] of Object.entries(parsed as Record<string, unknown>)) {
      if (Array.isArray(item)) {
        result[key] = item.filter((name): name is string => typeof name === "string");
      }
    }
    return result;
  } catch {
    return undefined;
  }
}
