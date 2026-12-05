import { describe, expect, it } from "vitest";
import { readRegistry } from "@shveyka/core/registry/registry";
import { FREESEWING_MEASUREMENT_DICTIONARY } from "./freesewing-dictionary";
import { freesewingMeasurementForm, freesewingMeasurementForms } from "./form";

/**
 * Формы мерок FreeSewing.
 *
 * Проверяется главное: форма спрашивает ровно те мерки, которые объявил
 * шаблон в измеренной матрице, и у каждой есть подпись с единицей и смыслом.
 * Вопрос без подписи — это не вопрос.
 */

/** Матрица возможностей: измеренная, а не заявленная. */
function measuredMatrix(): Record<
  string,
  { measurementsRequired?: string[]; measurementsOptional?: string[] }
> {
  const matrix = readRegistry<{
    suppliers: Record<
      string,
      Record<string, { measurementsRequired?: string[]; measurementsOptional?: string[] }>
    >;
  }>("capabilities.json");
  const key = Object.keys(matrix.suppliers).find((item) => item.startsWith("freesewing@"));
  if (!key) throw new Error("В матрице возможностей нет FreeSewing");
  return matrix.suppliers[key];
}

describe("формы мерок FreeSewing", () => {
  it("для каждого измеренного шаблона есть форма", () => {
    const matrix = measuredMatrix();
    const forms = freesewingMeasurementForms();
    expect(forms.length).toBeGreaterThan(0);
    for (const templateId of Object.keys(matrix)) {
      expect(forms.some((entry) => entry.template.id === templateId)).toBe(true);
    }
  });

  it("форма спрашивает ровно те мерки, которые объявил шаблон", () => {
    const matrix = measuredMatrix();
    for (const [templateId, capability] of Object.entries(matrix)) {
      const form = freesewingMeasurementForm(templateId);
      expect(form).toBeDefined();
      const expected = [
        ...(capability.measurementsRequired ?? []),
        ...(capability.measurementsOptional ?? []),
      ];
      expect(form?.fields.map((field) => field.key).sort()).toEqual([...expected].sort());
    }
  });

  it("у каждой меры из матрицы есть подпись, единица и смысл", () => {
    const matrix = measuredMatrix();
    for (const capability of Object.values(matrix)) {
      for (const key of [
        ...(capability.measurementsRequired ?? []),
        ...(capability.measurementsOptional ?? []),
      ]) {
        const label = FREESEWING_MEASUREMENT_DICTIONARY[key];
        expect(label, `нет подписи для мерки ${key}`).toBeDefined();
        expect(label?.label.length ?? 0).toBeGreaterThan(0);
        expect(label?.unit).toBeDefined();
        expect(label?.direction).toBeDefined();
      }
    }
  });

  it("угол наклона плеча спрашивается в градусах, а не в сантиметрах", () => {
    const label = FREESEWING_MEASUREMENT_DICTIONARY["shoulderSlope"];
    expect(label?.unit).toBe("degree");
    expect(label?.direction).toBe("angle");
  });

  it("строка происхождения одна и та же в бейдже и в форме", () => {
    const form = freesewingMeasurementForm("jaeger");
    expect(form?.attribution).toContain("FreeSewing");
    expect(form?.attribution).toContain("MIT");
    expect(form?.attribution).toContain("мерки ваши");
  });

  it("неизвестный шаблон формы не имеет", () => {
    expect(freesewingMeasurementForm("нет-такого")).toBeUndefined();
  });
});
