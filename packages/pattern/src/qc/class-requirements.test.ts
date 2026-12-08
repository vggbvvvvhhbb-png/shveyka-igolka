/**
 * Гейт «класс не подменён».
 *
 * Проверка живёт отдельно от остальных гейтов, потому что она отвечает на
 * вопрос «то ли это изделие, о котором человек просил». Числовые проверки
 * геометрии тут ни при чём: прямоугольник может быть геометрически безупречен
 * и при этом быть не юбкой-карандашом.
 */

import { describe, expect, it } from "vitest";
import type { DesignSpec, PatternPiece } from "@shveyka/core/pattern/contracts";
import { checkClassRequirements, detectFeatures } from "./class-requirements";

/** Деталь: прямоугольник заданными рёбрами. */
function piece(
  id: string,
  name: string,
  edges: { top: number; waist: number; hem?: number },
  extra?: Partial<PatternPiece>
): PatternPiece {
  const halfTop = edges.top / 2;
  const halfWaist = edges.waist / 2;
  const halfHem = (edges.hem ?? edges.waist) / 2;
  const bottom = -600;
  return {
    id,
    name,
    outline: [
      { kind: "line", a: { x: -halfTop, y: 0 }, b: { x: halfTop, y: 0 }, name: "top" },
      { kind: "line", a: { x: -halfWaist, y: -300 }, b: { x: halfWaist, y: -300 }, name: "waist" },
      { kind: "line", a: { x: halfHem, y: bottom }, b: { x: -halfHem, y: bottom }, name: "hem" },
    ],
    seamAllowance: { mm: 10 },
    grain: { from: { x: 0, y: 0 }, to: { x: 0, y: bottom } },
    notches: [],
    darts: [],
    cutCount: 1,
    onFold: false,
    pieceNumber: 1,
    recipeRef: null,
    ...extra,
  };
}

/** Спецификация изделия названного класса. */
function spec(garmentClass: string): DesignSpec {
  return {
    garment: "custom",
    garmentClass: garmentClass as DesignSpec["garmentClass"],
    silhouette: "straight",
    waistFinish: "none",
    dartPlacement: "none",
    sleeve: "none",
    collar: "none",
    closure: "none",
    lengthMm: 600,
    easeProfile: "classic",
    seamAllowanceMm: 10,
  };
}

describe("признаки изделия", () => {
  it("пояс и вытачки находятся в выкройке", () => {
    const features = detectFeatures([
      piece(
        "waistband",
        "Пояс",
        { top: 400, waist: 400 },
        {
          pieceClass: { klass: "waistband", key: "waistband" },
        }
      ),
      piece(
        "front",
        "Перед",
        { top: 400, waist: 360 },
        {
          darts: [
            {
              apex: { x: 0, y: -100 },
              legs: [
                { x: -10, y: -300 },
                { x: 10, y: -300 },
              ],
              widthMm: 20,
            },
          ],
        }
      ),
    ]);

    expect(features.has("waistband")).toBe(true);
    expect(features.has("waist-darts-or-taper")).toBe(true);
  });

  it("у прямого прямоугольника ни пояса, ни вытачек нет", () => {
    const features = detectFeatures([piece("front", "Перед", { top: 400, waist: 400 })]);
    expect(features.has("waistband")).toBe(false);
    expect(features.has("waist-darts-or-taper")).toBe(false);
  });
});

describe("гейт класса", () => {
  it("юбка-карандаш без пояса и вытачек — ошибка, а не предупреждение", () => {
    const issues = checkClassRequirements(
      [piece("front", "Перед", { top: 500, waist: 500 })],
      spec("pencil-skirt")
    );

    expect(issues.length).toBeGreaterThan(0);
    expect(issues.every((issue) => issue.level === "error")).toBe(true);
    expect(issues.every((issue) => issue.code === "CLASS_SUBSTITUTION")).toBe(true);
    expect(issues.map((issue) => issue.human).join(" ")).toContain("пояс");
  });

  it("юбка-карандаш с поясом и сужением — замечаний нет", () => {
    const issues = checkClassRequirements(
      [
        piece("front", "Перед", { top: 500, waist: 420 }),
        piece(
          "waistband",
          "Пояс",
          { top: 420, waist: 420 },
          {
            pieceClass: { klass: "waistband", key: "waistband" },
          }
        ),
      ],
      spec("pencil-skirt")
    );

    expect(issues).toHaveLength(0);
  });

  it("платье А-силуэта без расклеша — ошибка", () => {
    const issues = checkClassRequirements(
      [piece("front", "Полочка", { top: 450, waist: 450, hem: 450 })],
      spec("a-line-dress")
    );

    expect(issues.length).toBeGreaterThan(0);
    expect(issues[0].human).toContain("А-силуэта");
  });

  it("платье А-силуэта с расклешем — замечаний нет", () => {
    const issues = checkClassRequirements(
      [piece("front", "Полочка", { top: 450, waist: 450, hem: 600 })],
      spec("a-line-dress")
    );

    expect(issues).toHaveLength(0);
  });

  it("клиньевая юбка из двух полотнищ — ошибка", () => {
    const issues = checkClassRequirements(
      [
        piece("front", "Перед", { top: 250, waist: 250 }),
        piece("back", "Спинка", { top: 250, waist: 250 }),
      ],
      spec("gored-skirt")
    );

    expect(issues.some((issue) => issue.human.includes("деталей корпуса"))).toBe(true);
  });

  it("клиньевая юбка из шести клиньев: углы в талии должны быть сглажены", () => {
    // Ирина: «Отличие в том, что немного сглажены углы в верхней части».
    // Острый угол в талии не сшивается — значит, гейт должен это видеть.
    const pieces = Array.from({ length: 6 }, (_, index) =>
      piece(`gore-${index}`, `Клин ${index + 1}`, { top: 150, waist: 150, hem: 260 })
    );
    const issues = checkClassRequirements(pieces, spec("gored-skirt"));

    expect(issues.filter((issue) => issue.human.includes("деталей корпуса"))).toHaveLength(0);
    expect(issues.some((issue) => issue.human.includes("верхние углы"))).toBe(true);
  });

  it("клиньевая юбка со сглаженными углами замечаний не даёт", () => {
    const gore = piece("gore-1", "Клин 1", { top: 150, waist: 150, hem: 260 });
    // Угол в талии скруглён: соседнее с линией талии ребро — кривая.
    const rounded: PatternPiece = {
      ...gore,
      outline: [
        {
          kind: "bezier",
          a: { x: -75, y: 0 },
          c1: { x: -75, y: -40 },
          c2: { x: -60, y: -60 },
          b: { x: -30, y: -60 },
          name: "side-left",
        },
        { kind: "line", a: { x: -30, y: -60 }, b: { x: 30, y: -60 }, name: "hem" },
        {
          kind: "bezier",
          a: { x: 30, y: -60 },
          c1: { x: 60, y: -60 },
          c2: { x: 75, y: -40 },
          b: { x: 75, y: 0 },
          name: "side-right",
        },
        { kind: "line", a: { x: 75, y: 0 }, b: { x: -75, y: 0 }, name: "waist" },
      ],
    };
    const pieces = Array.from({ length: 6 }, (_, index) => ({
      ...rounded,
      id: `gore-${index}`,
      name: `Клин ${index + 1}`,
    }));

    const issues = checkClassRequirements(pieces, spec("gored-skirt"));
    expect(issues).toHaveLength(0);
  });

  it("когда класс не назван, гейт молчит", () => {
    const issues = checkClassRequirements([piece("front", "Перед", { top: 500, waist: 500 })], {
      garment: "custom",
      silhouette: "straight",
      waistFinish: "none",
      dartPlacement: "none",
      sleeve: "none",
      collar: "none",
      closure: "none",
      lengthMm: 600,
      easeProfile: "classic",
      seamAllowanceMm: 10,
    });

    expect(issues).toHaveLength(0);
  });

  it("класса, которого нет в реестре, гейт не выдумывает", () => {
    const issues = checkClassRequirements(
      [piece("front", "Перед", { top: 500, waist: 500 })],
      spec("curtains")
    );

    expect(issues).toHaveLength(0);
  });
});

/**
 * Замысла из отзыва 08.12.2026.
 *
 * Ирина шила по выкройкам из этого проекта и сказала «по этому нельзя
 * сшить». Здесь проверяется ровно то, что её смутило: система не должна
 * выдать изделие другого класса вместо запрошенного. Подмена — ошибка, а не
 * предупреждение.
 */
describe("замысла Ирины: гейт класса", () => {
  /** Выкройка, которую человек получал вместо запрошенного изделия. */
  const substitutions: {
    intent: string;
    garmentClass: string;
    pieces: PatternPiece[];
  }[] = [
    {
      // Ирина: «взял из базы юбку на резинке, построил прямоугольник».
      intent: "юбка-карандаш",
      garmentClass: "pencil-skirt",
      pieces: [piece("front", "Перед", { top: 500, waist: 500 })],
    },
    {
      // Ирина: «платье А силуэта — построил тоже не то».
      intent: "платье А-силуэта",
      garmentClass: "a-line-dress",
      pieces: [piece("front", "Полочка", { top: 450, waist: 450, hem: 450 })],
    },
    {
      // Ирина: «жакет из базы — сильно упрощённый, нет выточек и рельефа».
      intent: "жакет",
      garmentClass: "fitted-jacket",
      pieces: [piece("front", "Перед", { top: 450, waist: 450, hem: 600 })],
    },
    {
      // Ирина: «юбка клиньевая — похожая, но из двух полотнищ».
      intent: "юбка клиньевая",
      garmentClass: "gored-skirt",
      pieces: [
        piece("front", "Полотнище", { top: 250, waist: 250, hem: 500 }),
        piece("back", "Полотнище", { top: 250, waist: 250, hem: 500 }),
      ],
    },
    {
      // Платье на молнии вместо платья-рубашки: без воротника и застёжки.
      intent: "платье-рубашка",
      garmentClass: "shirt-dress",
      pieces: [
        piece("front", "Полочка", { top: 450, waist: 450, hem: 900 }),
        piece("back", "Спинка", { top: 450, waist: 450, hem: 900 }),
      ],
    },
  ];

  it("каждая подмена класса ловится ошибкой", () => {
    for (const { intent, garmentClass, pieces } of substitutions) {
      const issues = checkClassRequirements(pieces, spec(garmentClass));

      expect(issues.length, intent).toBeGreaterThan(0);
      expect(
        issues.every((issue) => issue.level === "error"),
        intent
      ).toBe(true);
      expect(
        issues.every((issue) => issue.code === "CLASS_SUBSTITUTION"),
        intent
      ).toBe(true);
    }
  });

  it("выкройка запрошенного класса замечаний не даёт", () => {
    /** Рукав, воротник и планка — детали с собственным классом. */
    const sleeve = piece(
      "sleeve",
      "Рукав",
      { top: 200, waist: 200, hem: 600 },
      {
        pieceClass: { klass: "sleeve", key: "sleeve" },
      }
    );
    const collar = piece(
      "collar",
      "Воротник",
      { top: 380, waist: 380 },
      {
        pieceClass: { klass: "collar", key: "collar" },
      }
    );
    const placket = piece(
      "placket",
      "Планка",
      { top: 120, waist: 120, hem: 900 },
      {
        pieceClass: { klass: "placket", key: "placket" },
      }
    );
    /** Полочка с вытачкой выше талии: формообразующее по груди. */
    const bodiceWithBustDart = piece(
      "front",
      "Полочка",
      { top: 450, waist: 420, hem: 900 },
      {
        darts: [
          {
            apex: { x: 0, y: -100 },
            legs: [
              { x: -12, y: -300 },
              { x: 12, y: -300 },
            ],
            widthMm: 24,
          },
        ],
      }
    );

    const correct: { garmentClass: string; pieces: PatternPiece[] }[] = [
      {
        garmentClass: "pencil-skirt",
        pieces: [
          piece("front", "Перед", { top: 500, waist: 420 }),
          piece(
            "waistband",
            "Пояс",
            { top: 420, waist: 420 },
            {
              pieceClass: { klass: "waistband", key: "waistband" },
            }
          ),
        ],
      },
      {
        garmentClass: "a-line-dress",
        pieces: [piece("front", "Полочка", { top: 450, waist: 450, hem: 600 })],
      },
      {
        garmentClass: "fitted-jacket",
        pieces: [bodiceWithBustDart, sleeve, collar],
      },
      {
        garmentClass: "gored-skirt",
        pieces: goredPieces(),
      },
      {
        garmentClass: "shirt-dress",
        pieces: [
          bodiceWithBustDart,
          piece("back", "Спинка", { top: 450, waist: 420, hem: 900 }),
          sleeve,
          collar,
          placket,
        ],
      },
    ];

    for (const { garmentClass, pieces } of correct) {
      const issues = checkClassRequirements(pieces, spec(garmentClass));
      expect(
        issues.map((issue) => issue.human),
        garmentClass
      ).toEqual([]);
    }
  });
});

/** Шесть клиньев со сглаженными углами в талии. */
function goredPieces(): PatternPiece[] {
  const gore = piece("gore-1", "Клин 1", { top: 150, waist: 150, hem: 260 });
  const rounded: PatternPiece = {
    ...gore,
    outline: [
      {
        kind: "bezier",
        a: { x: -75, y: 0 },
        c1: { x: -75, y: -40 },
        c2: { x: -60, y: -60 },
        b: { x: -30, y: -60 },
        name: "side-left",
      },
      { kind: "line", a: { x: -30, y: -60 }, b: { x: 30, y: -60 }, name: "hem" },
      {
        kind: "bezier",
        a: { x: 30, y: -60 },
        c1: { x: 60, y: -60 },
        c2: { x: 75, y: -40 },
        b: { x: 75, y: 0 },
        name: "side-right",
      },
      { kind: "line", a: { x: 75, y: 0 }, b: { x: -75, y: 0 }, name: "waist" },
    ],
  };
  return Array.from({ length: 6 }, (_, index) => ({
    ...rounded,
    id: `gore-${index}`,
    name: `Клин ${index + 1}`,
  }));
}
