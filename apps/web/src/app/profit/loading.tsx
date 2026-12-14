import { CardSkeleton } from "@/components/CardSkeleton";

export default function ProfitLoading() {
  return (
    <div role="status" aria-live="polite" className="space-y-6 max-w-3xl mx-auto">
      <span className="sr-only">Загрузка калькулятора выгоды…</span>

      <div className="space-y-2 border-b border-hair pb-5">
        <div className="h-5 w-20 rounded-plate bg-wash-2 animate-pulse" />
        <div className="mt-4 h-10 w-56 rounded-plate bg-wash-2 animate-pulse" />
      </div>

      <CardSkeleton variant="seam" />
      <CardSkeleton variant="seam" />
      <CardSkeleton variant="seam" />
      <div className="h-12 w-full rounded-plate bg-wash-2 animate-pulse" />
      <CardSkeleton variant="seam" />
    </div>
  );
}
