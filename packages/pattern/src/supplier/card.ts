import { readRegistry } from "@shveyka/core/registry/registry";

/**
 * Карточка поставщика из реестра: версия, digest, лицензия.
 *
 * Версия поставщика — часть нашего продукта (§1.4-3), а не строчка в
 * `package.json`: меняется она только через протокол решений и реестр. Читать
 * её надо в одном месте, иначе бейдж, provenance и реестр разойдутся.
 */
export type SupplierCard = {
  /** Идентификатор поставщика. */
  id: string;
  /** Имя для человека: «FreeSewing». */
  name: string;
  /** Версия: «4.10.2». */
  version: string | null;
  /** Digest зафиксированного пакета. */
  digest: string | null;
  /** Лицензия на код: «MIT». */
  licenseCode: string | null;
};

/**
 * Карточка поставщика по идентификатору.
 *
 * Отсутствие карточки — не повод подставлять значения по умолчанию: поставщик
 * без карточки не подключается (инвариант 9).
 */
export function supplierCard(id: string): SupplierCard | undefined {
  const registry = readRegistry<{
    suppliers: Array<{
      id: string;
      name?: string;
      version: string | null;
      digest?: string | null;
      licenseCode?: string | null;
    }>;
  }>("suppliers.json");
  const card = registry.suppliers.find((supplier) => supplier.id === id);
  if (!card) return undefined;
  return {
    id: card.id,
    name: card.name ?? card.id,
    version: card.version,
    digest: card.digest ?? null,
    licenseCode: card.licenseCode ?? null,
  };
}
