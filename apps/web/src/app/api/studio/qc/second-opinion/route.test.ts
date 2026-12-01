import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Тест маршрута /api/studio/qc/second-opinion.
 *
 * Проверяем то, что видно только здесь: маршрут не должен ронять студию, когда
 * независимого движка нет, и должен класть отчёт в базу, когда выкройка
 * сохранена.
 */

const mocks = vi.hoisted(() => ({
  getLatestPatternVersion: vi.fn(),
  getDesignSpec: vi.fn(),
  saveQcReportOpensloper: vi.fn(),
  runSecondOpinion: vi.fn(),
}));

vi.mock("@shveyka/db", () => ({
  getDbSingleton: () => ({}) as unknown,
  queries: {
    getLatestPatternVersion: mocks.getLatestPatternVersion,
    getDesignSpec: mocks.getDesignSpec,
    saveQcReportOpensloper: mocks.saveQcReportOpensloper,
  },
}));

vi.mock("@shveyka/agents/qc", () => ({
  runSecondOpinion: mocks.runSecondOpinion,
}));

const { POST } = await import("./route");

/** Отчёт недоступного движка. */
const UNAVAILABLE_REPORT = {
  engine: "opensloper",
  version: "0.10.0",
  ranAt: "2026-12-01T00:00:00.000Z",
  available: false,
  status: "unavailable",
  verdict: "unknown",
  problems: [],
  diffs: [],
  notes: [],
  detail: "движок не найден: opensloper-cli",
  measurements: [],
};

beforeEach(() => {
  vi.stubEnv("DATABASE_URL", "postgres://test");
  mocks.runSecondOpinion.mockReset();
  mocks.getLatestPatternVersion.mockReset();
  mocks.getDesignSpec.mockReset();
  mocks.saveQcReportOpensloper.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

/** Запрос к маршруту. */
function post(body: unknown): Request {
  return new Request("http://localhost/api/studio/qc/second-opinion", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

/** Спецификация юбки-солнца. */
const SPEC = {
  garment: "circle-skirt",
  silhouette: "circle",
  waistFinish: "none",
  dartPlacement: "none",
  sleeve: "none",
  collar: "none",
  closure: "none",
  lengthMm: 600,
  easeProfile: "classic",
  seamAllowanceMm: 10,
};

describe("маршрут второго мнения", () => {
  it("недоступный движок — это 200 со статусом, а не ошибка", async () => {
    mocks.runSecondOpinion.mockResolvedValue(UNAVAILABLE_REPORT);

    const response = await POST(post({ spec: SPEC, measurements: { waist: 700, hip: 980 } }));

    expect(response.status).toBe(200);
    const data = (await response.json()) as { report: { available: boolean; status: string } };
    expect(data.report.available).toBe(false);
    expect(data.report.status).toBe("unavailable");
  });

  it("собранная на ходу выкройка не сохраняется в базу", async () => {
    mocks.runSecondOpinion.mockResolvedValue(UNAVAILABLE_REPORT);

    const response = await POST(post({ spec: SPEC, measurements: { waist: 700, hip: 980 } }));
    const data = (await response.json()) as { persisted: boolean };

    expect(data.persisted).toBe(false);
    expect(mocks.saveQcReportOpensloper).not.toHaveBeenCalled();
  });

  it("сохранённая выкройка: отчёт уходит в базу", async () => {
    mocks.runSecondOpinion.mockResolvedValue({
      ...UNAVAILABLE_REPORT,
      available: true,
      verdict: "ok",
    });
    mocks.getLatestPatternVersion.mockResolvedValue({
      id: "v1",
      pattern_id: "pattern-1",
      version: 1,
      pieces: [],
      svg: null,
      created_by: "user",
      created_at: new Date(),
    });
    mocks.getDesignSpec.mockResolvedValue({ measurements: { waist: 700, hip: 980 } });

    const response = await POST(post({ patternId: "pattern-1" }));
    const data = (await response.json()) as { persisted: boolean };

    expect(response.status).toBe(200);
    expect(data.persisted).toBe(true);
    expect(mocks.saveQcReportOpensloper).toHaveBeenCalledTimes(1);
    expect(mocks.saveQcReportOpensloper.mock.calls[0][1].patternId).toBe("pattern-1");
  });

  it("неизвестная выкройка — 404", async () => {
    mocks.getLatestPatternVersion.mockResolvedValue(undefined);

    const response = await POST(post({ patternId: "нет-такой" }));
    expect(response.status).toBe(404);
  });

  it("запрос без параметров — 400, а не падение", async () => {
    const response = await POST(post({}));
    expect(response.status).toBe(400);
    expect(mocks.runSecondOpinion).not.toHaveBeenCalled();
  });

  it("мерки не числа — 400", async () => {
    const response = await POST(post({ spec: SPEC, measurements: { waist: "семьдесят" } }));
    expect(response.status).toBe(400);
  });
});
