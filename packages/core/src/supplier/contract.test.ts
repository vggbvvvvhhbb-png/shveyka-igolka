import { describe, expect, it } from "vitest";
import { runContractKit, CONTRACT_CASES, type ContractFixture } from "./contract-kit";
import type {
  CapabilityMatrix,
  GeometryBundle,
  MappedMeasurements,
  SupplierAdapter,
  SupplierProgram,
} from "./contract";
import type { PatternPiece } from "../pattern/contracts";

/**
 * Проверка самого Contract Test Kit.
 *
 * Мета-правило набора (§2.4): каждая проверка обязана иметь ненулевую
 * способность провалиться по заявленной причине. Поэтому здесь собирается
 * заведомо сломанный поставщик и проверяется, что каждая проверка набора
 * действительно ловит свою поломку, а не проходит мимо.
 */

const PROGRAM: SupplierProgram = {
  supplierId: "fake",
  templateId: "fake",
  options: {},
  seamAllowanceMm: 10,
};

/** Прямолинейный контур детали. */
function piece(id: string, overrides: Partial<PatternPiece> = {}): PatternPiece {
  const base: PatternPiece = {
    id,
    name: id,
    outline: [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, name: "top" },
      { kind: "line", a: { x: 100, y: 0 }, b: { x: 100, y: 50 }, name: "side" },
      { kind: "line", a: { x: 100, y: 50 }, b: { x: 0, y: 50 }, name: "bottom" },
      { kind: "line", a: { x: 0, y: 50 }, b: { x: 0, y: 0 }, name: "side" },
    ],
    seamAllowance: { mm: 10 },
    grain: { from: { x: 50, y: 0 }, to: { x: 50, y: 50 } },
    notches: [],
    darts: [],
    cutCount: 1,
    onFold: false,
    pieceNumber: 1,
    recipeRef: null,
  };
  return { ...base, ...overrides };
}

/** Поставщик, который выдаёт ровно то, что мы ему задали. */
function fakeAdapter(bundle: () => GeometryBundle): SupplierAdapter {
  return {
    id: "fake",
    version: "0.0.0",
    digest: "fake",
    licenseCode: "MIT",
    licenseData: "NOASSERTION",
    capabilities(): CapabilityMatrix {
      return { generator: "test", probedAt: null, status: "unprobed", suppliers: {} };
    },
    mapMeasurements(): MappedMeasurements {
      return { mapped: {}, unmapped: [], derived: [], lossy: [] };
    },
    compile: bundle,
    health: () => ({ ok: true, p95ms: 0, coldStartMs: 0 }),
  };
}

const FIXTURE: ContractFixture = {
  measurements: {},
  program: PROGRAM,
  expectedPieces: [{ id: "front", minSegments: 3 }],
};

describe("Contract Test Kit", () => {
  it("перечисляет все двенадцать проверок каталога", () => {
    expect(CONTRACT_CASES.map((contractCase) => contractCase.id)).toEqual([
      "CT-1",
      "CT-2",
      "CT-3",
      "CT-4",
      "CT-5",
      "CT-6",
      "CT-7",
      "CT-8",
      "CT-9",
      "CT-10",
      "CT-11",
      "CT-12",
    ]);
  });

  it("ловит незамкнутый контур (CT-1)", () => {
    const broken = piece("front");
    broken.outline = broken.outline.slice(0, 3);
    const report = runContractKit(
      fakeAdapter(() => ({
        pieces: [broken],
        seams: [],
        allowanceOwner: "own",
        provenance: {
          supplierId: "fake",
          supplierVersion: "0",
          supplierDigest: "fake",
          baseProgramId: "fake",
          delta: {},
          status: "extrapolated",
          attribution: "тест",
        },
        achievedOptions: {},
        warnings: [],
      })),
      FIXTURE
    );
    expect(report.violations.map((v) => v.code)).toContain("CT-1");
  });

  it("ловит вырожденную долевую (CT-4)", () => {
    const broken = piece("front", { grain: { from: { x: 1, y: 1 }, to: { x: 1, y: 1 } } });
    const report = runContractKit(
      fakeAdapter(() => ({
        pieces: [broken],
        seams: [],
        allowanceOwner: "own",
        provenance: {
          supplierId: "fake",
          supplierVersion: "0",
          supplierDigest: "fake",
          baseProgramId: "fake",
          delta: {},
          status: "extrapolated",
          attribution: "тест",
        },
        achievedOptions: {},
        warnings: [],
      })),
      FIXTURE
    );
    expect(report.violations.map((v) => v.code)).toContain("CT-4");
  });

  it("ловит двойной припуск (CT-5)", () => {
    // Владелец — поставщик, а припуск задан и у нас: припуск нарисован дважды.
    const report = runContractKit(
      fakeAdapter(() => ({
        pieces: [piece("front")],
        seams: [],
        allowanceOwner: "supplier",
        provenance: {
          supplierId: "fake",
          supplierVersion: "0",
          supplierDigest: "fake",
          baseProgramId: "fake",
          delta: {},
          status: "extrapolated",
          attribution: "тест",
        },
        achievedOptions: {},
        warnings: [],
      })),
      FIXTURE
    );
    expect(report.violations.map((v) => v.code)).toContain("CT-5");
  });

  it("ловит недетерминированность (CT-6)", () => {
    let call = 0;
    const report = runContractKit(
      fakeAdapter(() => {
        call += 1;
        const shifted = call % 2 === 0;
        const broken = piece("front");
        if (shifted)
          broken.outline[0] = { kind: "line", a: { x: 0, y: 0 }, b: { x: 110, y: 0 }, name: "top" };
        return {
          pieces: [broken],
          seams: [],
          allowanceOwner: "own",
          provenance: {
            supplierId: "fake",
            supplierVersion: "0",
            supplierDigest: "fake",
            baseProgramId: "fake",
            delta: {},
            status: "extrapolated",
            attribution: "тест",
          },
          achievedOptions: {},
          warnings: [],
        };
      }),
      FIXTURE
    );
    expect(report.violations.map((v) => v.code)).toContain("CT-6");
  });

  it("ловит молчаливый кламп опции (CT-9)", () => {
    const report = runContractKit(
      fakeAdapter(() => ({
        pieces: [piece("front")],
        seams: [],
        allowanceOwner: "own",
        provenance: {
          supplierId: "fake",
          supplierVersion: "0",
          supplierDigest: "fake",
          baseProgramId: "fake",
          delta: {},
          status: "extrapolated",
          attribution: "тест",
        },
        // Просили 0.15, а получили 0.35 — молчаливый кламп.
        achievedOptions: { chestEase: 0.35 },
        warnings: [],
      })),
      { ...FIXTURE, program: { ...PROGRAM, options: { chestEase: 0.15 } } }
    );
    expect(report.violations.map((v) => v.code)).toContain("CT-9");
  });

  it("ловит неполный комплект (CT-12)", () => {
    const report = runContractKit(
      fakeAdapter(() => ({
        pieces: [],
        seams: [],
        allowanceOwner: "own",
        provenance: {
          supplierId: "fake",
          supplierVersion: "0",
          supplierDigest: "fake",
          baseProgramId: "fake",
          delta: {},
          status: "extrapolated",
          attribution: "тест",
        },
        achievedOptions: {},
        warnings: [],
      })),
      FIXTURE
    );
    expect(report.violations.map((v) => v.code)).toContain("CT-12");
  });

  it("не объявляет парность швов проверенной без источника прибавки", () => {
    const report = runContractKit(
      fakeAdapter(() => ({
        pieces: [piece("front"), piece("back")],
        seams: [
          {
            edgeA: { piece: "front", edge: "side" },
            edgeB: { piece: "back", edge: "side" },
            declaredEaseMm: 0,
            declaredEaseSource: null,
            seamType: "plain",
            mode: "arc-length",
          },
        ],
        allowanceOwner: "own",
        provenance: {
          supplierId: "fake",
          supplierVersion: "0",
          supplierDigest: "fake",
          baseProgramId: "fake",
          delta: {},
          status: "extrapolated",
          attribution: "тест",
        },
        achievedOptions: {},
        warnings: [],
      })),
      { ...FIXTURE, expectedPieces: [{ id: "front" }, { id: "back" }] }
    );
    // Длины ровно равны, но источника прибавки нет — проверка обязана честно
    // сказать «непроверяемо», а не «пройдено».
    expect(report.violations.map((v) => v.code)).not.toContain("CT-2");
    expect(report.unverifiable.map((v) => v.code)).toContain("CT-2");
  });
});
