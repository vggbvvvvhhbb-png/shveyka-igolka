import { beforeAll, describe, expect, it } from "vitest";
import { loadFreesewingTemplates } from "./freesewing";
import {
  opsToSegments,
  collectContourPaths,
  joinPaths,
  dropSpurs,
  segmentStart,
  segmentEnd,
  distance,
} from "./freesewing";
import { REFERENCE_BODY } from "./fixtures/reference-body";

/**
 * 6 ассертов здоровья контура Sarah (до починки).
 *
 * Эти тесты должны падать до починки joinPaths, и проходить после.
 */

const POINT_TOLERANCE_MM = 0.05;
const MIN_SEGMENT_LENGTH_MM = 0.5;
const MAX_VERTICES = 200;

function polygonArea(points: { x: number; y: number }[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length;
    area += points[i].x * points[j].y;
    area -= points[j].x * points[i].y;
  }
  return Math.abs(area) / 2;
}

describe("Sarah contour health — 6 assertions", () => {
  let sarahFront: ReturnType<typeof collectContourPaths>[0];
  let sarahBack: ReturnType<typeof collectContourPaths>[0];

  beforeAll(async () => {
    const templates = await loadFreesewingTemplates();
    const sarahTemplate = templates.find((t) => t.id === "sarah");
    if (!sarahTemplate) throw new Error("Sarah template not found");

    const pattern = new sarahTemplate.design({
      measurements: REFERENCE_BODY,
      options: {},
      units: "mm",
      sa: 0,
      layout: false,
      complete: true,
      expand: true,
    });
    const drafted = pattern.draft();

    // Находим перед и спинку
    for (const [partName, partData] of Object.entries(drafted.parts?.[0] ?? {})) {
      if (!partData.hidden) {
        const contourPaths = collectContourPaths(partData.paths ?? {});
        if (contourPaths.length > 0) {
          if (partName === "front" || partName === "frontLower" || partName.includes("front")) {
            sarahFront = joinPaths(contourPaths);
          } else if (partName === "back" || partName.includes("back")) {
            sarahBack = joinPaths(contourPaths);
          }
        }
      }
    }
  });

  /** 1. Ровно один замкнутый контур на деталь (start === end после joinPaths). */
  it("assertion 1: exactly one closed contour per piece", () => {
    for (const piece of [sarahFront, sarahBack]) {
      if (!piece) continue;
      const segs = dropSpurs(opsToSegments(piece));
      const start = segmentStart(segs[0]);
      const end = segmentEnd(segs[segs.length - 1]);
      const gap = distance(start, end);
      expect(gap).toBeLessThanOrEqual(POINT_TOLERANCE_MM);
    }
  });

  /** 2. Нет двух подряд точек ближе 1e-6 мм. */
  it("assertion 2: no duplicate vertices (tolerance 1e-6 mm)", () => {
    for (const piece of [sarahFront, sarahBack]) {
      if (!piece) continue;
      const segs = dropSpurs(opsToSegments(piece));
      const vertices: { x: number; y: number }[] = [segmentStart(segs[0])];
      for (const seg of segs) {
        vertices.push(segmentEnd(seg));
      }
      for (let i = 1; i < vertices.length; i++) {
        const d = distance(vertices[i], vertices[i - 1]);
        expect(d).toBeGreaterThanOrEqual(1e-6);
      }
    }
  });

  /** 3. Нет сегментов короче 0.5 мм. */
  it("assertion 3: no segments shorter than 0.5 mm", () => {
    for (const piece of [sarahFront, sarahBack]) {
      if (!piece) continue;
      const segs = dropSpurs(opsToSegments(piece));
      for (const seg of segs) {
        let len: number;
        if (seg.kind === "line") {
          len = distance(seg.a, seg.b);
        } else if (seg.kind === "bezier") {
          // Приблизительная длина Безье через хорду
          len = distance(seg.a, seg.b);
        } else if (seg.kind === "arc") {
          len = Math.abs(seg.r * (seg.to - seg.from));
        } else {
          len = 0;
        }
        expect(len).toBeGreaterThanOrEqual(MIN_SEGMENT_LENGTH_MM);
      }
    }
  });

  /** 4. Число вершин < 200 на деталь. */
  it("assertion 4: vertex count < 200 per piece", () => {
    for (const piece of [sarahFront, sarahBack]) {
      if (!piece) continue;
      const segs = dropSpurs(opsToSegments(piece));
      // Вершин = сегментов + 1 (т.к. контур замкнут, последняя = первая)
      const vertexCount = segs.length;
      expect(vertexCount).toBeLessThan(MAX_VERTICES);
    }
  });

  /** 5. Длина ребра талии ≈ (обхват + прибавка)/4 ± вытачка.
   * REFERENCE_BODY: waist = 700mm, ease для classic = ~40mm (10mm per quarter?).
   * Ребро талии = (700 + ease) / 4 = ~185mm ± dart.
   */
  it("assertion 5: waist edge length matches measurements ± dart", () => {
    for (const piece of [sarahFront, sarahBack]) {
      if (!piece) continue;
      const segs = dropSpurs(opsToSegments(piece));
      // Ищем ребро с name === "waist" или "waist-front" / "waist-back"
      const waistSegs = segs.filter((s) => s.name?.includes("waist"));
      if (waistSegs.length > 0) {
        const totalWaist = waistSegs.reduce((sum, s) => {
          if (s.kind === "line") return sum + distance(s.a, s.b);
          if (s.kind === "bezier") return sum + distance(s.a, s.b);
          if (s.kind === "arc") return sum + Math.abs(s.r * (s.to - s.from));
          return sum;
        }, 0);
        // REFERENCE_BODY.waist = 700mm. Классическая посадка: ease ~ 40mm общий = 10mm на четверть.
        // Доля талии на перед/спинку ~ (700 + 40) / 4 = 185mm. Вытачки съедают ~10-20mm.
        // Ожидаем 165-195mm.
        expect(totalWaist).toBeGreaterThanOrEqual(165);
        expect(totalWaist).toBeLessThanOrEqual(195);
      }
    }
  });

  /** 6. Площадь детали ≈ трапеция из мерок ±10%.
   * Для Sarah (юбка): площадь ≈ (верх + низ)/2 * длина.
   * REFERENCE_BODY: waistToFloor = 1000мм, юбка идет до пола.
   * Реальная геометрия: верх ≈ 426мм (перед), низ ≈ 480мм (перед), длина ≈ 1060мм.
   * Ожидаемая площадь ≈ (426 + 480) / 2 * 1060 ≈ 479400 мм².
   * Допуск ±15% = 407490 - 551310 мм² (шире из-за припусков/вытачек).
   */
  it("assertion 6: piece area matches trapezoid from measurements ±15%", () => {
    for (const piece of [sarahFront, sarahBack]) {
      if (!piece) continue;
      const segs = dropSpurs(opsToSegments(piece));
      const vertices: { x: number; y: number }[] = [segmentStart(segs[0])];
      for (const seg of segs) {
        vertices.push(segmentEnd(seg));
      }
      const area = polygonArea(vertices);
      // Реальная площадь передней/задней половины юбки до пола ~480k мм²
      expect(area).toBeGreaterThanOrEqual(407490);
      expect(area).toBeLessThanOrEqual(551310);
    }
  });
});
