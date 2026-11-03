"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Разделы справочника. Римская цифра — номер таблицы в атласе. */
const navItems = [
  { href: "/", label: "Главная", roman: "I" },
  { href: "/start", label: "С чего начать", roman: "II" },
  { href: "/fabrics", label: "Ткани", roman: "III" },
  { href: "/seams", label: "Швы", roman: "IV" },
  { href: "/projects", label: "Проекты", roman: "V" },
  { href: "/measurements", label: "Мерки", roman: "VI" },
];

/** Калькуляторы: расчёты, которые считаем на месте, без помощника. */
const calculatorItems = [
  { href: "/calculator", label: "Раскрой" },
  { href: "/profit", label: "Выгода" },
  { href: "/analog", label: "Аналог ткани" },
  { href: "/hardware", label: "Фурнитура" },
  { href: "/care", label: "Уход" },
];

/** Логотип: линейная игла с красной ниткой-завитком. */
function BrandMark() {
  return (
    <svg viewBox="0 0 50 46" fill="none" aria-hidden="true">
      <path d="M12 41 L 34.5 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <ellipse
        cx="36.6"
        cy="6.4"
        rx="2.7"
        ry="4.2"
        transform="rotate(45 36.6 6.4)"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path
        d="M37 5 C 44 1, 49 9, 43 15 C 37 21, 30 13, 35 9"
        stroke="var(--thread)"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Header() {
  const pathname = usePathname();

  return (
    <header className="atlas-header">
      <div className="atlas-header__row">
        <Link href="/" className="atlas-brand">
          <BrandMark />
          <span>
            Швейка
            <small>Атлас домашнего шитья</small>
          </span>
        </Link>

        <nav className="atlas-nav" aria-label="Разделы справочника">
          {navItems.map((item) => {
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="atlas-nav__link"
                aria-current={isActive ? "page" : undefined}
              >
                <span className="atlas-nav__roman">{item.roman}</span>
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="atlas-header__calc">
        <div className="atlas-header__calc-inner">
          <span className="atlas-header__calc-label">Калькуляторы:</span>
          <nav className="atlas-header__calc-nav" aria-label="Калькуляторы">
            {calculatorItems.map((item) => {
              const isActive = pathname === item.href;
              return (
                <Link key={item.href} href={item.href} aria-current={isActive ? "page" : undefined}>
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
