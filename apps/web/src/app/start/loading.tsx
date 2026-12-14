export default function StartLoading() {
  return (
    <div role="status" aria-live="polite" className="max-w-2xl mx-auto space-y-8">
      <span className="sr-only">Загрузка страницы «С чего начать»…</span>

      {/* Header */}
      <div className="space-y-2 border-b border-hair pb-5">
        <div className="h-5 w-16 rounded-plate bg-wash-2 animate-pulse" />
        <div className="h-12 w-56 rounded-plate bg-wash-2 animate-pulse" />
        <div className="h-4 w-64 rounded bg-wash animate-pulse" />
        <div className="mt-3 h-5 w-72 rounded bg-wash animate-pulse" />
      </div>

      {/* Form */}
      <div className="rounded-plate border border-hair bg-paper-hi p-6 space-y-5 animate-pulse">
        <div className="space-y-2">
          <div className="h-4 w-28 rounded-plate bg-wash-2" />
          <div className="h-10 w-full rounded-plate bg-wash-2" />
        </div>
        <div className="space-y-2">
          <div className="h-4 w-32 rounded-plate bg-wash-2" />
          <div className="h-10 w-full rounded-plate bg-wash-2" />
        </div>
        <div className="space-y-2">
          <div className="h-4 w-36 rounded-plate bg-wash-2" />
          <div className="h-10 w-full rounded-plate bg-wash-2" />
        </div>
        <div className="h-10 w-32 rounded-plate bg-wash-2" />
      </div>

      {/* Recommendation section */}
      <div className="space-y-4 animate-pulse">
        <div className="h-6 w-24 rounded-plate bg-wash-2" />
        <div className="rounded-plate border border-hair bg-paper-hi p-6 space-y-3">
          <div className="h-4 w-full rounded bg-wash" />
          <div className="h-4 w-3/4 rounded bg-wash" />
          <div className="h-4 w-full rounded bg-wash" />
          <div className="h-4 w-1/2 rounded bg-wash" />
          <div className="h-4 w-2/3 rounded bg-wash" />
        </div>
      </div>
    </div>
  );
}
