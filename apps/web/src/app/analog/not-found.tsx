import Link from "next/link";
import { PageShell } from "@/components/ui";

export default function AnalogNotFound() {
  return (
    <PageShell
      title="Страница не найдена"
      subtitle="Такой страницы подбора аналогов нет"
      latin="Non inventum · Analogum"
    >
      <div className="space-y-4 py-16 text-center max-w-xl mx-auto">
        <div className="space-y-2 border-b border-hair pb-5">
          <p className="plate-label">Табл. X</p>
        </div>

        <h1 className="text-2xl font-bold text-ink">Страница не найдена</h1>
        <p className="text-ink-2">Такой страницы подбора аналогов нет.</p>
        <Link
          href="/analog"
          className="inline-block rounded-plate border border-hair-2 px-4 py-2 text-base text-ink-2 transition-colors hover:bg-wash"
        >
          К подбору аналогов
        </Link>
      </div>
    </PageShell>
  );
}
