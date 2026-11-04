"use client";

import { SpecimenTurntable } from "@/components/SpecimenTurntable";

/**
 * Плита «Табл. II. Образцы».
 *
 * На плите лежат настоящие предметы: инструменты, которые берут в руки, и
 * цветок, который шьют. Слева — живой образец: ромашка медленно поворачивается
 * на своём основании. Рядом — плоские снимки остальных образцов.
 *
 * Рисованные части сайта и фотографии живут в одной плите: так альбом
 * ботанического атласа выглядит честнее, чем одна картинка на весь экран.
 */

/** Образцы инструментов: латинское имя, название, короткая строка о деле. */
const specimens = [
  {
    src: "/specimens/scissors.webp",
    alt: "Раскройные ножницы с чёрными ручками лежат на сером фоне",
    latin: "Forfex",
    title: "Ножницы",
    note: "Режут ткань. Длинные лезвия идут по всей длине, поэтому ткань не сползает.",
    width: 1200,
    height: 670,
  },
  {
    src: "/specimens/pins.webp",
    alt: "Стальные булавки воткнуты в кусок ткани, рядом лежат на столе",
    latin: "Acus",
    title: "Булавки",
    note: "Держат ткань на месте. Стеклянная головка видна на полотне — булавку не потерять.",
    width: 1200,
    height: 670,
  },
  {
    src: "/specimens/thimble.webp",
    alt: "Старый латунный напёрсток с ямками от игл стоит в тёмном свете",
    latin: "Digitale",
    title: "Напёрсток",
    note: "Надевают на палец при ручном стежке: игла не колет ладонь.",
    width: 1000,
    height: 1000,
  },
  {
    src: "/specimens/pincushion.webp",
    alt: "Красная игольница с булавками в стеклянных головках стоит на столе",
    latin: "Pulvillus",
    title: "Игольница",
    note: "Подушка с булавками под рукой: игла всегда рядом, а не в россыпи на столе.",
    width: 1000,
    height: 1000,
  },
  {
    src: "/specimens/spools.webp",
    alt: "Катушки ниток разных цветов стоят рядом на светлом фоне",
    latin: "Rolae fili",
    title: "Катушки",
    note: "Хлопок, шерсть, полиэстер. Тип нити подбирают по ткани и по строчке.",
    width: 1200,
    height: 670,
  },
  {
    src: "/specimens/herbarium.webp",
    alt: "Гербарный лист с засушенной ромашкой, катушкой ниток и сантиметровой лентой",
    latin: "Tabula herbarii",
    title: "Гербарный лист",
    note: "Рисунок образца: та же ромашка, что и в объёме.",
    width: 1100,
    height: 1473,
  },
];

export function SpecimenPlate() {
  return (
    <section className="specimen-plate" aria-labelledby="specimen-title">
      <header className="specimen-plate__head">
        <p className="plate-label">Табл. II</p>
        <h2 id="specimen-title" className="font-title text-4xl font-bold text-green md:text-5xl">
          Образцы
        </h2>
        <p className="plate-latin">Specimina rerum sutarum</p>
        <p className="mt-3 max-w-2xl leading-relaxed text-ink-2">
          Инструменты и материалы, с которыми работает швея. Первый образец — живой: цветок медленно
          поворачивается на своей плите. Остальные — плоские снимки.
        </p>
      </header>

      <div className="specimen-plate__body">
        {/* Живой образец: ромашка луговая в объёме. */}
        <figure className="specimen-cell specimen-cell--hero">
          <div className="specimen-cell__frame specimen-cell__frame--hero">
            <SpecimenTurntable
              poster="/specimens/daisy-ink.webp"
              alt="Рисунок ромашки луговой на тёмном фоне: белый венчик, жёлтая сердцевина, зелёный стебель с листьями"
              className="specimen-turntable"
            />
          </div>
          <figcaption className="specimen-cell__caption">
            <p className="specimen-cell__latin">Leucanthemum vulgare</p>
            <p className="specimen-cell__title">Луговая ромашка</p>
            <p className="specimen-cell__note">
              Образец, ради которого всё затевалось: цветок, который шьют. Вращается медленно — как
              на школьной демонстрации.
            </p>
          </figcaption>
        </figure>

        {/* Остальные образцы: плоские снимки в одинаковых ячейках. */}
        <div className="specimen-grid">
          {specimens.map((item) => (
            <figure key={item.latin} className="specimen-cell">
              <div className="specimen-cell__frame">
                <img
                  src={item.src}
                  alt={item.alt}
                  width={item.width}
                  height={item.height}
                  loading="lazy"
                  decoding="async"
                />
              </div>
              <figcaption className="specimen-cell__caption">
                <p className="specimen-cell__latin">{item.latin}</p>
                <p className="specimen-cell__title">{item.title}</p>
                <p className="specimen-cell__note">{item.note}</p>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
