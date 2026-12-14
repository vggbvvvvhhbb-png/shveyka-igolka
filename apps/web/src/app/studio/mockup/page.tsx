import type { Metadata } from "next";
import { PageShell } from "@/components/ui";
import { MockupStudio } from "./mockup-client";

export const metadata: Metadata = {
  title: "Комплект макета — Швейка",
  description: "Выбранные под макет изделия: чертёж, раскрой, протокол проверок и журнал примерки.",
};

/**
 * Комплект макета.
 *
 * Три изделия, выбранные владельцем под физический макет: жакет, брюки и
 * свитер. Страница собирает комплект (чертёж, раскрой, порядок сборки,
 * протокол проверок, бумажный журнал) и ведёт журнал примерки по анонимному
 * субъекту.
 *
 * Всё, что не измерено, показано как «не измерено»: пустой граф швов у фор
 * поставщика означает, что порядок сборки берётся из инструкции дизайна, а
 * не то, что он выведен.
 */
export default function StudioMockupPage() {
  return (
    <PageShell
      title="Комплект макета"
      subtitle="Жакет, брюки и свитер под макет: чертёж, раскрой, протокол проверок и журнал примерки"
      latin="Officina · Mockup"
    >
      <div className="space-y-2 border-b border-hair pb-5">
        <p className="plate-label">Табл. XVII.1</p>
      </div>
      <MockupStudio />
    </PageShell>
  );
}
