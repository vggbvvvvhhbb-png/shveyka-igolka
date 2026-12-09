/**
 * Выгрузка геометрии панталон Blair в JSON — для сверки с книжным чертежом.
 *
 * Рисунки книги лежат в корне репозитория (`ИЗОБРАЖЕНИЯ ВЫКРОЕК С КНИЖКИ` и
 * `ИЗОБРАЖЕНИЯ С ДРУГОЙ КНИЖКИ`), это скан-копии страниц. Скрипт отдаёт
 * координаты контура в миллиметрах, чтобы их можно было наложить на скан и
 * глазами проверить, что построение совпадает с книгой.
 *
 * Запуск:
 * `pnpm --filter @shveyka/pattern exec tsx scripts/dump-drawers.ts`
 */

import { mkdir, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { DesignSpec } from "@shveyka/core/pattern/contracts";
import { buildAdultDrawers, buildChildDrawers } from "../src/recipes/drawers-blair";
import { DEFAULT_SEAM_ALLOWANCE_MM } from "../src/norms";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(here, "../../../.temp/pattern");

const IN = 25.4;

const spec: DesignSpec = {
  garment: "drawers-child",
  silhouette: "straight",
  waistFinish: "none",
  dartPlacement: "none",
  sleeve: "none",
  collar: "none",
  closure: "none",
  lengthMm: 600,
  easeProfile: "classic",
  seamAllowanceMm: DEFAULT_SEAM_ALLOWANCE_MM,
};

const options = { modernEase: {}, seamAllowanceMm: DEFAULT_SEAM_ALLOWANCE_MM };

/** Точки контура детали в миллиметрах — по 60 точек на ребро. */
function outlinePoints(piece: {
  outline: { kind: string }[];
}): { name: string; points: [number, number][] }[] {
  const result: { name: string; points: [number, number][] }[] = [];
  for (const segment of piece.outline) {
    const s = segment as {
      kind: string;
      name?: string;
      a?: { x: number; y: number };
      b?: { x: number; y: number };
      c1?: { x: number; y: number };
      c2?: { x: number; y: number };
    };
    const points: [number, number][] = [];
    if (s.kind === "line" && s.a && s.b) {
      points.push([s.a.x, s.a.y], [s.b.x, s.b.y]);
    } else if (s.kind === "bezier" && s.a && s.b && s.c1 && s.c2) {
      for (let i = 0; i <= 60; i += 1) {
        const t = i / 60;
        const u = 1 - t;
        const x =
          u * u * u * s.a.x + 3 * u * u * t * s.c1.x + 3 * u * t * t * s.c2.x + t * t * t * s.b.x;
        const y =
          u * u * u * s.a.y + 3 * u * u * t * s.c1.y + 3 * u * t * t * s.c2.y + t * t * t * s.b.y;
        points.push([x, y]);
      }
    }
    result.push({ name: s.name ?? "", points });
  }
  return result;
}

async function main() {
  await mkdir(outDir, { recursive: true });

  // Мерки с рисунков книги: у ребёнка талия 20″ и длина 16″, у взрослых — 24″.
  const child = buildChildDrawers({ waist: 20 * IN, waistToKnee: 16 * IN }, spec, options);
  const adult = buildAdultDrawers({ waist: 24 * IN, waistToKnee: 24 * IN }, spec, options);

  const data = {
    child: child.map((piece) => ({
      id: piece.id,
      name: piece.name,
      outline: outlinePoints(piece),
    })),
    adult: adult.map((piece) => ({
      id: piece.id,
      name: piece.name,
      outline: outlinePoints(piece),
    })),
  };

  const file = resolve(outDir, "drawers.json");
  await writeFile(file, JSON.stringify(data, null, 2), "utf8");
  console.log(`JSON: ${file}`);
}

void main();
