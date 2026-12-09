/**
 * Предпросмотр изделия: сборка → чертёж → PNG.
 *
 * Зачем: выкройку надо видеть глазами. Числа в отчёте контролёра показывают
 * «сходится ли», а глаз показывает «похоже ли на настоящую выкройку» — это
 * разные вопросы, и второй до сих пор проверялся только вручную.
 *
 * Запуск (из packages/pattern):
 *   pnpm exec tsx scripts/preview.ts jacket
 *   pnpm exec tsx scripts/preview.ts trousers --out ../../tmp-preview
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import type { DesignSpec, PatternPiece, Segment } from "@shveyka/core/pattern/contracts";
import { buildPatternSet } from "../src/build";
import { bezierPoints, type P } from "../src/base/curves";
import { PAGE_MARGIN_MM } from "../src/export/pdf";
import { DEFAULT_SEAM_ALLOWANCE_MM } from "../src/norms";

/** Типовой набор мерок студии: женская фигура 90/70/98. */
const TORSO_MEASUREMENTS: Record<string, number> = {
  neckGirth: 360,
  bust: 900,
  waist: 700,
  hip: 980,
  backLength: 420,
  backWidth: 380,
  shoulderLength: 130,
  armholeDepth: 210,
  waistToKnee: 480,
};

const TROUSERS_MEASUREMENTS: Record<string, number> = {
  waist: 700,
  hip: 980,
  waistToKnee: 480,
  trouserFrontLength: 1020,
  trouserKneeLength: 620,
  trouserBottomWidth: 380,
  trouserCrotchDepth: 280,
};

/** Спецификации изделий — те же, что собирает студия. */
const SPECS: Record<string, { spec: DesignSpec; measurements: Record<string, number> }> = {
  jacket: {
    spec: {
      garment: "jacket",
      silhouette: "straight",
      waistFinish: "band",
      dartPlacement: "none",
      sleeve: "none",
      collar: "none",
      closure: "none",
      lengthMm: 700,
      easeProfile: "classic",
      seamAllowanceMm: DEFAULT_SEAM_ALLOWANCE_MM,
    },
    measurements: TORSO_MEASUREMENTS,
  },
  nightgown: {
    spec: {
      garment: "nightgown",
      silhouette: "aline",
      waistFinish: "band",
      dartPlacement: "none",
      sleeve: "none",
      collar: "none",
      closure: "none",
      lengthMm: 1250,
      easeProfile: "classic",
      seamAllowanceMm: DEFAULT_SEAM_ALLOWANCE_MM,
    },
    measurements: TORSO_MEASUREMENTS,
  },
  trousers: {
    spec: {
      garment: "trousers",
      silhouette: "straight",
      waistFinish: "band",
      dartPlacement: "none",
      sleeve: "none",
      collar: "none",
      closure: "none",
      lengthMm: 1020,
      easeProfile: "classic",
      seamAllowanceMm: DEFAULT_SEAM_ALLOWANCE_MM,
    },
    measurements: TROUSERS_MEASUREMENTS,
  },
};

/** Габариты детали по контуру. */
function bounds(piece: PatternPiece) {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const segment of piece.outline) {
    for (const point of segmentPoints(segment)) {
      xs.push(point.x);
      ys.push(point.y);
    }
  }
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}

/** Точки сегмента. */
function segmentPoints(segment: Segment): P[] {
  if (segment.kind === "line") return [segment.a, segment.b];
  if (segment.kind === "bezier") return bezierPoints(segment, 16);
  const start = {
    x: segment.center.x + segment.r * Math.cos(segment.from),
    y: segment.center.y + segment.r * Math.sin(segment.from),
  };
  const end = {
    x: segment.center.x + segment.r * Math.cos(segment.to),
    y: segment.center.y + segment.r * Math.sin(segment.to),
  };
  const steps = 24;
  const points: P[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const angle = segment.from + ((segment.to - segment.from) * i) / steps;
    points.push({
      x: segment.center.x + segment.r * Math.cos(angle),
      y: segment.center.y + segment.r * Math.sin(angle),
    });
  }
  return points.length ? points : [start, end];
}

/**
 * Контур детали в строку пути.
 *
 * Кривые выводятся именно кривыми: если вести их отрезками, чертёж
 * превращается в многоугольник и оценивать форму детали невозможно.
 */
function pathOf(segments: Segment[], offset: P, flipY: boolean): string {
  const map = (point: P): P => ({
    x: point.x + offset.x,
    y: flipY ? -point.y + offset.y : point.y + offset.y,
  });
  const parts: string[] = [];
  for (const segment of segments) {
    if (segment.kind === "line") {
      const a = map(segment.a);
      const b = map(segment.b);
      parts.push(`M ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${b.x.toFixed(1)} ${b.y.toFixed(1)}`);
      continue;
    }
    if (segment.kind === "bezier") {
      const a = map(segment.a);
      const c1 = map(segment.c1);
      const c2 = map(segment.c2);
      const b = map(segment.b);
      parts.push(
        `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} ` +
          `C ${c1.x.toFixed(1)} ${c1.y.toFixed(1)} ` +
          `${c2.x.toFixed(1)} ${c2.y.toFixed(1)} ` +
          `${b.x.toFixed(1)} ${b.y.toFixed(1)}`
      );
      continue;
    }
    // Дуга: аппроксимируем хордами.
    const points = segmentPoints(segment).map(map);
    parts.push(`M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`);
    for (const point of points.slice(1)) {
      parts.push(`L ${point.x.toFixed(1)} ${point.y.toFixed(1)}`);
    }
  }
  return parts.join(" ");
}

/**
 * Раскладка деталей по листу: в ряд, с переносом на новую строку.
 *
 * Возвращает положение каждой детали и размеры листа.
 */
function layout(pieces: PatternPiece[], sheetWidth: number, gap: number, margin: number) {
  const items: { piece: PatternPiece; x: number; y: number; width: number; height: number }[] = [];
  let cursorX = margin;
  let rowTop = margin;
  let rowHeight = 0;
  for (const piece of pieces) {
    const box = bounds(piece);
    const width = box.maxX - box.minX;
    const height = box.maxY - box.minY;
    if (cursorX > margin && cursorX + width > sheetWidth - margin) {
      cursorX = margin;
      rowTop += rowHeight + margin;
      rowHeight = 0;
    }
    items.push({ piece, x: cursorX - box.minX, y: rowTop + box.maxY, width, height });
    cursorX += width + gap;
    rowHeight = Math.max(rowHeight, height);
  }
  return {
    items,
    width: sheetWidth + margin * 2,
    height: rowTop + rowHeight + margin * 2,
  };
}

/** Рисует деталь в SVG. */
function pieceSvg(piece: PatternPiece, offset: P, flipY: boolean): string {
  const outline = pathOf(piece.outline, offset, flipY);
  const darts = piece.darts
    .map((dart) => {
      const legs = dart.legs
        .map(
          (leg) =>
            `${(leg.x + offset.x).toFixed(1)} ${(flipY ? -leg.y + offset.y : leg.y + offset.y).toFixed(1)}`
        )
        .join(" ");
      const apex = `${(dart.apex.x + offset.x).toFixed(1)} ${(flipY ? -dart.apex.y + offset.y : dart.apex.y + offset.y).toFixed(1)}`;
      return `<path d="M ${legs} Z" fill="none" stroke="#0f766e" stroke-width="2"/><circle cx="${apex.split(" ")[0]}" cy="${apex.split(" ")[1]}" r="3" fill="#0f766e"/>`;
    })
    .join("");
  const internal = (piece.internalLines ?? [])
    .map((item) => {
      const from = `${(item.from.x + offset.x).toFixed(1)} ${(flipY ? -item.from.y + offset.y : item.from.y + offset.y).toFixed(1)}`;
      const to = `${(item.to.x + offset.x).toFixed(1)} ${(flipY ? -item.to.y + offset.y : item.to.y + offset.y).toFixed(1)}`;
      return `<line x1="${from.split(" ")[0]}" y1="${from.split(" ")[1]}" x2="${to.split(" ")[0]}" y2="${to.split(" ")[1]}" stroke="#b45309" stroke-width="1.5" stroke-dasharray="10 6"/>`;
    })
    .join("");
  const grain = `<line x1="${(piece.grain.from.x + offset.x).toFixed(1)}" y1="${(flipY ? -piece.grain.from.y + offset.y : piece.grain.from.y + offset.y).toFixed(1)}" x2="${(piece.grain.to.x + offset.x).toFixed(1)}" y2="${(flipY ? -piece.grain.to.y + offset.y : piece.grain.to.y + offset.y).toFixed(1)}" stroke="#1d4ed8" stroke-width="2"/>`;
  const box = bounds(piece);
  const label = `Деталь ${piece.pieceNumber} — ${piece.name} (резать ${piece.cutCount})`;
  const labelPos = `${(box.minX + offset.x).toFixed(1)} ${(flipY ? -box.maxY + offset.y - 12 : box.maxY + offset.y + 22).toFixed(1)}`;
  return `<g>
    <path d="${outline}" fill="none" stroke="#111827" stroke-width="2.4" stroke-linejoin="round"/>
    ${darts}${internal}${grain}
    <text x="${labelPos.split(" ")[0]}" y="${labelPos.split(" ")[1]}" font-family="sans-serif" font-size="22" fill="#111827">${label}</text>
  </g>`;
}

async function main(): Promise<void> {
  const key = process.argv[2] ?? "jacket";
  const outIndex = process.argv.indexOf("--out");
  const outDir = resolve(outIndex > 0 ? process.argv[outIndex + 1] : "../../tmp-preview");
  const entry = SPECS[key];
  if (!entry) {
    console.error(`Неизвестное изделие «${key}». Доступны: ${Object.keys(SPECS).join(", ")}.`);
    process.exit(1);
  }

  const pattern = buildPatternSet({ spec: entry.spec, measurements: entry.measurements });

  console.log(`\n=== ${key}: деталей ${pattern.pieces.length} ===`);
  for (const piece of pattern.pieces) {
    const box = bounds(piece);
    console.log(
      `  ${String(piece.pieceNumber).padStart(2)} ${piece.name.padEnd(34)} ` +
        `${Math.round(box.maxX - box.minX)}×${Math.round(box.maxY - box.minY)} мм  ` +
        `рёбер: ${piece.outline.length}  вытачек: ${piece.darts.length}`
    );
  }

  console.log(`\n--- Контроль (passed=${pattern.qc.passed}) ---`);
  if (pattern.qc.issues.length === 0) {
    console.log("  замечаний нет");
  }
  for (const issue of pattern.qc.issues) {
    console.log(`  [${issue.level}] ${issue.code}: ${issue.human}`);
  }

  mkdirSync(outDir, { recursive: true });

  // Раскладка: детали в ряд, каждая на своей «подложке», чтобы читалась
  // форма, а не каша линий.
  const gap = 80;
  const margin = PAGE_MARGIN_MM;
  const sheetWidth = 2400;
  const laid = layout(pattern.pieces, sheetWidth, gap, margin);

  const body = laid.items
    .map((item) => pieceSvg(item.piece, { x: item.x, y: item.y }, true))
    .join("\n");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${laid.width}" height="${laid.height}" viewBox="0 0 ${laid.width} ${laid.height}">
<rect width="100%" height="100%" fill="#ffffff"/>
${body}
</svg>`;

  const svgPath = resolve(outDir, `${key}.svg`);
  writeFileSync(svgPath, svg, "utf8");
  console.log(`\nSVG: ${svgPath}`);

  try {
    // sharp лежит в корне монорепозитория: pnpm не поднимает его в пакет.
    const rootRequire = createRequire(resolve("../../package.json"));
    const sharp = rootRequire("sharp");
    const png = await sharp(Buffer.from(svg)).png().toBuffer();
    const pngPath = resolve(outDir, `${key}.png`);
    writeFileSync(pngPath, png);
    console.log(`PNG: ${pngPath}`);

    // Каждая деталь — отдельным файлом: на общем листе мелкие детали
    // (воротник, рукав) не разглядеть.
    for (const piece of pattern.pieces) {
      await writePiecePng(sharp, piece, outDir, key);
    }
  } catch (cause) {
    console.log(`PNG не построен: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
}

/** Пишет деталь отдельным PNG: так форму видно крупно. */
async function writePiecePng(
  sharp: (input: Buffer) => { png: () => { toBuffer: () => Promise<Buffer> } },
  piece: PatternPiece,
  outDir: string,
  key: string
): Promise<void> {
  const box = bounds(piece);
  const pad = 40;
  const offset: P = { x: -box.minX + pad, y: box.maxY + pad };
  const width = box.maxX - box.minX + pad * 2;
  const height = box.maxY - box.minY + pad * 2 + 30;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<rect width="100%" height="100%" fill="#ffffff"/>
${pieceSvg(piece, offset, true)}
</svg>`;
  const file = `${key}-${String(piece.pieceNumber).padStart(2, "0")}.png`;
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  writeFileSync(resolve(outDir, file), png);
}

void main();
