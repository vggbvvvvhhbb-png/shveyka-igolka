import { describe, expect, it } from "vitest";
import { runContractKit, type ContractFixture } from "@shveyka/core/supplier/contract-kit";
import type { SupplierProgram } from "@shveyka/core/supplier/contract";
import { createFreesewingAdapter } from "./freesewing";

/**
 * Контрактные тесты адаптера FreeSewing.
 *
 * Набор один — в `packages/core/src/supplier/contract-kit.ts`; здесь адаптер
 * подключается к нему параметризованно. Проверки, которые нечем проверять
 * (нет источника нормы), возвращаются отдельным списком: они не «зелёные»,
 * они — честно непроверенные (§2.4).
 */

/**
 * Мерки для шаблона Brian.
 *
 * Наш словарь покрывает пять мерок FreeSewing (обхват груди, талии, бёдер,
 * шеи, руки); остальные девять берутся в словаре поставщика — форма студии
 * их пока не спрашивает (см. решение 71, раздел «Что осталось»).
 */
const MEASUREMENTS: Record<string, number> = {
  // Наш словарь.
  bust: 900,
  waist: 780,
  hip: 960,
  neckGirth: 360,
  armGirth: 320,
  underarmLength: 200,
  waistToKnee: 560,
  waistToFloor: 1050,
  // Словарь поставщика, которого у нас пока нет.
  chest: 900,
  biceps: 320,
  hpsToBust: 280,
  hpsToWaistBack: 440,
  neck: 360,
  shoulderToShoulder: 400,
  shoulderSlope: 25,
  waistToArmpit: 200,
  waistToHips: 200,
  shoulderToWrist: 560,
  wrist: 160,
};

const PROGRAM: SupplierProgram = {
  supplierId: "freesewing",
  templateId: "brian",
  options: {},
  seamAllowanceMm: 10,
};

/**
 * Ожидание по комплекту — снято заранее, а не взято из выхода поставщика
 * (иначе проверка комплектности была бы тавтологией, §2.4 CT-12).
 */
const FIXTURE: ContractFixture = {
  measurements: MEASUREMENTS,
  program: PROGRAM,
  expectedPieces: [
    { id: "brian.back", minSegments: 4 },
    { id: "brian.front", minSegments: 4 },
    { id: "library.sleeve", minSegments: 4 },
  ],
  clampToleranceMm: 0.01,
  lipschitzMeasurement: "chest",
  asymmetricPairs: [["brian.front", "brian.back"]],
};

describe("Адаптер FreeSewing", () => {
  it("проходит Contract Test Kit без нарушений", async () => {
    const adapter = await createFreesewingAdapter();
    const report = runContractKit(adapter, FIXTURE);
    expect(report.violations.map((v) => `${v.code}: ${v.detail}`)).toEqual([]);
    // Проверки, которые нечем проверять, перечисляем явно: молчаливый
    // «unverifiable» — это спрятанный провал.
    expect(report.unverifiable.map((v) => v.code)).toContain("CT-7");
    // Парность швов и совпадение надсечек: у FreeSewing нет ни источника
    // прибавки, ни машинно-читаемого соответствия точек шва.
    expect(report.unverifiable.map((v) => v.code)).toContain("CT-2");
    expect(report.unverifiable.map((v) => v.code)).toContain("CT-3");
  });

  it("передаёт мерки в словарь поставщика и помечает потерю точности", async () => {
    const adapter = await createFreesewingAdapter();
    const mapped = adapter.mapMeasurements(MEASUREMENTS, PROGRAM);
    expect(mapped.mapped.chest).toBe(900);
    expect(mapped.mapped.waist).toBe(780);
    expect(mapped.mapped.hips).toBe(960);
    // Мерки груди: явный bust отключает подмену смысла (plugin-bust).
    expect(mapped.mapped.bust).toBe(900);
    // Производные мерки поставщика не инъецируются.
    expect(mapped.derived).toContain("seatFrontArc");
    expect(mapped.mapped.seatFrontArc).toBeUndefined();
    // Потеря точности зафиксирована явно.
    expect(mapped.lossy.some((loss) => loss.to === "chest")).toBe(true);
  });

  it("не строит шаблон, если не хватает обязательных мерок", async () => {
    const adapter = await createFreesewingAdapter();
    const mapped = adapter.mapMeasurements({ bust: 900 }, PROGRAM);
    expect(mapped.unmapped.length).toBeGreaterThan(0);
    expect(() => adapter.compile(PROGRAM, mapped)).toThrow(/Не хватает мерок/);
  });

  it("обрезает опцию до диапазона шаблона и говорит об этом", async () => {
    const adapter = await createFreesewingAdapter();
    const program: SupplierProgram = {
      ...PROGRAM,
      options: { chestEase: 5 },
    };
    const mapped = adapter.mapMeasurements(MEASUREMENTS, program);
    const bundle = adapter.compile(program, mapped);
    // FreeSewing 4.10.2 диапазон не применяет: 500 % припуска дают мусор.
    // Значит клампить обязаны мы.
    expect(bundle.achievedOptions.chestEase).toBeCloseTo(0.35, 6);
    expect(bundle.warnings.some((warning) => warning.includes("chestEase"))).toBe(true);
  });

  it("объявляет происхождение и единственного владельца припуска", async () => {
    const adapter = await createFreesewingAdapter();
    const mapped = adapter.mapMeasurements(MEASUREMENTS, PROGRAM);
    const bundle = adapter.compile(PROGRAM, mapped);
    expect(bundle.allowanceOwner).toBe("own");
    expect(bundle.provenance.supplierId).toBe("freesewing");
    expect(bundle.provenance.baseProgramId).toBe("brian");
    expect(bundle.provenance.status).toBe("corpus");
    expect(bundle.provenance.attribution).toContain("FreeSewing");
    // Припуск задан один раз: у всех деталей он наш.
    for (const piece of bundle.pieces) {
      expect(piece.seamAllowance.mm).toBe(10);
    }
  });

  it("задаёт деталям наши имена рёбер, а не чужие", async () => {
    const adapter = await createFreesewingAdapter();
    const mapped = adapter.mapMeasurements(MEASUREMENTS, PROGRAM);
    const bundle = adapter.compile(PROGRAM, mapped);
    const front = bundle.pieces.find((piece) => piece.id === "brian.front");
    expect(front).toBeDefined();
    const names = new Set(front?.outline.map((segment) => segment.name));
    // Пройма и горловина — ребра контура, и мы переводим их в наш словарь.
    expect(names.has("armhole-front")).toBe(true);
    expect(names.has("neck-front")).toBe(true);
    // Шов плеча у поставщика назван по-своему — приводим к нашему словарю.
    expect(names.has("frontCollar")).toBe(false);
    // Талия у рубашки — не ребро контура, а внутренняя линия.
    expect(front?.internalLines?.map((line) => line.kind)).toContain("waist");
  });
});
