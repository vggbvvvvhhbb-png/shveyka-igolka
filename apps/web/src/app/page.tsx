import Link from "next/link";
import { AtlasHero } from "@/components/AtlasHero";

const sections = [
  {
    title: "Ткани",
    description: "35 тканей с описанием, настройками машины и советами по работе.",
    href: "/fabrics",
    linkText: "Посмотреть каталог →",
  },
  {
    title: "Швы",
    description: "16 швов с пошаговой инструкцией: от прямой строчки до подгибки.",
    href: "/seams",
    linkText: "Посмотреть каталог →",
  },
  {
    title: "Проекты",
    description:
      "6 готовых проектов — от наволочки до постельного комплекта. С расчётом расхода ткани.",
    href: "/projects",
    linkText: "Посмотреть каталог →",
  },
  {
    title: "Помощник Швейка",
    description:
      "AI-консультант ответит на вопросы по шитью и поможет выбрать ткань по каталогу Швейки.",
    href: "/assistant",
    linkText: "Спросить →",
  },
];

const calculators = [
  {
    title: "Раскрой",
    description: "Сколько метров ткани брать и какая ширина рулона выгоднее.",
    href: "/calculator",
  },
  {
    title: "Выгода",
    description: "Своё изделие против цены в магазине: полная себестоимость.",
    href: "/profit",
  },
  {
    title: "Аналог ткани",
    description: "Подберём похожую ткань подешевле и покажем отличия.",
    href: "/analog",
  },
  {
    title: "Фурнитура",
    description: "Список покупок: пуговицы, молнии, нитки и резинки.",
    href: "/hardware",
  },
  {
    title: "Уход",
    description: "Инструкция по уходу по составу ткани — как на бирке.",
    href: "/care",
  },
];

/** Линейные иконки калькуляторов. */
function CalcIcon({ title }: { title: string }) {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  if (title === "Раскрой") {
    return (
      <svg {...common}>
        <path d="M4 8l8 8" />
        <circle cx="7.5" cy="6.5" r="2.6" />
        <circle cx="16.5" cy="17.5" r="2.6" />
        <path d="M14 6h6M14 9h4" />
      </svg>
    );
  }

  if (title === "Выгода") {
    return (
      <svg {...common}>
        <path d="M12 4v16M6 20h12" />
        <path d="M4 9h16" />
        <path d="M4 9l-2 5h4zM20 9l2 5h-4z" />
      </svg>
    );
  }

  if (title === "Аналог ткани") {
    return (
      <svg {...common}>
        <rect x="3" y="6" width="8" height="12" />
        <rect x="13" y="6" width="8" height="12" />
      </svg>
    );
  }

  if (title === "Фурнитура") {
    return (
      <svg {...common}>
        <circle cx="12" cy="8" r="3.2" />
        <circle cx="12" cy="8" r="0.9" />
        <path d="M12 11.5V19M9.5 14.5h5" />
      </svg>
    );
  }

  return (
    <svg {...common}>
      <path d="M5 20h14l-1.5-9h-11z" />
      <path d="M9 11V7a3 3 0 016 0v4" />
      <circle cx="12" cy="15.5" r="1.4" />
    </svg>
  );
}

export default function HomePage() {
  return (
    <div className="space-y-8">
      <AtlasHero sections={sections} />

      <section className="atlas-plate atlas-block" aria-labelledby="calc-title">
        <div className="atlas-block__head">
          <h2 id="calc-title" className="atlas-label">
            <span />
            Калькуляторы
            <i />
          </h2>
          <p className="atlas-block__note">Считают сами — помощник зовётся, если нужно уточнить.</p>
        </div>

        <ul className="atlas-calc">
          {calculators.map((calc) => (
            <li key={calc.href}>
              <Link href={calc.href} className="atlas-calc__row">
                <span className="atlas-icon">
                  <CalcIcon title={calc.title} />
                </span>
                <span className="atlas-calc__name">{calc.title}</span>
                <span className="atlas-calc__text">{calc.description}</span>
                <span className="atlas-calc__arrow" aria-hidden="true">
                  →
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="atlas-plate atlas-block" aria-labelledby="archive-title">
        <div className="atlas-block__head">
          <h2 id="archive-title" className="atlas-label">
            <span />
            Из архива помощника
            <i />
          </h2>
        </div>

        <div className="mt-6 grid gap-6 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] md:gap-10">
          <blockquote className="atlas-quote">
            <p>Как шить джинсу на Brother LS-200s?</p>
            <p className="mt-3 text-[13px] leading-[1.6] text-ink-2">
              Джинса — плотная ткань, поэтому берут иглу для плотных материалов, короткий стежок и
              поднятое натяжение. Точные настройки машины для этой ткани лежат в каталоге.
            </p>
            <cite>Вопрос из журнала переписки</cite>
          </blockquote>

          <div className="space-y-4">
            <p className="atlas-note">
              <strong>Важно:</strong> ответы помощника опираются только на каталог Швейки — ткани,
              швы, проекты и настройки машины.
            </p>
            <Link href="/assistant" className="atlas-btn atlas-btn--primary w-full justify-between">
              Спросить помощника <span>→</span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
