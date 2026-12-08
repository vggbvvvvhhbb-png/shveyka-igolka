import { describe, expect, it } from "vitest";
import type {
  PatternPiece,
  QcReport,
  SeamInterface,
  Segment,
} from "@shveyka/core/pattern/contracts";
import { buildMockupPlan } from "./plan";

/**
 * Комплект макета собирается из выкройки, швов и отчёта контролёра. Проверяем
 * здесь то, что человек увидит до кроя: детали, раскрой, порядок сборки и
 * честный статус.
 */

/** Прямоугольная деталь для проверки. */
function rectangle(
  id: string,
  pieceNumber: number,
  name: string,
  width: number,
  height: number,
  material?: "main" | "lining"
): PatternPiece {
  const outline: Segment[] = [
    { kind: "line", a: { x: 0, y: 0 }, b: { x: width, y: 0 }, name: "top" },
    { kind: "line", a: { x: width, y: 0 }, b: { x: width, y: height }, name: "side" },
    { kind: "line", a: { x: width, y: height }, b: { x: 0, y: height }, name: "bottom" },
    { kind: "line", a: { x: 0, y: height }, b: { x: 0, y: 0 }, name: "side" },
  ];
  return {
    id,
    name,
    outline,
    seamAllowance: { mm: 10 },
    grain: { from: { x: 0, y: 0 }, to: { x: 0, y: height } },
    notches: [],
    darts: [],
    cutCount: 2,
    onFold: false,
    pieceNumber,
    recipeRef: null,
    ...(material ? { material } : {}),
  };
}

/** Шов без источника соответствия — как у формы поставщика. */
function seam(a: string, b: string): SeamInterface {
  return {
    edgesA: [{ piece: a, edge: "side" }],
    edgesB: [{ piece: b, edge: "side" }],
    declaredEaseMm: 0,
    declaredEaseSource: null,
    correspondenceSource: null,
    seamType: "plain",
    mode: "arc-length",
  };
}

/** Отчёт контролёра без замечаний. */
function cleanQc(): QcReport {
  return { issues: [], passed: true };
}

describe("комплект макета", () => {
  it("собирает детали, раскрой и порядок сборки", () => {
    const pieces = [
      rectangle("front", 1, "Полочка", 300, 400),
      rectangle("back", 2, "Спинка", 300, 400),
      rectangle("lining", 3, "Подкладка", 280, 380, "lining"),
    ];

    const plan = buildMockupPlan({
      designId: "test:plan",
      designLabel: "Проверка",
      source: "own-base",
      pieces,
      seams: [seam("front", "back")],
      qc: cleanQc(),
      fabricWidthMm: 1400,
    });

    expect(plan.pieces).toHaveLength(3);
    expect(plan.pieces[0].widthMm).toBe(300);
    expect(plan.pieces[0].heightMm).toBe(400);
    expect(plan.pieces[0].cutCount).toBe(2);

    // Раскрой разделён по материалам: подкладка идёт своей тканью.
    expect(plan.cutPlan).toHaveLength(2);
    expect(plan.cutPlan[0].material).toBe("main");
    expect(plan.cutPlan[1].material).toBe("lining");
    expect(plan.cutPlan[1].pieceNumbers).toEqual([3]);

    expect(plan.assembly).toHaveLength(1);
    expect(plan.assembly[0].status).toBe("unverifiable");
    expect(plan.status.unverifiable.length).toBeGreaterThan(0);
    expect(plan.status.blockers).toHaveLength(0);
  });

  it("не теряет ошибки контролёра: они блокируют макет", () => {
    const pieces = [rectangle("front", 1, "Полочка", 300, 400)];

    const plan = buildMockupPlan({
      designId: "test:blocked",
      designLabel: "Проверка",
      source: "own-base",
      pieces,
      seams: [],
      qc: {
        issues: [
          { level: "error", code: "INCOMPLETE_SET", human: "Комплект неполон", pieces: [] },
          { level: "warn", code: "GRAIN", human: "Долевая не подтверждена", pieces: ["front"] },
        ],
        passed: false,
      },
    });

    expect(plan.status.blockers).toEqual(["Комплект неполон"]);
    expect(plan.status.warnings).toEqual(["Долевая не подтверждена"]);
  });

  it("говорит, откуда взялась выкройка", () => {
    const plan = buildMockupPlan({
      designId: "test:provenance",
      designLabel: "Проверка",
      source: "freesewing",
      pieces: [rectangle("front", 1, "Полочка", 300, 400)],
      seams: [],
      qc: cleanQc(),
    });

    // Без provenance комплект не начинается: происхождение формы обязательно.
    expect(plan.attribution).toContain("не объявлено");
    expect(plan.checklist.length).toBeGreaterThan(10);
  });
});
