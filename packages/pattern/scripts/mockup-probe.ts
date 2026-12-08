/**
 * Комплект макета: измерение по выбранным дизайнам.
 *
 * Это машинная часть human-DoD итерации 2 (§16.3 конституции V5.1): владелец
 * выбрал дизайны под макет (решение лежит в `registry/mockup-selection.json` и
 * принадлежит ему), а пробник измеряет, что каждый из них действительно
 * собирается в комплект: детали, раскрой, порядок сборки, протокол и файл.
 *
 * Честность здесь та же, что в пакетном рендере: изделие, у которого контролёр
 * нашёл ошибку, комплектом макета не считается. Молча отдать такой комплект —
 * значит отдать человеку работу, которая заведомо не сошьётся.
 *
 * Запуск:
 *   pnpm --filter @shveyka/pattern exec tsx scripts/mockup-probe.ts
 *   pnpm --filter @shveyka/pattern exec tsx scripts/mockup-probe.ts --check
 */

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { repoRoot } from "@shveyka/core/registry/registry";
import { buildSupplierPattern } from "../src/supplier/build";
import { freesewingMeasurementForms } from "../src/supplier/form";
import { REFERENCE_BODY } from "../src/supplier/fixtures/reference-body";
import { buildMockupKit } from "../src/mockup/kit";
import { readRegistry } from "@shveyka/core/registry/registry";

/** Решение владельца о дизайнах под макет. */
type Selection = {
  version: string;
  updatedAt: string;
  decidedBy: string;
  note: string;
  requirements: { designsMin: number; designsMax: number };
  designs: string[];
};

const SELECTION_PATH = join(repoRoot(), "registry", "mockup-selection.json");
const REGISTRY_PATH = join(repoRoot(), "registry", "mockup-plan.json");

/** Ширина ткани для раскроя, миллиметры. */
const FABRIC_WIDTH_MM = 1400;

/** Стандартный припуск на швы из реестра нормативов. */
const SEAM_ALLOWANCE_MM = readRegistry<{ value: number }>("budgets.json").norms.defaultSeamAllowance
  .value;

/** Что записывается по одному дизайну. */
type DesignRecord = {
  id: string;
  label: string;
  source: string;
  attribution: string;
  /** Сколько деталей в комплекте. */
  pieces: number;
  /** Шагов сборки из графа швов. */
  assemblySteps: number;
  /** Откуда взят порядок сборки: «seam-graph» — из графа швов, «not-derived» — не выведен. */
  assemblySource: "seam-graph" | "not-derived";
  /** Шагов, у которых парность шва нечем подтвердить. */
  unverifiableSteps: number;
  /** Деталей, не связанных швами с остальными. */
  unattachedPieces: number;
  /** Сколько тканей в раскрое. */
  cutMaterials: number;
  /** Расход основной ткани по раскладке, миллиметры. */
  fabricLengthMm: number;
  /** Сколько страниц в чертёже. */
  patternPages: number;
  /** Сколько страниц занял протокол с журналом. */
  kitPages: number;
  /** Всего страниц в файле комплекта. */
  totalPages: number;
  /** Размер файла комплекта, байты. */
  pdfBytes: number;
  /** Сколько проверок в протоколе. */
  checklistItems: number;
  /** Что мешает макету. */
  blockers: string[];
  /** О чём предупреждаем. */
  warnings: string[];
  /** Готов ли комплект: нет блокеров, есть протокол и порядок сборки. */
  ready: boolean;
};

/** Читает решение владельца. */
function readSelection(): Selection {
  return JSON.parse(readFileSync(SELECTION_PATH, "utf8")) as Selection;
}

/** Спецификация изделия на форме поставщика. */
function specFor(templateId: string, label: string) {
  // Припуск из реестра нормативов — стандарт для всех дизайнов. Дефекты припуска (ALLOWANCE_TOO_WIDE,
  // ALLOWANCE_COLLAPSE) — это проблемы геометрии, которые нужно чинить в joinPaths /
  // построении контура, а не подгонять припуск. См. блок 4.
  const seamAllowanceMm = SEAM_ALLOWANCE_MM;

  return {
    garment: "custom" as const,
    customLabel: label,
    silhouette: "straight" as const,
    waistFinish: "none" as const,
    dartPlacement: "none" as const,
    sleeve: "set-in-1" as const,
    collar: "none" as const,
    closure: "none" as const,
    lengthMm: 600,
    easeProfile: "classic" as const,
    seamAllowanceMm,
    supplier: { supplierId: "freesewing", templateId },
  };
}

/** Измеряет комплект по одному дизайну. */
async function measure(designId: string): Promise<DesignRecord> {
  const templateId = designId.split(":")[1] ?? designId;
  const entry = freesewingMeasurementForms().find((item) => item.template.id === templateId);
  if (!entry) {
    throw new Error(`Дизайн ${designId} не измерен: формы мерок нет.`);
  }

  const built = await buildSupplierPattern({
    spec: specFor(templateId, entry.form.garmentLabel),
    measurements: REFERENCE_BODY,
    id: designId,
  });

  const kit = await buildMockupKit({
    designId,
    designLabel: entry.form.garmentLabel,
    source: "freesewing",
    pieces: built.pieces,
    seams: built.seams,
    qc: built.qc,
    provenance: built.provenance,
    warnings: built.warnings,
    fabricWidthMm: FABRIC_WIDTH_MM,
    title: `Комплект макета: ${entry.form.garmentLabel}`,
  });

  const plan = kit.plan;
  const main = plan.cutPlan.find((item) => item.material === "main");
  const sewnPieces = new Set(plan.assembly.flatMap((step) => step.pieceNumbers));

  return {
    id: designId,
    label: entry.form.garmentLabel,
    source: "freesewing",
    attribution: plan.attribution,
    pieces: plan.pieces.length,
    assemblySteps: plan.assembly.length,
    assemblySource: plan.assembly.length > 0 ? "seam-graph" : "not-derived",
    unverifiableSteps: plan.assembly.filter((step) => step.status === "unverifiable").length,
    unattachedPieces: plan.pieces.filter((piece) => !sewnPieces.has(piece.pieceNumber)).length,
    cutMaterials: plan.cutPlan.length,
    fabricLengthMm: main?.lengthMm ?? 0,
    patternPages: plan.print.pages ?? 0,
    kitPages: kit.kitPages,
    totalPages: kit.pages,
    pdfBytes: kit.bytes.length,
    checklistItems: plan.checklist.length,
    blockers: plan.status.blockers,
    warnings: plan.status.warnings,
    ready:
      plan.status.blockers.length === 0 &&
      plan.cutPlan.length > 0 &&
      plan.checklist.length > 0 &&
      (plan.assembly.length > 0 || plan.status.unverifiable.length > 0),
  };
}

/** Печать отчёта. */
function report(records: DesignRecord[]): void {
  console.log(`дизайнов под макет: ${records.length}`);
  for (const record of records) {
    console.log(
      `  ${record.ready ? "✓" : "×"} ${record.id}: деталей ${record.pieces}, ` +
        `шагов сборки ${record.assemblySteps}, страниц ${record.totalPages}, ` +
        `протокол на ${record.checklistItems} проверок` +
        (record.blockers.length > 0 ? ` — ${record.blockers.join("; ")}` : "")
    );
  }
}

/** Существо записи для сверки: всё, кроме размера PDF в байтах. */
function comparable(records: DesignRecord[]): unknown {
  return records.map(({ pdfBytes: _pdfBytes, ...rest }) => rest);
}

async function main(): Promise<void> {
  const check = process.argv.includes("--check");
  const selection = readSelection();

  const records: DesignRecord[] = [];
  for (const designId of selection.designs) {
    records.push(await measure(designId));
  }
  report(records);

  const ready = records.filter((record) => record.ready).length;
  const payload = {
    version: "1.0.0",
    generator: "packages/pattern/scripts/mockup-probe.ts",
    generatorStatus: "measured",
    note:
      "Измеренный комплект макета по дизайнам, выбранным владельцем: детали, раскрой, порядок сборки, " +
      "объём протокола и файла. Дизайн без блокеров контролёра комплектом макета не считается.",
    selection: {
      decidedBy: selection.decidedBy,
      decidedAt: selection.updatedAt,
      designs: selection.designs,
      source: selection.note,
    },
    dod: {
      designsRequired: selection.requirements.designsMin,
      designsReady: ready,
      designsTotal: records.length,
    },
    designs: Object.fromEntries(records.map((record) => [record.id, record])),
  };

  const serialized = `${JSON.stringify(payload, null, 2)}\n`;

  if (check) {
    const current = JSON.parse(readFileSync(REGISTRY_PATH, "utf8")) as {
      dod?: unknown;
      designs?: unknown;
    };
    const same =
      JSON.stringify(current.dod) === JSON.stringify(payload.dod) &&
      JSON.stringify(comparable(Object.values(current.designs ?? {}))) ===
        JSON.stringify(comparable(records));
    if (!same) {
      console.error("[mockup-probe] реестр разошёлся с кодом: пересоберите прогон");
      process.exitCode = 1;
      return;
    }
    console.log("[mockup-probe] реестр совпал: комплект макета воспроизводится");
    return;
  }

  writeFileSync(REGISTRY_PATH, serialized, "utf8");
  console.log(`[mockup-probe] записано: ${REGISTRY_PATH}`);

  if (ready < selection.requirements.designsMin) {
    console.error(
      `[mockup-probe] human-DoD итерации 2 не закрыт: нужно ${selection.requirements.designsMin} ` +
        `дизайна под макет, готовых — ${ready}`
    );
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
