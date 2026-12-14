import Link from "next/link";
import { PageShell } from "@/components/ui";

export default function SeamNotFound() {
  return (
    <PageShell
      title="Шов не найден"
      subtitle="Такого шва в каталоге нет. Возможно, ссылка устарела."
      latin="Non inventum · Stitches"
    >
      <div className="space-y-4 py-16 text-center max-w-xl mx-auto">
        <div className="space-y-2 border-b border-hair pb-5">
          <p className="plate-label">Табл. IV</p>
        </div>

        <h1 className="text-2xl font-bold text-ink">Шов не найден</h1>
        <p className="text-ink-2">Такого шва в каталоге нет. Возможно, ссылка устарела.</p>
        <Link
          href="/seams"
          className="inline-block rounded-plate border border-hair-2 px-4 py-2 text-base text-ink-2 transition-colors hover:bg-wash"
        >
          К каталогу швов
        </Link>
      </div>
    </PageShell>
  );
}
