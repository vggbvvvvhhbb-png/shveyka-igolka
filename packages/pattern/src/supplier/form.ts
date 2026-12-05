import { readRegistry } from "@shveyka/core/registry/registry";
import {
  buildSupplierMeasurementForm,
  type SupplierMeasurementForm,
} from "@shveyka/core/supplier/form";
import { FREESEWING_DERIVED_MEASUREMENTS } from "@shveyka/core/supplier/measure-map";
import { supplierAttribution } from "./attribution";
import { supplierCard } from "./card";
import { FREESEWING_MEASUREMENT_DICTIONARY } from "./freesewing-dictionary";
import { FREESEWING_TEMPLATES, type FreesewingTemplate } from "./freesewing";

/**
 * Формы мерок FreeSewing: словарь поставщика, а не наш.
 *
 * Список мерок берётся из измеренной матрицы возможностей
 * (`registry/capabilities.json`), а не из рукописного списка: заявленное
 * «шаблон умеет» — не факт, а отсутствие измерения (гейт 24). Если шаблон не
 * измерен — его формы нет, и в студии он не предлагается.
 *
 * Подписи, единицы и «как мерить» лежат в словаре поставщика
 * (`freesewing-dictionary.ts`): ядро словарей поставщиков не знает.
 */

/** Шаблон поставщика вместе со своей формой мерок. */
export type FreesewingFormEntry = {
  /** Шаблон из каталога поставщика. */
  template: FreesewingTemplate;
  /** Форма мерок: что спрашивать у человека. */
  form: SupplierMeasurementForm;
};

/**
 * Ключ матрицы возможностей для поставщика.
 *
 * Ключ включает версию («freesewing@4.10.2»): матрица измерялась под конкретную
 * версию, и матрица другой версии — это другой факт.
 */
function capabilityKey(): string | undefined {
  const matrix = readRegistry<{ suppliers: Record<string, unknown> }>("capabilities.json");
  return Object.keys(matrix.suppliers).find((key) => key.startsWith("freesewing@"));
}

/**
 * Измеренные возможности шаблона.
 *
 * Пусто — шаблон не измерен, и предлагать его в студии нельзя.
 */
function measuredCapability(templateId: string):
  | {
      required: string[];
      optional: string[];
    }
  | undefined {
  const key = capabilityKey();
  if (!key) return undefined;
  const matrix = readRegistry<{
    suppliers: Record<
      string,
      Record<string, { measurementsRequired?: string[]; measurementsOptional?: string[] }>
    >;
  }>("capabilities.json");
  const templates = matrix.suppliers[key];
  if (!templates) return undefined;
  const capability = templates[templateId];
  if (!capability) return undefined;
  return {
    required: capability.measurementsRequired ?? [],
    optional: capability.measurementsOptional ?? [],
  };
}

/**
 * Атрибуция FreeSewing для шаблона.
 *
 * Строка одна и та же для формы, бейджа и PDF: человек должен видеть одно и
 * то же в интерфейсе и на бумаге.
 */
function freesewingAttribution(templateLabel: string): string {
  const card = supplierCard("freesewing");
  return supplierAttribution({
    supplierName: card?.name ?? "FreeSewing",
    templateLabel,
    version: card?.version ?? "4.10.2",
    licenseCode: card?.licenseCode ?? "MIT",
  });
}

/**
 * Форма мерок шаблона FreeSewing.
 *
 * `undefined` — шаблон не измерен или неизвестен.
 */
export function freesewingMeasurementForm(templateId: string): SupplierMeasurementForm | undefined {
  const template = FREESEWING_TEMPLATES.find((item) => item.id === templateId);
  if (!template) return undefined;
  const capability = measuredCapability(templateId);
  if (!capability) return undefined;

  return buildSupplierMeasurementForm({
    supplierId: "freesewing",
    templateId: template.id,
    templateLabel: template.label,
    garmentLabel: template.label,
    garmentClass: template.garmentClass,
    required: capability.required,
    optional: capability.optional,
    derived: [...FREESEWING_DERIVED_MEASUREMENTS],
    labels: FREESEWING_MEASUREMENT_DICTIONARY,
    attribution: freesewingAttribution(template.label),
  });
}

/**
 * Все формы, которые студия может предложить.
 *
 * Только измеренные шаблоны: остальное нельзя обещать (гейт 24).
 */
export function freesewingMeasurementForms(): FreesewingFormEntry[] {
  const entries: FreesewingFormEntry[] = [];
  for (const template of FREESEWING_TEMPLATES) {
    const form = freesewingMeasurementForm(template.id);
    if (!form) continue;
    entries.push({ template, form });
  }
  return entries;
}
