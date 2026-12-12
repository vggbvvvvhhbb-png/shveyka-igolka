import { NextResponse } from "next/server";
import { createRequestId } from "@shveyka/core";
import { DesignSpecSchema } from "@shveyka/core/pattern/contracts";
import { MissingMeasurementsError } from "@shveyka/pattern";
import { buildSupplierPattern } from "@shveyka/pattern/supplier/build";
import { freesewingMeasurementForms } from "@shveyka/pattern/supplier/form";
import { clientIp, limitRequest } from "@/lib/guard";
import { supplierCoverages } from "@/lib/supplierCoverage";

/**
 * Студия на форме поставщика: словарь мерок и сборка.
 *
 * Маршрут отвечает на два вопроса:
 *
 * - GET — какие основы доступны, какие мерки каждая спрашивает и что
 *   измерено про проверку каждой формы. Список берётся из измеренной матрицы
 *   возможностей, а не из рукописного каталога: заявленное «шаблон умеет» —
 *   не факт, а отсутствие измерения (гейт 24). Покрытие графом швов едет
 *   вместе со списком: человек должен увидеть «проверить нечем» до сборки,
 *   а не после неё;
 * - POST — собрать выкройку на выбранной основе по меркам человека.
 *
 * Сборка идёт на сервере: драфт FreeSewing тяжёлый и синхронный (FS-17), в
 * браузере его строить нельзя.
 *
 * Клиенту не доверяем: строку атрибуции, версию и лицензию считает сервер,
 * поэтому в спецификации лежит только выбор основания.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Спецификация изделия на форме поставщика.
 *
 * У нашей базы нет рецепта под чужой шаблон, поэтому изделие описывается как
 * «по замыслу» с названием основы: параметры нашей базы к форме поставщика не
 * относятся, а выдумывать их — значит врать в спецификации.
 */
function corpusSpec(input: { label: string; templateId: string; seamAllowanceMm: number }) {
  return {
    garment: "custom" as const,
    customLabel: input.label,
    silhouette: "straight" as const,
    waistFinish: "none" as const,
    dartPlacement: "none" as const,
    sleeve: "set-in-1" as const,
    collar: "none" as const,
    closure: "none" as const,
    lengthMm: 600,
    easeProfile: "classic" as const,
    seamAllowanceMm: input.seamAllowanceMm,
    supplier: { supplierId: "freesewing", templateId: input.templateId },
  };
}

/** Припуск по умолчанию для формы поставщика, миллиметры. */
const DEFAULT_SUPPLIER_ALLOWANCE_MM = 10;

/** Валидация мерок брюк: минимальные/максимальные значения из архетипов. */
function validateTrouserMeasurements(m: Record<string, number>): string | null {
  const checks: Array<{ key: string; minMm: number; maxMm: number; label: string }> = [
    { key: "trouserFrontLength", minMm: 300, maxMm: 2000, label: "Длина переда" },
    { key: "trouserKneeLength", minMm: 200, maxMm: 1200, label: "Длина до колена" },
    { key: "trouserCrotchDepth", minMm: 100, maxMm: 600, label: "Глубина сидения" },
    { key: "trouserBottomWidth", minMm: 100, maxMm: 2000, label: "Ширина низа" },
  ];
  for (const { key, minMm, maxMm, label } of checks) {
    const val = m[key];
    if (typeof val !== "number" || !Number.isFinite(val)) {
      return `${label} не указана. Введите мерки или выберите размер из таблицы.`;
    }
    if (val < minMm) {
      return `${label}: ${Math.round(val / 10)} см — меньше минимума ${minMm / 10} см. Исправьте ввод.`;
    }
    if (val > maxMm) {
      return `${label}: ${Math.round(val / 10)} см — больше максимума ${maxMm / 10} см. Проверьте ввод.`;
    }
  }
  return null;
}

/** GET /api/studio/supplier — основы и их формы мерок. */
export async function GET() {
  // Покрытие графом швов: измеренный факт из реестра. Человек должен увидеть
  // его до сборки, а не после, — поэтому он едет вместе со списком основ.
  const coverages = supplierCoverages();
  const bases = freesewingMeasurementForms().map((entry) => ({
    supplierId: entry.form.supplierId,
    templateId: entry.form.templateId,
    templateLabel: entry.form.templateLabel,
    garmentLabel: entry.form.garmentLabel,
    garmentClass: entry.form.garmentClass,
    attribution: entry.form.attribution,
    fields: entry.form.fields,
    derived: entry.form.derived,
    source: entry.form.source,
    /** Что измерено про проверку этой формы: ноль означает «проверить нечем». */
    coverage: coverages[entry.form.templateId] ?? null,
    spec: corpusSpec({
      label: entry.form.garmentLabel,
      templateId: entry.form.templateId,
      seamAllowanceMm: DEFAULT_SUPPLIER_ALLOWANCE_MM,
    }),
  }));
  return NextResponse.json({ bases });
}

/** Тело запроса сборки. */
type BuildRequest = {
  spec?: unknown;
  measurements?: unknown;
};

/** Мерки: только числа. */
function readMeasurements(value: unknown): Record<string, number> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const result: Record<string, number> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (typeof item !== "number" || !Number.isFinite(item)) return null;
    result[key] = item;
  }
  return result;
}

/** POST /api/studio/supplier — собрать выкройку на форме поставщика. */
export async function POST(request: Request) {
  const requestId = createRequestId();
  // Лимит: 10 сборок в минуту на IP (FreeSewing тяжёлый, защита от DoS).
  const limited = await limitRequest(request, {
    key: `studio-supplier:${clientIp(request)}`,
    limit: 10,
    windowSec: 60,
    requestId,
  });
  if (limited) return limited;

  let payload: BuildRequest;
  try {
    payload = (await request.json()) as BuildRequest;
  } catch {
    return NextResponse.json({ error: "Не удалось прочитать запрос." }, { status: 400 });
  }

  const spec = DesignSpecSchema.safeParse(payload.spec);
  if (!spec.success || !spec.data.supplier) {
    return NextResponse.json(
      { error: "В запросе нет выбранной основы: нечем строить." },
      { status: 400 }
    );
  }

  const measurements = readMeasurements(payload.measurements);
  if (!measurements) {
    return NextResponse.json({ error: "Мерки должны быть числами." }, { status: 400 });
  }

  // Валидация мерок брюк, если шаблон — брюки.
  const templateId = spec.data.supplier?.templateId ?? "";
  if (templateId.includes("trouser") || templateId.includes("pant")) {
    const validationError = validateTrouserMeasurements(measurements);
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }
  }

  try {
    const pattern = await buildSupplierPattern({ spec: spec.data, measurements, id: "studio" });
    return NextResponse.json({
      spec: pattern.spec,
      pieces: pattern.pieces,
      qc: pattern.qc,
      provenance: pattern.provenance,
      warnings: pattern.warnings,
      achievedOptions: pattern.achievedOptions,
      seams: pattern.seams,
    });
  } catch (cause) {
    if (cause instanceof MissingMeasurementsError) {
      return NextResponse.json({ error: cause.message, missing: cause.missing }, { status: 400 });
    }
    // Клиенту — обобщённое сообщение, в журнал — подробности.
    console.error("[studio/supplier] не удалось собрать выкройку:", cause);
    return NextResponse.json(
      { error: "Не удалось построить выкройку на этой основе. Проверьте мерки." },
      { status: 500 }
    );
  }
}
