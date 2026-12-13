import { describe, expect, it } from "vitest";
import { FIT_PROFILES } from "./archetypes";
import {
  archetypeCatalog,
  compilePlan,
  ParamBindingSchema,
  planFromBlueprint,
  validateProgram,
  type CompileContext,
  type DraftingPlan,
} from "./program";

/**
 * Проверки компилятора программы построения.
 *
 * Главное, что здесь проверяется: миллиметры в программу попадают только
 * из мерок человека, профилей свободы и долей. Модель не может принести
 * своё число — иначе чертёж перестал бы быть проверяемым.
 */

/** Мерки человека для тестов, миллиметры. */
const measurements: Record<string, number> = {
  waist: 800,
  hip: 980,
  bust: 900,
  waistToKnee: 1050,
  backLength: 420,
  neckGirth: 360,
  armGirth: 280,
  underarmLength: 190,
};

/** Контекст компиляции. */
const context: CompileContext = { measurements, profiles: FIT_PROFILES };

/** План одной детали для проверок компилятора. */
function skirtPlan(overrides: Partial<DraftingPlan["parts"][number]> = {}): DraftingPlan {
  return {
    garmentLabel: "Юбка по замыслу",
    intent: "Хочу юбку чуть ниже колена",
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
        ...overrides,
      },
    ],
  };
}

describe("компилятор программы построения", () => {
  it("считает миллиметры из мерок и профилей", () => {
    const result = compilePlan(skirtPlan(), context);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const part = result.program.parts[0];
    // Талия 800 мм плюс классическая свобода 40 мм.
    expect(part.params.topWidthMm).toBe(840);
    expect(part.params.lengthMm).toBe(1050);
    // Доля 1,5 от талии.
    expect(part.params.flareMm).toBe(1200);
    // Правило сохраняется рядом с числом: человек может проверить.
    expect(part.bindings.topWidthMm).toEqual({
      kind: "measurement",
      of: "waist",
      plusProfile: { profile: "classic", slot: "waist" },
    });
  });

  it("не пускает неизвестный архетип", () => {
    const result = compilePlan(skirtPlan({ archetype: "юбка-из-воздуха" }), context);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues[0].message).toContain("Неизвестный архетип");
  });

  it("не пускает долю вне диапазона", () => {
    const plan = skirtPlan();
    plan.parts[0].params.flareMm = { kind: "ratio", of: "waist", value: 9 };
    const result = compilePlan(plan, context);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues[0].message).toContain("вне диапазона");
  });

  it("просит мерку, которой у человека нет", () => {
    const plan = skirtPlan();
    plan.parts[0].params.lengthMm = { kind: "measurement", of: "armholeDepth" };
    const result = compilePlan(plan, context);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues[0].message).toContain("не указана");
  });

  it("ловит неизвестную мерку", () => {
    const plan = skirtPlan();
    plan.parts[0].params.lengthMm = { kind: "measurement", of: "пояс-в-обхвате" };
    const result = compilePlan(plan, context);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues[0].message).toContain("неизвестна системе");
  });

  it("не пускает параметр, которого нет у архетипа", () => {
    const plan = skirtPlan();
    plan.parts[0].params.hemWidthMm = { kind: "ratio", of: "waist", value: 1 };
    const result = compilePlan(plan, context);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues.some((issue) => issue.message.includes("не имеет параметра"))).toBe(true);
  });

  it("считает константы кода по имени", () => {
    const plan = planFromBlueprint("circle-skirt");
    const result = compilePlan(plan, context);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const band = result.program.parts.find((part) => part.archetype === "band");
    expect(band).toBeDefined();
    // Ширина пояса — константа из кода, а не число из ответа модели.
    expect(band?.params.widthMm).toBe(50);
  });

  it("не пускает припуск, которого нет в стандартном списке", () => {
    const result = compilePlan(skirtPlan({ seamAllowanceMm: 13 }), context);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues[0].message).toContain("Припуск на швы");
  });

  it("не пускает в правило лишние поля с миллиметрами", () => {
    // Попытка протащить число в правило: правило объявлено строгим.
    const parsed = ParamBindingSchema.safeParse({
      kind: "measurement",
      of: "waist",
      value: 840,
    });
    expect(parsed.success).toBe(false);
  });

  it("собирает схему-основу в план и компилирует её", () => {
    const plan = planFromBlueprint("circle-skirt", {
      garmentLabel: "Юбка-солнце",
      intent: "Хочу круглую юбку",
    });
    expect(plan.parts).toHaveLength(2);

    const result = compilePlan(plan, context);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const sector = result.program.parts.find((part) => part.archetype === "circle-sector");
    expect(sector).toBeDefined();
    // Четыре сектора: талия детали — 840 / 4 = 210 мм.
    expect(sector?.params.waistMm).toBe(840);
    expect(sector?.params.sectors).toBe(4);
    expect(sector?.params.lengthMm).toBe(1050);
  });

  it("проверяет готовую программу", () => {
    const plan = planFromBlueprint("circle-skirt");
    const result = compilePlan(plan, context);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const checked = validateProgram(result.program);
    expect(checked.ok).toBe(true);

    const broken = {
      ...result.program,
      parts: [{ ...result.program.parts[0], archetype: "несуществующий" }],
    };
    const bad = validateProgram(broken);
    expect(bad.ok).toBe(false);
  });

  it("отдаёт модели каталог архетипов без миллиметров", () => {
    const catalog = archetypeCatalog();
    expect(catalog.archetypes.length).toBeGreaterThan(0);
    expect(catalog.blueprints.length).toBeGreaterThan(0);
    // В каталоге нет готовых чисел для параметров: только правила их получения.
    const flare = catalog.archetypes.find((item) => item.id === "flare-panel");
    expect(flare?.params.map((param) => param.name)).toEqual(["topWidthMm", "lengthMm", "flareMm"]);
  });
});
