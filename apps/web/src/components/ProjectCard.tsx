"use client";

import React from "react";
import { useRouter } from "next/navigation";
import type { Project } from "@shveyka/db";

const categoryLabels: Record<string, string> = {
  clothing: "Одежда",
  home_textile: "Домашний текстиль",
};

const difficultyDots: Record<string, { dots: string; label: string }> = {
  beginner: { dots: "●○○", label: "Легко работать" },
  intermediate: { dots: "●●○", label: "Средняя сложность" },
  advanced: { dots: "●●●", label: "Сложно работать" },
};

export function ProjectCard({ project }: { project: Project }) {
  const router = useRouter();
  const difficulty = difficultyDots[project.difficulty] ?? {
    dots: "○○○",
    label: "Неизвестно",
  };

  const [minHours, maxHours] = project.estimated_time_hours as [number, number];
  const timeLabel = minHours === maxHours ? `${minHours} ч` : `${minHours}–${maxHours} ч`;

  const mainFabric = (project.materials as { main_fabric: string }).main_fabric;

  function navigate() {
    router.push(`/projects/${project.id}`);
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
      aria-label={`Открыть проект «${project.name}»`}
    >
      <h3 className="mb-1 font-title text-xl font-bold text-green">{project.name}</h3>

      <p className="mb-3 text-sm text-ink-3">
        {categoryLabels[project.category] ?? project.category} · {timeLabel}
      </p>

      <p className="mb-4 line-clamp-3 leading-relaxed text-ink-2">{mainFabric}</p>

      <div className="flex items-center gap-2 text-sm">
        <span className="text-orange" aria-hidden="true">
          {difficulty.dots}
        </span>
        <span className="text-ink-3">{difficulty.label}</span>
      </div>
    </article>
  );
}
