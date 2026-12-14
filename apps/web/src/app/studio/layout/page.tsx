import type { Metadata } from "next";
import { PageShell } from "@/components/ui";
import { LayoutClient } from "./layout-client";

export const metadata: Metadata = {
  title: "Раскладка выкройки — Швейка",
  description:
    "Сколько ткани нужно на изделие: детали раскладываются по рулону с учётом долевой, метраж сверяется с калькулятором.",
};

/**
 * Раскладка выкроек.
 *
 * Отдельная страница от студии: там чертёж, а здесь — полотно. Детали
 * раскладываются по рулону с учётом долевой, и рядом видно, сколько ткани
 * нужно по расчёту и сколько по норме калькулятора.
 */
export default function StudioLayoutPage() {
  return (
    <PageShell
      title="Раскладка"
      subtitle="Детали на полотне: сколько ткани взять и как кроить"
      latin="Officina · Planum"
    >
      <div className="space-y-2 border-b border-hair pb-5">
        <p className="plate-label">Табл. XVII.2</p>
      </div>
      <LayoutClient />
    </PageShell>
  );
}
