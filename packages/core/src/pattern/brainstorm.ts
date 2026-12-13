import { GARMENT_CATALOG, type DesignSpec, type GarmentId } from "./contracts";
import { DEFAULT_SEAM_ALLOWANCE_MM } from "../registry/norms";

/**
 * Подбор изделия по желанию человека: агент «Дизайнер».
 *
 * Человек говорит своими словами — «хочу лёгкую юбку в пол», — а получает
 * несколько готовых вариантов: спецификацию и эскиз. Спецификация закрытая и
 * проверяемая: модель не придумывает миллиметры, а выбирает из того, что
 * ядро умеет построить.
 *
 * Эскиз рисуется кодом, а не картинкой: это схема силуэта по параметрам
 * спецификации. Настоящая выкройка строится отдельно — по книжному рецепту и
 * по меркам.
 */

/** Запрос на подбор. */
export type BrainstormRequest = {
  /** Что хочет человек, своими словами. */
  wish: string;
  /** Мерки, если они уже есть: от них зависят длины. */
  measurements?: Record<string, number>;
};

/**
 * Опции подбора: как отдавать результат и когда остановиться.
 *
 * Отдельный аргумент, а не поле запроса: желание — это про изделие, а эти
 * настройки — про передачу ответа. Старые вызовы `brainstorm({ wish })`
 * остаются рабочими: второй аргумент не обязателен.
 */
export type BrainstormOptions = {
  /**
   * Кусок текста по мере готовности.
   *
   * Подбор считается целиком, но куски всё равно отдаются по одному на
   * найденный вариант: клиенту нужно видеть, что работа идёт.
   */
  onDelta?: (text: string) => void;
  /**
   * Отмена работы.
   *
   * Клиент отключился — считать больше не нужно.
   */
  signal?: AbortSignal;
};

/** Вариант изделия: спецификация, эскиз и объяснение. */
export type BrainstormIdea = {
  id: string;
  /** Заголовок для человека. */
  title: string;
  /** Что это изделие и зачем оно. */
  summary: string;
  /** Спецификация: её можно построить. */
  spec: DesignSpec;
  /** Эскиз изделия, SVG. */
  sketch: string;
  /** Почему предложен именно этот вариант. */
  reasons: string[];
};

/** Изделия, для которых есть построение. */
const READY: GarmentId[] = GARMENT_CATALOG.filter((item) => item.status === "ready").map(
  (item) => item.id
);

/**
 * Точные слова: называют конкретный крой.
 *
 * Проверяются первыми: «юбка-солнце» — это один крой, а не все юбки.
 */
const SPECIFIC: Array<{ pattern: RegExp; garments: GarmentId[] }> = [
  { pattern: /четверт/i, garments: ["quarter-circle-skirt"] },
  { pattern: /полукруг|полусолнц/i, garments: ["half-circle-skirt"] },
  { pattern: /солнц/i, garments: ["circle-skirt"] },
  {
    // Клиньевая юбка: крой задаётся числом клиньев (Pivnick 1949, стр. 88).
    pattern: /клин/i,
    garments: ["gored-skirt"],
  },
  {
    pattern:
      /детск\w*\s*(?:и\s*)?(?:панталон|штаны|брюк)|(?:панталон|штаны|брюк)\w*\s*(?:для\s*)?детск/i,
    garments: ["drawers-child"],
  },
  {
    pattern:
      /взросл\w*\s*(?:и\s*)?(?:панталон|штаны|брюк)|(?:панталон|штаны|брюк)\w*\s*(?:для\s*)?взросл/i,
    garments: ["drawers-adult"],
  },
  { pattern: /ночн\w*\s*(?:рубашк|сорочк)|сорочк\w*\s*для\s*ноч/i, garments: ["nightgown"] },
  {
    // Комбинация: крой ICS 1926 «Two-Piece Slip» (стр. 3–6) — по четырём
    // меркам, прямо на ткани.
    pattern: /комбинац|слип/i,
    garments: ["slip"],
  },
  { pattern: /жакет|пиджак/i, garments: ["jacket"] },
  { pattern: /лиф|корсет/i, garments: ["waist"] },
];

/** Общие слова: называют вид изделия. */
const GENERAL: Array<{ pattern: RegExp; garments: GarmentId[] }> = [
  {
    pattern: /юбк|юбочк/i,
    garments: ["circle-skirt", "half-circle-skirt", "quarter-circle-skirt", "gored-skirt"],
  },
  { pattern: /панталон|штаны|брюк|трус/i, garments: ["drawers-adult", "drawers-child"] },
  { pattern: /ночн\w*\s*(?:рубашк|сорочк)|сорочк/i, garments: ["nightgown"] },
  { pattern: /жакет|пиджак/i, garments: ["jacket"] },
  { pattern: /лиф|корсет/i, garments: ["waist"] },
];

/** Подпись изделия. */
const LABELS: Record<string, string> = Object.fromEntries(
  GARMENT_CATALOG.map((item) => [item.id, item.label])
);

/** Силуэт под изделие. */
const SILHOUETTE: Record<string, DesignSpec["silhouette"]> = {
  "circle-skirt": "circle",
  "half-circle-skirt": "half-circle",
  "quarter-circle-skirt": "quarter-circle",
  // Клиньевая юбка по умолчанию шестиклинная (Pivnick 1949, стр. 88–90).
  "gored-skirt": "gored-6",
  "drawers-child": "straight",
  "drawers-adult": "straight",
  slip: "straight",
  waist: "straight",
  jacket: "straight",
  nightgown: "aline",
};

/**
 * Какие изделия подходят под желание.
 *
 * Если ничего не распознали — предлагаем всё, что умеем строить: лучше
 * показать четыре варианта, чем ответить «не понял».
 */
function garmentsFor(wish: string): GarmentId[] {
  for (const { pattern, garments } of SPECIFIC) {
    if (pattern.test(wish)) return [...garments];
  }
  const found: GarmentId[] = [];
  for (const { pattern, garments } of GENERAL) {
    if (!pattern.test(wish)) continue;
    for (const garment of garments) {
      if (READY.includes(garment) && !found.includes(garment)) found.push(garment);
    }
  }
  return found.length > 0 ? found : READY;
}

/** Сколько сантиметров будет длина изделия по умолчанию. */
function defaultLengthMm(garment: GarmentId): number {
  if (garment.startsWith("drawers")) return 500;
  if (garment === "nightgown") return 1100;
  // Пример из книги ICS 1926 (стр. 5): «if you wish to have the finished
  // length of your slip 40 inches» — 40 дюймов от плеча до низа.
  if (garment === "slip") return 1016;
  return 600;
}

/** Короткое число: без дробной части. */
function round(value: number): string {
  return String(Math.round(value));
}

/**
 * Эскиз юбки: от талии вниз, с расклешем или без.
 *
 * Рисуется по правилам спецификации: длина — высота, расклеш — разница между
 * талией и низом, круглая юбка — дуга.
 */
function skirtSketch(spec: DesignSpec): string {
  const waist = 90;
  const flare = spec.flare?.mm ?? 0;
  const round_ = spec.silhouette === "circle" || spec.silhouette === "half-circle";
  const height = Math.max(120, Math.min(260, (spec.lengthMm / 900) * 260));
  const hem = round_ ? waist + 120 : waist + Math.min(flare, 160);
  const bottom = 300;
  const top = bottom - height;
  const body = round_
    ? `M ${round(waist / 2)} ${top} Q ${round(waist / 2 - 30)} ${round(bottom - height / 2)} ${round(
        (waist - hem) / 2
      )} ${bottom} L ${round((waist + hem) / 2)} ${bottom} Q ${round(waist / 2 + 30)} ${round(
        bottom - height / 2
      )} ${round(waist / 2)} ${top} Z`
    : `M ${round(waist / 2)} ${top} L ${round((waist - hem) / 2)} ${bottom} L ${round(
        (waist + hem) / 2
      )} ${bottom} L ${round(waist / 2)} ${top} Z`;
  return sketch(body, `M ${round(waist / 2)} ${top - 18} L ${round(waist / 2)} ${top}`);
}

/** Эскиз панталон: две штанины от пояса. */
function drawersSketch(spec: DesignSpec): string {
  const waist = 80;
  const height = Math.max(140, Math.min(260, (spec.lengthMm / 800) * 260));
  const bottom = 300;
  const top = bottom - height;
  const leg = 26;
  const body = [
    `M ${round(waist / 2)} ${top}`,
    `L ${round(waist / 2 + leg)} ${top}`,
    `L ${round(waist / 2 + leg + 6)} ${bottom}`,
    `L ${round(waist / 2 - 4)} ${bottom}`,
    `L ${round(waist / 2)} ${top + 40}`,
    `L ${round(waist / 2 - leg - 6)} ${bottom}`,
    `L ${round(waist / 2 - leg - 12)} ${bottom}`,
    `L ${round(waist / 2 - leg)} ${top}`,
    "Z",
  ].join(" ");
  return sketch(body, `M ${round(waist / 2)} ${top - 18} L ${round(waist / 2)} ${top}`);
}

/** Эскиз комбинации: прямое полотно с бретелями через плечо. */
function slipSketch(spec: DesignSpec): string {
  const bodyWidth = 84;
  const hemWidth = 104;
  const height = Math.max(180, Math.min(270, (spec.lengthMm / 1100) * 270));
  const bottom = 296;
  const top = bottom - height;
  const body = [
    `M ${round(-bodyWidth / 2)} ${top}`,
    `L ${round(bodyWidth / 2)} ${top}`,
    `L ${round(hemWidth / 2)} ${bottom}`,
    `L ${round(-hemWidth / 2)} ${bottom}`,
    "Z",
  ].join(" ");
  // Бретели идут через плечо: на рисунке это две линии от верхних углов.
  const straps = [
    `M ${round(-bodyWidth / 2 - 4)} ${top} L ${round(-22)} ${top - 26}`,
    `M ${round(bodyWidth / 2 + 4)} ${top} L ${round(22)} ${top - 26}`,
  ].join(" ");
  // Пунктир — линия подгибки низа.
  const hem = `M ${round(-hemWidth / 2 + 4)} ${bottom - 26} L ${round(hemWidth / 2 - 4)} ${bottom - 26}`;
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 330" role="img">',
    '<rect x="0" y="0" width="240" height="330" fill="#fafaf9"/>',
    `<path d="${body}" fill="#e7e5e4" stroke="#44403c" stroke-width="2"/>`,
    `<path d="${straps}" fill="none" stroke="#44403c" stroke-width="2"/>`,
    `<path d="${hem}" stroke="#a8a29e" stroke-width="1.5" stroke-dasharray="4 4"/>`,
    "</svg>",
  ].join("");
}

/** Общая обёртка эскиза. */
function sketch(body: string, waistLine: string): string {
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 330" role="img">',
    '<rect x="0" y="0" width="240" height="330" fill="#fafaf9"/>',
    `<path d="${body}" fill="#e7e5e4" stroke="#44403c" stroke-width="2"/>`,
    `<path d="${waistLine}" stroke="#a8a29e" stroke-width="1.5" stroke-dasharray="4 4"/>`,
    "</svg>",
  ].join("");
}

/** Варианты одного изделия: длина, посадка и пояс. */
function variantsFor(garment: GarmentId): Array<{
  title: string;
  summary: string;
  reasons: string[];
  patch: Partial<DesignSpec>;
}> {
  const label = LABELS[garment] ?? garment;
  if (garment === "nightgown") {
    return [
      {
        title: `${label}: до колена`,
        summary: "Ночная рубашка по колено, юбка собрана по груди.",
        reasons: [
          "Крой Blair 1897: корпус по книжному чертежу, юбка собирается по линии груди.",
          "Длина считается от основания шеи до низа.",
        ],
        patch: { lengthMm: 1050, waistFinish: "none", easeProfile: "classic" },
      },
      {
        title: `${label}: в пол`,
        summary: "Длинная ночная рубашка с запасом на подгибку.",
        reasons: [
          "Длинный корпус: боковые линии идут от груди наклонно до низа.",
          "Юбка в пол: ткань идёт свободно, низ подгибается.",
        ],
        patch: { lengthMm: 1350, waistFinish: "none", easeProfile: "classic" },
      },
    ];
  }
  if (garment === "slip") {
    return [
      {
        title: `${label}: под платье`,
        summary: "Комбинация по книжному крою: вытачка на боку, глубокий низ.",
        reasons: [
          "Крой ICS 1926: четыре мерки — грудь, бёдра, подмышечная и длина.",
          "Вытачка на боку собирается: посадка по фигуре и свобода внизу.",
        ],
        patch: { lengthMm: 1016, waistFinish: "none", easeProfile: "classic" },
      },
      {
        title: `${label}: под тонкое платье`,
        summary: "Длиннее и свободнее — под тонкие летние платья.",
        reasons: [
          "Тот же книжный крой, но свободнее: прибавка на грудь и бёдра.",
          "Длинный низ: под длинным платьем комбинация не показывается.",
        ],
        patch: { lengthMm: 1200, waistFinish: "none", easeProfile: "loose" },
      },
    ];
  }
  if (garment === "waist" || garment === "jacket") {
    return [
      {
        title: `${label}: по фигуре`,
        summary: "Плотно по фигуре, вытачки полочки по книжному чертежу.",
        reasons: [
          "Крой Blair 1897: чертёж лифа и жакета с вытачками 1½″ и 2″.",
          "Приталенная посадка: свободы минимум.",
        ],
        patch: { easeProfile: "fitted", waistFinish: "none" },
      },
      {
        title: `${label}: свободный`,
        summary: "Свободнее по груди и талии.",
        reasons: [
          "Свободная посадка добавляет несколько сантиметров в талию.",
          "Подходит, если мерки сняты поверх домашней одежды.",
        ],
        patch: { easeProfile: "loose", waistFinish: "none" },
      },
    ];
  }
  if (garment.startsWith("drawers")) {
    return [
      {
        title: `${label}: классика`,
        summary: "Свободные штаны на резинке, посадка классическая.",
        reasons: [
          "Крой Blair 1897: две мерки — талия и длина через бедро до колена.",
          "Посадка классическая: прибавка на талии и бёдрах по меркам.",
        ],
        patch: { easeProfile: "classic", waistFinish: "elastic" },
      },
      {
        title: `${label}: свободные`,
        summary: "Шире в бёдрах, если мерки с запасом.",
        reasons: [
          "Свободная посадка добавляет к бёдрам 8–14 см.",
          "Подходит, если мерки сняты поверх домашней одежды.",
        ],
        patch: { easeProfile: "loose", waistFinish: "elastic" },
      },
    ];
  }
  return [
    {
      title: `${label}: до колена`,
      summary: "Юбка чуть выше колена, пояс на резинке.",
      reasons: [
        "Проверка: нарядная длина, с ней удобно ходить.",
        "Пояс на резинке: талия не должна быть свободной.",
      ],
      patch: {
        lengthMm: 550,
        waistFinish: "elastic",
        easeProfile: "classic",
        flare: { from: "waist", mm: 120 },
      },
    },
    {
      title: `${label}: в пол`,
      summary: "Длинная юбка с поясом.",
      reasons: [
        "Длина в пол: по подолу ткань идёт свободно.",
        "Пояс на резинке держит талию, клёш остаётся ровным.",
      ],
      patch: {
        lengthMm: 800,
        waistFinish: "band",
        easeProfile: "classic",
        flare: { from: "waist", mm: 220 },
      },
    },
  ];
}

/**
 * Подбирает изделия под желание.
 *
 * Возвращает от трёх до четырёх вариантов: по одному-два на каждое
 * подходящее изделие. Порядок — от самого близкого к желанию.
 *
 * Второй аргумент необязателен: он нужен потоковой отдаче — куски по
 * готовности (`onDelta`) и отмена при обрыве клиента (`signal`).
 */
export function brainstorm(
  request: BrainstormRequest,
  options: BrainstormOptions = {}
): BrainstormIdea[] {
  const wish = request.wish.trim();
  const garments = garmentsFor(wish);
  const ideas: BrainstormIdea[] = [];

  for (const garment of garments) {
    for (const variant of variantsFor(garment)) {
      if (ideas.length >= 4) break;
      if (options.signal?.aborted) throw abortError();
      const spec: DesignSpec = {
        garment,
        silhouette: SILHOUETTE[garment] ?? "straight",
        waistFinish: "band",
        dartPlacement: "none",
        sleeve: "none",
        collar: "none",
        closure: "none",
        lengthMm: defaultLengthMm(garment),
        easeProfile: "classic",
        seamAllowanceMm: DEFAULT_SEAM_ALLOWANCE_MM,
        ...variant.patch,
      };
      const reasons = [...variant.reasons];
      if (wish.length > 0) reasons.unshift(`Под запрос «${wish}».`);
      const sketchSvg =
        garment === "slip"
          ? slipSketch(spec)
          : garment.startsWith("drawers")
            ? drawersSketch(spec)
            : skirtSketch(spec);
      const idea: BrainstormIdea = {
        id: `${garment}-${ideas.length + 1}`,
        title: variant.title,
        summary: variant.summary,
        spec,
        sketch: sketchSvg,
        reasons,
      };
      ideas.push(idea);
      // Кусок текста по готовности: клиент показывает, что подбор идёт.
      options.onDelta?.(idea.title);
    }
    if (ideas.length >= 4) break;
  }

  return ideas;
}

/**
 * Ошибка отмены: клиент отключился, работа прекращается.
 *
 * Имя `AbortError` — признак отмены: её не показывают человеку как ошибку.
 */
function abortError(): Error {
  const error = new Error("Подбор отменён.");
  error.name = "AbortError";
  return error;
}
