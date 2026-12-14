import Link from "next/link";
import { PageShell } from "@/components/ui";

export default function FabricNotFound() {
  return (
    <PageShell
      title="Ткань не найдена"
      subtitle="Такой ткани в каталоге нет. Возможно, ссылка устарела."
      latin="Non inventum · Textilia"
    >
      <div className="space-y-4 py-16 text-center max-w-xl mx-auto">
        <div className="space-y-2 border-b border-hair pb-5">
          <p className="plate-label">Табл. III</p>
        </div>

        <h1 className="text-2xl font-bold text-ink">Ткань не найдена</h1>
        <p className="text-ink-2">Такой ткани в каталоге нет. Возможно, ссылка устарела.</p>
        <Link
          href="/fabrics"
          className="inline-block rounded-plate border border-hair-2 px-4 py-2 text-base text-ink-2 transition-colors hover:bg-wash"
        >
          К каталогу тканей
        </Link>
      </div>
    </PageShell>
  );
}
