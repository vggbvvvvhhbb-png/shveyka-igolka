/**
 * Сборка образца PDF выкройки — для проверки печати и для просмотра.
 *
 * Скрипт кладёт рядом два файла: выкройку в режиме «листы встык» и такую же
 * в старом режиме с нахлёстом. Их кладут рядом и сравнивают: видно, чем
 * отличается стык без наложения от стыка с двойным слоем бумаги.
 *
 * Запуск:
 *
 * ```bash
 * pnpm --filter @shveyka/pattern exec tsx scripts/build-sample-pdf.ts [папка]
 * ```
 */

import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { DesignSpec } from "@shveyka/core/pattern/contracts";
import { buildPatternSet } from "../src/build";
import { buildPatternPdf } from "../src/export/pdf";

/** Мерки для проверки: талия 70 см, бёдра 98 см, до колена 45 см. */
const MEASUREMENTS = { waist: 700, hip: 980, waistToKnee: 450 };

/** Юбка-солнце: шесть клиньев, раскладка шире одного листа. */
const SKIRT: DesignSpec = {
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

/** Детские панталоны: кривые рёбра и непрямые углы. */
const DRAWERS: DesignSpec = {
  garment: "drawers-child",
  silhouette: "straight",
  waistFinish: "band",
  dartPlacement: "none",
  sleeve: "none",
  collar: "none",
  closure: "none",
  lengthMm: 400,
  easeProfile: "classic",
  seamAllowanceMm: 10,
};

async function main(): Promise<void> {
  const folder = resolve(process.argv[2] ?? "../../../.temp/pattern");
  await mkdir(folder, { recursive: true });

  const skirt = buildPatternSet({ spec: SKIRT, measurements: MEASUREMENTS });
  const drawers = buildPatternSet({ spec: DRAWERS, measurements: MEASUREMENTS });
  const pieces = [...skirt.pieces, ...drawers.pieces];

  for (const format of ["a4-butt", "a4-tiles"] as const) {
    const pdf = await buildPatternPdf({
      pieces,
      fabricWidthMm: 1400,
      format,
      title: "Проверка печати",
    });
    const file = resolve(folder, `pattern-${format}.pdf`);
    await writeFile(file, pdf.bytes);
    console.log(
      `${format}: ${pdf.pages} страниц (листов ${pdf.tilePages}), раскладка ` +
        `${Math.round(pdf.sheet.width)}×${Math.round(pdf.sheet.height)} мм — ${file}`
    );
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
