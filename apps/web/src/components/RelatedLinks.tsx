import Link from "next/link";
import type { LinkItem } from "@shveyka/core";

/**
 * Блок связей каталога: «с этой тканью шьют», «где применяется шов» и т.п.
 *
 * Пустой список — блока нет вовсе: пустой раздел только шумит.
 * Оформление как карточка-плита с заголовком-счётчиком.
 */
export function RelatedLinks({ title, items }: { title: string; items: readonly LinkItem[] }) {
  if (items.length === 0) return null;

  return (
    <section className="rounded-plate border border-hair bg-paper-hi p-5" aria-label={title}>
      <div className="flex items-baseline justify-between gap-3 mb-3">
        <h2 className="text-xl font-semibold text-ink">{title}</h2>
        <span className="font-latin text-sm italic text-ink-3">{items.length}</span>
      </div>
      <ul className="flex flex-wrap gap-2">
        {items.map((item) => (
          <li key={item.slug}>
            <Link
              href={item.href}
              className="inline-flex items-center gap-1.5 rounded-plate border border-hair-2 px-3 py-1.5 text-sm text-ink-2 transition-colors hover:bg-wash hover:border-hair focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hair-2"
            >
              {item.name}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
