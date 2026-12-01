import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import { readCommandArgs, readMeasurementKeys, runSecondOpinion } from "./index";

/**
 * Тест второго мнения целиком.
 *
 * Настоящий движок — GPL-3.0 и в репозитории нет, поэтому подставляем
 * исполняемый файл из `__fixtures__`. Он читает наш `.slm`, поэтому тест
 * проверяет и запись мерок, и разбор ответа, и подсчёт расхождений.
 */

const FAKE_CLI = fileURLToPath(new URL("./__fixtures__/fake-opensloper.mjs", import.meta.url));

afterEach(() => {
  vi.unstubAllEnvs();
});

/** Юбка: перед и спинка по 350 мм в талии, бок 600 мм. */
function skirtPieces(): PatternPiece[] {
  return [
    {
      id: "front",
      name: "Перед",
      outline: [
        { kind: "line", a: { x: 0, y: 0 }, b: { x: 350, y: 0 }, name: "waist" },
        { kind: "line", a: { x: 350, y: 0 }, b: { x: 350, y: 600 }, name: "side" },
        { kind: "line", a: { x: 350, y: 600 }, b: { x: 0, y: 600 }, name: "hem" },
        { kind: "line", a: { x: 0, y: 600 }, b: { x: 0, y: 0 } },
      ],
      seamAllowance: { mm: 10 },
      grain: { from: { x: 0, y: 0 }, to: { x: 0, y: 100 } },
      notches: [],
      darts: [],
      cutCount: 1,
      onFold: false,
      pieceNumber: 1,
      recipeRef: null,
    },
    {
      id: "back",
      name: "Спинка",
      outline: [
        { kind: "line", a: { x: 0, y: 0 }, b: { x: 350, y: 0 }, name: "waist" },
        { kind: "line", a: { x: 350, y: 0 }, b: { x: 350, y: 600 }, name: "side" },
        { kind: "line", a: { x: 350, y: 600 }, b: { x: 0, y: 600 }, name: "hem" },
        { kind: "line", a: { x: 0, y: 600 }, b: { x: 0, y: 0 } },
      ],
      seamAllowance: { mm: 10 },
      grain: { from: { x: 0, y: 0 }, to: { x: 0, y: 100 } },
      notches: [],
      darts: [],
      cutCount: 1,
      onFold: false,
      pieceNumber: 2,
      recipeRef: null,
    },
  ];
}

/** Запуск с подставным движком. */
function run(extra: Record<string, string> = {}) {
  for (const [key, value] of Object.entries(extra)) vi.stubEnv(key, value);
  vi.stubEnv("FAKE_OPENSLOPER_MODE", "ok");
  return runSecondOpinion({
    measurements: { waist: 700, hip: 980 },
    pieces: skirtPieces(),
    command: process.execPath,
    commandArgs: [FAKE_CLI],
    blockPath: "block.sloper",
    timeoutMs: 10_000,
  });
}

describe("второе мнение", () => {
  it("сравнивает числа и сходится, когда расхождения нет", async () => {
    const report = await run({ FAKE_OPENSLOPER_SIDE: "600" });

    expect(report.engine).toBe("opensloper");
    expect(report.version).toBe("0.10.0");
    expect(report.available).toBe(true);
    expect(report.status).toBe("ok");
    expect(report.verdict).toBe("ok");

    const waist = report.diffs.find((diff) => diff.metric === "waist");
    expect(waist?.ours).toBe(700);
    expect(waist?.theirs).toBe(700);
    expect(waist?.deltaMm).toBe(0);
  });

  it("расхождение в 4 мм — внимание, в 8 мм — расхождение", async () => {
    const warn = await run({ FAKE_OPENSLOPER_SIDE: "600", FAKE_OPENSLOPER_WAIST_SHIFT: "4" });
    expect(warn.verdict).toBe("warn");

    const fail = await run({ FAKE_OPENSLOPER_SIDE: "600", FAKE_OPENSLOPER_WAIST_SHIFT: "8" });
    expect(fail.verdict).toBe("fail");
  });

  it("замечания движка не путаются с нашим вердиктом", async () => {
    vi.stubEnv("FAKE_OPENSLOPER_MODE", "problems");
    vi.stubEnv("FAKE_OPENSLOPER_SIDE", "600");
    const report = await runSecondOpinion({
      measurements: { waist: 700 },
      pieces: skirtPieces(),
      command: process.execPath,
      commandArgs: [FAKE_CLI],
      blockPath: "block.sloper",
      timeoutMs: 10_000,
    });

    expect(report.status).toBe("problems");
    expect(report.problems).toHaveLength(1);
    expect(report.verdict).toBe("ok");
  });

  it("без блока движка второе мнение недоступно, а не ошибочно", async () => {
    const report = await runSecondOpinion({
      measurements: { waist: 700 },
      pieces: skirtPieces(),
      command: process.execPath,
      commandArgs: [FAKE_CLI],
      blockPath: "",
      timeoutMs: 10_000,
    });

    expect(report.available).toBe(false);
    expect(report.status).toBe("unavailable");
    expect(report.verdict).toBe("unknown");
    expect(report.detail).toContain("OPENSLOPER_BLOCK");
  });

  it("нет движка в системе — это «недоступно»", async () => {
    const report = await runSecondOpinion({
      measurements: { waist: 700 },
      pieces: skirtPieces(),
      command: "opensloper-cli-такого-нет",
      commandArgs: [],
      blockPath: "block.sloper",
      timeoutMs: 5_000,
    });

    expect(report.available).toBe(false);
    expect(report.status).toBe("unavailable");
    expect(report.detail).toContain("не найден");
  });

  it("нет переносимых мерок — двигаться не с чем", async () => {
    const report = await runSecondOpinion({
      measurements: { backWidth: 300 },
      pieces: skirtPieces(),
      command: process.execPath,
      commandArgs: [FAKE_CLI],
      blockPath: "block.sloper",
      timeoutMs: 10_000,
    });

    expect(report.available).toBe(false);
    expect(report.status).toBe("unavailable");
    expect(report.detail).toContain("нечего передать");
  });

  it("говорит, какие мерки не переданы движку", async () => {
    const report = await runSecondOpinion({
      measurements: { waist: 700, backWidth: 300 },
      pieces: skirtPieces(),
      command: process.execPath,
      commandArgs: [FAKE_CLI],
      blockPath: "block.sloper",
      timeoutMs: 10_000,
    });

    expect(report.notes.join(" ")).toContain("backWidth");
  });

  it("переопределение имён мерок из окружения доходит до файла", async () => {
    vi.stubEnv("OPENSLOPER_MEASUREMENT_KEYS", '{"waist": ["waist"]}');
    const report = await runSecondOpinion({
      measurements: { waist: 700 },
      pieces: skirtPieces(),
      command: process.execPath,
      commandArgs: [FAKE_CLI],
      blockPath: "block.sloper",
      timeoutMs: 10_000,
    });

    expect(report.measurements).toEqual([{ key: "waist", value: 700 }]);
  });
});

describe("настройки из окружения", () => {
  it("читает дополнительные аргументы команды", () => {
    expect(readCommandArgs('["--flag", "значение"]')).toEqual(["--flag", "значение"]);
    expect(readCommandArgs("не json")).toEqual([]);
    expect(readCommandArgs(undefined)).toEqual([]);
  });

  it("читает переопределение имён мерок", () => {
    expect(readMeasurementKeys('{"waist": ["waist"]}')).toEqual({ waist: ["waist"] });
    expect(readMeasurementKeys("не json")).toBeUndefined();
  });
});
