import type { Metadata } from "next";
import { href } from "@shveyka/core";
import { PageShell, btnGhostCls } from "@/components/ui";
import { StudioClient } from "./studio-client";
import { SupplierStudio } from "./supplier-studio";

export const metadata: Metadata = {
  title: "Студия выкроек — Швейка",
  description: "Постройте выкройку по своим меркам и скачайте PDF для печати в масштабе 1:1.",
};

/**
 * Студия выкроек.
 *
 * Мерки → чертёж → PDF 1:1, а рядом — чат с ходом работы агентов: план,
 * проверка контролёра и правки. По клику на замечание подсвечивается деталь
 * на чертеже.
 *
 * Две основы: своя база (рецепты каталога) и формы поставщика (словарь мерок
 * поставщика). Обе показывают бейдж происхождения — чья это форма.
 */
export default function StudioPage() {
  return (
    <PageShell
      title="Студия выкроек"
      subtitle="Своими словами или по меркам → чертёж → PDF для печати в масштабе 1:1"
      latin="Officina · Patternum"
    >
      <div className="space-y-2 border-b border-hair pb-5">
        <p className="plate-label">Табл. XVII</p>
      </div>

      <StudioClient />
      <div className="mt-8">
        <SupplierStudio />
      </div>
      <div className="mt-8">
        <a className={btnGhostCls} href={href("studioMockup")}>
          Комплект макета: жакет, брюки, свитер
        </a>
      </div>
    </PageShell>
  );
}
