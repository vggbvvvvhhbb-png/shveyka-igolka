import type { Metadata } from "next";
import { PageShell } from "@/components/ui";
import { IdeasClient } from "./ideas-client";

export const metadata: Metadata = {
  title: "Что сшить — Швейка",
  description:
    "Опишите, что хотите сшить, и получите несколько вариантов изделия со схемами и объяснением.",
};

/**
 * Подбор изделия.
 *
 * Человек описывает желание словами, а получает варианты: эскиз, параметры и
 * объяснение. Выбранный вариант потом строится в студии по меркам.
 */
export default function StudioIdeasPage() {
  return (
    <PageShell
      title="Что сшить"
      subtitle="Опишите желание — покажем варианты изделий"
      latin="Officina · Idea"
    >
      <div className="space-y-2 border-b border-hair pb-5">
        <p className="plate-label">Табл. XVII.3</p>
      </div>
      <IdeasClient />
    </PageShell>
  );
}
