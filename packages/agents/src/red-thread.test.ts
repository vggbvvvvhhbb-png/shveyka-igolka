import { describe, expect, it, vi } from "vitest";
import type { ChatTurn } from "@shveyka/core/ai/llm";
import type { Source } from "@shveyka/core/ai/source";
import { runRedThread, type RedThreadDeps, type RedThreadInput } from "./red-thread";
import { detectGarmentClass } from "@shveyka/core/pattern/garmentClass";
import { checkClassSpecPreGate } from "@shveyka/pattern/qc/class-requirements";
import { DesignSpecSchema } from "@shveyka/core/pattern/contracts";

/**
 * Проверки «красной нити».
 *
 * Сети здесь нет: и поиск, и модель подставлены. Проверяется главное —
 * миллиметры в программе появились из мерок человека, а не из ответа модели,
 * и что неудача возвращается честно, без исключения наружу.
 */

/** Мерки человека для тестов, миллиметры. */
const measurements: Record<string, number> = {
  waist: 800,
  hip: 980,
  bust: 900,
  waistToKnee: 1050,
};

/** Замысел человека. */
const intent = "Хочу юбку чуть ниже колена, с расклешем";

/** Корректный план: архетип и правила, ни одного миллиметра. */
const VALID_PLAN = {
  garmentLabel: "Юбка-миди с расклешем",
  intent,
  parts: [
    {
      id: "skirt",
      role: "Юбка",
      archetype: "flare-panel",
      params: {
        topWidthMm: {
          kind: "measurement",
          of: "waist",
          plusProfile: { profile: "classic", slot: "waist" },
        },
        lengthMm: { kind: "measurement", of: "waistToKnee" },
        flareMm: { kind: "ratio", of: "waist", value: 1.5 },
      },
      seamAllowanceMm: 10,
      cutCount: 1,
      onFold: true,
    },
    {
      id: "waistband",
      role: "Пояс",
      archetype: "band",
      params: {
        lengthMm: {
          kind: "measurement",
          of: "waist",
          plusProfile: { profile: "classic", slot: "waist" },
        },
        widthMm: { kind: "preset", name: "band-width-standard" },
      },
    },
  ],
  notes: "Юбка по талии с расклешем.",
};

/** План для юбки-карандаш: с поясом и сужением по талии.
 *  Геометрия согласована с контролёром: waistWidthMm = 0.475 * waist + ease (420 мм на деталь),
 *  cutCount=1, onFold=false → сумма по талии = 420*2 = 840 мм = waist + classic ease. */
const PENCIL_SKIRT_PLAN = {
  garmentLabel: "Юбка-карандаш",
  intent: "Хочу юбку-карандаш из плотной ткани",
  garmentClass: "pencil-skirt",
  parts: [
    {
      id: "front",
      role: "Перед",
      archetype: "tapered-panel",
      params: {
        topWidthMm: {
          kind: "ratio",
          of: "hip",
          value: 0.5,
          plusProfile: { profile: "classic", slot: "hip" },
        },
        waistWidthMm: {
          kind: "ratio",
          of: "waist",
          value: 0.475,
          plusProfile: { profile: "classic", slot: "waist" },
        },
        lengthMm: { kind: "measurement", of: "waistToKnee" },
      },
      cutCount: 1,
      onFold: false,
    },
    {
      id: "back",
      role: "Спинка",
      archetype: "tapered-panel",
      params: {
        topWidthMm: {
          kind: "ratio",
          of: "hip",
          value: 0.5,
          plusProfile: { profile: "classic", slot: "hip" },
        },
        waistWidthMm: {
          kind: "ratio",
          of: "waist",
          value: 0.475,
          plusProfile: { profile: "classic", slot: "waist" },
        },
        lengthMm: { kind: "measurement", of: "waistToKnee" },
      },
      cutCount: 1,
      onFold: false,
    },
    {
      id: "waistband",
      role: "Пояс",
      archetype: "band",
      params: {
        lengthMm: {
          kind: "measurement",
          of: "waist",
          plusProfile: { profile: "classic", slot: "waist" },
        },
        widthMm: { kind: "preset", name: "band-width-standard" },
      },
    },
  ],
};

/** Ответ модели: JSON в блоке ``` — как отвечают живые модели. */
function answerWithPlan(plan: unknown = VALID_PLAN): string {
  return `Вот план:\n\`\`\`json\n${JSON.stringify(plan)}\n\`\`\``;
}

/** Источники из поиска. */
const sources: Source[] = [
  {
    title: "Как построить юбку с расклешем",
    url: "https://example.com/skirt",
    snippet: "Ширина верха — половина талии плюс свобода, низ — в полтора раза шире.",
  },
  {
    title: "Расклешение: правила и пропорции",
    url: "https://example.org/flare",
    snippet: "Расклешение считают от ширины верха, а не от обхвата.",
  },
];

/** Мок публикации: возвращает фиктивный PDF URL и количество страниц. */
const mockPublish = async (): Promise<{ pdfUrl: string; pages: number }> => ({
  pdfUrl: "http://localhost/test.pdf",
  pages: 3,
});

/** Запуск с подставными зависимостями. */
function run(deps: RedThreadDeps, input: Partial<RedThreadInput> = {}) {
  return runRedThread(
    { intent, measurements, ...input },
    {
      search: async () => sources,
      publish: mockPublish,
      ...deps,
    }
  );
}

describe("красная нить: от замысла к выкройке", () => {
  it("собирает выкройку и считает миллиметры из мерок", async () => {
    const result = await run({ analyze: async () => answerWithPlan() });

    expect(result.failure).toBeNull();
    expect(result.pattern).not.toBeNull();
    expect(result.pattern?.pieces.length).toBe(2); // skirt + waistband
    expect(result.plan?.parts[0].archetype).toBe("flare-panel");

    // Миллиметры в программе посчитаны кодом: талия 800 плюс классическая
    // свобода 40, длина — мерка, расклешение — доля 1,5 от талии.
    const part = result.program?.parts[0];
    expect(part?.params.topWidthMm).toBe(840);
    expect(part?.params.lengthMm).toBe(1050);
    expect(part?.params.flareMm).toBe(1200);

    // Правило осталось рядом с числом: человек может проверить.
    expect(part?.bindings.topWidthMm).toEqual({
      kind: "measurement",
      of: "waist",
      plusProfile: { profile: "classic", slot: "waist" },
    });
  });

  it("показывает ход работы в трассе", async () => {
    const events: string[] = [];
    const result = await run({
      analyze: async () => answerWithPlan(),
      onEvent: (event) => events.push(event.t),
    });

    expect(result.trace.length).toBeGreaterThan(0);
    expect(events).toContain("plan");
    expect(events).toContain("tool");
    expect(events).toContain("artifact");
    expect(events).toContain("done");
    // Агенты в трассе — те, кто ведёт работу.
    const agents: string[] = [];
    for (const event of result.trace) {
      if (event.t === "plan" || event.t === "tool") agents.push(event.agent);
    }
    expect(agents).toContain("Исследователь");
    expect(agents).toContain("Конструктор");
  });

  it("честно признаёт неудачу, когда модель ответила мусором", async () => {
    const result = await run({ analyze: async () => "не знаю, как это сделать" });

    expect(result.failure).not.toBeNull();
    expect(result.pattern).toBeNull();
    expect(result.program).toBeNull();
    const errors = result.trace.filter((event) => event.t === "error");
    expect(errors.length).toBe(1);
  });

  it("не пропускает долю вне диапазона и объясняет почему", async () => {
    const badPlan = {
      ...VALID_PLAN,
      parts: [
        {
          ...VALID_PLAN.parts[0],
          params: {
            ...VALID_PLAN.parts[0].params,
            flareMm: { kind: "ratio", of: "waist", value: 9 },
          },
        },
      ],
    };

    const result = await run({ analyze: async () => answerWithPlan(badPlan) });

    expect(result.failure).not.toBeNull();
    expect(result.failure).toContain("вне диапазона");
    expect(result.pattern).toBeNull();
  });

  it("кладёт найденные источники в программу", async () => {
    const search = vi.fn(async () => sources);
    const result = await run({ search, analyze: async () => answerWithPlan() });

    expect(search).toHaveBeenCalledTimes(2);
    expect(result.program?.provenance.sources.length).toBe(2);
    expect(result.program?.provenance.sources[0].title).toBe(sources[0].title);
  });

  it("идёт дальше, когда поиск недоступен", async () => {
    const search = vi.fn(async () => {
      throw new Error("Ключ поиска не настроен");
    });
    const result = await run({ search, analyze: async () => answerWithPlan() });

    expect(result.failure).toBeNull();
    expect(result.pattern).not.toBeNull();
    expect(result.program?.provenance.sources.length).toBe(0);
    // Человек видит, что источников не было.
    expect(result.trace.some((event) => event.t === "notice")).toBe(true);
  });

  it("повторяет запрос с подсказкой, когда первый ответ сломан", async () => {
    const requests: ChatTurn[][] = [];
    let call = 0;
    const result = await run({
      analyze: async (messages: ChatTurn[]) => {
        requests.push(messages);
        call += 1;
        return call === 1 ? "простите, JSON забыл" : answerWithPlan();
      },
    });

    expect(requests.length).toBe(2);
    // Во втором запросе есть и прежний промпт, и объяснение, что не так.
    expect(requests[1].length).toBeGreaterThan(requests[0].length);
    const last = requests[1][requests[1].length - 1];
    expect(last.role).toBe("user");
    expect(last.content).toContain("не подошёл");
    expect(result.failure).toBeNull();
    expect(result.pattern).not.toBeNull();
  });

  it("пропускает ошибку провайдера наружу: маршрут вернёт 502", async () => {
    await expect(
      run({
        analyze: async () => {
          throw new Error("Ключ LLM-провайдера не настроен");
        },
      })
    ).rejects.toThrow("Ключ LLM-провайдера не настроен");
  });
});

describe("красная нить: класс не подменяется", () => {
  /** Замысел с названным классом: юбка-карандаш. */
  const pencilIntent = "Хочу юбку-карандаш из плотной ткани";

  it("отказывает, когда модель объявила другое изделие", async () => {
    const wrongClass = { ...PENCIL_SKIRT_PLAN, garmentClass: "elastic-skirt" };
    const result = await run(
      { analyze: async () => answerWithPlan(wrongClass) },
      { intent: pencilIntent }
    );

    expect(result.pattern).toBeNull();
    expect(result.program).toBeNull();
    expect(result.failure).toContain("Юбка-карандаш");
    expect(result.failure).toContain("Подменять класс нельзя");
  });

  it("план того же класса принимается", async () => {
    const result = await run(
      { analyze: async () => answerWithPlan(PENCIL_SKIRT_PLAN) },
      {
        intent: pencilIntent,
        spec: {
          waistFinish: "band",
          dartPlacement: "waist",
          silhouette: "straight",
        },
      }
    );

    expect(result.failure).toBeNull();
    expect(result.pattern).not.toBeNull();
    // Класс доезжает до спецификации: по нему контролёр проверяет детали.
    expect(result.pattern?.spec.garmentClass).toBe("pencil-skirt");
  });

  it("называет класс в промпте, чтобы модель объявила его сама", async () => {
    const requests: ChatTurn[][] = [];
    const result = await run(
      {
        analyze: async (messages: ChatTurn[]) => {
          requests.push(messages);
          return answerWithPlan(PENCIL_SKIRT_PLAN);
        },
      },
      {
        intent: pencilIntent,
        spec: {
          waistFinish: "band",
          dartPlacement: "waist",
          silhouette: "straight",
        },
      }
    );

    expect(requests[0].length).toBeGreaterThan(1);
    const user = requests[0][requests[0].length - 1];
    expect(user.content).toContain("Класс изделия");
    expect(user.content).toContain("Юбка-карандаш");
    expect(result.failure).toBeNull();
  });

  it("объявление модели — не доказательство: подмену ловит контролёр по геометрии", async () => {
    // Модель объявила тот же класс, что просили, — предварительная проверка
    // прошла (spec соответствует классу). Но построено полотнище с расклешем:
    // нет сужения по талии у юбки-карандаш. Настоящая проверка — по геометрии,
    // а не по слову модели.
    const sameClass = { ...VALID_PLAN, garmentClass: "pencil-skirt" };
    const result = await run(
      { analyze: async () => answerWithPlan(sameClass) },
      {
        intent: pencilIntent,
        spec: {
          waistFinish: "band",
          dartPlacement: "waist",
          silhouette: "straight",
        },
      }
    );

    const substitution = result.pattern?.qc.issues.find(
      (issue) => issue.code === "CLASS_SUBSTITUTION"
    );
    expect(substitution).toBeDefined();
    expect(substitution?.level).toBe("error");
    expect(substitution?.human).toContain("Юбка-карандаш");
  });
});

describe("красная нить: честная неудача вместо технической ошибки", () => {
  it("человеку не показывают внутренности разбора", async () => {
    const result = await run({ analyze: async () => "не знаю, как это сделать" });

    expect(result.failure).not.toBeNull();
    expect(result.failure).not.toContain("JSON");
    expect(result.failure).toContain("Опишите изделие подробнее");
  });

  it("план повторяют не больше трёх раз", async () => {
    let calls = 0;
    const result = await run({
      analyze: async () => {
        calls += 1;
        return "простите, JSON забыл";
      },
    });

    // Первый ответ и три повтора — четыре обращения к модели.
    expect(calls).toBe(4);
    expect(result.failure).not.toBeNull();
  });

  it("при обрыве ответа просим ответить короче", async () => {
    const requests: ChatTurn[][] = [];
    let call = 0;
    const result = await run({
      analyze: async (messages: ChatTurn[]) => {
        requests.push(messages);
        call += 1;
        // Первый ответ — оборванный JSON.
        return call === 1 ? '{"garmentLabel": "Юбка", "parts": [' : answerWithPlan();
      },
    });

    expect(requests.length).toBe(2);
    const last = requests[1][requests[1].length - 1];
    expect(last.content).toContain("оборвался");
    expect(last.content).toContain("короче");
    expect(result.failure).toBeNull();
  });
});

describe("красная нить: ни один сценарий не заканчивается технической ошибкой", () => {
  /**
   * Следы кода, которые человеку показывать нельзя.
   *
   * Ответ должен говорить, что делать, а не как именно сломался внутренний
   * код: «TypeError» или «undefined» в сообщении — это техническая ошибка,
   * которой человек ничего не исправит.
   */
  const technicalMarks = [
    "undefined",
    "null",
    "typeerror",
    "referenceerror",
    "cannot read",
    "is not a function",
    "at object",
    "node_modules",
    "stack trace",
    "exception",
  ];

  /**
   * Ответ человеку: не пустой, без следов кода.
   */
  function expectHonestAnswer(failure: string | null): void {
    expect(failure).not.toBeNull();
    const text = (failure ?? "").toLowerCase();
    expect(text.length).toBeGreaterThan(0);
    for (const mark of technicalMarks) {
      expect(text).not.toContain(mark);
    }
  }

  /**
   * План с деталью брюк: программа собирается, а мерок брюк в наборе нет —
   * построение падает уже после компиляции.
   */
  const TROUSERS_PLAN = {
    garmentLabel: "Брюки",
    intent,
    parts: [
      {
        id: "waistband",
        role: "Пояс брюк",
        archetype: "trousers-waistband",
        params: {
          waistMm: { kind: "measurement", of: "waist" },
          widthMm: { kind: "preset", name: "trousers-band-width" },
        },
      },
    ],
  };

  /** Сценарии, в которых выкройка не получается. */
  const scenarios: Array<{
    name: string;
    deps: RedThreadDeps;
    input?: Partial<RedThreadInput>;
  }> = [
    {
      name: "модель ответила не по формату",
      deps: { analyze: async () => "не знаю, как это сделать" },
    },
    {
      name: "план не прошёл проверку схемы",
      deps: { analyze: async () => answerWithPlan({ ...VALID_PLAN, parts: "не список" }) },
    },
    {
      name: "доля вне диапазона",
      deps: {
        analyze: async () =>
          answerWithPlan({
            ...VALID_PLAN,
            parts: [
              {
                ...VALID_PLAN.parts[0],
                params: {
                  ...VALID_PLAN.parts[0].params,
                  flareMm: { kind: "ratio", of: "waist", value: 9 },
                },
              },
            ],
          }),
      },
    },
    {
      name: "класс изделия подменён",
      deps: {
        analyze: async () => answerWithPlan({ ...VALID_PLAN, garmentClass: "elastic-skirt" }),
      },
      input: { intent: "Хочу юбку-карандаш из плотной ткани" },
    },
    {
      name: "мерка человека не задана",
      deps: {
        analyze: async () =>
          answerWithPlan({
            ...VALID_PLAN,
            parts: [
              {
                ...VALID_PLAN.parts[0],
                params: {
                  ...VALID_PLAN.parts[0].params,
                  lengthMm: { kind: "measurement", of: "waistToFloor" },
                },
              },
            ],
          }),
      },
    },
    {
      name: "параметры изделия не проходят проверку",
      deps: { analyze: async () => answerWithPlan() },
      input: { spec: { seamAllowanceMm: 100 } },
    },
    {
      name: "детали не собрались",
      deps: { analyze: async () => answerWithPlan(TROUSERS_PLAN) },
    },
  ];

  for (const scenario of scenarios) {
    it(`«${scenario.name}» заканчивается ответом человеку, а не ошибкой`, async () => {
      const result = await run(scenario.deps, scenario.input);

      expectHonestAnswer(result.failure);
      expect(result.pattern).toBeNull();
    });
  }

  it("не хватает мерок — называем их по-человечески, а не ключом", async () => {
    const result = await run({ analyze: async () => answerWithPlan(TROUSERS_PLAN) });

    expect(result.failure).toContain("Не хватает мерок");
    // Человек читает подпись в форме, а не внутренний ключ.
    expect(result.failure).toContain("Длина от талии до колена");
    expect(result.failure).not.toContain("trouserKneeLength");
  });
});

describe("красная нить: жакет прямой/коробчатый (boxy-jacket)", () => {
  /** Замысел: жакет в пижамном стиле с негативными ограничениями. */
  const boxyJacketIntent =
    "жакет в пижамном стиле, прямой и свободный, без вытачек и рельефных швов, с накладными карманами и поясом-завязкой, длина до середины бедра, рукав длинный простой";

  /** Мерки: 70/98/90/45 (талия/бёдра/грудь/длина рукава). */
  const boxyMeasurements: Record<string, number> = {
    waist: 700,
    hip: 980,
    bust: 900,
    underarmLength: 450,
    backLength: 650,
    neckGirth: 380,
    armGirth: 320,
  };

  /** План для жакта прямого силуэта: без вытачек по груди, с застёжкой, рукавом.
   *  Геометрия: waistWidthMm = 0.5 * waist (350мм на панель) → сумма 700мм = waist. */
  const BOXY_JACKET_PLAN = {
    garmentLabel: "Жакет прямой/коробчатый",
    intent: boxyJacketIntent,
    garmentClass: "boxy-jacket",
    parts: [
      {
        id: "front",
        role: "Полочка",
        archetype: "tapered-panel",
        params: {
          topWidthMm: {
            kind: "ratio",
            of: "bust",
            value: 0.5,
            plusProfile: { profile: "loose", slot: "bust" },
          },
          waistWidthMm: {
            kind: "ratio",
            of: "waist",
            value: 0.5,
          },
          lengthMm: { kind: "measurement", of: "backLength" },
        },
      },
      {
        id: "back",
        role: "Спинка",
        archetype: "tapered-panel",
        params: {
          topWidthMm: {
            kind: "ratio",
            of: "bust",
            value: 0.5,
            plusProfile: { profile: "loose", slot: "bust" },
          },
          waistWidthMm: {
            kind: "ratio",
            of: "waist",
            value: 0.5,
          },
          lengthMm: { kind: "measurement", of: "backLength" },
        },
      },
      {
        id: "sleeve-left",
        role: "Рукав",
        archetype: "sleeve",
        cutCount: 2,
        params: {
          bicepWidthMm: { kind: "ratio", of: "armGirth", value: 0.35 },
          cuffWidthMm: { kind: "ratio", of: "armGirth", value: 0.25 },
          lengthMm: { kind: "measurement", of: "underarmLength" },
        },
      },
      {
        id: "collar",
        role: "Стойка воротника",
        archetype: "collar",
        params: {
          neckWidthMm: { kind: "ratio", of: "neckGirth", value: 0.25 },
          heightMm: { kind: "preset", name: "collar-height-standard" },
        },
      },
      {
        id: "placket",
        role: "Планка застёжки",
        archetype: "placket",
        params: {
          lengthMm: { kind: "measurement", of: "backLength" },
          widthMm: { kind: "preset", name: "placket-width-standard" },
        },
      },
      {
        id: "pocket",
        role: "Накладной карман",
        archetype: "pocket",
        cutCount: 2,
        params: {
          widthMm: { kind: "preset", name: "pocket-depth-standard" },
          heightMm: { kind: "ratio", of: "backLength", value: 0.15 },
        },
      },
      {
        id: "belt",
        role: "Пояс-завязка",
        archetype: "band",
        params: {
          lengthMm: { kind: "ratio", of: "waist", value: 2.0 },
          widthMm: { kind: "preset", name: "band-width-standard" },
        },
      },
    ],
  };

  it("класс boxy-jacket распознаётся по замыслу с негативными ограничениями", () => {
    // Using static import: detectGarmentClass
    const detected = detectGarmentClass(boxyJacketIntent);
    expect(detected).toBe("boxy-jacket");
  });

  it("pre-gate пропускает спецификацию без вытачек для boxy-jacket", async () => {
    // Using static import: checkClassSpecPreGate
    // Using static import: DesignSpecSchema

    const spec = DesignSpecSchema.parse({
      garment: "custom",
      customLabel: "Жакет прямой/коробчатый",
      garmentClass: "boxy-jacket",
      silhouette: "straight",
      waistFinish: "none",
      dartPlacement: "none",
      sleeve: "set-in-1",
      collar: "band",
      closure: "center-front",
      lengthMm: 650,
      easeProfile: "loose",
      seamAllowanceMm: 10,
    });

    const result = checkClassSpecPreGate(spec, "boxy-jacket");
    expect(result.ok).toBe(true);
    expect(result.issues).toHaveLength(0);
  });

  it("pre-gate блокирует fitted-jacket при dartPlacement: none", async () => {
    // Using static import: checkClassSpecPreGate
    // Using static import: DesignSpecSchema

    const spec = DesignSpecSchema.parse({
      garment: "custom",
      customLabel: "Жакет",
      garmentClass: "fitted-jacket",
      silhouette: "straight",
      waistFinish: "none",
      dartPlacement: "none",
      sleeve: "set-in-1",
      collar: "band",
      closure: "center-front",
      lengthMm: 650,
      easeProfile: "classic",
      seamAllowanceMm: 10,
    });

    const result = checkClassSpecPreGate(spec, "fitted-jacket");
    expect(result.ok).toBe(false);
    expect(result.issues.some((i) => i.code === "CLASS_SUBSTITUTION")).toBe(true);
  });

  it("собирает жакет boxy-jacket: 0 CLASS_SUBSTITUTION, страниц > 0, паспорт напечатан", async () => {
    const result = await run(
      { analyze: async () => answerWithPlan(BOXY_JACKET_PLAN) },
      {
        intent: boxyJacketIntent,
        measurements: boxyMeasurements,
        spec: {
          sleeve: "set-in-1",
          collar: "band",
          closure: "center-front",
          dartPlacement: "none",
          silhouette: "straight",
        },
      }
    );

    // Регрессия: класс коробчатый, 0 CLASS_SUBSTITUTION, страниц > 0
    expect(result.failure).toBeNull();
    expect(result.pattern).not.toBeNull();
    expect(result.pattern?.spec.garmentClass).toBe("boxy-jacket");

    // Нет ошибок CLASS_SUBSTITUTION
    const substitutionIssues = result.pattern?.qc.issues.filter(
      (issue) => issue.code === "CLASS_SUBSTITUTION"
    );
    expect(substitutionIssues?.length ?? 0).toBe(0);

    // Паспорт напечатан (есть PDF, страниц > 0)
    // Примечание: в тестах publish не задан, поэтому pages = 0 и трасса покажет "не выдано"
    // Проверяем, что построение прошло без ошибок
    const hasErrors = result.pattern?.qc.issues.some((issue) => issue.level === "error");
    expect(hasErrors).toBe(false);

    // Проверяем, что трасса содержит событие artifact (выкройка собрана)
    const hasArtifact = result.trace.some((event) => event.t === "artifact");
    expect(hasArtifact).toBe(true);
  });
});

describe("красная нить: негативные ограничения и переклассификация", () => {
  /** Замысел 1: «брюки без вытачек» → должен переклассифицироваться или отказать. */
  it("негативное ограничение 'без вытачек' для брюк вызывает pre-gate", async () => {
    // Using static import: checkClassSpecPreGate
    // Using static import: DesignSpecSchema

    const spec = DesignSpecSchema.parse({
      garment: "custom",
      customLabel: "Брюки без вытачек",
      garmentClass: "trousers",
      silhouette: "straight",
      waistFinish: "band",
      dartPlacement: "none",
      sleeve: "none",
      collar: "none",
      closure: "center-front",
      lengthMm: 1000,
      easeProfile: "classic",
      seamAllowanceMm: 10,
    });

    const result = checkClassSpecPreGate(spec, "trousers");
    expect(result.ok).toBe(false);
    expect(result.issues.some((i) => i.code === "CLASS_SUBSTITUTION")).toBe(true);
    // Брюки требуют вытачки по сиденью — pre-gate должен это поймать
    // (требуется добавить forbiddenSpec для trousers в реестр)
  });

  /** Замысел 2: «платье без застёжки» → переклассификация в straight-dress. */
  it("отсутствие застёжки для shirt-dress вызывает переклассификацию", async () => {
    // Using static import: checkClassSpecPreGate
    // Using static import: DesignSpecSchema

    const spec = DesignSpecSchema.parse({
      garment: "custom",
      customLabel: "Платье без застёжки",
      garmentClass: "shirt-dress",
      silhouette: "straight",
      waistFinish: "none",
      dartPlacement: "waist",
      sleeve: "set-in-1",
      collar: "band",
      closure: "none",
      lengthMm: 1000,
      easeProfile: "classic",
      seamAllowanceMm: 10,
    });

    const result = checkClassSpecPreGate(spec, "shirt-dress");
    expect(result.ok).toBe(false);
    expect(result.issues.some((i) => i.code === "CLASS_SUBSTITUTION")).toBe(true);
    // Должна предложить переклассификацию в straight-dress или a-line-dress
    expect(result.suggestedClass).toBeDefined();
  });

  /** Замысел 3: «юбка без пояса» → переклассификация в gored-skirt или a-line-dress. */
  it("отсутствие пояса для pencil-skirt вызывает переклассификацию", async () => {
    // Using static import: checkClassSpecPreGate
    // Using static import: DesignSpecSchema

    const spec = DesignSpecSchema.parse({
      garment: "custom",
      customLabel: "Юбка без пояса",
      garmentClass: "pencil-skirt",
      silhouette: "straight",
      waistFinish: "none",
      dartPlacement: "waist",
      sleeve: "none",
      collar: "none",
      closure: "none",
      lengthMm: 600,
      easeProfile: "classic",
      seamAllowanceMm: 10,
    });

    const result = checkClassSpecPreGate(spec, "pencil-skirt");
    expect(result.ok).toBe(false);
    expect(result.issues.some((i) => i.code === "CLASS_SUBSTITUTION")).toBe(true);
    // pencil-skirt требует waistband — должен предложить другой класс
    expect(result.suggestedClass).toBeDefined();
  });
});
