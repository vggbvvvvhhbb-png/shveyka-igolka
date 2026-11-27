/**
 * Проверка печати: что именно попало в PDF.
 *
 * Главное здесь — масштаб. Если принтер или PDF-масштабирование увеличат
 * страницу, выкройка перестанет быть 1:1. Проверяем по калибровочному
 * квадрату: в файле он должен быть ровно 100 мм = 283,46 пункта.
 *
 * Запуск: `pnpm --filter @shveyka/pattern exec tsx scripts/check-pdf.ts`
 */

import { readFile } from "node:fs/promises";
import { inflateSync } from "node:zlib";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { PDFArray, PDFDocument, PDFRawStream } from "pdf-lib";

const here = dirname(fileURLToPath(import.meta.url));
const target = process.argv[2]
  ? resolve(process.argv[2])
  : resolve(here, "../../../.temp/pattern/circle-skirt.pdf");

const PT_PER_MM = 72 / 25.4;
const CALIBRATION_MM = 100;

async function main() {
  const bytes = await readFile(target);

  // Размеры страниц через pdf-lib: так надёжнее, чем по регулярке.
  const pdf = await PDFDocument.load(bytes);
  const sizes = new Set(
    pdf.getPages().map((page) => {
      const box = page.getMediaBox();
      return `${(box.width / PT_PER_MM).toFixed(1)}×${(box.height / PT_PER_MM).toFixed(1)} мм`;
    })
  );
  console.log(`Страниц: ${pdf.getPageCount()}. Размеры: ${[...sizes].join(", ")}`);

  let calibrationFound = false;
  let rectangles = 0;

  for (const page of pdf.getPages()) {
    const contents = page.node.Contents();
    const refs = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : [];
    for (const ref of refs) {
      // Содержимое страницы лежит по ссылке: сначала разыменовываем её.
      const resolved = ref instanceof PDFRawStream ? ref : pdf.context.lookup(ref);
      if (!(resolved instanceof PDFRawStream)) continue;
      const raw = Buffer.from(resolved.getContents());
      let content: string;
      try {
        content = inflateSync(raw).toString("latin1");
      } catch {
        content = raw.toString("latin1");
      }
      // Прямоугольники pdf-lib рисует путём, а не оператором «re», поэтому
      // ищем стороны калибровочного квадрата среди отрезков.
      const points = [...content.matchAll(/([-\d.]+) ([-\d.]+) [ml]\b/g)].map((m) => ({
        x: Number(m[1]),
        y: Number(m[2]),
      }));
      const expected = CALIBRATION_MM * PT_PER_MM;
      for (let i = 1; i < points.length; i += 1) {
        const length = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
        rectangles += 1;
        if (Math.abs(length - expected) < 0.5) {
          calibrationFound = true;
          console.log(
            `Сторона калибровочного квадрата: ${length.toFixed(2)} пункта ` +
              `= ${(length / PT_PER_MM).toFixed(2)} мм`
          );
        }
      }
    }
  }

  console.log(`Отрезков в потоках: ${rectangles}`);
  if (!calibrationFound) {
    console.error("ОШИБКА: калибровочный квадрат 100 мм не найден — масштаб под вопросом.");
    process.exit(1);
  }
  console.log("Масштаб 1:1 подтверждён.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
