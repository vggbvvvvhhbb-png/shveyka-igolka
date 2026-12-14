import { CardSkeleton } from "@/components/CardSkeleton";

export default function HomeLoading() {
  return (
    <div role="status" aria-live="polite" className="space-y-6 max-w-5xl mx-auto px-4">
      <span className="sr-only">Загрузка главной страницы…</span>

      <div className="space-y-2 border-b border-hair pb-5">
        <div className="h-5 w-20 rounded-plate bg-wash-2 animate-pulse" />
        <div className="mt-4 h-12 w-64 rounded-plate bg-wash-2 animate-pulse" />
        <div className="mt-3 h-4 w-72 rounded bg-wash animate-pulse" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <CardSkeleton variant="fabric" />
        <CardSkeleton variant="seam" />
        <CardSkeleton variant="project" />
      </div>

      <div className="h-40 w-full rounded-plate border border-hair bg-wash-2 animate-pulse" />

      <CardSkeleton variant="fabric" />
      <CardSkeleton variant="seam" />
      <CardSkeleton variant="project" />
    </div>
  );
}
