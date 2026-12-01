import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { collectProblems, collectValues, runOpenSloperCheck } from "./engine";

/**
 * Тест запуска внешнего движка.
 *
 * Настоящий `opensloper-cli` — GPL-3.0 и в репозитории нет, поэтому запускаем
 * подставной исполняемый файл и проверяем главное: коды выхода различаются,
 * «движок нашёл проблемы» — не то же самое, что «движок сломался», а зависший
 * движок прерывается по таймауту.
 */

const FAKE_CLI = fileURLToPath(new URL("./__fixtures__/fake-opensloper.mjs", import.meta.url));

afterEach(() => {
  vi.unstubAllEnvs();
});

/** Запускает подставной движок в нужном режиме. */
async function run(mode: string, extra: Record<string, string> = {}) {
  for (const [key, value] of Object.entries(extra)) vi.stubEnv(key, value);
  vi.stubEnv("FAKE_OPENSLOPER_MODE", mode);
  return runOpenSloperCheck({
    command: process.execPath,
    commandArgs: [FAKE_CLI],
    blockPath: "block.sloper",
    slmPath: "person.slm",
    timeoutMs: 10_000,
  });
}

describe("запуск OpenSloper", () => {
  it("читает ответ движка при коде выхода 0", async () => {
    const result = await run("ok", { FAKE_OPENSLOPER_SIDE: "420" });

    expect(result.status).toBe("ok");
    expect(result.exitCode).toBe(0);
    expect(result.problems).toEqual([]);
    expect(result.values.side).toBe(420);
  });

  it("код 1 — это замечания движка, а не сбой", async () => {
    const result = await run("problems");

    expect(result.status).toBe("problems");
    expect(result.exitCode).toBe(1);
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0].code).toBe("MISSING_MEASUREMENT");
    expect(result.problems[0].message).toContain("мерки");
  });

  it("код 2 — сбой обвязки, а не «QC не прошёл»", async () => {
    const result = await run("fail");

    expect(result.status).toBe("failed");
    expect(result.exitCode).toBe(2);
    expect(result.values).toEqual({});
    expect(result.detail).toContain("2");
  });

  it("несуществующий движок — это «недоступен», а не «проверка провалена»", async () => {
    const result = await runOpenSloperCheck({
      command: "opensloper-cli-такого-нет",
      commandArgs: [],
      blockPath: "block.sloper",
      slmPath: "person.slm",
      timeoutMs: 5_000,
    });

    expect(result.status).toBe("unavailable");
    expect(result.detail).toContain("не найден");
  });

  it("не JSON в stdout — сбой разбора, а не вердикт", async () => {
    const result = await run("garbage");

    expect(result.status).toBe("failed");
    expect(result.detail).toContain("JSON");
  });

  it("зависший движок прерывается по таймауту", async () => {
    vi.stubEnv("FAKE_OPENSLOPER_MODE", "hang");
    const result = await runOpenSloperCheck({
      command: process.execPath,
      commandArgs: [FAKE_CLI],
      blockPath: "block.sloper",
      slmPath: "person.slm",
      timeoutMs: 1_000,
    });

    expect(result.status).toBe("failed");
    expect(result.detail).toContain("не ответил");
  });
});

describe("разбор ответа движка", () => {
  it("берёт вычисленные значения из контейнера", () => {
    expect(collectValues({ values: { waist: 700, side: 420 } })).toEqual({
      waist: 700,
      side: 420,
    });
  });

  it("берёт значения из корня, если контейнера нет", () => {
    expect(collectValues({ waist: 700, version: 1 })).toEqual({ waist: 700 });
  });

  it("не путает служебные числа с мерками", () => {
    expect(collectValues({ version: 3, format: "check-result" })).toEqual({});
  });

  it("читает замечания и из строк, и из объектов", () => {
    expect(collectProblems({ problems: ["строка"] })).toEqual([
      { code: "problem", message: "строка", severity: null },
    ]);
    expect(
      collectProblems({ issues: [{ code: "OPEN", message: "не замкнут", severity: "error" }] })
    ).toEqual([{ code: "OPEN", message: "не замкнут", severity: "error" }]);
  });
});
