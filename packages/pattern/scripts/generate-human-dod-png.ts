#!/usr/bin/env node
/**
 * Правило 13 (AGENTS.md): Human-DoD ритуал.
 *
 * Собирает настоящую деталь (полочка жакета) 1:1, кладёт её рядом с эталоном
 * из книги Ирины и отдаёт один PNG для сравнения глазами за 10 секунд.
 *
 * Артефакты:
 *   packages/pattern/human-dod-piece.png        — деталь 1:1 (линейка по экрану)
 *   artifacts/human-dod/side-by-side.png         — деталь рядом с эталоном
 *
 * Эталон берётся из fixtures/visual-review/reference-positive: это фото экрана
 * с книгой, поэтому из него вырезается только чертёж, без интерфейса.
 */

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { buildPatternSet } from "../src/build";
import { piecesToSvg } from "../src/export/svg-document";
import { DEFAULT_SEAM_ALLOWANCE_MM } from "../src/norms";
import { repoRoot } from "@shveyka/core/registry/paths";

/**
 * Граница «бумаги»: пиксель темнее этого значения считается чернилами.
 *
 * Это порог разбора картинки, а не норма изделия: в реестре ему не место.
 */
// eslint-disable-next-line custom-norms/no-norm-literals -- пиксельный порог разбора картинки, не норма изделия
const INK_THRESHOLD = 235;
/** Область чертежа на эталонном фото (пиксели исходника 1280×720). */
const REFERENCE_CROP = { left: 300, top: 165, width: 370, height: 195 };

type Band = { left: number; top: number; width: number; height: number };

/**
 * Ищет прямоугольник с самым «густым» содержимым: сначала полосы строк с
 * чернилами, из них берётся самая высокая (это сама деталь, а не подпись под
 * ней), внутри неё — крайние пиксели с чернилами.
 */
async function inkBand(buffer: Buffer): Promise<Band> {
  const { data, info } = await sharp(buffer)
    .flatten({ background: "#ffffff" })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const rowHasInk: boolean[] = new Array(height).fill(false);
  for (let y = 0; y < height; y++) {
    const row = y * width * channels;
    for (let x = 0; x < width; x++) {
      if (data[row + x * channels] < INK_THRESHOLD) {
        rowHasInk[y] = true;
        break;
      }
    }
  }
  let best = { top: 0, height: 0, start: 0 };
  let start = -1;
  for (let y = 0; y <= height; y++) {
    const ink = y < height && rowHasInk[y];
    if (ink && start < 0) start = y;
    if (!ink && start >= 0) {
      const bandHeight = y - start;
      if (bandHeight > best.height) best = { top: start, height: bandHeight, start };
      start = -1;
    }
  }
  let left = width;
  let right = -1;
  for (let y = best.top; y < best.top + best.height; y++) {
    const row = y * width * channels;
    for (let x = 0; x < width; x++) {
      if (data[row + x * channels] < INK_THRESHOLD) {
        if (x < left) left = x;
        if (x > right) right = x;
        break;
      }
    }
    for (let x = width - 1; x >= 0; x--) {
      if (data[row + x * channels] < INK_THRESHOLD) {
        if (x > right) right = x;
        break;
      }
    }
  }
  if (right < 0) throw new Error("На изображении нет чернил");
  // Отступ вокруг найденных чернил, в пикселях: технический, не норма изделия.
  // eslint-disable-next-line custom-norms/no-norm-literals -- пиксельный отступ, не норма изделия
  const margin = 8;
  const left0 = Math.max(0, left - margin);
  const top0 = Math.max(0, best.top - margin);
  const width0 = Math.min(width, right + margin) - left0;
  const height0 = Math.min(height, best.top + best.height + margin) - top0;
  return { left: left0, top: top0, width: width0, height: height0 };
}

/** Подпись под панелью: та же строка, что в отчёте сессии. */
function caption(text: string, width: number): Buffer {
  const w = Math.max(width, 1200);
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="70">
       <text x="0" y="46" font-family="sans-serif" font-size="34" fill="#111827">${text}</text>
     </svg>`
  );
}

async function main() {
  const root = repoRoot();

  // 1. Собираем настоящий жакет (стандартные мерки) и берём полочку.
  const patternSet = buildPatternSet({
    spec: {
      garment: "jacket",
      silhouette: "straight",
      waistFinish: "band",
      dartPlacement: "waist",
      sleeve: "set-in-1",
      collar: "shirt",
      closure: "buttons",
      lengthMm: 700,
      easeProfile: "classic",
      seamAllowanceMm: DEFAULT_SEAM_ALLOWANCE_MM,
    },
    measurements: {
      neckGirth: 380,
      bust: 960,
      waist: 800,
      backLength: 420,
      backWidth: 360,
      shoulderLength: 140,
      armholeDepth: 210,
      hip: 1000,
    },
  });
  const frontPiece =
    patternSet.pieces.find((p) => p.id === "bodice-front") ??
    patternSet.pieces.find((p) => p.name.includes("Полочка") || p.name.includes("перед"));
  if (!frontPiece) throw new Error("Полочка жакета не найдена");

  console.log(`=== Human-DoD: ${frontPiece.name} (id=${frontPiece.id}) ===`);
  console.log(`Рёбер: ${frontPiece.outline.length}`);
  console.log(`Надсечек: ${frontPiece.notches.length}`);
  console.log(`Вытачек: ${frontPiece.darts.length}`);
  console.log(`Припуск: ${frontPiece.seamAllowance?.mm ?? 0} мм`);

  // 2. SVG детали: сетка не рисуется — для сравнения нужен сам чертёж.
  const svg = piecesToSvg([frontPiece], {
    title: `Human-DoD: ${frontPiece.name} 1:1`,
    showAllowance: true,
    gapMm: 20,
  });
  const svgPath = join(root, "packages", "pattern", "human-dod-piece.svg");
  writeFileSync(svgPath, svg);

  // 3. PNG 1:1 (150 DPI — чтобы не упереться в лимит Sharp 32767 px).
  const piecePng = await sharp(Buffer.from(svg), { density: 150, limitInputPixels: false })
    .png()
    .toBuffer();
  const piecePath = join(root, "packages", "pattern", "human-dod-piece.png");
  writeFileSync(piecePath, piecePng);
  console.log(`Деталь 1:1: ${piecePath}`);

  // 4. Эталон: вырезаем чертёж из фото экрана. Фотографии книги лежат вне
  // git (как и в .gitignore), поэтому здесь — понятное объяснение, а не ENOENT.
  const referencePath = join(
    root,
    "fixtures",
    "visual-review",
    "reference-positive",
    "photo_13_2026-11-28_03-29-14.png"
  );
  if (!existsSync(referencePath)) {
    throw new Error(
      `Эталон для сравнения не найден: ${referencePath}\n` +
        `Положите туда фотографию экрана с книгой (в бэкапе на D:\\Shveyka-backup она есть) ` +
        `и запустите скрипт снова.`
    );
  }
  const referenceCrop = await sharp(referencePath).extract(REFERENCE_CROP).png().toBuffer();

  // 5. Слева — деталь 1:1 без уменьшения (по экрану можно прикладывать
  // линейку), справа — чертёж из книги Ирины, увеличенный втрое.
  const oursBand = await inkBand(piecePng);
  const theirsBand = await inkBand(referenceCrop);
  console.log(`Наша деталь: ${oursBand.width}×${oursBand.height} px (1:1)`);
  console.log(`Эталон: ${theirsBand.width}×${theirsBand.height} px`);

  const left = await sharp(piecePng).extract(oursBand).png().toBuffer();
  const right = await sharp(referenceCrop)
    .extract(theirsBand)
    .resize({ width: (theirsBand.width ?? 1) * 3, kernel: "lanczos3" })
    .flatten({ background: "#ffffff" })
    .png()
    .toBuffer();

  const leftMeta = await sharp(left).metadata();
  const rightMeta = await sharp(right).metadata();
  const gap = 40;
  const captionHeight = 110;
  const width = (leftMeta.width ?? 0) + (rightMeta.width ?? 0) + gap * 3;
  const height = (leftMeta.height ?? 0) + captionHeight;

  const composed = await sharp({
    create: { width, height, channels: 3, background: "#ffffff" },
  })
    .composite([
      { input: left, left: gap, top: 0 },
      { input: right, left: (leftMeta.width ?? 0) + gap * 2, top: 0 },
      {
        input: await caption(`наша деталь 1:1 (${frontPiece.name})`, leftMeta.width ?? 0),
        left: gap,
        top: (leftMeta.height ?? 0) + 20,
      },
      {
        input: await caption("эталон Ирины: блоки bodice из книги", rightMeta.width ?? 0),
        left: (leftMeta.width ?? 0) + gap * 2,
        top: (rightMeta.height ?? 0) + 20,
      },
    ])
    .png()
    .toBuffer();

  const outDir = join(root, "artifacts", "human-dod");
  mkdirSync(outDir, { recursive: true });
  const outPath = join(outDir, "side-by-side.png");
  writeFileSync(outPath, composed);
  console.log(`Сравнение: ${outPath}`);
  console.log(`Размер сравнения: ${width}×${height}`);
  console.log("");
  console.log("=== ГОТОВО К СРАВНЕНИЮ С ЭТАЛОМ ИРИНЫ ===");
  console.log("Проверяемые нормы за 10 секунд:");
  console.log("  1. Насечки — отдельные отрезки (нет треугольника через деталь)");
  console.log("  2. Подпись вне контура, materialLabel не наезжает на соседей");
  console.log("  3. Припуск пунктиром снаружи, без самопересечений");
  console.log("  4. Долевая, вытачки, стрелка — читаемы");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
