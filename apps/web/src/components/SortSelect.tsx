"use client";

import { usePathname, useRouter } from "next/navigation";
import type { ChangeEvent } from "react";
import { useId } from "react";
import type { CatalogQuery } from "@/lib/pagination";

type SortOption = { value: string; label: string };

/**
 * Выбор сортировки каталога.
 *
 * Значение пишется в адресную строку, поэтому сортировку видно в ссылке
 * и она переживает перезагрузку страницы. Смена сортировки начинает
 * список заново — с первой страницы.
 */
export function SortSelect({
  value,
  query,
  options = [
    { value: "name", label: "По названию" },
    { value: "weight", label: "По весу" },
    { value: "difficulty", label: "По сложности" },
  ],
  basePath,
}: {
  value: string;
  query: CatalogQuery;
  options?: SortOption[];
  basePath?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const selectId = useId();

  function handleChange(event: ChangeEvent<HTMLSelectElement>) {
    const params = new URLSearchParams();

    for (const [key, item] of Object.entries(query)) {
      if (item) {
        params.set(key, item);
      }
    }

    params.set("sort", event.currentTarget.value);
    params.delete("page");

    const targetPath = basePath ?? pathname;
    router.push(`${targetPath}?${params.toString()}`, { scroll: false });
  }

  return (
    <div className="flex items-center gap-2">
      <label htmlFor={selectId} className="text-sm text-ink-3">
        Сортировка
      </label>
      <select
        id={selectId}
        value={value}
        onChange={handleChange}
        className="rounded-plate border border-hair-2 bg-paper-hi px-3 py-2 text-base text-ink transition-colors focus:border-green focus:ring-2 focus:ring-green/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green/20"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
