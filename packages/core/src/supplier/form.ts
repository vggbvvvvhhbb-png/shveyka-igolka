import { z } from "zod";

/**
 * Форма мерок поставщика: словарь, который спрашивает поставщик (§2.3, §4.0).
 *
 * У нас и у поставщика разные словари мерок. Наш — книжный: плоские ширины,
 * длины по линиям сгиба. Словарь FreeSewing — обхваты и вертикали, а
 * «наклон плеча» у них — угол в градусах. Молчаливая подмена даёт ошибку в
 * сантиметры, проходящую все внутренние проверки (FS-7).
 *
 * Поэтому форма студии у поставщика — не наша: она спрашивает ровно те
 * мерки, которые шаблон поставщика объявил обязательными, и в том смысле, в
 * котором их понимает поставщик.
 *
 * Ядро не знает словарей поставщиков: контракт формы общий, а подписи и
 * единицы приходят от поставщика (`packages/pattern/src/supplier/`).
 */

/**
 * Что мерка значит по направлению.
 *
 * - `circumference` — обхват;
 * - `length` — длина по линии;
 * - `vertical` — вертикаль от точки отсчёта;
 * - `angle` — угол в градусах;
 * - `arc` — длина дуги.
 */
export const MeasureDirectionSchema = z.enum([
  "circumference",
  "length",
  "vertical",
  "angle",
  "arc",
]);

export type MeasureDirection = z.infer<typeof MeasureDirectionSchema>;

/** Единица измерения мерки поставщика. */
export const MeasureUnitSchema = z.enum(["mm", "degree"]);

export type MeasureUnit = z.infer<typeof MeasureUnitSchema>;

/**
 * Поле формы поставщика: одна мерка в его словаре.
 *
 * Ключ — имя мерки у поставщика: именно оно уйдёт в его шаблон, поэтому
 * переводить его нельзя.
 */
export const SupplierMeasurementFieldSchema = z.object({
  /** Ключ в словаре поставщика. */
  key: z.string().min(1),
  /** Подпись для человека. */
  label: z.string().min(1),
  /** Как мерить — если методика это описывает. */
  hint: z.string().optional(),
  /** Единица измерения. */
  unit: MeasureUnitSchema,
  /** Что мерка означает: обхват, длина, угол. */
  direction: MeasureDirectionSchema,
  /** Обязательна ли для построения. */
  required: z.boolean(),
});

export type SupplierMeasurementField = z.infer<typeof SupplierMeasurementFieldSchema>;

/**
 * Форма мерок одного шаблона поставщика.
 *
 * Список мерок берётся из измеренной матрицы возможностей: заявленное
 * «шаблон умеет» — не факт, а отсутствие измерения (гейт 24). Поэтому у формы
 * есть поле `source`: из какого источника взят список.
 */
export const SupplierMeasurementFormSchema = z.object({
  /** Поставщик: «freesewing». */
  supplierId: z.string().min(1),
  /** Шаблон поставщика: «brian», «jaeger», «bent». */
  templateId: z.string().min(1),
  /** Название шаблона для человека. */
  templateLabel: z.string().min(1),
  /** Что это за изделие: рубашка, жакет, корпусной блок. */
  garmentLabel: z.string().min(1),
  /** Класс изделия в нашем словаре. */
  garmentClass: z.enum([
    "shirt",
    "jacket",
    "pants",
    "block",
    "sweater",
    "top",
    "vest",
    "skirt",
    "overalls",
  ]),
  /** Поля формы: сначала обязательные, потом необязательные. */
  fields: z.array(SupplierMeasurementFieldSchema),
  /**
   * Мерки, которые поставщик выводит сам.
   *
   * Их не спрашивают и не инъецируют (FS-6): поставщик перезапишет значение
   * по-своему, и человек увидит чужую форму вместо своей.
   */
  derived: z.array(z.string()),
  /** Откуда взят список мерок: «capability-matrix» — измеренная матрица. */
  source: z.enum(["capability-matrix"]),
  /** Строка бейджа и PDF: «Основа: FreeSewing Jaeger v4.10.2, MIT, мерки ваши». */
  attribution: z.string().min(1),
});

export type SupplierMeasurementForm = z.infer<typeof SupplierMeasurementFormSchema>;

/**
 * Подпись мерки в словаре поставщика.
 *
 * Единица и направление необязательны: если поставщик их не объявил, берутся
 * значения по умолчанию — миллиметры и длина. Молчаливый пропуск опаснее
 * явного: «наклон плеча» в градусах и в сантиметрах — разные вещи.
 */
export type SupplierFormLabel = {
  /** Подпись для человека. */
  label: string;
  /** Как мерить. */
  hint?: string;
  /** Единица измерения. */
  unit?: MeasureUnit;
  /** Что мерка означает. */
  direction?: MeasureDirection;
};

/**
 * Сборка формы мерок поставщика.
 *
 * Порядок полей — сначала обязательные, потом необязательные: человек
 * снимает мерки сверху вниз, и лишний вопрос в конце не мешает.
 *
 * Производные мерки в поля не попадают: их выводит поставщик, и спрашивать
 * их у человека бессмысленно (FS-6).
 */
export function buildSupplierMeasurementForm(input: {
  supplierId: string;
  templateId: string;
  templateLabel: string;
  garmentLabel: string;
  garmentClass:
    | "shirt"
    | "jacket"
    | "pants"
    | "block"
    | "sweater"
    | "top"
    | "vest"
    | "skirt"
    | "overalls";
  /** Обязательные мерки шаблона — из измеренной матрицы. */
  required: string[];
  /** Необязательные мерки шаблона — из измеренной матрицы. */
  optional: string[];
  /** Мерки, которые поставщик выводит сам. */
  derived: string[];
  /** Словарь подписей поставщика. */
  labels: Record<string, SupplierFormLabel>;
  attribution: string;
}): SupplierMeasurementForm {
  const derived = new Set(input.derived);
  const fields: SupplierMeasurementField[] = [];

  const add = (key: string, required: boolean): void => {
    // Производная мерка не спрашивается: поставщик считает её сам.
    if (derived.has(key)) return;
    const entry = input.labels[key];
    if (!entry) {
      throw new Error(
        `Словарь поставщика неполон: у мерки «${key}» нет подписи. ` +
          `Форма без подписи — это вопрос, который человеку невозможно понять.`
      );
    }
    fields.push({
      key,
      label: entry.label,
      ...(entry.hint ? { hint: entry.hint } : {}),
      unit: entry.unit ?? "mm",
      direction: entry.direction ?? "length",
      required,
    });
  };

  for (const key of input.required) add(key, true);
  for (const key of input.optional) add(key, false);

  return {
    supplierId: input.supplierId,
    templateId: input.templateId,
    templateLabel: input.templateLabel,
    garmentLabel: input.garmentLabel,
    garmentClass: input.garmentClass,
    fields,
    derived: [...derived],
    source: "capability-matrix",
    attribution: input.attribution,
  };
}

/**
 * Каких обязательных мерок не хватает.
 *
 * Пусто — можно строить. Не пусто — сборка упадёт, и человек должен знать
 * заранее, что именно заполнить.
 */
export function missingSupplierMeasurements(
  form: SupplierMeasurementForm,
  values: Record<string, number>
): string[] {
  const missing: string[] = [];
  for (const field of form.fields) {
    if (!field.required) continue;
    const value = values[field.key];
    if (typeof value !== "number" || !Number.isFinite(value)) missing.push(field.key);
  }
  return missing;
}
