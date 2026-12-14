import Link from "next/link";
import { getDbSingleton, queries } from "@shveyka/db";
import { DeleteButton } from "@/components/DeleteButton";
import { PageShell } from "@/components/ui";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "История диалогов — Швейка",
  description: "Прошлые разговоры с помощником.",
};

const dateFormat = new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium", timeStyle: "short" });

/** Список сохранённых диалогов с помощником: открыть, продолжить или удалить. */
export default async function HistoryPage() {
  const conversations = await queries.listConversations(getDbSingleton());

  return (
    <PageShell
      title="История диалогов"
      subtitle="Прошлые разговоры с помощником: открыть, продолжить или удалить"
      latin="Historia · Dialogorum"
    >
      <div className="space-y-2 border-b border-hair pb-5">
        <p className="plate-label">Табл. VI.1</p>
        <h1 className="text-3xl font-bold text-ink">История диалогов</h1>
        <p className="plate-latin">Historia · Dialogorum</p>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-2">
        <h1 className="text-3xl font-bold text-ink">История диалогов</h1>
        <Link
          href="/assistant"
          className="rounded-plate bg-thread px-4 py-2 text-base text-paper-hi hover:bg-thread-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-thread/30 focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
        >
          Новый диалог
        </Link>
      </div>

      {conversations.length === 0 ? (
        <p className="text-ink-2">
          Пока пусто. Вопросы, которые вы зададите помощнику, появятся здесь.
        </p>
      ) : (
        <ul className="divide-y divide-hair rounded-plate border border-hair bg-paper-hi">
          {conversations.map((conversation) => (
            <li
              key={conversation.id}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
            >
              <Link href={`/assistant?c=${conversation.id}`} className="min-w-0 flex-1 space-y-0.5">
                <span className="block truncate text-ink hover:text-ink-2">
                  {conversation.title ?? "Без названия"}
                </span>
                <span className="block text-sm text-ink-3">
                  {dateFormat.format(conversation.updated_at)}
                </span>
              </Link>
              <DeleteButton endpoint={`/api/conversations/${conversation.id}`} />
            </li>
          ))}
        </ul>
      )}
    </PageShell>
  );
}
