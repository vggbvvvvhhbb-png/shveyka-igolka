import { describe, expect, it } from "vitest";
import type { PatternPiece, SeamInterface } from "../pattern/contracts";
import { planAssembly } from "./assembly";

/**
 * Порядок сборки выводится из графа швов — это проверяется здесь, на маленьких
 * графах: цикл из трёх деталей, висячий шов и честный статус непроверяемой
 * парности.
 */

/** Деталь-заглушка: нужны только идентификатор, имя и номер. */
function piece(id: string, pieceNumber: number, name = id): PatternPiece {
  return {
    id,
    name,
    outline: [],
    seamAllowance: { mm: 10 },
    grain: { from: { x: 0, y: 0 }, to: { x: 0, y: 100 } },
    notches: [],
    darts: [],
    cutCount: 1,
    onFold: false,
    pieceNumber,
    recipeRef: null,
  };
}

/** Шов между двумя деталями. */
function seam(a: string, b: string, edgeA = "side", edgeB = "side"): SeamInterface {
  return {
    edgesA: [{ piece: a, edge: edgeA }],
    edgesB: [{ piece: b, edge: edgeB }],
    declaredEaseMm: 0,
    declaredEaseSource: null,
    correspondenceSource: null,
    seamType: "plain",
    mode: "arc-length",
  };
}

describe("порядок сборки из графа швов", () => {
  it("ставит шов, замыкающий контур, последним", () => {
    const pieces = [
      piece("front", 1, "Полочка"),
      piece("back", 2, "Спинка"),
      piece("sleeve", 3, "Рукав"),
    ];
    const seams = [
      seam("front", "back", "side"),
      seam("back", "sleeve", "armhole"),
      seam("sleeve", "front", "armhole"),
    ];

    const plan = planAssembly(pieces, seams);

    // Первые два шва соединяют разные группы деталей, третий замыкает кольцо.
    expect(plan.steps).toHaveLength(3);
    expect(plan.steps[2].title).toContain("Рукав");
    expect(plan.steps[2].title).toContain("Полочка");
    expect(plan.steps.map((step) => step.order)).toEqual([1, 2, 3]);
  });

  it("помечает шов без источника соответствия как непроверяемый", () => {
    const pieces = [piece("front", 1, "Полочка"), piece("back", 2, "Спинка")];

    const unverifiable = planAssembly(pieces, [seam("front", "back")]);
    expect(unverifiable.steps[0].status).toBe("unverifiable");
    expect(unverifiable.steps[0].note).toContain("Соответствие точек шва");
    expect(unverifiable.unverifiableSteps).toBe(1);

    const withSources = planAssembly(pieces, [
      {
        ...seam("front", "back"),
        declaredEaseSource: "таблица прибавок",
        correspondenceSource: "пара надсечек",
      },
    ]);
    expect(withSources.steps[0].status).toBe("planned");
    expect(withSources.unverifiableSteps).toBe(0);
  });

  it("не теряет деталь, к которой не привязан ни один шов", () => {
    const pieces = [
      piece("front", 1, "Полочка"),
      piece("back", 2, "Спинка"),
      piece("collar", 3, "Воротник"),
    ];

    const plan = planAssembly(pieces, [seam("front", "back")]);

    expect(plan.unattached).toHaveLength(1);
    expect(plan.unattached[0].name).toBe("Воротник");
  });

  it("пропускает шов, ссылающийся на несуществующую деталь", () => {
    const pieces = [piece("front", 1, "Полочка")];

    const plan = planAssembly(pieces, [seam("front", "ghost")]);

    expect(plan.steps).toHaveLength(0);
    expect(plan.unattached).toHaveLength(1);
  });
});
