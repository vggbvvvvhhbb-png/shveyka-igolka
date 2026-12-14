import Link from "next/link";
import { PageShell } from "@/components/ui";

export default function TruthNotFound() {
  return (
    <PageShell
      title="Страница не найдена"
      subtitle="Такой страницы в витрине правды нет"
      latin="Non inventum · Veritas"
    >
      <div className="space-y-4 py-16 text-center max-w-xl mx-auto">
        <div className="space-y-2 border-b border-hair pb-5">
          <p className="plate-label">Табл. XVI</p>
        </div>

        <h1 className="text-2xl font-bold text-ink">Страница не найдена</h1>
        <p className="text-ink-2">Такой страницы в витрине правды нет.</p>
        <Link
          href="/truth"
          className="inline-block rounded-plate border border-hair-2 px-4 py-2 text-base text-ink-2 transition-colors hover:bg-wash"
        >
          К витрине правды
        </Link>
      </div>
    </PageShell>
  );
}
