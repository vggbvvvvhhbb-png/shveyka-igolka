import { PageShell } from "@/components/ui";

export const metadata = {
  title: "Нет сети — Швейка",
  robots: { index: false },
};

export default function OfflinePage() {
  return (
    <PageShell
      title="Нет соединения"
      subtitle="Эта страница ещё не сохранена на устройстве. Страницы каталога, которые вы уже открывали, доступны без сети."
      latin="Offline · Absentia"
    >
      <div className="space-y-2 border-b border-hair pb-5">
        <p className="plate-label">Табл. XVIII</p>
        <h1 className="text-2xl font-bold text-ink">Нет соединения</h1>
        <p className="plate-latin">Offline · Absentia</p>
        <p className="max-w-md mx-auto text-lg leading-relaxed text-ink-2">
          Эта страница ещё не сохранена на устройстве. Страницы каталога, которые вы уже открывали,
          доступны без сети.
        </p>
      </div>
    </PageShell>
  );
}
