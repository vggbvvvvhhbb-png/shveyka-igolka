import { CardSkeleton } from "@/components/CardSkeleton";

export default function SeamDetailLoading() {
  return (
    <div role="status" aria-live="polite" className="space-y-8 max-w-3xl mx-auto">
      <span className="sr-only">Загрузка шва…</span>

      {/* Breadcrumbs */}
      <nav className="text-sm text-ink-3">
        <div className="h-4 w-40 rounded-plate bg-wash-2 animate-pulse inline-block" />
        <span className="inline-block mx-2 w-4" aria-hidden="true" />
        <div className="h-4 w-24 rounded-plate bg-wash-2 animate-pulse inline-block" />
        <span className="inline-block mx-2 w-4" aria-hidden="true" />
        <div className="h-4 w-48 rounded-plate bg-wash-2 animate-pulse inline-block" />
      </nav>

      {/* Title */}
      <div className="space-y-3">
        <div className="h-8 w-56 rounded-plate bg-wash-2 animate-pulse" />
        <div className="flex flex-wrap gap-2">
          <div className="h-8 w-32 rounded-full bg-wash-2 animate-pulse" />
          <div className="h-8 w-32 rounded-full bg-wash-2 animate-pulse" />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-6 w-6 rounded-full bg-wash-2 animate-pulse" />
          <div className="h-6 w-40 rounded bg-wash animate-pulse" />
        </div>
      </div>

      {/* AskShveykaButton */}
      <div className="h-12 w-72 rounded-plate bg-wash-2 animate-pulse" />

      {/* SeamDiagram */}
      <div className="aspect-video rounded-plate border border-hair bg-wash-2 animate-pulse" />

      {/* When to use */}
      <section className="space-y-2">
        <div className="h-6 w-36 rounded-plate bg-wash-2 animate-pulse" />
        <div className="h-4 w-full rounded bg-wash animate-pulse" />
        <div className="h-4 w-3/4 rounded bg-wash animate-pulse" />
      </section>

      {/* Machine settings */}
      <section className="rounded-plate border border-hair bg-paper p-6 space-y-3 animate-pulse">
        <div className="h-6 w-48 rounded-plate bg-wash-2" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="h-7 w-full rounded bg-wash" />
          <div className="h-7 w-full rounded bg-wash" />
          <div className="h-7 w-full rounded bg-wash" />
          <div className="h-7 w-full rounded bg-wash" />
          <div className="h-7 w-full rounded bg-wash" />
          <div className="h-7 w-full rounded bg-wash" />
        </div>
      </section>

      {/* Steps */}
      <section className="space-y-2">
        <div className="h-6 w-40 rounded-plate bg-wash-2 animate-pulse" />
        <div className="space-y-4">
          <CardSkeleton variant="seam" />
          <CardSkeleton variant="seam" />
          <CardSkeleton variant="seam" />
          <CardSkeleton variant="seam" />
        </div>
      </section>

      {/* Common mistakes */}
      <section className="space-y-2 animate-pulse">
        <div className="h-6 w-36 rounded-plate bg-wash-2" />
        <ul className="list-disc pl-5 space-y-2">
          <li>
            <div className="h-4 w-3/4 rounded bg-wash" />
          </li>
          <li>
            <div className="h-4 w-3/4 rounded bg-wash" />
          </li>
          <li>
            <div className="h-4 w-1/2 rounded bg-wash" />
          </li>
        </ul>
      </section>

      {/* Variants */}
      <section className="space-y-2 animate-pulse">
        <div className="h-6 w-24 rounded-plate bg-wash-2" />
        <CardSkeleton variant="seam" />
      </section>

      {/* RelatedLinks - два блока */}
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="h-5 w-32 rounded-plate bg-wash-2 animate-pulse" />
          <div className="space-y-2">
            <CardSkeleton variant="fabric" />
            <CardSkeleton variant="fabric" />
          </div>
        </div>
        <div className="space-y-2">
          <div className="h-5 w-32 rounded-plate bg-wash-2 animate-pulse" />
          <div className="space-y-2">
            <CardSkeleton variant="project" />
            <CardSkeleton variant="project" />
          </div>
        </div>
      </div>

      {/* Back link */}
      <div className="pt-4">
        <div className="h-5 w-36 rounded-plate bg-wash-2 animate-pulse inline-block" />
      </div>
    </div>
  );
}
