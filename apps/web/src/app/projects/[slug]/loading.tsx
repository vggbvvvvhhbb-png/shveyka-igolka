import { CardSkeleton } from "@/components/CardSkeleton";

export default function ProjectDetailLoading() {
  return (
    <div role="status" aria-live="polite" className="space-y-8 max-w-3xl mx-auto">
      <span className="sr-only">Загрузка проекта…</span>

      {/* Breadcrumbs */}
      <nav className="text-sm text-ink-3">
        <div className="h-4 w-40 rounded-plate bg-wash-2 animate-pulse inline-block" />
        <span className="inline-block mx-2 w-4" aria-hidden="true" />
        <div className="h-4 w-32 rounded-plate bg-wash-2 animate-pulse inline-block" />
        <span className="inline-block mx-2 w-4" aria-hidden="true" />
        <div className="h-4 w-48 rounded-plate bg-wash-2 animate-pulse inline-block" />
      </nav>

      {/* Title */}
      <div className="space-y-3">
        <div className="h-8 w-56 rounded-plate bg-wash-2 animate-pulse" />
        <div className="flex flex-wrap gap-2">
          <div className="h-8 w-32 rounded-full bg-wash-2 animate-pulse" />
          <div className="h-8 w-40 rounded-full bg-wash-2 animate-pulse" />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-6 w-6 rounded-full bg-wash-2 animate-pulse" />
          <div className="h-6 w-40 rounded bg-wash animate-pulse" />
        </div>
      </div>

      {/* AskShveykaButton + match link */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="h-12 w-64 rounded-plate bg-wash-2 animate-pulse" />
        <div className="h-12 w-40 rounded-plate bg-wash-2 animate-pulse" />
      </div>

      {/* Materials */}
      <section className="rounded-plate border border-hair bg-paper p-6 space-y-3 animate-pulse">
        <div className="h-6 w-24 rounded-plate bg-wash-2" />
        <div className="h-4 w-full rounded bg-wash" />
        <div className="h-4 w-3/4 rounded bg-wash" />
        <ul className="list-disc pl-5 space-y-1">
          <li>
            <div className="h-4 w-2/3 rounded bg-wash" />
          </li>
          <li>
            <div className="h-4 w-1/2 rounded bg-wash" />
          </li>
        </ul>
      </section>

      {/* Seam allowances */}
      <section className="rounded-plate border border-hair bg-paper p-6 space-y-3 animate-pulse">
        <div className="h-6 w-40 rounded-plate bg-wash-2" />
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div className="h-5 w-full rounded bg-wash" />
          <div className="h-5 w-full rounded bg-wash" />
          <div className="h-5 w-full rounded bg-wash" />
          <div className="h-5 w-full rounded bg-wash" />
          <div className="h-5 w-full rounded bg-wash" />
          <div className="h-5 w-full rounded bg-wash" />
          <div className="h-5 w-full rounded bg-wash" />
          <div className="h-5 w-full rounded bg-wash" />
          <div className="h-5 w-full rounded bg-wash" />
          <div className="h-5 w-full rounded bg-wash" />
        </div>
      </section>

      {/* Required seams */}
      <section className="space-y-2 animate-pulse">
        <div className="h-6 w-40 rounded-plate bg-wash-2" />
        <ul className="space-y-2">
          <li>
            <div className="h-5 w-2/3 rounded bg-wash" />
          </li>
          <li>
            <div className="h-5 w-3/4 rounded bg-wash" />
          </li>
          <li>
            <div className="h-5 w-1/2 rounded bg-wash" />
          </li>
        </ul>
      </section>

      {/* Steps */}
      <section className="space-y-2">
        <div className="h-6 w-40 rounded-plate bg-wash-2 animate-pulse" />
        <div className="space-y-5">
          <CardSkeleton variant="project" />
          <CardSkeleton variant="project" />
          <CardSkeleton variant="project" />
          <CardSkeleton variant="project" />
          <CardSkeleton variant="project" />
        </div>
      </section>

      {/* Final checklist */}
      <section className="space-y-2 animate-pulse">
        <div className="h-6 w-36 rounded-plate bg-wash-2" />
        <div className="space-y-2">
          <div className="h-5 w-full rounded-plate border border-hair bg-wash" />
          <div className="h-5 w-full rounded-plate border border-hair bg-wash" />
          <div className="h-5 w-full rounded-plate border border-hair bg-wash" />
        </div>
      </section>

      {/* Recommended fabrics */}
      <section className="space-y-2 animate-pulse">
        <div className="h-6 w-32 rounded-plate bg-wash-2" />
        <ul className="space-y-2">
          <li>
            <div className="h-5 w-2/3 rounded bg-wash" />
          </li>
          <li>
            <div className="h-5 w-3/4 rounded bg-wash" />
          </li>
          <li>
            <div className="h-5 w-1/2 rounded bg-wash" />
          </li>
        </ul>
      </section>

      {/* Back link */}
      <div className="pt-4">
        <div className="h-5 w-36 rounded-plate bg-wash-2 animate-pulse inline-block" />
      </div>
    </div>
  );
}
