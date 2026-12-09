/**
 * Пакетный рендер: сколько изделий проходит через наш канвас и наш PDF.
 *
 * Это машинный DoD итерации 2 (конституция V5.1, §16.3): «≥20 изделий
 * рендерятся в нашем канвасе и печатаются нашим PDF; у каждого provenance и
 * статус; CT-1…CT-12 зелёные; matrix измерена».
 *
 * Скрипт отвечает на вопрос, который нельзя ответить чтением кода: проходит
 * ли изделие весь путь — построение → наш канвас → наш PDF — и что при этом
 * видно в отчёте контролёра. Поэтому он измеряет, а не проверяет: результат
 * записывается в реестр, а режим `--check` пересобирает и сравнивает с
 * записанным. Расхождение — красный CI, и это видно по цифрам.
 *
 * Важная честность: изделие, у которого контролёр нашёл ошибку, считается
 * **невыгружаемым**. Оно может отрисоваться и напечататься, но человек не
 * сможет его скачать — гейты стоят на границе выгрузки. Поэтому в отчёте
 * две цифры: сколько изделий отрисовано и напечатано, и сколько из них
 * человек может забрать.
 *
 * Запуск:
 *   pnpm --filter @shveyka/pattern exec tsx scripts/batch-render.ts
 *   pnpm --filter @shveyka/pattern exec tsx scripts/batch-render.ts --check
 */

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { DesignSpec, PatternPiece, QcReport } from "@shveyka/core/pattern/contracts";
import type { Provenance } from "@shveyka/core/pattern/provenance";
import { repoRoot } from "@shveyka/core/registry/registry";
import { buildPatternSet } from "../src/build";
import { DEFAULT_SEAM_ALLOWANCE_MM } from "../src/norms";
import { buildPatternPdf } from "../src/export/pdf";
import { pieceSvgPaths } from "../src/export/svg";
import { RECIPES } from "../src/recipes";
import { buildSupplierPattern } from "../src/supplier/build";
import { freesewingMeasurementForms } from "../src/supplier/form";
import { REFERENCE_BODY } from "../src/supplier/fixtures/reference-body";
import { withProvenanceGate } from "../src/qc/provenance";

/** Сколько изделей должно проходить DoD. */
const DOD_MIN_ITEMS = 20;

const REGISTRY_PATH = join(repoRoot(), "registry", "render-batch.json");

/**
 * Мерки нашей базы: опорное тело.
 *
 * Те же значения, что в студии по умолчанию: изделие должно собираться на
 * обычной фигуре, а не на подобранной под рецепт.
 */
const BASE_MEASUREMENTS: Record<string, number> = {
  height: 1700,
  bust: 900,
  waist: 700,
  hip: 980,
  backLength: 420,
  backWidth: 380,
  shoulderLength: 130,
  armholeDepth: 210,
  neckGirth: 360,
  armGirth: 320,
  underarmLength: 200,
  underarmToDart: 400,
  waistToKnee: 480,
  waistToFloor: 1050,
  trouserFrontLength: 1020,
  trouserKneeLength: 620,
  trouserBottomWidth: 380,
  trouserCrotchDepth: 280,
  // Мерки основы лифа по Pivnick — в дюймах, как в книге, переведены в мм.
  pivnickFullWidth: 23 * 25.4,
  pivnickAboveBustWidth: 22.5 * 25.4,
  pivnickBustPointsDistance: 9 * 25.4,
  pivnickBustDepth: 12 * 25.4,
  pivnickFullLength: 19.25 * 25.4,
  pivnickCenterLength: 16.25 * 25.4,
  pivnickAcrossChest: 15 * 25.4,
  pivnickShoulderSlope: 19.5 * 25.4,
  pivnickShouldersWidth: 16 * 25.4,
  pivnickShoulderWidth: 5.5 * 25.4,
  pivnickFullSideLength: 18.5 * 25.4,
  pivnickCenterSideLength: 8.5 * 25.4,
  pivnickWaistFlat: 18.5 * 25.4,
  pivnickFullWidthBack: 20.75 * 25.4,
  pivnickAcrossBack: 16 * 25.4,
  pivnickFullLengthBack: 18.75 * 25.4,
  pivnickCenterLengthBack: 17.25 * 25.4,
  pivnickShoulderSlopeBack: 18.75 * 25.4,
  pivnickShouldersWidthBack: 16.5 * 25.4,
  pivnickShoulderWidthBack: 5.5 * 25.4,
};

/** Спецификация по изделию: то, что студия собирает по умолчанию. */
function specFor(garment: string): DesignSpec {
  const base: DesignSpec = {
    garment: garment as DesignSpec["garment"],
    silhouette: "straight",
    waistFinish: "none",
    dartPlacement: "none",
    sleeve: "none",
    collar: "none",
    closure: "none",
    lengthMm: 700,
    easeProfile: "classic",
    seamAllowanceMm: DEFAULT_SEAM_ALLOWANCE_MM,
  };
  switch (garment) {
    case "circle-skirt":
    case "half-circle-skirt":
    case "quarter-circle-skirt":
      return { ...base, garment: garment as DesignSpec["garment"], silhouette: "circle" };
    case "gored-skirt":
      return { ...base, garment: "gored-skirt", silhouette: "aline" };
    case "trousers":
    case "trousers-pivnick":
      return {
        ...base,
        garment: garment as DesignSpec["garment"],
        waistFinish: "band",
        lengthMm: 1020,
      };
    case "drawers-child":
    case "drawers-adult":
      return { ...base, garment: garment as DesignSpec["garment"], lengthMm: 400 };
    case "nightgown":
    case "nightgown-blair":
      return {
        ...base,
        garment: garment as DesignSpec["garment"],
        silhouette: "aline",
        lengthMm: 1250,
      };
    default:
      return base;
  }
}

/** Что записывается об одном изделии. */
type BatchRecord = {
  /** Идентификатор изделия. */
  id: string;
  /** Название для человека. */
  label: string;
  /** Откуда форма: «own-base» или «freesewing». */
  source: string;
  /** Сколько деталей в комплекте. */
  pieces: number;
  /** Сколько контуров отрисовано в нашем канвасе. */
  canvasPaths: number;
  /** Сколько страниц в нашем PDF. */
  pdfPages: number;
  /** Размер нашего PDF, байты. */
  pdfBytes: number;
  /** Строка происхождения (бейдж). */
  attribution: string;
  /** Коды ошибок контролёра. */
  qcErrors: string[];
  /** Коды предупреждений контролёра. */
  qcWarnings: string[];
  /** Может ли человек забрать файл. */
  downloadable: boolean;
  /** Если нет — почему. */
  blockedBy?: string;
};

/** Одно изделие к проверке. */
type BatchItem = {
  id: string;
  label: string;
  source: string;
  build: () => Promise<{
    pieces: PatternPiece[];
    qc: QcReport;
    provenance?: Provenance;
  }>;
};

/** Собирает список изделий: наша база и формы поставщика. */
function items(): BatchItem[] {
  const list: BatchItem[] = [];

  for (const [garment, recipe] of Object.entries(RECIPES)) {
    list.push({
      id: `own:${garment}`,
      label: `Наша база: ${recipe.id}`,
      source: "own-base",
      build: async () => {
        const built = buildPatternSet({ spec: specFor(garment), measurements: BASE_MEASUREMENTS });
        return { pieces: built.pieces, qc: built.qc, provenance: built.provenance };
      },
    });
  }

  for (const form of freesewingMeasurementForms()) {
    list.push({
      id: `freesewing:${form.template.id}`,
      label: `FreeSewing: ${form.template.label}`,
      source: "freesewing",
      build: async () => {
        const built = await buildSupplierPattern({
          spec: {
            garment: "custom",
            customLabel: form.template.label,
            silhouette: "straight",
            waistFinish: "none",
            dartPlacement: "none",
            sleeve: "set-in-1",
            collar: "none",
            closure: "none",
            lengthMm: 600,
            easeProfile: "classic",
            seamAllowanceMm: DEFAULT_SEAM_ALLOWANCE_MM,
            supplier: { supplierId: "freesewing", templateId: form.template.id },
          },
          measurements: REFERENCE_BODY,
        });
        return { pieces: built.pieces, qc: built.qc, provenance: built.provenance };
      },
    });
  }

  return list;
}

/** Прогон: строим, рисуем в канвасе, печатаем в PDF. */
async function measure(): Promise<BatchRecord[]> {
  const records: BatchRecord[] = [];

  for (const item of items()) {
    try {
      const built = await item.build();
      const qc = withProvenanceGate(built.qc, built.provenance);

      // Наш канвас: те же контуры, что рисует студия.
      let canvasPaths = 0;
      for (const piece of built.pieces) {
        const paths = pieceSvgPaths(piece);
        canvasPaths += Object.values(paths).filter(
          (value) => value !== null && value.length > 0
        ).length;
      }

      // Наш PDF: то же, что уходит человеку.
      const pdf = await buildPatternPdf({
        pieces: built.pieces,
        fabricWidthMm: 1400,
        format: "a4-butt",
        title: item.label,
        attribution: built.provenance?.attribution,
      });

      const errors = qc.issues.filter((issue) => issue.level === "error");
      records.push({
        id: item.id,
        label: item.label,
        source: item.source,
        pieces: built.pieces.length,
        canvasPaths,
        pdfPages: pdf.pages,
        pdfBytes: pdf.bytes.length,
        attribution: built.provenance?.attribution ?? "происхождение не объявлено",
        qcErrors: errors.map((issue) => issue.code),
        qcWarnings: qc.issues
          .filter((issue) => issue.level === "warn")
          .map((issue) => issue.code)
          .filter((code, index, list) => list.indexOf(code) === index),
        downloadable: errors.length === 0,
        ...(errors.length > 0 ? { blockedBy: errors.map((issue) => issue.code).join(", ") } : {}),
      });
    } catch (cause) {
      records.push({
        id: item.id,
        label: item.label,
        source: item.source,
        pieces: 0,
        canvasPaths: 0,
        pdfPages: 0,
        pdfBytes: 0,
        attribution: "происхождение не объявлено",
        qcErrors: ["BUILD_FAILED"],
        qcWarnings: [],
        downloadable: false,
        blockedBy: cause instanceof Error ? cause.message : "сборка не удалась",
      });
    }
  }

  return records;
}

/** Печать отчёта. */
function report(records: BatchRecord[]): void {
  const printable = records.filter((record) => record.downloadable);
  console.log(`изделий в прогоне: ${records.length}`);
  console.log(`отрисовано и напечатано, человек может забрать: ${printable.length}`);
  console.log(`заблокировано контролёром: ${records.length - printable.length}`);
  for (const record of records) {
    const mark = record.downloadable ? "✓" : "×";
    console.log(
      `  ${mark} ${record.id}: деталей ${record.pieces}, страниц ${record.pdfPages}, ` +
        `контуров в канвасе ${record.canvasPaths}` +
        (record.downloadable ? "" : ` — ${record.blockedBy}`)
    );
  }
}

/**
 * Существо записи для сверки: всё, кроме размера PDF в байтах.
 *
 * Размер в байтах не сверяется: в PDF входит дата создания, и от прогона к
 * прогону она меняет длину на байт-два. Геометрия и статус от даты не
 * зависят — значит, сверять их можно, а байты нельзя: сверка падала бы
 * сама по себе, без всякой правки кода.
 */
function comparableItems(items: unknown): unknown {
  if (!items || typeof items !== "object") return items;
  const out: Record<string, unknown> = {};
  for (const [id, record] of Object.entries(items as Record<string, BatchRecord>)) {
    out[id] = {
      id: record.id,
      label: record.label,
      source: record.source,
      pieces: record.pieces,
      canvasPaths: record.canvasPaths,
      pdfPages: record.pdfPages,
      attribution: record.attribution,
      qcErrors: record.qcErrors,
      qcWarnings: record.qcWarnings,
      downloadable: record.downloadable,
      blockedBy: record.blockedBy ?? null,
    };
  }
  return out;
}

async function main(): Promise<void> {
  const check = process.argv.includes("--check");
  const records = await measure();
  report(records);

  const printable = records.filter((record) => record.downloadable).length;
  const payload = {
    version: "1.0.0",
    generator: "packages/pattern/scripts/batch-render.ts",
    generatorStatus: "measured",
    note:
      "Результат пакетного рендера: по каждому изделию — сколько деталей, сколько контуров в нашем канвасе, " +
      "сколько страниц в нашем PDF, строка происхождения, коды контролёра и выгружаемость. " +
      "Изделие с ошибкой контролёра выгружаемым не считается: гейты стоят на границе выгрузки.",
    dod: {
      /** Сколько изделий должно проходить DoD итерации 2. */
      itemsRequired: DOD_MIN_ITEMS,
      /** Сколько прошло на этом прогоне. */
      itemsPrintable: printable,
      /** Всего изделий в прогоне. */
      itemsTotal: records.length,
    },
    items: Object.fromEntries(records.map((record) => [record.id, record])),
  };

  const serialized = `${JSON.stringify(payload, null, 2)}\n`;

  if (check) {
    const current = JSON.parse(readFileSync(REGISTRY_PATH, "utf8")) as {
      dod?: unknown;
      items?: unknown;
    };
    // Сверяются измеренные данные, а не весь файл: служебные поля реестра
    // (версия, пояснение) меняются без изменения измерения.
    const same =
      JSON.stringify(current.dod) === JSON.stringify(payload.dod) &&
      JSON.stringify(comparableItems(current.items)) ===
        JSON.stringify(comparableItems(payload.items));
    if (!same) {
      console.error("[batch-render] реестр разошёлся с кодом: пересоберите прогон");
      process.exitCode = 1;
      return;
    }
    console.log("[batch-render] реестр совпал: прогон воспроизводится");
    return;
  }

  writeFileSync(REGISTRY_PATH, serialized);
  console.log(`[batch-render] записано: ${REGISTRY_PATH}`);

  if (printable < DOD_MIN_ITEMS) {
    console.error(
      `[batch-render] DoD итерации 2 не закрыт: нужно ${DOD_MIN_ITEMS} изделий, ` +
        `выгружаемых — ${printable}`
    );
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
