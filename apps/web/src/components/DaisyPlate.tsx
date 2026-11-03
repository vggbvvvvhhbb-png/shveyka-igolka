/**
 * Гербарный лист: ромашка аптечная в стиле ботанической инфографики «Атласа».
 *
 * Рисунок собран из простых примитивов (дуги, эллипсы, кубические кривые),
 * как в старом ботаническом определителе: тонкая чернильная линия 1.2–1.6px,
 * акварельные подкраски со смещением от контура, красная нить — единственный
 * «швейный» акцент: ею цветок пришит к странице пунктирным стежком.
 *
 * Каждая деталь — со своим классом и слоем: контуры рисуются (pathLength=1 +
 * stroke-dashoffset), акварель проявляется, нить прошивается.
 */

import type { CSSProperties } from "react";

/** Центр соцветия в системе координат рисунка. */
const FLOWER = { x: 250, y: 190 };

/** Число лепестков. */
const PETAL_COUNT = 15;

/** Путь стебля: от цветка вниз к нижнему краю листа. */
const STEM = "M 250 272 C 264 352, 300 424, 315 514 C 325 580, 330 628, 322 668";

/** Путь красной нити: пунктирный стежок рядом со стеблем. */
const STITCH = "M 241 276 C 255 356, 291 428, 306 518 C 316 584, 321 632, 313 672";

/** Лепесток: вытянутая петля от центра соцветия. */
function petalPath(length: number, width: number): string {
  return `M 0 0 C ${-width} ${-length * 0.33} ${-width * 0.7} ${-length * 0.75} 0 ${-length} C ${width * 0.7} ${-length * 0.75} ${width} ${-length * 0.33} 0 0 Z`;
}

/** Лист: ланцетная пластинка с изгибом в одну сторону. */
function leafPath(length: number, width: number, curve: number): string {
  return `M 0 0 Q ${length * 0.45} ${-curve - width} ${length} 0 Q ${length * 0.45} ${-curve + width} 0 0 Z`;
}

/** Лепестки. Разброс длин и наклонов — чтобы цветок не выглядел штампованным. */
const petals = Array.from({ length: PETAL_COUNT }, (_, i) => ({
  angle: (360 / PETAL_COUNT) * i + 3 * Math.sin(i * 0.9),
  length: 86 + 8 * Math.sin(i * 1.7),
  width: 12 + 2.2 * Math.cos(i * 2.1),
  delay: 620 + i * 42,
}));

/** Семена сердцевины — по золотому углу, как в настоящей ромашке. */
const seeds = Array.from({ length: 64 }, (_, k) => {
  const r = 4.5 * Math.sqrt(k);
  const a = k * 2.399963;
  return {
    x: FLOWER.x + r * Math.cos(a),
    y: FLOWER.y + r * Math.sin(a),
    delay: 1420 + k * 7,
  };
});

/** Выноска: подпись, пояснение и линия-указатель к части рисунка. */
type Callout = {
  id: string;
  title: string;
  note: string;
  line: string;
  anchor: { x: number; y: number };
  left: string;
  top: string;
  /** Подпись прижимается к правому краю своей точки. */
  align?: "end";
  /** Позиция кружка с номером — в процентах от полотна рисунка. */
  markerLeft: string;
  markerTop: string;
};

/** Выноски: подпись и тонкое пояснение к каждой части рисунка. */
const callouts: Callout[] = [
  {
    id: "petals",
    title: "Лепестки",
    note: "белые язычки по кругу",
    line: "M 200 125 L 130 92",
    anchor: { x: 200, y: 125 },
    left: "19.7%",
    top: "13.1%",
    align: "end",
    markerLeft: "30.3%",
    markerTop: "17.9%",
  },
  {
    id: "core",
    title: "Сердцевина",
    note: "золотая серединка",
    line: "M 278 166 L 352 108",
    anchor: { x: 278, y: 166 },
    left: "54.5%",
    top: "15%",
    markerLeft: "42.1%",
    markerTop: "23.7%",
  },
  {
    id: "bud",
    title: "Бутон",
    note: "сложился в бутон",
    line: "M 404 250 L 462 214",
    anchor: { x: 404, y: 250 },
    left: "71.2%",
    top: "30.6%",
    markerLeft: "61.2%",
    markerTop: "35.7%",
  },
  {
    id: "leaf",
    title: "Лист",
    note: "зубчатый край",
    line: "M 420 396 L 516 374",
    anchor: { x: 420, y: 396 },
    left: "79.4%",
    top: "53.4%",
    markerLeft: "63.6%",
    markerTop: "56.6%",
  },
  {
    id: "stem",
    title: "Стебель",
    note: "бороздчатый, полый",
    line: "M 327 606 L 424 624",
    anchor: { x: 327, y: 606 },
    left: "65.5%",
    top: "89.1%",
    markerLeft: "49.5%",
    markerTop: "86.6%",
  },
];

export function DaisyPlate() {
  return (
    <figure className="atlas-hero__figure">
      <div className="atlas-hero__plate">
        <svg
          viewBox="0 0 660 700"
          role="img"
          aria-labelledby="daisy-title daisy-desc"
          xmlns="http://www.w3.org/2000/svg"
        >
          <title id="daisy-title">Ромашка аптечная</title>
          <desc id="daisy-desc">
            Ботанический рисунок: белое соцветие с жёлтой сердцевиной, зубчатый лист, изогнутый
            стебель и буток. Красная нить пунктирным стежком пришивает растение к странице.
          </desc>

          <defs>
            {/* Мягкий неровный край акварели: turbulence + смещение + лёгкое размытие. */}
            <filter id="atlas-wash" x="-12%" y="-12%" width="124%" height="124%">
              <feTurbulence
                type="fractalNoise"
                baseFrequency="0.035"
                numOctaves="3"
                seed="7"
                result="noise"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="noise"
                scale="3.5"
                xChannelSelector="R"
                yChannelSelector="G"
                result="disp"
              />
              <feGaussianBlur in="disp" stdDeviation="0.8" />
            </filter>
          </defs>

          {/* Тёплое пятно за соцветием — «солнце» в акварели. */}
          <g filter="url(#atlas-wash)">
            <ellipse
              className="atlas-wash-in"
              style={{ "--d": "260ms" } as CSSProperties}
              cx={FLOWER.x}
              cy={FLOWER.y - 6}
              rx="132"
              ry="120"
              fill="var(--gold-wash)"
              fillOpacity="0.34"
            />
          </g>

          {/* Акварельные подкраски деталей: смещены от контура, как неточная приводка.
            Трансформацию держим на обёртке — иначе CSS-анимация её затрёт. */}
          <g id="wash" filter="url(#atlas-wash)">
            <g transform="translate(300 424) rotate(-19) translate(1.6 -1.4) scale(1.06)">
              <path
                className="atlas-wash-in"
                style={{ "--d": "520ms" } as CSSProperties}
                d={leafPath(178, 44, 26)}
                fill="var(--green-wash)"
                fillOpacity="0.62"
              />
            </g>
            <g transform="translate(312 542) rotate(196) translate(-1.4 1.2) scale(1.06)">
              <path
                className="atlas-wash-in"
                style={{ "--d": "640ms" } as CSSProperties}
                d={leafPath(126, 30, -20)}
                fill="var(--green-wash)"
                fillOpacity="0.56"
              />
            </g>
            <g transform="translate(1.6 -1.4) scale(1.05)">
              <circle
                className="atlas-wash-in"
                style={{ "--d": "1180ms" } as CSSProperties}
                cx={FLOWER.x}
                cy={FLOWER.y}
                r="40"
                fill="var(--gold)"
                fillOpacity="0.62"
              />
            </g>
          </g>

          {/* Стебель. */}
          <path
            className="daisy__part daisy__stem atlas-draw"
            style={{ "--d": "120ms" } as CSSProperties}
            d={STEM}
            pathLength="1"
            fill="none"
            stroke="var(--ink)"
            strokeWidth="1.5"
            strokeLinecap="round"
          />

          {/* Боковая ветка с бутоном. */}
          <path
            className="daisy__part daisy__bud atlas-draw"
            style={{ "--d": "260ms" } as CSSProperties}
            d="M 272 336 C 310 318, 356 300, 392 292"
            pathLength="1"
            fill="none"
            stroke="var(--ink)"
            strokeWidth="1.4"
            strokeLinecap="round"
          />

          {/* Бутон. */}
          <g className="daisy__part daisy__bud">
            <path
              className="atlas-draw"
              style={{ "--d": "560ms" } as CSSProperties}
              d="M 392 292 C 378 268, 380 240, 396 228 C 412 240, 414 268, 400 292 Z"
              pathLength="1"
              fill="var(--paper-hi)"
              stroke="var(--ink)"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <path
              className="atlas-draw"
              style={{ "--d": "680ms" } as CSSProperties}
              d="M 392 292 C 386 286, 382 278, 380 270"
              pathLength="1"
              fill="none"
              stroke="var(--ink)"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
            <path
              className="atlas-draw"
              style={{ "--d": "680ms" } as CSSProperties}
              d="M 400 292 C 406 286, 410 278, 412 270"
              pathLength="1"
              fill="none"
              stroke="var(--ink)"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
          </g>

          {/* Листья. */}
          <g className="daisy__part daisy__leaf">
            <path
              className="atlas-draw"
              style={{ "--d": "380ms" } as CSSProperties}
              d={leafPath(178, 44, 26)}
              transform="translate(300 424) rotate(-19)"
              pathLength="1"
              fill="none"
              stroke="var(--ink)"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <path
              className="atlas-draw"
              style={{ "--d": "460ms" } as CSSProperties}
              d={leafPath(178, 44, 26)}
              transform="translate(300 424) rotate(-19)"
              pathLength="1"
              fill="none"
              stroke="var(--ink-2)"
              strokeWidth="1"
              strokeLinecap="round"
            />
            <path
              className="atlas-draw"
              style={{ "--d": "420ms" } as CSSProperties}
              d={leafPath(126, 30, -20)}
              transform="translate(312 542) rotate(196)"
              pathLength="1"
              fill="none"
              stroke="var(--ink)"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <path
              className="atlas-draw"
              style={{ "--d": "500ms" } as CSSProperties}
              d={leafPath(126, 30, -20)}
              transform="translate(312 542) rotate(196)"
              pathLength="1"
              fill="none"
              stroke="var(--ink-2)"
              strokeWidth="1"
              strokeLinecap="round"
            />
          </g>

          {/* Соцветие и сердцевина — вместе, чтобы голова цветка слегка покачивалась. */}
          <g className="daisy__head">
            <g className="daisy__part daisy__petals">
              {petals.map((petal, i) => (
                <path
                  key={i}
                  className="atlas-draw"
                  style={{ "--d": `${petal.delay}ms` } as CSSProperties}
                  d={petalPath(petal.length, petal.width)}
                  transform={`translate(${FLOWER.x} ${FLOWER.y}) rotate(${petal.angle}) translate(0 -7)`}
                  pathLength="1"
                  fill="var(--paper-hi)"
                  stroke="var(--ink)"
                  strokeWidth="1.3"
                  strokeLinejoin="round"
                />
              ))}
            </g>

            {/* Сердцевина. */}
            <g className="daisy__part daisy__core">
              <circle
                className="atlas-draw"
                style={{ "--d": "1240ms" } as CSSProperties}
                cx={FLOWER.x}
                cy={FLOWER.y}
                r="40"
                pathLength="1"
                fill="none"
                stroke="var(--ink)"
                strokeWidth="1.5"
              />
              {seeds.map((seed, i) => (
                <circle
                  key={i}
                  className="atlas-fade"
                  style={{ "--d": `${seed.delay}ms` } as CSSProperties}
                  cx={seed.x}
                  cy={seed.y}
                  r="1.9"
                  fill="var(--ink)"
                  fillOpacity="0.75"
                />
              ))}
            </g>
          </g>

          {/* Красная нить: пунктирный стежок вдоль стебля. */}
          <path
            className="atlas-stitch-line"
            style={{ "--d": "1500ms" } as CSSProperties}
            d={STITCH}
            pathLength="1"
            fill="none"
            stroke="var(--thread)"
            strokeWidth="1.8"
            strokeLinecap="round"
          />

          {/* Игла, которой цветок пришит к странице. */}
          <g className="daisy__needle" transform="translate(318 676) rotate(-8)">
            <path
              className="atlas-fade"
              style={{ "--d": "2200ms" } as CSSProperties}
              d="M 0 0 L 0 -34"
              stroke="var(--ink)"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <path
              className="atlas-fade"
              style={{ "--d": "2250ms" } as CSSProperties}
              d="M 0 -34 C -4 -40, -4 -46, 0 -50 C 4 -46, 4 -40, 0 -34 Z"
              fill="var(--paper-hi)"
              stroke="var(--ink)"
              strokeWidth="1.4"
            />
          </g>

          {/* Выноски: линии-указатели с кружком на конце. */}
          <g id="anchors" fill="none" stroke="var(--ink-2)" strokeWidth="1">
            {callouts.map((callout, i) => (
              <path
                key={callout.id}
                className="atlas-lead"
                style={{ "--d": `${1700 + i * 80}ms` } as CSSProperties}
                d={callout.line}
                pathLength="1"
              />
            ))}
          </g>
          <g id="dots" className="daisy__dots">
            {callouts.map((callout) => (
              <circle
                key={callout.id}
                cx={callout.anchor.x}
                cy={callout.anchor.y}
                r="3"
                fill="var(--paper-hi)"
                stroke="var(--ink-2)"
              />
            ))}
          </g>
        </svg>

        {/* Подписи выносок — текстовая альтернатива для каждой части рисунка. */}
        {callouts.map((callout) => (
          <span
            key={callout.id}
            className={[
              "atlas-callout",
              `atlas-callout--${callout.id}`,
              callout.align === "end" ? "atlas-callout--end" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            style={{ left: callout.left, top: callout.top }}
          >
            <b>{callout.title}</b>
            <i>{callout.note}</i>
          </span>
        ))}

        {/* На узких экранах выноски становятся кружками с номерами. */}
        {callouts.map((callout, i) => (
          <span
            key={callout.id}
            className="atlas-marker"
            style={{ left: callout.markerLeft, top: callout.markerTop }}
          >
            {i + 1}
          </span>
        ))}

        <span className="atlas-handnote">шить намертво</span>
      </div>

      {/* Список частей рисунка — текстовый аналог выносок для узких экранов. */}
      <ol className="atlas-legend">
        {callouts.map((callout, i) => (
          <li key={callout.id}>
            <b>{i + 1}.</b> {callout.title} — {callout.note}
          </li>
        ))}
      </ol>

      <figcaption className="atlas-hero__caption">
        Табл. I. Ромашка аптечная, пришитая к странице красной нитью. Состав рисунка: сердцевина,
        лепестки, бутон, лист, стебель.
      </figcaption>
    </figure>
  );
}
