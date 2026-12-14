"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { buildPageHref, type CatalogQuery } from "@/lib/pagination";

type PaginationProps = {
  /** Номер текущей страницы, начиная с 1. */
  page: number;
  /** Сколько страниц всего. */
  totalPages: number;
  /** Фильтры каталога: переносятся из ссылки в ссылку. */
  query: CatalogQuery;
  /** Раздел каталога. */
  basePath?: string;
};

/**
 * Навигация по страницам каталога.
 *
 * Ссылки сохраняют текущие фильтры. Если фильтры изменились, номер
 * страницы сбрасывается на первый: иначе после смены фильтра человек
 * оказался бы на странице, которой для нового набора уже нет.
 */
export function Pagination({ page, totalPages, query, basePath = "/fabrics" }: PaginationProps) {
  const router = useRouter();

  const filtersSignature = JSON.stringify(query);
  const previousFilters = useRef(filtersSignature);

  useEffect(() => {
    if (previousFilters.current === filtersSignature) {
      return;
    }
    previousFilters.current = filtersSignature;

    if (page <= 1) {
      return;
    }

    router.replace(buildPageHref(basePath, query, 1), { scroll: false });
  }, [filtersSignature, page, basePath, query, router]);

  if (totalPages <= 1) {
    return null;
  }

  const hasPrevious = page > 1;
  const hasNext = page < totalPages;

  const linkClass =
    "inline-flex items-center rounded-plate border border-hair-2 px-3 py-1.5 text-sm text-ink-2 transition-colors hover:bg-wash focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hair-2";
  const activeClass =
    "inline-flex items-center rounded-plate bg-thread px-3 py-1.5 text-sm text-paper-hi cursor-default";
  const disabledClass =
    "inline-flex items-center rounded-plate border border-hair px-3 py-1.5 text-sm text-ink-3 cursor-not-allowed";

  /** Страницы для отображения: текущая ±2, первая и последняя. */
  function visiblePages(): (number | "ellipsis")[] {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }

    const pages: (number | "ellipsis")[] = [1];
    const start = Math.max(2, page - 2);
    const end = Math.min(totalPages - 1, page + 2);

    if (start > 2) pages.push("ellipsis");
    for (let i = start; i <= end; i++) pages.push(i);
    if (end < totalPages - 1) pages.push("ellipsis");
    pages.push(totalPages);

    return pages;
  }

  return (
    <nav
      aria-label="Постраничная навигация"
      className="flex flex-col items-center gap-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <div
        className="flex flex-wrap items-center justify-center gap-1.5"
        role="navigation"
        aria-label="Страницы"
      >
        {hasPrevious ? (
          <Link
            href={buildPageHref(basePath, query, page - 1)}
            className={linkClass}
            aria-label="Предыдущая страница"
          >
            ← Назад
          </Link>
        ) : (
          <span className={disabledClass} aria-hidden="true">
            ← Назад
          </span>
        )}

        {visiblePages().map((p, idx) =>
          p === "ellipsis" ? (
            <span key={`ellipsis-${idx}`} className="px-2 text-ink-3" aria-hidden="true">
              …
            </span>
          ) : p === page ? (
            <span key={p} className={activeClass} aria-current="page" aria-label={`Страница ${p}`}>
              {p}
            </span>
          ) : (
            <Link
              key={p}
              href={buildPageHref(basePath, query, p)}
              className={linkClass}
              aria-label={`Страница ${p}`}
            >
              {p}
            </Link>
          )
        )}

        {hasNext ? (
          <Link
            href={buildPageHref(basePath, query, page + 1)}
            className={linkClass}
            aria-label="Следующая страница"
          >
            Вперёд →
          </Link>
        ) : (
          <span className={disabledClass} aria-hidden="true">
            Вперёд →
          </span>
        )}
      </div>

      <span className="text-sm text-ink-3 hidden sm:inline" aria-live="polite">
        Страница {page} из {totalPages}
      </span>
    </nav>
  );
}
