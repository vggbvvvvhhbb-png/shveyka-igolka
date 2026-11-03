/**
 * Заставка главной: «Табл. I — Швейка».
 *
 * Плита в духе ботанического определителя: волосяная рамка, кроп-марки,
 * крупный антиква заголовок, курсивная «латинская» строка, ботанический
 * рисунок с выносками и полоса разделов справочника внизу.
 */

import Link from "next/link";
import type { CSSProperties } from "react";
import { DaisyPlate } from "@/components/DaisyPlate";

export type HeroSection = {
  title: string;
  description: string;
  href: string;
  linkText: string;
};

/** Линейные иконки разделов: круг 36px + рисунок 18px. */
function SectionIcon({ title }: { title: string }) {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  if (title === "Ткани") {
    return (
      <svg {...common}>
        <rect x="4" y="4" width="16" height="16" />
        <path d="M4 10h16M4 15h16M10 4v16M15 4v16" />
      </svg>
    );
  }

  if (title === "Швы") {
    return (
      <svg {...common}>
        <path d="M3 8l4 4 4-4 4 4 4-4" />
        <path d="M3 16h18" strokeDasharray="3 3" />
      </svg>
    );
  }

  if (title === "Проекты") {
    return (
      <svg {...common}>
        <path d="M6 4l8 8-2 6-6-2z" />
        <path d="M14 12l6-6" />
      </svg>
    );
  }

  return (
    <svg {...common}>
      <path d="M5 20L18 7" />
      <path d="M18 7c2 2 2 4 0 6-2-2-2-4 0-6z" />
      <circle cx="4.5" cy="19.5" r="1.2" />
    </svg>
  );
}

export function AtlasHero({ sections }: { sections: HeroSection[] }) {
  return (
    <section className="atlas-plate atlas-hero" aria-labelledby="hero-title">
      <span className="atlas-crop atlas-crop--tl" aria-hidden="true" />
      <span className="atlas-crop atlas-crop--tr" aria-hidden="true" />
      <span className="atlas-crop atlas-crop--bl" aria-hidden="true" />
      <span className="atlas-crop atlas-crop--br" aria-hidden="true" />

      <div className="atlas-hero__meta">
        <span className="atlas-hero__folio">ТАБЛ. I</span>
        <span>Атлас домашнего шитья</span>
      </div>

      <div className="atlas-hero__grid">
        <div>
          <h1
            id="hero-title"
            className="atlas-hero__title atlas-write"
            style={{ "--d": "120ms" } as CSSProperties}
          >
            Швейка
          </h1>

          <p className="atlas-hero__latin atlas-fade" style={{ "--d": "420ms" } as CSSProperties}>
            Acus et Filum · Ars sartoria domestica
          </p>

          <p className="atlas-hero__lead atlas-fade" style={{ "--d": "540ms" } as CSSProperties}>
            Справочник по тканям, швам и проектам — всё для шитья на домашней машине.
          </p>

          <div
            className="atlas-hero__actions atlas-fade"
            style={{ "--d": "660ms" } as CSSProperties}
          >
            <Link href="/start" className="atlas-btn atlas-btn--primary">
              С чего начать <span>→</span>
            </Link>
            <Link href="/fabrics" className="atlas-btn atlas-btn--secondary">
              Каталог тканей
            </Link>
          </div>
        </div>

        <div className="atlas-fade" style={{ "--d": "260ms" } as CSSProperties}>
          <DaisyPlate />
        </div>
      </div>

      <div className="atlas-hero__strip">
        {sections.map((section) => (
          <div key={section.href} className="atlas-strip__item">
            <span className="atlas-icon">
              <SectionIcon title={section.title} />
            </span>
            <h2 className="atlas-card__title">{section.title}</h2>
            <p className="atlas-card__text">{section.description}</p>
            <Link href={section.href} className="atlas-card__link">
              {section.linkText}
            </Link>
          </div>
        ))}
      </div>
    </section>
  );
}
