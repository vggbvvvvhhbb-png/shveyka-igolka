/**
 * Сборка образца DXF-выкройки — для проверки выгрузки в производство.
 *
 * Скрипт кладёт файл рядом: две детали, линия шва, припуск, долевая и
 * подписи на своих слоях. По нему видно, что слои разведены, кривые
 * разбиты ломаной без зазоров, а файл открывается как обычный чертёж.
 *
 * Запуск:
 *
 * ```bash
 * pnpm --filter @shveyka/pattern exec tsx scripts/build-sample-dxf.ts [папка]
 * ```
 */

import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import { buildDxf, dxfBounds } from "../src/export/dxf";

/** Прямоугольная деталь: ровные рёбра, видно, что линия шва на месте. */
const FRONT: PatternPiece = {
  id: "front",
  name: "Перед",
  outline: [
    { kind: "line", a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, name: "hem" },
    { kind: "line", a: { x: 100, y: 0 }, b: { x: 100, y: 200 }, name: "side" },
    { kind: "line", a: { x: 100, y: 200 }, b: { x: 0, y: 200 }, name: "waist" },
    { kind: "line", a: { x: 0, y: 200 }, b: { x: 0, y: 0 }, name: "side" },
  ],
  seamAllowance: { mm: 10 },
  grain: { from: { x: 50, y: 20 }, to: { x: 50, y: 180 } },
  notches: [],
  darts: [],
  cutCount: 2,
  onFold: false,
  pieceNumber: 1,
  recipeRef: null,
};

/** Деталь с кривым талиевым ребром: проверяем разбиение Безье на ломаную. */
const BACK: PatternPiece = {
  id: "back",
  name: "Спинка",
  outline: [
    {
      kind: "bezier",
      a: { x: 300, y: 200 },
      c1: { x: 265, y: 212 },
      c2: { x: 195, y: 198 },
      b: { x: 150, y: 180 },
      name: "waist",
    },
    { kind: "line", a: { x: 150, y: 180 }, b: { x: 150, y: 0 }, name: "side" },
    { kind: "line", a: { x: 150, y: 0 }, b: { x: 300, y: 0 }, name: "hem" },
    { kind: "line", a: { x: 300, y: 0 }, b: { x: 300, y: 200 }, name: "side" },
  ],
  seamAllowance: { mm: 10 },
  grain: { from: { x: 225, y: 20 }, to: { x: 225, y: 190 } },
  notches: [],
  darts: [],
  cutCount: 1,
  onFold: true,
  pieceNumber: 2,
  recipeRef: null,
};

async function main(): Promise<void> {
  const folder = resolve(process.argv[2] ?? "../../../.temp/pattern");
  await mkdir(folder, { recursive: true });

  const pieces = [FRONT, BACK];
  const dxf = buildDxf(pieces, { title: "Проверка выгрузки в DXF" });
  const file = resolve(folder, "pattern-sample.dxf");
  await writeFile(file, dxf, "utf8");

  const bounds = dxfBounds(pieces);
  console.log(
    `DXF R12: ${dxf.length} байт, габариты ` +
      `${Math.round(bounds.maxX - bounds.minX)}×${Math.round(bounds.maxY - bounds.minY)} мм — ${file}`
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
