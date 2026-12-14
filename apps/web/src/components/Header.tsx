"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { href, scrollFadeEdges, type ScrollFadeEdges } from "@shveyka/core";

/**
 * Шапка «Атласа».
 *
 * Римские цифры перед пунктами — номера таблиц определителя. Активный пункт
 * помечен зелёным и красным пунктирным стежком. При прокрутке строка
 * калькуляторов убирается, и шапка сжимается.
 *
 * На узком экране логотип и разделы стоят друг под другом. Иначе рядом с
 * логотипом под разделы остаётся меньше трети строки, и половина меню
 * уезжает за край. Строка разделов прокручивается вбок, а приглушённый
 * край подсказывает, что справа есть ещё пункты.
 */

const navItems = [
  { href: href("home"), label: "Главная", numeral: "I" },
  { href: href("start"), label: "С чего начать", numeral: "II" },
  { href: href("fabrics"), label: "Ткани", numeral: "III" },
  { href: href("seams"), label: "Швы", numeral: "IV" },
  { href: href("projects"), label: "Проекты", numeral: "V" },
  { href: href("measurements"), label: "Мерки", numeral: "VI" },
  { href: href("studio"), label: "Студия", numeral: "VII" },
  { href: href("studioIdeas"), label: "Что сшить", numeral: "VIII" },
  { href: href("studioMockup"), label: "Комплект макета", numeral: "IX" },
];

/** Калькуляторы: расчёты, которые считаем на месте, без помощника. */
const calculatorItems = [
  { href: href("calculator"), label: "Раскрой" },
  { href: href("studioLayout"), label: "Раскладка" },
  { href: href("profit"), label: "Выгода" },
  { href: href("analog"), label: "Аналог ткани" },
  { href: href("hardware"), label: "Фурнитура" },
  { href: href("care"), label: "Уход" },
];

/** Игла с красной ниткой — знак сайта. */
function NeedleMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0" aria-hidden="true" fill="none">
      <path d="M18.5 5.5 6 18" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M18.5 5.5 20 4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M6 18 4.4 19.6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      <path
        d="M17.2 6.8c2.7.9 3.9 3 3.2 5.2-.6 2-2.7 3-4.4 2.3"
        stroke="var(--thread)"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Подсказка прокрутки для строки меню.
 *
 * Возвращает ссылку на строку и края, которые нужно приглушить: пока
 * строка прокручивается, приглушённый край видно, и читатель понимает,
 * что в стороне есть ещё пункты.
 */
function useScrollFade<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [edges, setEdges] = useState<ScrollFadeEdges>({ left: false, right: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const update = () => {
      const next = scrollFadeEdges({
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        scrollLeft: el.scrollLeft,
      });
      // Состояние меняем только при реальном изменении: иначе каждое
      // обновление вызывало бы перерисовку шапки.
      setEdges((prev) => (prev.left === next.left && prev.right === next.right ? prev : next));
    };

    update();
    el.addEventListener("scroll", update, { passive: true });
    // Ширина строки меняется при повороте экрана и при смене шрифта.
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, []);

  return { ref, edges };
}

export function Header() {
  const pathname = usePathname();
  const [compact, setCompact] = useState(false);
  const sections = useScrollFade<HTMLElement>();
  const calculators = useScrollFade<HTMLElement>();

  // Шапка сжимается, когда страница прокручена — с затуханием.
  useEffect(() => {
    let ticking = false;
    const onScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          setCompact(window.scrollY > 40);
          ticking = false;
        });
        ticking = true;
      }
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      data-compact={compact}
      className="sticky top-0 z-30 border-b border-hair bg-paper transition-all duration-300 ease-ink"
      style={{
        boxShadow: compact
          ? "0 2px 12px -4px color-mix(in srgb, var(--ink) 20%, transparent)"
          : "none",
      }}
    >
      <div className="mx-auto max-w-5xl px-4 py-3 md:py-4 transition-all duration-300 ease-ink">
        <div className="flex flex-col gap-2 min-[840px]:flex-row min-[840px]:items-center min-[840px]:justify-between min-[840px]:gap-6">
          <Link href="/" className="flex shrink-0 items-center gap-2 text-green">
            <NeedleMark />
            <span className="font-title text-2xl font-bold">Швейка</span>
          </Link>

          <nav
            ref={sections.ref}
            data-fade-left={sections.edges.left ? "true" : "false"}
            data-fade-right={sections.edges.right ? "true" : "false"}
            className="nav-scroll flex min-w-0 gap-1 overflow-x-auto scrollbar-hide"
          >
            {navItems.map((item) => {
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={[
                    "flex items-baseline gap-1.5 whitespace-nowrap px-2 py-1.5 text-xs font-bold uppercase tracking-[0.14em] transition-colors",
                    isActive ? "stitch-link stitch-on text-green" : "text-ink-2 hover:text-green",
                  ].join(" ")}
                >
                  <span className="font-latin text-sm font-normal italic">{item.numeral}</span>
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="header-calculators mt-3 flex items-center gap-2 overflow-hidden border-t border-hair pt-3">
          <span className="shrink-0 font-latin text-sm italic text-ink-3">Калькуляторы:</span>
          <nav
            ref={calculators.ref}
            data-fade-left={calculators.edges.left ? "true" : "false"}
            data-fade-right={calculators.edges.right ? "true" : "false"}
            className="nav-scroll flex min-w-0 gap-1 overflow-x-auto scrollbar-hide"
          >
            {calculatorItems.map((item) => {
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={[
                    "whitespace-nowrap px-2 py-1 text-xs uppercase tracking-[0.1em] transition-colors",
                    isActive ? "text-thread" : "text-ink-3 hover:text-green",
                  ].join(" ")}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </div>
    </header>
  );
}
