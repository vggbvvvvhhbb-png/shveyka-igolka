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

import type { PatternPiece, QcReport } from "@shveyka/core/pattern/contracts";
import type { Provenance } from "@shveyka/core/pattern/provenance";
import { repoRoot } from "@shveyka/core/registry/registry";
import { buildPatternSet } from "../src/build";
import { allDesigns } from "../src/designs/catalogue";
import { buildPatternPdf } from "../src/export/pdf";
import { pieceSvgPaths } from "../src/export/svg";
import { buildSupplierPattern } from "../src/supplier/build";
import { withProvenanceGate } from "../src/qc/provenance";

/** Сколько изделей должно проходить DoD. */
const DOD_MIN_ITEMS = 20;

const REGISTRY_PATH = join(repoRoot(), "registry", "render-batch.json");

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
  return allDesigns().map((design) => ({
    id: design.id,
    label: design.label,
    source: design.source,
    build: async () => {
      const built =
        design.source === "freesewing"
          ? await buildSupplierPattern({
              spec: design.spec,
              measurements: design.measurements,
            })
          : buildPatternSet({ spec: design.spec, measurements: design.measurements });
      return { pieces: built.pieces, qc: built.qc, provenance: built.provenance };
    },
  }));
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
