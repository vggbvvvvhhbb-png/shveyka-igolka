import { z } from "zod";
import { KERNEL_VERSION } from "./version";

/*
 * Provenance — обязательный атрибут каждой выкройки (§3.3).
 *
 * Без него пользователь не может понять, что перед ним: выкройка неизвестного
 * происхождения выглядит как брак. С provenance человек видит, на чём построена
 * выкройка, и может проверить источник сам.
 *
 * Модуль лежит в `pattern/`, а не в `supplier/`, потому что provenance есть у
 * любой выкройки — и у построенной нами базой, и у построенной поставщиком.
 * Поставщик — частный случай, а не единственный источник.
 */

/**
 * Provenance выкройки: откуда она взялась и на чём построена.
 */
export const ProvenanceSchema = z.object({
  /** Идентификатор поставщика: «freesewing», «garmentcode», «own-base». */
  supplierId: z.string().min(1),
  /** Версия поставщика: часть нашего продукта, а не строчка в package.json. */
  supplierVersion: z.string().min(1),
  /** Digest зафиксированного пакета или образа. */
  supplierDigest: z.string().min(1),
  /** Программа-якорь в корпусе поставщика: «brian», «jaeger». */
  baseProgramId: z.string().min(1),
  /**
   * Канонический дайджест входа: мерки и опции целиком (FS-15).
   *
   * Дайджест покрывает весь массив сеттингов, а не одну мерку: у поставщика
   * разные детали могут строиться разными мерками (multisets), и хэш,
   * покрывающий часть входа, даёт два разных изделия под одним ключом.
   */
  settingsDigest: z.string().min(1),
  /** Применённая дельта параметров относительно якоря. */
  delta: z.record(z.string(), z.number()),
  /**
   * Статус происхождения:
   * — `corpus` — форма взята из корпуса поставщика;
   * — `composed` — наша композиция поверх чужих компонентов;
   * — `extrapolated` — построено вне покрытия, со сверкой.
   */
  status: z.enum(["corpus", "extrapolated", "composed"]),
  /** Строка для интерфейса и PDF: «Основа: FreeSewing Jaeger v4.10.2, MIT, мерки ваши». */
  attribution: z.string().min(1),
  /**
   * Где лежит инструкция дизайна.
   *
   * Ссылка нужна человеку: порядок сборки мы выводим из графа швов, но форму
   * дизайна написал автор, и только он знает, как она собирается. Без ссылки
   * выкройка выглядит самодостаточной, а это неправда.
   */
  instructionsUrl: z.string().nullable().optional(),
});

export type Provenance = z.infer<typeof ProvenanceSchema>;

/**
 * Вход, который описывает одну сборку поставщика.
 *
 * Мерки — те, что ушли поставщику; опции — те, что реально применились
 * (после нашего клампа): именно они определили геометрию, поэтому и
 * хэшируются.
 */
export type CanonicalSettingsInput = {
  /** Программа якоря: «brian», «jaeger», «bent». */
  programId: string;
  /** Мерки в словаре поставщика, миллиметры. */
  measurements: Record<string, number>;
  /** Применённые опции в словаре поставщика. */
  options: Record<string, number>;
};

/**
 * Приведение числа к каноническому виду.
 *
 * Шесть знаков: миллиметры с точностью до микрона и доли опций в одном
 * формате. Фиксированная точность нужна, чтобы 900 и 900.0 не давали разные
 * дайджесты.
 */
function canonicalNumber(value: number): string {
  if (!Number.isFinite(value)) return "nonfinite";
  return value.toFixed(6);
}

/**
 * FNV-1a, 64 бита.
 *
 * Хэш считается в коде, а не библиотекой: ядро работает и в браузере, где
 * `node:crypto` недоступен. Для ключа кэша выкройки достаточно стойкости к
 * случайным совпадениям, а не криптостойкости.
 */
function fnv1a64(text: string): string {
  const offset = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  let hash = offset;
  for (let i = 0; i < text.length; i++) {
    hash ^= BigInt(text.charCodeAt(i));
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, "0");
}

/**
 * Канонический дайджест входа поставщика (FS-15).
 *
 * Ключи сортируются, числа приводятся к фиксированной точности: порядок
 * полей в объекте не должен менять идентичность сборки. Значение нечисловое
 * помечается словом `nonfinite` — выкройка с такой меркой не должна молча
 * делить ключ с нормальной.
 */
export function canonicalSettingsDigest(input: CanonicalSettingsInput): string {
  const lines: string[] = [`program=${input.programId}`];
  for (const key of Object.keys(input.measurements).sort()) {
    lines.push(`m:${key}=${canonicalNumber(input.measurements[key])}`);
  }
  for (const key of Object.keys(input.options).sort()) {
    lines.push(`o:${key}=${canonicalNumber(input.options[key])}`);
  }
  return fnv1a64(lines.join("\n"));
}

/** Идентификатор нашей собственной базы в provenance. */
export const OWN_BASE_SUPPLIER_ID = "own-base";

/**
 * Строка атрибуции нашей базы.
 *
 * Поставщик у нашей базы один — мы сами. Строка нужна в бейдже и в PDF и
 * говорит честное: основа — наша база, мерки — человека.
 */
export function ownBaseAttribution(): string {
  return `Основа: собственная база Швейки, ${KERNEL_VERSION}, мерки ваши`;
}

/**
 * Provenance нашей собственной базы.
 *
 * У своей базы нет зафиксированного пакета поставщика, поэтому пин — версия
 * ядра: она и есть тот самый «зафиксированный образ», на котором выкройка
 * воспроизводится. Дайджест входа считается по тем же правилам, что и у
 * поставщика (FS-15): ключ выкройки не должен зависеть от того, кто её
 * построил.
 */
export function ownBaseProvenance(input: {
  /** Программа-якорь: рецепт изделия. */
  programId: string;
  /** Мерки, по которым построено, миллиметры. */
  measurements: Record<string, number>;
  /** Применённые параметры рецепта. */
  options?: Record<string, number>;
  /** Своя строка атрибуции — например, с названием изделия. */
  attribution?: string;
}): Provenance {
  const options = input.options ?? {};
  return {
    supplierId: OWN_BASE_SUPPLIER_ID,
    supplierVersion: KERNEL_VERSION,
    supplierDigest: KERNEL_VERSION,
    baseProgramId: input.programId,
    settingsDigest: canonicalSettingsDigest({
      programId: input.programId,
      measurements: input.measurements,
      options,
    }),
    delta: {},
    status: "corpus",
    attribution: input.attribution ?? ownBaseAttribution(),
  };
}
