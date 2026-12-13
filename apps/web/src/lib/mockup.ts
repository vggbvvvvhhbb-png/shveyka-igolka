import { readRegistry } from "@shveyka/core/registry/registry";
import { DEFAULT_SEAM_ALLOWANCE_MM } from "@shveyka/core/registry/norms";
import { buildSupplierPattern } from "@shveyka/pattern/supplier/build";
import { buildMockupKit } from "@shveyka/pattern/mockup/kit";
import { freesewingMeasurementForms } from "@shveyka/pattern/supplier/form";

/**
 * Комплект макета на сервере.
 *
 * Здесь три вещи, которые нельзя делать в браузере:
 *
 * - **выбор дизайна** ограничен решением владельца (`registry/mockup-selection.json`):
 *   комплект макета — это выбранные изделия, а не весь каталог;
 * - **сборка** идёт на сервере: драфт FreeSewing тяжёлый и синхронный (FS-17),
 *   а PDF с русскими подписями требует серверного шрифта;
 * - **измеренные факты** (реестр) читаются с диска: обещать «сколько страниц» и
 *   «какой протокол» без прогона нельзя (гейт 24).
 */

/** Решение владельца о дизайнах под макет. */
export type MockupSelection = {
  version: string;
  updatedAt: string;
  decidedBy: string;
  note: string;
  requirements: { designsMin: number; designsMax: number };
  designs: string[];
};

/** Измеренный комплект по одному дизайну. */
export type MockupDesignRecord = {
  id: string;
  label: string;
  source: string;
  attribution: string;
  pieces: number;
  assemblySteps: number;
  assemblySource: "seam-graph" | "not-derived";
  unverifiableSteps: number;
  unattachedPieces: number;
  cutMaterials: number;
  fabricLengthMm: number;
  patternPages: number;
  kitPages: number;
  totalPages: number;
  pdfBytes: number;
  checklistItems: number;
  blockers: string[];
  warnings: string[];
  ready: boolean;
};

/** Измеренный реестр комплектов макета. */
export type MockupPlanRegistry = {
  version: string;
  generator: string;
  generatorStatus: string;
  note: string;
  selection: { decidedBy: string; decidedAt: string; designs: string[]; source: string };
  dod: { designsRequired: number; designsReady: number; designsTotal: number };
  designs: Record<string, MockupDesignRecord>;
};

/** Решение владельца. */
export function mockupSelection(): MockupSelection {
  return readRegistry<MockupSelection>("mockup-selection.json");
}

/** Измеренные комплекты макета. */
export function mockupPlanRegistry(): MockupPlanRegistry {
  return readRegistry<MockupPlanRegistry>("mockup-plan.json");
}

/** Дизайн выбран под макет? */
export function isSelectedDesign(designId: string): boolean {
  return mockupSelection().designs.includes(designId);
}

/**
 * Шаблон поставщика по идентификатору дизайна.
 *
 * `undefined` — такого шаблона нет или он не измерен: предлагать его нельзя
 * (гейт 24).
 */
function templateFor(designId: string) {
  const templateId = designId.split(":")[1] ?? "";
  const entry = freesewingMeasurementForms().find((item) => item.template.id === templateId);
  return entry ?? null;
}

/** Спецификация изделия на форме поставщика. */
function specFor(templateId: string, label: string) {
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
    seamAllowanceMm: DEFAULT_SEAM_ALLOWANCE_MM,
    supplier: { supplierId: "freesewing", templateId },
  };
}

/** Собранный комплект макета. */
export type BuiltKit = {
  plan: Awaited<ReturnType<typeof buildMockupKit>>["plan"];
  bytes: Uint8Array;
  pages: number;
  kitPages: number;
  designLabel: string;
  /** Детали выкройки: чтобы показать чертёж на экране тем же кодом, что печатается. */
  pieces: Awaited<ReturnType<typeof buildSupplierPattern>>["pieces"];
  /** Граф швов от серверной сборки. */
  seams: Awaited<ReturnType<typeof buildSupplierPattern>>["seams"];
};

/**
 * Собирает комплект макета по дизайну и меркам человека.
 *
 * `null` — дизайн не выбран под макет или его шаблон неизвестен. Мерки приходят
 * в словаре поставщика: перевод наших мерок в этот словарь покрывает лишь
 * часть, а молчаливая подмена дала бы выкройку, проходящую все проверки и не
 * сшивающуюся.
 */
export async function buildKit(
  designId: string,
  measurements: Record<string, number>
): Promise<BuiltKit | null> {
  if (!isSelectedDesign(designId)) return null;
  const entry = templateFor(designId);
  if (!entry) return null;

  const built = await buildSupplierPattern({
    spec: specFor(entry.template.id, entry.form.garmentLabel),
    measurements,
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
    title: `Комплект макета: ${entry.form.garmentLabel}`,
  });

  return {
    plan: kit.plan,
    bytes: kit.bytes,
    pages: kit.pages,
    kitPages: kit.kitPages,
    designLabel: entry.form.garmentLabel,
    pieces: built.pieces,
    seams: built.seams,
  };
}
