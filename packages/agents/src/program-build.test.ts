import { describe, expect, it } from "vitest";
import { planFromBlueprint } from "@shveyka/core/pattern/program";
import { layoutForPrint, MissingMeasurementsError, pathBBox } from "@shveyka/pattern";
import { buildFromPlan } from "./program-build";

/**
 * Сквозной регресс-тест сессии: инцидент с телефоном, воспроизведённый 1:1.
 *
 * Запрос человека был: «Брюки классические мужские, ткань костюмная с подкладкой,
 * молния на ширинке, сверху на пуговицах, брюки под стрелки». Мерок в форме было
 * четыре: талия, бёдра, грудь и талия–колено.
 *
 * Фикстура A — те же мерки: построение обязано честно потребовать недостающие
 * брючные мерки, а не угадать их и не упасть.
 *
 * Фикстура B — полный набор главы XX: комплект брюк с гульфиком, складкой,
 * стрелкой, поясом, карманом и подкладкой, без замечаний по долевой, с
 * материалами и с понятной методикой.
 */

/** Мерки инцидента: талия, бёдра, грудь и талия–колено. */
const INCIDENT_MEASUREMENTS = {
  waist: 1000,
  hip: 1000,
  bust: 980,
  waistToKnee: 500,
};

/** Полный набор мерок главы XX (Pivnick 1949, стр. 261–262). */
const FULL_MEASUREMENTS = {
  ...INCIDENT_MEASUREMENTS,
  trouserFrontLength: 780,
  trouserKneeLength: 500,
  trouserBottomWidth: 600,
  trouserCrotchDepth: 270,
};

/** План постройки брюк: тот же, что получает модель. */
function trousersPlan() {
  return planFromBlueprint("trousers");
}

describe("фикстура A: мерок инцидента недостаточно", () => {
  it("требует недостающие брючные мерки, а не падает", () => {
    expect(() =>
      buildFromPlan(trousersPlan(), INCIDENT_MEASUREMENTS, { easeProfile: "classic" })
    ).toThrow(MissingMeasurementsError);
  });

  it("называет недостающие мерки человеческим языком", () => {
    try {
      buildFromPlan(trousersPlan(), INCIDENT_MEASUREMENTS, { easeProfile: "classic" });
      throw new Error("Ожидалась ошибка о недостающих мерках");
    } catch (cause) {
      expect(cause).toBeInstanceOf(MissingMeasurementsError);
      const message = (cause as MissingMeasurementsError).message;
      expect(message).toContain("trouserCrotchDepth");
      expect(message).toContain("trouserFrontLength");
    }
  });

  it("обхват груди для брюк не требуется", () => {
    // Грудь в мерках осталась, и это не мешает: лишняя мерка не запрещается.
    const result = buildFromPlan(trousersPlan(), FULL_MEASUREMENTS, { easeProfile: "classic" });
    expect(result.pieces.length).toBeGreaterThan(0);
  });
});

describe("фикстура B: полный комплект брюк", () => {
  const result = buildFromPlan(trousersPlan(), FULL_MEASUREMENTS, { easeProfile: "classic" });
  const ids = result.pieces.map((piece) => piece.id);

  it("собирает все детали: половинки, пояс, гульфик, подкладку и карман", () => {
    expect(ids).toContain("trousers-front");
    expect(ids).toContain("trousers-back");
    expect(ids).toContain("trousers-waistband");
    expect(ids).toContain("trousers-fly-guard");
    expect(ids).toContain("trousers-front-lining");
    expect(ids).toContain("trousers-back-lining");
    expect(ids).toContain("trousers-waistband-lining");
    expect(ids).toContain("trousers-pocket-welt");
  });

  it("не выдаёт ни одного замечания по долевой", () => {
    const grain = result.qc.issues.filter((issue) => issue.code === "GRAIN");
    expect(grain).toHaveLength(0);
  });

  it("держит координаты конечными, а площади — положительными", () => {
    for (const piece of result.pieces) {
      for (const segment of piece.outline) {
        const points =
          segment.kind === "line"
            ? [segment.a, segment.b]
            : segment.kind === "bezier"
              ? [segment.a, segment.c1, segment.c2, segment.b]
              : [segment.center];
        for (const point of points) {
          expect(Number.isFinite(point.x)).toBe(true);
          expect(Number.isFinite(point.y)).toBe(true);
        }
      }
      const box = pathBBox(piece.outline);
      expect(box.width).toBeGreaterThan(0);
      expect(box.height).toBeGreaterThan(0);
    }
  });

  it("раскладывает детали без наложений", () => {
    const { placed } = layoutForPrint(result.pieces, { maxWidthMm: 1400, gapMm: 20 });
    for (let i = 0; i < placed.length; i += 1) {
      for (let j = i + 1; j < placed.length; j += 1) {
        const a = pathBBox(placed[i].piece.outline);
        const b = pathBBox(placed[j].piece.outline);
        const ax = { min: a.minX + placed[i].offset.x, max: a.maxX + placed[i].offset.x };
        const ay = { min: a.minY + placed[i].offset.y, max: a.maxY + placed[i].offset.y };
        const bx = { min: b.minX + placed[j].offset.x, max: b.maxX + placed[j].offset.x };
        const by = { min: b.minY + placed[j].offset.y, max: b.maxY + placed[j].offset.y };
        const overlapX = ax.min < bx.max && bx.min < ax.max;
        const overlapY = ay.min < by.max && by.min < ay.max;
        expect(overlapX && overlapY).toBe(false);
      }
    }
  });

  it("разделяет детали по материалам", () => {
    const main = result.pieces.filter((piece) => piece.material === "main");
    const lining = result.pieces.filter((piece) => piece.material === "lining");
    expect(main.length).toBeGreaterThanOrEqual(4);
    expect(lining.length).toBeGreaterThanOrEqual(3);
    // Подкладка не должна прятаться под именем «половинка брюк».
    for (const piece of lining) {
      expect(piece.name).not.toBe("Передняя половинка брюк");
    }
  });

  it("помечает источник методики: книжные детали — с книгой, остальные — честно", () => {
    const front = result.pieces.find((piece) => piece.id === "trousers-front");
    const band = result.pieces.find((piece) => piece.id === "trousers-waistband");
    expect(front?.recipeRef?.book).toBe("Pivnick 1949");
    expect(front?.recipeRef?.chapter).toBe("XX");
    // Пояса в книге нет: это методика Швейки, и она помечена честно.
    expect(band?.recipeRef).toBeNull();
  });

  it("ведёт по сборке шагами, которые ссылаются на существующие детали", () => {
    const steps = result.steps ?? [];
    expect(steps.length).toBeGreaterThan(0);
    for (const step of steps) {
      for (const ref of step.pieceRefs ?? []) {
        expect(ids).toContain(ref);
      }
    }
    // Шов каталога назначен хотя бы половине шагов: человек должен знать, чем шить.
    const withSeam = steps.filter((step) => typeof step.seam_ref === "string");
    expect(withSeam.length).toBeGreaterThanOrEqual(steps.length / 2);
  });

  it("пересобирает по новым меркам детерминированно", () => {
    const again = buildFromPlan(trousersPlan(), FULL_MEASUREMENTS, { easeProfile: "classic" });
    expect(again.pieces.map((piece) => piece.id)).toEqual(result.pieces.map((piece) => piece.id));

    const bigger = buildFromPlan(
      trousersPlan(),
      { ...FULL_MEASUREMENTS, waist: 1040, hip: 1040 },
      { easeProfile: "classic" }
    );
    // Мерки другие — чертёж другой: значит, перестроение имеет смысл.
    const before = pathBBox(result.pieces[0].outline);
    const after = pathBBox(bigger.pieces[0].outline);
    expect(after.width).not.toBeCloseTo(before.width);
  });
});
