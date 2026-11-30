import type { Metadata } from "next";
import { PageShell } from "@/components/ui";
import { StudioClient } from "./studio-client";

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
 */
export default function StudioPage() {
  return (
    <PageShell
      title="Студия выкроек"
      subtitle="Своими словами или по меркам → чертёж → PDF для печати в масштабе 1:1"
      latin="Officina · Patternum"
    >
      <StudioClient />
    </PageShell>
  );
}
