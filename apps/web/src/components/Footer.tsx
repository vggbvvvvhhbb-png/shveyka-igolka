import Link from "next/link";

const sections = [
  { href: "/", label: "Главная" },
  { href: "/start", label: "С чего начать" },
  { href: "/fabrics", label: "Ткани" },
  { href: "/seams", label: "Швы" },
  { href: "/projects", label: "Проекты" },
  { href: "/measurements", label: "Мерки" },
];

const calculators = [
  { href: "/calculator", label: "Раскрой" },
  { href: "/profit", label: "Выгода" },
  { href: "/analog", label: "Аналог ткани" },
  { href: "/hardware", label: "Фурнитура" },
  { href: "/care", label: "Уход" },
];

export function Footer() {
  return (
    <footer className="atlas-footer">
      <div className="atlas-footer__inner">
        <div className="atlas-footer__cols">
          <div>
            <h2 className="atlas-footer__title">Разделы</h2>
            <nav className="atlas-footer__nav">
              {sections.map((item) => (
                <Link key={item.href} href={item.href}>
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>

          <div>
            <h2 className="atlas-footer__title">Калькуляторы</h2>
            <nav className="atlas-footer__nav">
              {calculators.map((item) => (
                <Link key={item.href} href={item.href}>
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>

          <div>
            <h2 className="atlas-footer__title">О справочнике</h2>
            <p className="atlas-footer__text">
              Ткани, швы и проекты для домашней швейной машины. Настройки машины, расход ткани и
              уход — всё в одном месте.
            </p>
            <Link href="/assistant" className="atlas-footer__ask">
              Спросить помощника →
            </Link>
          </div>
        </div>

        <div className="atlas-footer__imprint">
          <span>Швейка · Атлас домашнего шитья · MMXXVI</span>
          <span className="atlas-footer__folio">I</span>
        </div>
      </div>
    </footer>
  );
}
