import { spawn } from "node:child_process";

/**
 * Запуск OpenSloper как независимого контролёра.
 *
 * Движок ставится отдельно (GPL-3.0) и запускается как отдельный процесс: в
 * монорепозиторий он не попадает, линкуется — тоже. Мы пишем ему файл мерок
 * `.slm` и получаем его собственный отчёт `check --json`.
 *
 * Коды выхода движка (документация OpenSloper, раздел CLI, проверено
 * 01.12.2026):
 *
 * - `0` — проверка прошла;
 * - `1` — проверка нашла проблемы (это **не** сбой: JSON в stdout читается);
 * - `2` — ошибка запуска: неверные аргументы или нечитаемый файл. Это сбой
 *   обвязки, а не «QC не прошёл», и путать их нельзя.
 *
 * Формат JSON в stdout не зафиксирован в документации, поэтому разбор
 * нарочно терпимый: движок отдаёт и список замечаний, и все вычисленные
 * значения, а как именно они названы — смотрим по нескольким известным
 * вариантам. Неопознанное не выдумывается, а пропускается.
 */

/** Версия движка, на которую рассчитан код. */
export const OPENSLOPER_ENGINE_VERSION = "0.10.0";

/** Сколько ждём ответа движка по умолчанию, миллисекунды. */
export const DEFAULT_ENGINE_TIMEOUT_MS = 30_000;

/** Что удалось узнать у движка. */
export type EngineProblem = {
  /** Код замечания — как его назвал движок. */
  code: string;
  /** Текст замечания. */
  message: string;
  /** Серьёзность, если движок её указал. */
  severity: string | null;
};

/** Итог запуска движка. */
export type EngineResult = {
  /**
   * `ok` — проверка прошла;
   * `problems` — движок нашёл замечания (это его мнение, а не наш вердикт);
   * `failed` — движок не смог закончить проверку;
   * `unavailable` — движка нет в системе.
   */
  status: "ok" | "problems" | "failed" | "unavailable";
  /** Все вычисленные движком значения, миллиметры. */
  values: Record<string, number>;
  /** Замечания движка по своей основе. */
  problems: EngineProblem[];
  /** Пояснение для человека, если что-то пошло не так. */
  detail: string | null;
  /** Код выхода процесса, если процесс завершился. */
  exitCode: number | null;
  /** Сколько занял запуск, миллисекунды. */
  durationMs: number;
};

/** Что нужно движку для проверки. */
export type RunCheckInput = {
  /** Команда запуска: путь к бинарнику или его имя. */
  command: string;
  /** Дополнительные аргументы команды (например, путь к скрипту-обёртке). */
  commandArgs: string[];
  /** Блок `.sloper`, который проверяем. */
  blockPath: string;
  /** Файл мерок `.slm`, который мы только что записали. */
  slmPath: string;
  /** Сколько ждём ответа, миллисекунды. */
  timeoutMs: number;
};

/**
 * Запускает `check --json` и возвращает разобранный ответ.
 *
 * Функция ничего не бросает: сбой движка — это результат, а не исключение.
 * Студия должна показать «второе мнение недоступно», а не упасть.
 */
export async function runOpenSloperCheck(input: RunCheckInput): Promise<EngineResult> {
  const started = Date.now();
  const args = [...input.commandArgs, "check", input.blockPath, "-m", input.slmPath, "--json"];

  return new Promise<EngineResult>((resolve) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const finish = (result: EngineResult): void => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(result);
    };

    const child = spawn(input.command, args, { windowsHide: true });

    child.stdout?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.setEncoding("utf8");
    child.stderr?.on("data", (chunk: string) => {
      stderr += chunk;
    });

    timer = setTimeout(() => {
      child.kill();
      finish({
        status: "failed",
        values: {},
        problems: [],
        detail: `движок не ответил за ${Math.round(input.timeoutMs / 1000)} с — проверка прервана`,
        exitCode: null,
        durationMs: Date.now() - started,
      });
    }, input.timeoutMs);

    child.on("error", (cause: unknown) => {
      const notFound = errorCode(cause) === "ENOENT";
      finish({
        status: notFound ? "unavailable" : "failed",
        values: {},
        problems: [],
        detail: notFound
          ? `движок не найден: ${input.command}`
          : `движок не запустился: ${cause instanceof Error ? cause.message : "неизвестная причина"}`,
        exitCode: null,
        durationMs: Date.now() - started,
      });
    });

    child.on("close", (code) => {
      const durationMs = Date.now() - started;
      if (code === 2) {
        finish({
          status: "failed",
          values: {},
          problems: [],
          detail: `движок не смог прочитать файл (код 2)${stderr.trim() ? `: ${stderr.trim()}` : ""}`,
          exitCode: code,
          durationMs,
        });
        return;
      }
      if (code !== 0 && code !== 1) {
        finish({
          status: "failed",
          values: {},
          problems: [],
          detail: `движок завершился с кодом ${code ?? "нет"}${stderr.trim() ? `: ${stderr.trim()}` : ""}`,
          exitCode: code,
          durationMs,
        });
        return;
      }
      const payload = extractJson(stdout);
      if (payload === null) {
        finish({
          status: "failed",
          values: {},
          problems: [],
          detail: "не удалось разобрать ответ движка: в stdout нет JSON",
          exitCode: code,
          durationMs,
        });
        return;
      }
      finish({
        status: code === 1 ? "problems" : "ok",
        values: collectValues(payload),
        problems: collectProblems(payload),
        detail: null,
        exitCode: code,
        durationMs,
      });
    });
  });
}

/** Достаёт JSON из stdout: сначала целиком, потом — самый внешний объект. */
export function extractJson(text: string): unknown | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1)) as unknown;
      } catch {
        return null;
      }
    }
    return null;
  }
}

/** Ключи, в которых движок может положить вычисленные значения. */
const VALUE_CONTAINERS = [
  "values",
  "computed",
  "computedValues",
  "computed_values",
  "results",
  "result",
  "objects",
];

/** Ключи, которые не являются мерками, даже если это числа. */
const RESERVED_KEYS = new Set(["version", "format", "code", "id", "index", "count"]);

/** Ключи, в которых движок может положить замечания. */
const PROBLEM_CONTAINERS = ["problems", "issues", "warnings", "errors"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Код системной ошибки (например, `ENOENT` — «файла нет»). */
function errorCode(error: unknown): string | null {
  if (!isRecord(error)) return null;
  const code = error.code;
  return typeof code === "string" ? code : null;
}

/** Числовые значения записи без служебных ключей. */
function numbersOf(record: Record<string, unknown>): Record<string, number> {
  const values: Record<string, number> = {};
  for (const [key, item] of Object.entries(record)) {
    if (RESERVED_KEYS.has(key)) continue;
    if (typeof item === "number" && Number.isFinite(item)) values[key] = item;
  }
  return values;
}

/**
 * Достаёт из ответа движка все вычисленные значения.
 *
 * Значения ищутся в известных контейнерах («values», «computed» и подобные) на
 * двух уровнях вложенности; если контейнеров нет, берутся числа из корня
 * ответа. Неопознанное не угадывается.
 */
export function collectValues(payload: unknown): Record<string, number> {
  if (!isRecord(payload)) return {};

  let level: Record<string, unknown>[] = [payload];
  for (let depth = 0; depth < 2; depth += 1) {
    const next: Record<string, unknown>[] = [];
    for (const node of level) {
      for (const container of VALUE_CONTAINERS) {
        const child = node[container];
        if (isRecord(child)) next.push(child);
      }
    }
    for (const node of next) {
      const values = numbersOf(node);
      if (Object.keys(values).length > 0) return values;
    }
    level = next;
    if (level.length === 0) break;
  }

  return numbersOf(payload);
}

/** Достаёт из ответа движка замечания. */
export function collectProblems(payload: unknown): EngineProblem[] {
  if (!isRecord(payload)) return [];
  for (const container of PROBLEM_CONTAINERS) {
    const child = payload[container];
    if (Array.isArray(child)) return child.map(toProblem);
  }
  return [];
}

/** Приводит замечание движка к общему виду. */
function toProblem(item: unknown): EngineProblem {
  if (typeof item === "string") {
    return { code: "problem", message: item, severity: null };
  }
  if (!isRecord(item)) {
    return { code: "problem", message: "замечание движка", severity: null };
  }
  const code = firstString(item, ["code", "id", "rule"]);
  const message = firstString(item, ["message", "text", "description", "detail", "human"]);
  const severity = firstString(item, ["severity", "level", "kind"]);
  return {
    code: code ?? "problem",
    message: message ?? code ?? "замечание движка",
    severity,
  };
}

/** Первый непустой строковый ключ из списка. */
function firstString(record: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim().length > 0) return value.trim();
  }
  return null;
}
