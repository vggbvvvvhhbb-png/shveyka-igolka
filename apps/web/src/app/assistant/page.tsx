import Link from "next/link";
import { isUuid, isWorkMode, type Source } from "@shveyka/core";
import { getDbSingleton, queries } from "@shveyka/db";
import { ChatWidget, type Message } from "@/components/ChatWidget";
import { TelegramBotButton } from "@/components/TelegramBotButton";
import { TelegramChannelButton } from "@/components/TelegramChannelButton";
import { PageShell } from "@/components/ui";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Помощник Швейка",
  description: "Консультант по шитью: ткани, швы, проекты и настройки Brother LS-200s.",
};

/**
 * Страница помощника.
 *
 * ?q= или ?question= — готовый вопрос с другого экрана (например, из
 * калькулятора или кнопки «Спросить Швейку про это»): помощник отправляет его
 * сам. ?c= — id сохранённого диалога: страница открывает его с перепиской.
 *
 * ?ctx= — страница каталога, с которой пришёл вопрос (`fabric/<slug>`):
 * её запись попадает в контекст ответа первой.
 */
export default async function AssistantPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; question?: string; c?: string; ctx?: string }>;
}) {
  const { q, question, c, ctx } = await searchParams;

  let conversationId: string | undefined;
  let initialMessages: Message[] | undefined;

  if (isUuid(c)) {
    const db = getDbSingleton();
    if (await queries.getConversation(db, c)) {
      const rows = await queries.listMessages(db, c);
      conversationId = c;
      initialMessages = rows.map((row) => ({
        role: row.role === "assistant" ? "assistant" : "user",
        content: row.content,
        // id ответа нужен, чтобы его можно было оценить, а slug — чтобы ссылки
        // на каталог снова стали кликабельными.
        id: row.role === "assistant" ? row.id : undefined,
        slugs: row.role === "assistant" ? row.context_slugs : undefined,
        // Режим работы и источники сохранялись вместе с ответом: в открытом
        // заново диалоге они остаются видны, как были при получении.
        workMode: row.role === "assistant" && isWorkMode(row.mode) ? row.mode : undefined,
        sources: row.role === "assistant" ? (row.sources as Source[]) : undefined,
        // Вопросы для кнопок и записи каталога сохранялись рядом с ответом:
        // в открытом заново диалоге они остаются, как были при получении.
        followUps: row.role === "assistant" ? row.follow_ups : undefined,
        related: row.role === "assistant" ? row.related : undefined,
      }));
    }
  }

  return (
    <PageShell
      title="Помощник Швейка"
      subtitle="Отвечает по каталогу Швейки: ткани, швы, проекты и настройки машины."
      latin="Consiliarius — Acus et Filum"
    >
      <div className="space-y-2 border-b border-hair pb-5">
        <p className="plate-label">Табл. VI</p>
        <h1 className="text-4xl font-extrabold text-green md:text-5xl">Помощник Швейка</h1>
        <p className="plate-latin">Consiliarius — Acus et Filum</p>
        <p className="max-w-2xl text-lg leading-relaxed text-ink-2">
          Отвечает по каталогу Швейки: ткани, швы, проекты и настройки машины.
        </p>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex gap-4 text-sm text-ink-2">
          {conversationId && (
            <Link
              href="/assistant"
              className="underline underline-offset-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-thread/30 focus-visible:ring-offset-2 focus-visible:ring-offset-paper rounded"
            >
              Новый диалог
            </Link>
          )}
          <Link
            href="/assistant/history"
            className="underline underline-offset-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-thread/30 focus-visible:ring-offset-2 focus-visible:ring-offset-paper rounded"
          >
            История диалогов
          </Link>
          <Link
            href="/rules"
            className="underline underline-offset-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-thread/30 focus-visible:ring-offset-2 focus-visible:ring-offset-paper rounded"
          >
            Правила и лимиты
          </Link>
        </div>
      </div>

      <ChatWidget
        key={conversationId ?? "new"}
        conversationId={conversationId}
        initialMessages={initialMessages}
        initialMessage={conversationId ? undefined : (q ?? question)}
        ctx={ctx}
      />

      <div className="flex flex-col gap-3 border-t border-hair pt-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink-2">
          Удобнее в мессенджере? Там тот же помощник и пять калькуляторов — считает на ходу, пока
          ткань ещё в руках.
        </p>
        <div className="flex flex-wrap gap-3">
          <TelegramBotButton label="Спросить в Telegram" variant="quiet" />
          <TelegramChannelButton label="Открыть канал" variant="quiet" />
        </div>
      </div>
    </PageShell>
  );
}
