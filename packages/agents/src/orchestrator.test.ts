import { describe, expect, it, vi } from "vitest";
import type { ControllerInput, ControllerResult, DesignSpec, PatternSet } from "@shveyka/core";
import {
  applicablePatch,
  changedPieces,
  CONTROLLER_AGENT,
  MAX_FIX_ITERATIONS,
  runStudio,
} from "./orchestrator";

const spec: DesignSpec = {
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

/**
 * Заглушка сборки: отдаёт деталь с заранее заданными замечаниями.
 *
 * Сборка в тестах настоящая не нужна: проверяем оркестрацию — порядок
 * событий, применение правки и предел итераций.
 */
function fakeBuild(issuesPerVersion: { code: string; human: string }[][]) {
  let call = 0;
  const build = vi.fn((input: { spec: DesignSpec; version?: number }): PatternSet => {
    const issues = issuesPerVersion[Math.min(call, issuesPerVersion.length - 1)] ?? [];
    call += 1;
    const piece = {
      id: "body",
      name: "Юбка",
      outline: [
        {
          kind: "line" as const,
          a: { x: 0, y: 0 },
          b: { x: input.spec.lengthMm, y: 0 },
          name: "hem",
        },
      ],
      seamAllowance: { mm: 10 },
      grain: { from: { x: 0, y: 0 }, to: { x: 0, y: 10 } },
      notches: [],
      darts: [],
      cutCount: 1,
      onFold: false,
      pieceNumber: 1,
      recipeRef: null,
    };
    return {
      id: "studio",
      spec: input.spec,
      measurementSetId: "measurements",
      pieces: [piece],
      version: input.version ?? 1,
      qc: {
        passed: issues.every((issue) => !issue.human.startsWith("ОШИБКА")),
        issues: issues.map((issue) => ({
          level: "warn" as const,
          code: issue.code,
          human: issue.human,
          pieces: ["body"],
        })),
      },
      seams: [],
    };
  });
  return build;
}

/** Контролёр-заглушка: всегда предлагает одну и ту же правку. */
function fakeController(
  patch?: Partial<DesignSpec>
): (input: ControllerInput) => Promise<ControllerResult> {
  return vi.fn(async () => ({
    advices: [
      {
        code: "HEM_MIN",
        level: "warn" as const,
        explanation: "Низа не хватает: юбка будет задирать.",
        patch,
      },
    ],
    model: "test-model",
    degraded: null,
    paidFallback: false,
    usage: { promptTokens: 1, completionTokens: 2, totalTokens: 3 },
  }));
}

describe("оркестратор студии", () => {
  it("начинает с плана и заканчивает артефактом", async () => {
    const events: string[] = [];
    const build = fakeBuild([[]]);
    await runStudio(
      { spec, measurements: { waist: 700 } },
      {
        build: build as never,
        controller: fakeController(),
        onEvent: (event) => events.push(event.t),
      }
    );

    expect(events[0]).toBe("plan");
    expect(events).toContain("tool");
    expect(events).toContain("artifact");
  });

  it("показывает замечания с пояснением контролёра", async () => {
    const build = fakeBuild([[{ code: "HEM_MIN", human: "Низа мало" }]]);
    const result = await runStudio(
      { spec, measurements: { waist: 700 } },
      { build: build as never, controller: fakeController() }
    );

    const qc = result.trace.find((event) => event.t === "qc");
    expect(qc).toBeDefined();
    if (qc?.t === "qc") {
      expect(qc.code).toBe("HEM_MIN");
      expect(qc.pieces).toEqual(["body"]);
      expect(qc.explanation).toContain("задирать");
    }
  });

  it("применяет правку параметром и пересобирает выкройку", async () => {
    const build = fakeBuild([[{ code: "HEM_MIN", human: "Низа мало" }], []]);
    const result = await runStudio(
      { spec, measurements: { waist: 700 } },
      { build: build as never, controller: fakeController({ lengthMm: 700 }) }
    );

    expect(build).toHaveBeenCalledTimes(2);
    expect(result.pattern.spec.lengthMm).toBe(700);
    expect(result.iterations).toBe(1);

    const artifacts = result.trace.filter((event) => event.t === "artifact");
    expect(artifacts).toHaveLength(2);
    const last = artifacts[1];
    if (last?.t === "artifact") {
      expect(last.version).toBe(2);
      expect(last.diff.fromVersion).toBe(1);
      expect(last.diff.summary).toContain("lengthMm = 700");
    }
  });

  it("не пересобирает без правки", async () => {
    const build = fakeBuild([[{ code: "HEM_MIN", human: "Низа мало" }]]);
    const result = await runStudio(
      { spec, measurements: { waist: 700 } },
      { build: build as never, controller: fakeController() }
    );

    expect(build).toHaveBeenCalledTimes(1);
    expect(result.iterations).toBe(0);
  });

  it("останавливается после трёх пересборок", async () => {
    const build = fakeBuild([[{ code: "HEM_MIN", human: "Низа мало" }]]);
    // Каждый раз контролёр предлагает новую длину: иначе правка ничего не
    // меняет и цикл остановится сам.
    let step = 700;
    const controller = vi.fn(async () => ({
      advices: [
        {
          code: "HEM_MIN",
          level: "warn" as const,
          explanation: "Низа не хватает",
          patch: { lengthMm: step++ },
        },
      ],
      model: "test-model",
      degraded: null,
      paidFallback: false,
      usage: { promptTokens: 1, completionTokens: 2, totalTokens: 3 },
    }));

    const result = await runStudio(
      { spec, measurements: { waist: 700 } },
      { build: build as never, controller }
    );

    // Первая сборка плюс три пересборки — и стоп.
    expect(build).toHaveBeenCalledTimes(MAX_FIX_ITERATIONS + 1);
    expect(result.iterations).toBe(MAX_FIX_ITERATIONS);
  });

  it("останавливается, когда правка ничего не меняет", async () => {
    const build = fakeBuild([[{ code: "HEM_MIN", human: "Низа мало" }]]);
    const result = await runStudio(
      { spec, measurements: { waist: 700 } },
      { build: build as never, controller: fakeController({ lengthMm: 600 }) }
    );

    // Правка совпадает с текущими параметрами: пересборка не изменит ничего.
    expect(build).toHaveBeenCalledTimes(1);
    expect(result.iterations).toBe(0);
  });

  it("не применяет правку, которая ломает спецификацию", async () => {
    const build = fakeBuild([[{ code: "HEM_MIN", human: "Низа мало" }]]);
    const result = await runStudio(
      { spec, measurements: { waist: 700 } },
      { build: build as never, controller: fakeController({ lengthMm: -5 }) }
    );

    expect(build).toHaveBeenCalledTimes(1);
    expect(result.pattern.spec.lengthMm).toBe(600);
  });

  it("показывает заметку, если контролёр не ответил", async () => {
    const build = fakeBuild([[{ code: "HEM_MIN", human: "Низа мало" }]]);
    const controller = vi.fn(async () => ({
      advices: [{ code: "HEM_MIN", level: "warn" as const, explanation: "Низа мало" }],
      model: null,
      degraded: "Контролёр не ответил — показаны замечания проверки без пояснений.",
      paidFallback: false,
      usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
    }));

    const result = await runStudio(
      { spec, measurements: { waist: 700 } },
      { build: build as never, controller }
    );

    const notice = result.trace.find((event) => event.t === "notice");
    expect(notice).toBeDefined();
    if (notice?.t === "notice") {
      expect(notice.message).toContain("Контролёр не ответил");
      expect(notice.agent).toBe(CONTROLLER_AGENT);
    }
  });

  it("находит детали, изменившиеся между версиями", () => {
    const before = [
      {
        id: "body",
        outline: [{ kind: "line" as const, a: { x: 0, y: 0 }, b: { x: 100, y: 0 } }],
      },
    ];
    const after = [
      {
        id: "body",
        outline: [{ kind: "line" as const, a: { x: 0, y: 0 }, b: { x: 120, y: 0 } }],
      },
    ];
    expect(changedPieces(before as never, after as never)).toEqual(["body"]);
  });
});

describe("выбор правки", () => {
  const issues = [
    {
      level: "warn" as const,
      code: "HEM_MIN",
      human: "Низа мало",
      pieces: ["body"],
    },
  ];

  it("берёт правку по замечанию из отчёта", () => {
    const chosen = applicablePatch(spec, issues, [{ code: "HEM_MIN", patch: { lengthMm: 700 } }]);
    expect(chosen?.patch).toEqual({ lengthMm: 700 });
  });

  it("не берёт правку по чужому коду", () => {
    const chosen = applicablePatch(spec, issues, [{ code: "ЧУЖОЙ", patch: { lengthMm: 700 } }]);
    expect(chosen).toBeNull();
  });

  it("не берёт пустую правку", () => {
    const chosen = applicablePatch(spec, issues, [{ code: "HEM_MIN", patch: { lengthMm: 600 } }]);
    expect(chosen).toBeNull();
  });

  it("не берёт правку с недопустимым значением", () => {
    const chosen = applicablePatch(spec, issues, [
      { code: "HEM_MIN", patch: { easeProfile: "нет" } as unknown as Partial<DesignSpec> },
    ]);
    expect(chosen).toBeNull();
  });
});
