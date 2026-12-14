"use client";

import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { useState, useEffect, useCallback, useId } from "react";
import { inputCls } from "@/components/ui";

const categoryOptions = [
  { value: "", label: "Все категории" },
  { value: "natural", label: "Натуральные" },
  { value: "synthetic", label: "Синтетические" },
  { value: "blend", label: "Смесовые" },
];

const weightOptions = [
  { value: "", label: "Любой вес" },
  { value: "light", label: "Лёгкая" },
  { value: "medium", label: "Средняя" },
  { value: "heavy", label: "Тяжёлая" },
  { value: "very_heavy", label: "Очень тяжёлая" },
];

const stretchOptions = [
  { value: "", label: "Любая растяжимость" },
  { value: "none", label: "Нет" },
  { value: "low", label: "Низкая" },
  { value: "medium", label: "Средняя" },
  { value: "high", label: "Высокая" },
];

const selectCls =
  "rounded-plate border border-hair-2 bg-paper-hi px-3 py-2 text-base text-ink transition-colors focus:border-green focus:ring-2 focus:ring-green/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green/20";

export function FabricFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [q, setQ] = useState(searchParams.get("q") ?? "");
  const searchId = useId();
  const categoryId = useId();
  const weightId = useId();
  const stretchId = useId();

  const category = searchParams.get("category") ?? "";
  const weight = searchParams.get("weight") ?? "";
  const stretch = searchParams.get("stretch") ?? "";

  const hasFilters = Boolean(category || weight || stretch || q);

  const updateParams = useCallback(
    (updates: Record<string, string>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(updates)) {
        if (value) {
          params.set(key, value);
        } else {
          params.delete(key);
        }
      }
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [searchParams, router, pathname]
  );

  // Debounced search input (300ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      const currentQ = searchParams.get("q") ?? "";
      if (q !== currentQ) {
        updateParams({ q });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [q, searchParams, updateParams]);

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:flex-wrap">
      <div className="flex-1 min-w-[12rem]">
        <label htmlFor={searchId} className="sr-only">
          Поиск по названию
        </label>
        <input
          id={searchId}
          type="search"
          value={q}
          onChange={(e) => setQ((e.currentTarget as unknown as HTMLInputElement).value)}
          placeholder="Найти ткань…"
          className={inputCls}
        />
      </div>

      <div className="flex gap-3 flex-wrap">
        <label htmlFor={categoryId} className="sr-only">
          Категория
        </label>
        <select
          id={categoryId}
          value={category}
          onChange={(e) =>
            updateParams({ category: (e.currentTarget as unknown as HTMLSelectElement).value })
          }
          className={selectCls}
        >
          {categoryOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>

        <label htmlFor={weightId} className="sr-only">
          Вес
        </label>
        <select
          id={weightId}
          value={weight}
          onChange={(e) =>
            updateParams({ weight: (e.currentTarget as unknown as HTMLSelectElement).value })
          }
          className={selectCls}
        >
          {weightOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>

        <label htmlFor={stretchId} className="sr-only">
          Растяжимость
        </label>
        <select
          id={stretchId}
          value={stretch}
          onChange={(e) =>
            updateParams({ stretch: (e.currentTarget as unknown as HTMLSelectElement).value })
          }
          className={selectCls}
        >
          {stretchOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      {hasFilters && (
        <button
          onClick={() => {
            setQ("");
            router.replace(pathname, { scroll: false });
          }}
          className="rounded-plate border border-hair-2 px-4 py-2 text-base text-ink-2 hover:bg-wash transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hair-2"
        >
          Сбросить фильтры
        </button>
      )}
    </div>
  );
}
