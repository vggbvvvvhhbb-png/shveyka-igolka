import { readRegistry } from "@shveyka/core/registry/registry";
import { coverageVerdict, type CoverageInfo } from "./coverage";

/**
 * Покрытие графом швов по формам поставщика.
 *
 * Источник — реестр `registry/graph-coverage.json`: числа там измерены
 * пробником, и в коде их нет. Здесь только читаем и переводим в словарь
 * для интерфейса.
 *
 * Читать реестр можно только на сервере: файл лежит на диске, а браузеру
 * он недоступен. Поэтому клиент получает готовые числа из ответа API.
 */

/** Запись реестра: измеренный факт по одной форме. */
type CoverageEntry = {
  /** Доля деталей, пришитых к чему-то. */
  coverage: number;
  /** Статус прогона: `passed`, `partial` или `unverified`. */
  status: string;
  /** Что измерено — словами прогона. */
  note: string;
  /** Деталей в изделии всего. */
  pieces: number;
  /** Сколько деталей связано швами. */
  attached: number;
};

/** Реестр покрытия графом швов. */
export type CoverageRegistry = {
  version: string;
  updatedAt: string;
  generator: string;
  generatorStatus: string;
  note: string;
  garments: Record<string, CoverageEntry>;
};

/** Реестр покрытия: читается с диска. */
export function graphCoverageRegistry(): CoverageRegistry {
  return readRegistry<CoverageRegistry>("graph-coverage.json");
}

/**
 * Покрытие по всем формам поставщика.
 *
 * Ключ — идентификатор шаблона («brian»), а не ключ реестра: так список
 * совпадает с тем, что студия предлагает человеку.
 */
export function supplierCoverages(): Record<string, CoverageInfo> {
  const registry = graphCoverageRegistry();
  const result: Record<string, CoverageInfo> = {};
  for (const [key, entry] of Object.entries(registry.garments)) {
    const separator = key.indexOf(":");
    const templateId = separator < 0 ? key : key.slice(separator + 1);
    result[templateId] = {
      key,
      coverage: entry.coverage,
      pieces: entry.pieces,
      attached: entry.attached,
      verdict: coverageVerdict(entry.coverage),
      note: entry.note,
    };
  }
  return result;
}

/**
 * Покрытие одной формы.
 *
 * `null` — в реестре нет записи: сказать «проверено» мы не можем, и
 * «проверить нечем» тут было бы выдумкой. Тогда статус остаётся
 * «не измерено».
 */
export function supplierCoverage(templateId: string): CoverageInfo | null {
  return supplierCoverages()[templateId] ?? null;
}
