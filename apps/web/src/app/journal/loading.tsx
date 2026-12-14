import { CardSkeleton } from "@/components/CardSkeleton";

export default function JournalLoading() {
  return (
    <div role="status" aria-live="polite" className="space-y-8 max-w-3xl mx-auto">
      <span className="sr-only">Загрузка журнала шитья…</span>

      <div className="space-y-2 border-b border-hair pb-5">
        <div className="h-5 w-20 rounded-plate bg-wash-2 animate-pulse" />
        <div className="mt-4 h-12 w-56 rounded-plate bg-wash-2 animate-pulse" />
      </div>

      <section className="grid gap-3 sm:grid-cols-3">
        <CardSkeleton variant="project" />
        <CardSkeleton variant="project" />
        <CardSkeleton variant="project" />
      </section>

      <section className="space-y-3">
        <div className="h-6 w-32 rounded-plate bg-wash-2 animate-pulse" />
        <div className="flex h-32 items-end gap-1">
          <div className="flex-1 h-10 rounded-t bg-wash-2 animate-pulse" />
          <div className="flex-1 h-20 rounded-t bg-wash-2 animate-pulse" />
          <div className="flex-1 h-14 rounded-t bg-wash-2 animate-pulse" />
          <div className="flex-1 h-8 rounded-t bg-wash-2 animate-pulse" />
          <div className="flex-1 h-16 rounded-t bg-wash-2 animate-pulse" />
          <div className="flex-1 h-24 rounded-t bg-wash-2 animate-pulse" />
          <div className="flex-1 h-12 rounded-t bg-wash-2 animate-pulse" />
          <div className="flex-1 h-18 rounded-t bg-wash-2 animate-pulse" />
          <div className="flex-1 h-10 rounded-t bg-wash-2 animate-pulse" />
          <div className="flex-1 h-22 rounded-t bg-wash-2 animate-pulse" />
          <div className="flex-1 h-14 rounded-t bg-wash-2 animate-pulse" />
          <div className="flex-1 h-16 rounded-t bg-wash-2 animate-pulse" />
        </div>
      </section>

      <CardSkeleton variant="project" />
      <CardSkeleton variant="project" />
    </div>
  );
}
