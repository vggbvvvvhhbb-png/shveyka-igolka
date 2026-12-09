/**
 * Пример выкройки в PDF.
 *
 * Нужен, чтобы глазами проверить, что получилось на печати: размеры, сетку,
 * подписи, калибровочный квадрат. Запуск:
 *
 * `pnpm --filter @shveyka/pattern exec tsx scripts/sample-pdf.ts`
 */

import { writeFile, mkdir } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { DesignSpec } from "@shveyka/core/pattern/contracts";
import { buildPatternSet } from "../src/build";
import { buildPatternPdf } from "../src/export/pdf";
import { DEFAULT_SEAM_ALLOWANCE_MM } from "../src/norms";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(here, "../../../.temp/pattern");

const spec: DesignSpec = {
  garment: "circle-skirt",
  silhouette: "circle",
  waistFinish: "band",
  dartPlacement: "none",
  sleeve: "none",
  collar: "none",
  closure: "none",
  lengthMm: 600,
  easeProfile: "classic",
  seamAllowanceMm: DEFAULT_SEAM_ALLOWANCE_MM,
};

async function main() {
  await mkdir(outDir, { recursive: true });

  const pattern = buildPatternSet({
    spec,
    measurements: { waist: 700, hip: 980 },
    id: "sample-circle-skirt",
  });

  console.log("Замечания контролёра:", pattern.qc.issues.length);
  for (const issue of pattern.qc.issues) {
    console.log(` [${issue.level}] ${issue.code}: ${issue.human}`);
  }

  const pdf = await buildPatternPdf({
    pieces: pattern.pieces,
    fabricWidthMm: 1400,
    title: "Юбка-солнце",
  });

  const file = resolve(outDir, "circle-skirt.pdf");
  await writeFile(file, pdf.bytes);
  console.log(
    `PDF: ${file}\nСтраниц: ${pdf.pages} (тайлов ${pdf.tilePages}), раскладка ${Math.round(
      pdf.sheet.width
    )}×${Math.round(pdf.sheet.height)} мм`
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
