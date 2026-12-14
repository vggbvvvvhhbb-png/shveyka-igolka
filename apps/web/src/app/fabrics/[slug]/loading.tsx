import { FabricPassportSkeleton } from "@/components/FabricPassportSkeleton";
import { CardSkeleton } from "@/components/CardSkeleton";

export default function FabricDetailLoading() {
  return (
    <div role="status" aria-live="polite" className="space-y-8">
      <span className="sr-only">Загрузка паспорта ткани…</span>

      {/* Breadcrumbs */}
      <nav className="text-sm text-ink-3">
        <div className="h-4 w-40 rounded-plate bg-wash-2 animate-pulse inline-block" />
        <span className="inline-block mx-2 w-4" aria-hidden="true" />
        <div className="h-4 w-32 rounded-plate bg-wash-2 animate-pulse inline-block" />
        <span className="inline-block mx-2 w-4" aria-hidden="true" />
        <div className="h-4 w-48 rounded-plate bg-wash-2 animate-pulse inline-block" />
      </nav>

      {/* Паспорт ткани */}
      <FabricPassportSkeleton />

      {/* AskShveykaButton */}
      <div className="h-12 w-64 rounded-plate bg-wash-2 animate-pulse" />

      {/* RelatedLinks - два блока */}
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="h-5 w-32 rounded-plate bg-wash-2 animate-pulse" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <CardSkeleton variant="seam" />
            <CardSkeleton variant="seam" />
          </div>
        </div>
        <div className="space-y-2">
          <div className="h-5 w-32 rounded-plate bg-wash-2 animate-pulse" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
