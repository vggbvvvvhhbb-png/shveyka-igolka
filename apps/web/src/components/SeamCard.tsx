"use client";

import React from "react";
import { useRouter } from "next/navigation";
import type { Seam } from "@shveyka/db";

const typeLabels: Record<string, string> = {
  join: "Соединительный",
  edge_finish: "Обработка среза",
  hem: "Подгиб",
  decorative: "Декоративный",
  closure: "Застёжка",
  facing: "Обтачка",
};

const difficultyDots: Record<string, { dots: string; label: string }> = {
  beginner: { dots: "●○○", label: "Легко выполнить" },
  intermediate: { dots: "●●○", label: "Средняя сложность" },
  advanced: { dots: "●●●", label: "Сложно выполнить" },
};

export function SeamCard({ seam }: { seam: Seam }) {
  const router = useRouter();
  const difficulty = difficultyDots[seam.difficulty] ?? {
    dots: "○○○",
    label: "Неизвестно",
  };

  function navigate() {
    router.push(`/seams/${seam.id}`);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      navigate();
    }
  }

  return (
    <article
      className="card-plate p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-thread focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
      tabIndex={0}
      role="button"
      onClick={navigate}
      onKeyDown={onKeyDown}
      aria-label={`Открыть шов «${seam.name}»`}
    >
      <h3 className="mb-1 font-title text-xl font-bold text-green">{seam.name}</h3>

      <p className="mb-3 text-sm text-ink-3">{typeLabels[seam.type] ?? seam.type}</p>

      <p className="mb-4 line-clamp-3 leading-relaxed text-ink-2">{seam.when_to_use}</p>

      <div className="flex items-center gap-2 text-sm">
        <span className="text-orange" aria-hidden="true">
          {difficulty.dots}
        </span>
        <span className="text-ink-3">{difficulty.label}</span>
      </div>
    </article>
  );
}
