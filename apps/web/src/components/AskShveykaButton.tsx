"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ctxFromPath } from "@shveyka/core";

/**
 * Кнопка «Спросить Швейку про это».
 *
 * Ведёт на страницу помощника с готовым вопросом в адресной строке.
 * Строку вопроса проверяет и обрезает экран помощника.
 *
 * В ссылку добавляется страница, с которой ушли: помощник отвечает прежде
 * всего про неё.
 */
export function AskShveykaButton({
  question,
  label = "Спросить Швейку про это",
}: {
  question: string;
  label?: string;
}) {
  const pathname = usePathname();
  const ctx = ctxFromPath(pathname);

  const params = new URLSearchParams({ q: question });
  if (ctx) params.set("ctx", ctx);

  // Создаём более описательный aria-label с контекстом вопроса
  const ariaLabel = `${label}: ${question.slice(0, 80)}${question.length > 80 ? "…" : ""}`;

  return (
    <Link
      href={`/assistant?${params.toString()}`}
      className="inline-flex items-center gap-2 rounded-plate bg-thread px-4 py-2 text-base text-paper-hi transition-colors hover:bg-thread-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-thread/30 focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
      aria-label={ariaLabel}
    >
      {label}
    </Link>
  );
}
