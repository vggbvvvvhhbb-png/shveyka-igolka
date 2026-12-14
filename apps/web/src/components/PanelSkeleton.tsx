"use client";

/**
 * Скелеты для панелей студии на время загрузки данных.
 *
 * Повторяют структуру настоящих панелей: заголовки, списки, строки текста.
 * Покачивание задаёт animate-pulse.
 */

export function MaterialsPanelSkeleton() {
  return (
    <div className="space-y-4 animate-pulse" role="status" aria-live="polite" aria-label="Загрузка лекал…">
      {["main", "lining", "interfacing"].map((material) => (
        <section key={material} className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="h-5 w-24 rounded bg-wash-2" />
            <div className="h-3 w-20 rounded bg-wash" />
          </div>
          <ul className="space-y-1">
            {Array.from({ length: 3 }).map((_, i) => (
              <li key={i} className="flex flex-wrap items-baseline justify-between gap-2 border-t border-hair pt-1">
                <div className="h-4 w-40 rounded bg-wash" />
                <div className="h-3 w-24 rounded bg-wash" />
                <div className="h-4 w-12 rounded bg-wash" />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function SewingPanelSkeleton() {
  return (
    <div className="space-y-4 animate-pulse" role="status" aria-live="polite" aria-label="Загрузка пошива…">
      {/* Усадка ткани */}
      <div className="rounded-plate border border-gold bg-gold-wash p-3">
        <div className="h-5 w-32 rounded bg-wash-2" />
        <div className="mt-1 h-3 w-full rounded bg-wash" />
      </div>

      {/* Какая ткань нужна */}
      <section className="space-y-1">
        <div className="h-5 w-32 rounded bg-wash-2" />
        <div className="h-3 w-full rounded bg-wash" />
        <div className="h-3 w-full rounded bg-wash" />
      </section>

      {/* Порядок сборки */}
      <section className="space-y-2">
        <div className="h-5 w-32 rounded bg-wash-2" />
        <ol className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <li key={i} className="space-y-1 border-t border-hair pt-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="h-5 w-48 rounded bg-wash-2" />
                <div className="h-3 w-16 rounded bg-wash" />
              </div>
              <div className="h-3 w-full rounded bg-wash" />
              <div className="h-3 w-3/4 rounded bg-wash" />
              <div className="h-3 w-full rounded bg-wash" />
              <div className="h-3 w-2/3 rounded bg-wash" />
            </li>
          ))}
        </ol>
      </section>

      {/* Швы по рёбрам */}
      <details className="rounded-plate border border-hair bg-paper-hi p-3">
        <summary className="h-5 w-32 rounded bg-wash-2" />
        <div className="mt-2 space-y-2">
          <div className="h-3 w-full rounded bg-wash" />
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i}>
              <div className="h-4 w-32 rounded bg-wash-2" />
              <ul className="text-xs text-ink-3">
                {Array.from({ length: 2 }).map((_, j) => (
                  <li key={j} className="h-3 w-full rounded bg-wash" />
                ))}
              </ul>
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}

export function MethodologyPanelSkeleton() {
  return (
    <div className="space-y-4 animate-pulse" role="status" aria-live="polite" aria-label="Загрузка методики…">
      <section className="space-y-1">
        <div className="h-5 w-32 rounded bg-wash-2" />
        <div className="h-3 w-full rounded bg-wash" />
      </section>

      <section className="space-y-2">
        <div className="h-5 w-32 rounded bg-wash-2" />
        <ul className="space-y-1">
          {Array.from({ length: 4 }).map((_, i) => (
            <li key={i} className="flex flex-wrap items-baseline justify-between gap-2 border-t border-hair pt-1">
              <div className="h-4 w-40 rounded bg-wash" />
              <div className="h-3 w-48 rounded bg-wash" />
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-1">
        <div className="h-5 w-32 rounded bg-wash-2" />
        <div className="h-3 w-full rounded bg-wash" />
      </section>

      <section className="space-y-1">
        <div className="h-5 w-32 rounded bg-wash-2" />
        <ul className="space-y-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <li key={i} className="space-y-1">
              <div className="h-3 w-full rounded bg-wash" />
              <div className="h-4 w-full rounded bg-wash" />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function SeamGraphInspectorSkeleton() {
  return (
    <div className="space-y-4 animate-pulse" role="status" aria-live="polite" aria-label="Загрузка графа швов…">
      <div className="h-3 w-full rounded bg-wash" />
      <div className="space-y-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <details key={i} className="rounded-plate border border-hair bg-paper-hi p-3">
            <summary className="flex items-baseline justify-between gap-2 cursor-pointer">
              <div className="h-4 w-32 font-mono bg-wash rounded" />
              <div className="h-3 w-16 rounded bg-wash" />
            </summary>
            <div className="mt-2 space-y-1 text-xs text-ink-2">
              <div className="h-3 w-full rounded bg-wash" />
              <div className="h-3 w-full rounded bg-wash" />
              <div className="h-3 w-full rounded bg-wash" />
              <div className="h-3 w-full rounded bg-wash" />
              <div className="h-3 w-full rounded bg-wash" />
              <div className="h-3 w-full rounded bg-wash" />
              <div className="h-3 w-3/4 rounded bg-wash font-mono" />
            </div>
          </details>
        ))}
      </div>
      <details className="mt-4 rounded-plate border border-hair bg-paper-hi p-3">
        <summary className="h-5 w-32 rounded bg-wash-2" />
        <div className="mt-2 text-xs text-ink-2">
          <div className="h-3 w-full rounded bg-wash" />
          <ul className="list-disc list-inside mt-1 space-y-1">
            {Array.from({ length: 3 }).map((_, i) => (
              <li key={i} className="h-3 w-full rounded bg-wash" />
            ))}
          </ul>
          <div className="mt-2 h-3 w-1/2 rounded bg-wash" />
        </div>
      </details>
    </div>
  );
}