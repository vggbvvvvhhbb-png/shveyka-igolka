import { CardSkeleton } from "@/components/CardSkeleton";
import { PAGE_SIZE } from "@/lib/pagination";

export default function SeamsLoading() {
  return (
    <div role="status" aria-live="polite" className="space-y-6">
      <span className="sr-only">Загрузка каталога швов…</span>

      <div className="space-y-2 border-b border-hair pb-5">
        <div className="h-5 w-20 rounded-plate bg-wash-2 animate-pulse" />
        <div className="mt-4 h-10 w-48 rounded-plate bg-wash-2 animate-pulse" />
        <div className="mt-3 h-4 w-36 rounded bg-wash animate-pulse" />
      </div>

      <div className="h-10 w-full rounded-plate bg-wash-2 animate-pulse" />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: PAGE_SIZE }).map((_, index) => (
          <CardSkeleton key={index} variant="seam" />
        ))}
      </div>

      <div className="h-12 w-full rounded-plate bg-wash-2 animate-pulse" />
    </div>
  );
}
