import { describe, expect, it } from "vitest";
import type { DesignSpec } from "@shveyka/core/pattern/contracts";
import { PDFDict, PDFDocument, PDFName, PDFString } from "pdf-lib";
import { buildPatternSet } from "../build";
import { buildPassport } from "../qc/passport";
import { tileFrames, tileGrid, TILE_BLEED, TILE_MM } from "../print/tiles";
import { layoutPieces } from "./layout";
import {
  bleedSheetExtras,
  buildPatternPdf,
  CALIBRATION_MM,
  normalizeSheet,
  tilePrintFor,
} from "./pdf";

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

describe("PDF выкройки", () => {
  it("собирает файл и считает страницы по сетке", async () => {
    const pattern = buildPatternSet({ spec, measurements: { waist: 700 } });
    const pdf = await buildPatternPdf({
      pieces: pattern.pieces,
      fabricWidthMm: 1400,
      format: "a4-butt",
    });

    const grid = tileGrid(pdf.sheet.width, pdf.sheet.height);
    expect(pdf.tilePages).toBe(grid.cols * grid.rows);
    // Плюс ведомость лекал по материалам, схема раскроя, схема листов и калибровочный квадрат.
    expect(pdf.pages).toBe(pdf.tilePages + 4);
  });

  it("файл начинается с сигнатуры PDF", async () => {
    const pattern = buildPatternSet({ spec, measurements: { waist: 700 } });
    const pdf = await buildPatternPdf({ pieces: pattern.pieces });
    const header = new TextDecoder().decode(pdf.bytes.slice(0, 5));
    expect(header).toBe("%PDF-");
  });

  it("в бейдже есть ссылка на инструкцию дизайна, и она кликабельная", async () => {
    const pattern = buildPatternSet({ spec, measurements: { waist: 700 } });
    const url = "https://freesewing.eu/docs/designs/jaeger/instructions/";
    const pdf = await buildPatternPdf({
      pieces: pattern.pieces,
      attribution: "Основа: FreeSewing Жакет (Jaeger) v4.10.2, MIT, мерки ваши",
      instructionsUrl: url,
    });
    // Ссылка проверяется по существу, а не поиском байтов: текст в файле
    // зашит в шрифт, и по нему ссылку не найти.
    const doc = await PDFDocument.load(pdf.bytes);
    const links = doc
      .getPages()
      .flatMap((page) => page.node.Annots()?.asArray() ?? [])
      .map((ref) => doc.context.lookup(ref))
      .filter((object): object is PDFDict => object instanceof PDFDict)
      .map((dict) => dict.get(PDFName.of("A")))
      .filter((action): action is PDFDict => action instanceof PDFDict)
      .map((action) => action.get(PDFName.of("URI")))
      .filter((uri): uri is PDFString => uri instanceof PDFString)
      .map((uri) => uri.decodeText());
    expect(links).toContain(url);
  });

  it("шаги пошива печатаются отдельными страницами", async () => {
    const pattern = buildPatternSet({ spec, measurements: { waist: 700 } });
    const without = await buildPatternPdf({ pieces: pattern.pieces });
    const withSteps = await buildPatternPdf({
      pieces: pattern.pieces,
      steps: [
        { order: 1, title: "Соединить полочку и спинку", description: "Сшейте боковой шов." },
      ],
    });
    expect(withSteps.pages).toBeGreaterThan(without.pages);
  });

  it("паспорт проверок печатается отдельной страницей перед калибровочным квадратом", async () => {
    // Паспорт — не сноска, а страница: без него файл выглядит проверенным
    // («ошибок нет»), хотя «ошибок нет» значит лишь «гейты, которые сработали,
    // брака не нашли».
    const pattern = buildPatternSet({ spec, measurements: { waist: 700 } });
    const without = await buildPatternPdf({ pieces: pattern.pieces, format: "projector" });
    const withPassport = await buildPatternPdf({
      pieces: pattern.pieces,
      format: "projector",
      passport: buildPassport(
        [
          {
            id: 6,
            name: "замкнутость",
            level: "error",
            bearing: true,
            dr: 1,
            fpr: 0,
            n: 960,
            status: "measured",
          },
          {
            id: 5,
            name: "комплектность",
            level: "error",
            bearing: true,
            dr: 0.4,
            fpr: 0,
            n: 576,
            status: "measured",
          },
        ],
        { drMin: 0.9, fprMax: 0.02 }
      ),
    });

    expect(withPassport.pages).toBe(without.pages + 1);
    expect(new TextDecoder().decode(withPassport.bytes.slice(0, 5))).toBe("%PDF-");
  });

  it("листы стыкуются без наложений и без щели", async () => {
    const pattern = buildPatternSet({ spec, measurements: { waist: 700 } });
    const pdf = await buildPatternPdf({
      pieces: pattern.pieces,
      fabricWidthMm: 1400,
      format: "a4-butt",
    });

    const grid = tileGrid(pdf.sheet.width, pdf.sheet.height);
    expect(pdf.tilePages).toBe(grid.cols * grid.rows);
    expect(pdf.pages).toBe(pdf.tilePages + 4);
    // Шаг сетки листов равен размеру листа: нахлёста нет вовсе, а значит нет
    // и второго слоя бумаги на стыке.
    expect(TILE_MM.w).toBe(190);
    expect(TILE_MM.h).toBe(275);
  });

  it("режим «встык»: файл начинается с сигнатуры PDF", async () => {
    const pattern = buildPatternSet({ spec, measurements: { waist: 700 } });
    const pdf = await buildPatternPdf({
      pieces: pattern.pieces,
      format: "a4-butt",
    });
    expect(new TextDecoder().decode(pdf.bytes.slice(0, 5))).toBe("%PDF-");
  });

  it("режим «в обрез»: лист печатается во весь A4, резать его не нужно", async () => {
    const pattern = buildPatternSet({ spec, measurements: { waist: 700 } });
    const pdf = await buildPatternPdf({
      pieces: pattern.pieces,
      fabricWidthMm: 1400,
      format: "a4-bleed",
    });

    // Печатное поле равно всему листу: конец пунктирной линии среза — это
    // угол листа A4, обрезать лист не нужно.
    const grid = tileGrid(pdf.sheet.width, pdf.sheet.height, TILE_BLEED);
    expect(TILE_BLEED.w).toBe(210);
    expect(TILE_BLEED.h).toBe(297);
    expect(TILE_BLEED.margin).toEqual({ x: 0, y: 0 });
    expect(pdf.tilePages).toBe(grid.cols * grid.rows);
    expect(pdf.pages).toBe(pdf.tilePages + 4);
  });

  it("лист A0 собирается в один файл", async () => {
    const pattern = buildPatternSet({ spec, measurements: { waist: 700 } });
    const pdf = await buildPatternPdf({
      pieces: pattern.pieces,
      format: "a0",
    });
    expect(pdf.tilePages).toBe(1);
  });

  it("режим проектора: одна страница с выкройкой плюс схема и калибровка", async () => {
    const pattern = buildPatternSet({ spec, measurements: { waist: 700 } });
    const pdf = await buildPatternPdf({
      pieces: pattern.pieces,
      format: "projector",
    });
    expect(pdf.tilePages).toBe(1);
    expect(pdf.pages).toBe(pdf.tilePages + 3);
    expect(new TextDecoder().decode(pdf.bytes.slice(0, 5))).toBe("%PDF-");
  });

  it("в режиме «в обрез» надписи отодвинуты от края бумаги", () => {
    // Код листа и подсказка о соседях печатаются на самом краю листа: без
    // отступа принтер их срежет.
    const bleed = tilePrintFor("a4-bleed");
    expect(bleed.bleed).toBe(true);
    expect(bleed.labelInset).toBeGreaterThan(0);

    const butt = tilePrintFor("a4-butt");
    expect(butt.bleed).toBe(false);
    expect(butt.labelInset).toBe(0);
    expect(butt.spec.margin).toEqual({ x: 10, y: 11 });
  });

  it("в режиме «в обрез» на каждом листе есть калибровка и предупреждение (C2)", async () => {
    const pattern = buildPatternSet({ spec, measurements: { waist: 700 } });
    const pdf = await buildPatternPdf({
      pieces: pattern.pieces,
      format: "a4-bleed",
      fabricWidthMm: 1400,
    });
    const grid = tileGrid(pdf.sheet.width, pdf.sheet.height, TILE_BLEED);
    const frames = tileFrames(grid);
    expect(frames.length).toBe(pdf.tilePages);

    for (const frame of frames) {
      const extras = bleedSheetExtras(frame, []);

      // Квадрат ровно 100 мм: столько человек и проверяет линейкой.
      expect(extras.calibration.x1 - extras.calibration.x0).toBe(CALIBRATION_MM);
      expect(extras.calibration.y1 - extras.calibration.y0).toBe(CALIBRATION_MM);

      // Квадрат целиком внутри листа: за край бумаги принтер не печатает.
      expect(extras.calibration.x0).toBeGreaterThanOrEqual(frame.box.x0);
      expect(extras.calibration.x1).toBeLessThanOrEqual(frame.box.x1);
      expect(extras.calibration.y0).toBeGreaterThanOrEqual(frame.box.y0);
      expect(extras.calibration.y1).toBeLessThanOrEqual(frame.box.y1);

      // Предупреждение не наезжает на калибровку.
      const overlapWidth =
        Math.min(extras.warning.x1, extras.calibration.x1) -
        Math.max(extras.warning.x0, extras.calibration.x0);
      const overlapHeight =
        Math.min(extras.warning.y1, extras.calibration.y1) -
        Math.max(extras.warning.y0, extras.calibration.y0);
      expect(overlapWidth > 0 && overlapHeight > 0).toBe(false);
    }
  });

  it("калибровка не ложится на деталь: выбирается свободный угол", () => {
    const frame = {
      row: 0,
      col: 0,
      index: 0,
      code: "A01",
      box: { x0: 0, y0: 0, x1: 210, y1: 297 },
      corners: [
        { x: 0, y: 0 },
        { x: 210, y: 0 },
        { x: 210, y: 297 },
        { x: 0, y: 297 },
      ],
    };
    // Деталь лежит в левом нижнем углу листа.
    const extras = bleedSheetExtras(frame, [{ x0: 0, y0: 0, x1: 120, y1: 120 }]);
    const overlaps =
      extras.calibration.x0 < 120 &&
      extras.calibration.x1 > 0 &&
      extras.calibration.y0 < 120 &&
      extras.calibration.y1 > 0;
    expect(overlaps).toBe(false);
  });

  it("отражение не ломает сборку и не меняет размер раскладки", async () => {
    const pattern = buildPatternSet({ spec, measurements: { waist: 700 } });
    const straight = await buildPatternPdf({ pieces: pattern.pieces, format: "projector" });
    const mirrored = await buildPatternPdf({
      pieces: pattern.pieces,
      format: "projector",
      mirror: true,
    });
    expect(mirrored.pages).toBe(straight.pages);
    // Габариты раскладки не меняются: отражается форма детали, а не раскладка.
    expect(mirrored.sheet.width).toBeCloseTo(straight.sheet.width, 6);
    expect(mirrored.sheet.height).toBeCloseTo(straight.sheet.height, 6);
  });

  it("детали стоят на полотне в тех же координатах, что и сетка листов", () => {
    // Узкое полотно заставляет раскладку переносить детали во второй ряд:
    // там координаты уходят в минус, и детали приходится сдвигать.
    const pattern = buildPatternSet({ spec, measurements: { waist: 700 } });
    const { placed, bbox } = layoutPieces(pattern.pieces, { fabricWidthMm: 400, gapMm: 20 });
    const sheet = normalizeSheet(placed, bbox);

    expect(sheet.placed.length).toBe(placed.length);
    for (const item of sheet.placed) {
      const x0 = item.bbox.minX + item.offset.x;
      const y0 = item.bbox.minY + item.offset.y;
      const x1 = item.bbox.maxX + item.offset.x;
      const y1 = item.bbox.maxY + item.offset.y;
      // Деталь не выходит за полотно: иначе она не попала бы на свой лист.
      expect(x0).toBeGreaterThan(-0.01);
      expect(y0).toBeGreaterThan(-0.01);
      expect(x1).toBeLessThan(sheet.width + 0.01);
      expect(y1).toBeLessThan(sheet.height + 0.01);
    }
  });
});
