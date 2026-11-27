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
 * Первый этап: без агентов, с мерками и печатью 1:1. Слой агентов (чат с
 * трассой) появится следующим этапом поверх этого же ядра.
 */
export default function StudioPage() {
  return (
    <PageShell
      title="Студия выкроек"
      subtitle="Мерки → чертёж → PDF для печати в масштабе 1:1"
      latin="Officina · Patternum"
    >
      <StudioClient />
    </PageShell>
  );
}
