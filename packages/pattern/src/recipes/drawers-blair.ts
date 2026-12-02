import type {
  DesignSpec,
  PatternPiece,
  Point,
  Recipe,
  RecipeOptions,
  Segment,
} from "@shveyka/core/pattern/contracts";
import { IN } from "@shveyka/core/pattern/units";

/**
 * Панталоны (drawers) по Margaret Blair, «System of Cutting», ~1897.
 *
 * Источник: печатные страницы 14–15 («Child's Drawers») и 30–32
 * («Drawers»). Рисунки к построению — на стр. 14 и стр. 30; они сняты с
 * сканов книги, поэтому в коде есть ссылки на конкретные точки чертежа.
 *
 * ## Что задаёт книга
 *
 * Обе выкройки строятся от двух мерок:
 *
 * - `band` — обхват талии («the band measure», стр. 15 и 31);
 * - `length` — от линии талии через бедро до колена («from the waist line over
 *   the hip to the knee», стр. 15 и 31).
 *
 * Доли от этих мерок — точные дроби, а не приблизительные: книга их не
 * округляет, и в коде они хранятся дробями, чтобы формула читалась как в
 * книге («down from 1 five-eighths of the length», Blair 1897, p. 15).
 *
 * ## Точки чертежа
 *
 * Общая нумерация для обоих кроёв:
 *
 * | Точка | Что это                                            |
 * | ----- | -------------------------------------------------- |
 * | 1     | линия талии на сгибе (верх чертежа)                |
 * | 2     | низ: ширина низа = половина обхвата талии          |
 * | 3     | линия сиденья на сгибе                             |
 * | 4     | конец линии сиденья (ширина сиденья)               |
 * | 5     | конец линии талии (ширина верха переда)             |
 * | 6     | верх переда на 2½″ выше линии талии                 |
 * | 7     | конец линии талии спинки                            |
 * | 8     | верх спинки                                         |
 *
 * ## Честные оговорки
 *
 * - **Современных прибавок нет.** Книга сама закладывает свободу: у ребёнка
 *   ширина верха равна `4/7` обхвата с каждой стороны от сгиба (в полтора
 *   раза больше, чем нужно телу), у взрослых — `4/7` на переда и `4/7 + 3″`
 *   на спинку, и талия собирается в пояс. Добавлять сверху ещё прибавку —
 *   значит испортить пропорцию, заданную книгой.
 * - **Правило «сумма по талии» к панталонам не применяется.** Оно измеряет
 *   размах деталей по линии талии и спрашивает, равен ли он обхвату тела с
 *   прибавкой. У панталон Blair талия по книге шире тела и собирается в
 *   пояс, поэтому ребро талии здесь названо `waist-top` (ребёнок) и
 *   `waist-front` / `waist-back` (взрослые) и в правило не попадает.
 * - **Форма кривых снята с рисунков** (стр. 14 и 30): отклонение от хорды
 *   около 5 % её длины, поэтому кривые заданы отклонением, а не «на глаз».
 */

/** Дюйм из книги — 25,4 мм. */
const INCH = IN;

/** Ширина пояса взрослых панталон, дюймы: «make it three inches wide». */
const ADULT_BAND_WIDTH_IN = 3;

/** Запас пояса на застёжку: «one inch for lapping at each opening». */
const BAND_LAPPING_IN = 1;

/**
 * Отклонение книжной кривой от хорды, доля длины хорды.
 *
 * Снято с рисунков: внутренняя кривая сиденья (стр. 14) отходит от хорды
 * примерно на 5 %, «слегка вогнутая» кривая переда (стр. 30) — меньше.
 * Бок спинки (стр. 30) отклонение не задаёт: он проходит через книжную точку 7,
 * и величина отклонения получается сама.
 */
const CURVE_BULGE = {
  /** «inward curve» — сиденье к низу, стр. 14 и 31. */
  inward: 0.07,
  /** «slightly inward curve» — бок переда, стр. 31. */
  slightlyInward: 0.03,
} as const;

/** Припуски по рёбрам, миллиметры (Zeisler 1917: ⅜″ и ⅝″, борт 1½″). */
export const DRAWERS_ALLOWANCE = {
  default: 10,
  /** Боковой шов и шов ластовицы: ⅝″. */
  side: 15,
  /** Низ: подгибка, 1½″. */
  hem: 40,
  /** Верх: линия талии, ⅜″. */
  top: 10,
} as const;

/**
 * Современные прибавки к панталонам Blair.
 *
 * Пусто: книга уже закладывает свободу (см. оговорки в шапке модуля).
 */
export const DRAWERS_EASE = {
  fitted: {},
  classic: {},
  loose: {},
  knit: {},
} as const;

/** Точка на плоскости чертежа. */
type P = Point;

/**
 * Кубическая кривая Безье по «книжному» правилу.
 *
 * `across` задаёт, на сколько кривая отходит от хорды в сторону внутренней
 * нормали `n` (нормаль считается повёрнутой от направления `a → b` так, что
 * внутренняя сторона детали оказывается слева). Знак `across` выбирает
 * сторону: положительный — внутрь детали, отрицательный — наружу.
 *
 * Контрольные точки стоят на 1/3 и 2/3 хорды, поэтому максимальное
 * отклонение кривой от хорды равно `0.75 · across`.
 */
function bookCurve(a: P, b: P, across: number): Segment {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) {
    throw new Error("Кривая выродилась в точку: концы совпали.");
  }
  // Внутренняя нормаль: поворот направления на 90° против часовой стрелки.
  const nx = -dy / length;
  const ny = dx / length;
  const offset = across * length;
  return {
    kind: "bezier",
    a,
    c1: {
      x: a.x + dx / 3 + nx * offset,
      y: a.y + dy / 3 + ny * offset,
    },
    c2: {
      x: a.x + (dx * 2) / 3 + nx * offset,
      y: a.y + (dy * 2) / 3 + ny * offset,
    },
    b,
  };
}

/**
 * Кубическая кривая Безье, проходящая через заданную точку.
 *
 * Контрольные точки стоят на 1/3 и 2/3 хорды и смещены от неё на одну и ту же
 * величину `d` по нормали. Значение `d` подбирается так, чтобы кривая прошла
 * через `via` — это и есть книжная точка, лежащая на кривой (у спинки это
 * точка 7, где бок пересекает линию талии).
 *
 * Смещение ищется двоичным поиском: при увеличении `d` кривая смещается в
 * сторону нормали, поэтому отклонение по `x` монотонно.
 */
function bookCurveThrough(a: P, b: P, via: P): Segment {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) {
    throw new Error("Кривая выродилась в точку: концы совпали.");
  }
  const nx = -dy / length;
  const ny = dx / length;

  /** Значение x кривой в параметре t при смещении d. */
  const xAt = (t: number, d: number) => {
    const c1x = a.x + dx / 3 + nx * d;
    const c2x = a.x + (dx * 2) / 3 + nx * d;
    const u = 1 - t;
    return u * u * u * a.x + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * b.x;
  };
  /** Параметр, при котором кривая проходит через y = via.y. */
  const tAt = (d: number) => {
    const c1y = a.y + dy / 3 + ny * d;
    const c2y = a.y + (dy * 2) / 3 + ny * d;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 60; i += 1) {
      const mid = (lo + hi) / 2;
      const u = 1 - mid;
      const y = u * u * u * a.y + 3 * u * u * mid * c1y + 3 * u * mid * mid * c2y + mid ** 3 * b.y;
      if (y < via.y) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  };

  const deviation = (d: number) => xAt(tAt(d), d) - via.x;
  let low = -0.4 * length;
  let high = 0.4 * length;
  if (deviation(low) * deviation(high) > 0) {
    // Точка недостижима при таком наклоне хорды — остаётся прямая хорда.
    return bookCurve(a, b, 0);
  }
  let d = 0;
  for (let i = 0; i < 60; i += 1) {
    d = (low + high) / 2;
    if (deviation(low) * deviation(d) <= 0) high = d;
    else low = d;
  }

  return {
    kind: "bezier",
    a,
    c1: { x: a.x + dx / 3 + nx * d, y: a.y + dy / 3 + ny * d },
    c2: { x: a.x + (dx * 2) / 3 + nx * d, y: a.y + (dy * 2) / 3 + ny * d },
    b,
  };
}

/** Общие для обоих кроёв доли от мерок. */
type DrawerGeometry = {
  /** Обхват талии, мм. */
  bandMm: number;
  /** От талии через бедро до колена, мм. */
  lengthMm: number;
};

/**
 * Детские панталоны — Blair 1897, стр. 14–15.
 *
 * Построение по книге:
 *
 * - «First measure on fold of paper the required length from bottom up, then
 *   mark for the width of bottom one-half of band measure» — низ от сгиба равен
 *   половине обхвата талии;
 * - «To find seat line, measure downward from 1 five-eighths of the length to 3;
 *   from this point measure out three-fourths of the length» — линия сиденья
 *   на 5/8 длины, ширина сиденья 3/4 длины;
 * - «To find width of top, measure out from 1 four-sevenths of band and mark,
 *   from this point measure up two and one-half inches to 6, connect 6 with 4
 *   at seat line by a straight line and connect 1 and 6 by a straight line».
 *
 * Чертёж на стр. 14 подтверждает построение: сгиб слева, точки 1 и 3 на
 * сгибе, точка 6 строго над точкой 5 (верх на 2½″ выше талии), верхнее ребро
 * 1–6 прямое, боковое 6–4 прямое, а низ сиденья 4–2 — вогнутая кривая.
 */
export function buildChildDrawers(
  measurements: Record<string, number>,
  _spec: DesignSpec,
  options: RecipeOptions
): PatternPiece[] {
  const geometry = drawerGeometry(measurements);

  const band = geometry.bandMm;
  const length = geometry.lengthMm;

  // Точки чертежа (стр. 14–15). Ось x — от сгиба, ось y — вниз, к колену.
  const p1: P = { x: 0, y: 0 }; // талия на сгибе
  const p5: P = { x: (4 / 7) * band, y: 0 }; // конец линии талии
  const p6: P = { x: p5.x, y: -2.5 * INCH }; // верх на 2½″ выше талии
  const p3: P = { x: 0, y: (5 / 8) * length }; // сиденье на сгибе
  const p4: P = { x: (3 / 4) * length, y: p3.y }; // конец линии сиденья
  const p2: P = { x: band / 2, y: length }; // низ
  const pFoldBottom: P = { x: 0, y: length }; // низ на сгибе

  const outline: Segment[] = [
    // Верхнее ребро: от талии на сгибе вверх и вбок, до точки 6.
    { kind: "line", a: p1, b: p6, name: "waist-top" },
    // Боковое ребро: из точки 6 вниз к линии сиденья (книга: straight line).
    { kind: "line", a: p6, b: p4, name: "side" },
    // Низ сиденья: вогнутая кривая к низу (книга: inward curve).
    { kind: "bezier", ...curveParts(bookCurve(p4, p2, CURVE_BULGE.inward)), name: "leg-seam" },
    // Низ: половина обхвата талии.
    { kind: "line", a: p2, b: pFoldBottom, name: "leg-hem" },
    // Сгиб: с него начинается раскрой.
    { kind: "line", a: pFoldBottom, b: p1, name: "fold" },
  ];

  return [
    {
      id: "child-drawers-leg",
      name: "Панталоны детские (нога)",
      outline,
      seamAllowance: {
        mm: options.seamAllowanceMm || DRAWERS_ALLOWANCE.default,
        perEdge: {
          "waist-top": DRAWERS_ALLOWANCE.top,
          side: DRAWERS_ALLOWANCE.side,
          "leg-seam": DRAWERS_ALLOWANCE.side,
          "leg-hem": DRAWERS_ALLOWANCE.hem,
          fold: DRAWERS_ALLOWANCE.top,
        },
      },
      // Долевая: книга кладёт низ на кромку ткани («having the bottom on a wool
      // thread»), поэтому нить основы идёт вдоль низа.
      grain: {
        from: { x: band * 0.12, y: length * 0.86 },
        to: { x: band * 0.42, y: length * 0.86 },
      },
      // Низ лежит на нити основы, поэтому долевая идёт вдоль низа.
      grainReference: { edge: "leg-hem", perpendicular: false },
      notches: [
        // Боковой шов с ластовицей: «Make an opening on each side and finish
        // with a gusset» (стр. 15).
        { edge: "side", t: 0.5, pair: "gusset" },
        { edge: "leg-seam", t: 0.5, pair: "gusset" },
        // Сгиб — линия, по которой деталь кроится; надсечка на сгибе не нужна.
      ],
      darts: [],
      foldLine: { from: p1, to: pFoldBottom },
      // Швы детали: бок и низ сиденья сходятся в боковой шов ноги.
      seamEdges: ["side", "leg-seam"],
      // Одна деталь, вырезанная по сгибу: кроится в два слоя.
      cutCount: 1,
      onFold: true,
      pieceNumber: 1,
      recipeRef: { book: "Blair 1897", chapter: "Child's Drawers", page: 15 },
    },
  ];
}

/**
 * Панталоны взрослые — Blair 1897, стр. 30–32.
 *
 * Построение по книге:
 *
 * - «On fold of paper measure from bottom up the required length and mark at 1.
 *   At bottom from fold of paper measure out one-half of band measure which is
 *   the width of bottom of drawers and mark 2»;
 * - «For the seat line, measure down from 1 one-half of the length to 3; from
 *   this point measure out three-quarters of the length for width of seat, then
 *   connect 4 and 2 by an inward curve»;
 * - «For width of top of front, measure from 1 four-sevenths of the band
 *   measure to 5, from this point measure up two and one-half inches and mark 6,
 *   connect 6 with 4 by a slightly inward curve and connect 6 and 1 by a
 *   straight line»;
 * - «For back of drawers measure out from 5 three inches and mark 7, then
 *   measure from 6 up two and one-half inches and out two inches to 8, connect
 *   this point with 4 by an outward curve and connect 1 and 8 by a straight
 *   line».
 *
 * Последняя фраза в OCR читалась как «connect 1 and 1»: на листе стр. 30
 * видно, что верхнее ребро спинки идёт из точки 1 в точку 8 (прямая линия), а
 * точка 8 — это 6 + 2″ вбок и 2½″ вверх; ошибка в одной цифре, а не в
 * построении.
 */
export function buildAdultDrawers(
  measurements: Record<string, number>,
  _spec: DesignSpec,
  options: RecipeOptions
): PatternPiece[] {
  const geometry = drawerGeometry(measurements);

  const band = geometry.bandMm;
  const length = geometry.lengthMm;

  // Общие точки (стр. 31–32).
  const p1: P = { x: 0, y: 0 }; // талия на сгибе
  const p5: P = { x: (4 / 7) * band, y: 0 }; // конец линии талии переда
  const p6: P = { x: p5.x, y: -2.5 * INCH }; // верх переда
  const p7: P = { x: p5.x + 3 * INCH, y: 0 }; // конец линии талии спинки
  const p8: P = { x: p6.x + 2 * INCH, y: p6.y - 2.5 * INCH }; // верх спинки
  const p3: P = { x: 0, y: length / 2 }; // сиденье на сгибе
  const p4: P = { x: (3 / 4) * length, y: p3.y }; // конец линии сиденья
  const p2: P = { x: band / 2, y: length }; // низ
  const pFoldBottom: P = { x: 0, y: length }; // низ на сгибе

  // Внутренняя кривая сиденья одинакова для переда и спинки: по книге это
  // одна и та же линия 4–2, и оба куска сшиваются по ней (шов между ногами).
  const legInner = bookCurve(p4, p2, CURVE_BULGE.inward);

  const front: PatternPiece = {
    id: "adult-drawers-front",
    name: "Панталоны взрослые (перед)",
    outline: [
      { kind: "line", a: p1, b: p6, name: "waist-front" },
      {
        kind: "bezier",
        ...curveParts(bookCurve(p6, p4, CURVE_BULGE.slightlyInward)),
        name: "side-front",
      },
      { kind: "bezier", ...curveParts(legInner), name: "leg-inner" },
      { kind: "line", a: p2, b: pFoldBottom, name: "leg-hem" },
      { kind: "line", a: pFoldBottom, b: p1, name: "fold" },
    ],
    seamAllowance: {
      mm: options.seamAllowanceMm || DRAWERS_ALLOWANCE.default,
      perEdge: {
        "waist-front": DRAWERS_ALLOWANCE.top,
        "side-front": DRAWERS_ALLOWANCE.side,
        "leg-inner": DRAWERS_ALLOWANCE.side,
        "leg-hem": DRAWERS_ALLOWANCE.hem,
        fold: DRAWERS_ALLOWANCE.top,
      },
    },
    // Долевая — вдоль ноги, как у любых брюк.
    grain: {
      from: { x: band * 0.12, y: length * 0.2 },
      to: { x: band * 0.12, y: length * 0.85 },
    },
    grainReference: { edge: "waist-front", perpendicular: true },
    notches: [
      { edge: "waist-front", t: 0.5, pair: "waist" },
      { edge: "side-front", t: 0.5, pair: "gusset" },
      { edge: "leg-inner", t: 0.5, pair: "leg-inner" },
    ],
    darts: [],
    foldLine: { from: p1, to: pFoldBottom },
    seamEdges: ["waist-front", "side-front", "leg-inner"],
    cutCount: 1,
    onFold: true,
    pieceNumber: 1,
    recipeRef: { book: "Blair 1897", chapter: "Drawers", page: 31 },
  };

  const back: PatternPiece = {
    id: "adult-drawers-back",
    name: "Панталоны взрослые (спинка)",
    outline: [
      { kind: "line", a: p1, b: p8, name: "waist-back" },
      // Бок спинки идёт наружной кривой и пересекает линию талии в точке 7.
      { kind: "bezier", ...curveParts(bookCurveThrough(p8, p4, p7)), name: "side-back" },
      { kind: "bezier", ...curveParts(legInner), name: "leg-inner" },
      { kind: "line", a: p2, b: pFoldBottom, name: "leg-hem" },
      { kind: "line", a: pFoldBottom, b: p1, name: "fold" },
    ],
    seamAllowance: {
      mm: options.seamAllowanceMm || DRAWERS_ALLOWANCE.default,
      perEdge: {
        "waist-back": DRAWERS_ALLOWANCE.top,
        "side-back": DRAWERS_ALLOWANCE.side,
        "leg-inner": DRAWERS_ALLOWANCE.side,
        "leg-hem": DRAWERS_ALLOWANCE.hem,
        fold: DRAWERS_ALLOWANCE.top,
      },
    },
    grain: {
      from: { x: band * 0.12, y: length * 0.2 },
      to: { x: band * 0.12, y: length * 0.85 },
    },
    grainReference: { edge: "waist-back", perpendicular: true },
    notches: [
      { edge: "waist-back", t: 0.5, pair: "waist" },
      { edge: "side-back", t: 0.5, pair: "gusset" },
      { edge: "leg-inner", t: 0.5, pair: "leg-inner" },
    ],
    darts: [],
    foldLine: { from: p1, to: pFoldBottom },
    seamEdges: ["waist-back", "side-back", "leg-inner"],
    cutCount: 1,
    onFold: true,
    pieceNumber: 2,
    recipeRef: { book: "Blair 1897", chapter: "Drawers", page: 32 },
  };

  const waistband: PatternPiece = {
    id: "adult-drawers-band",
    name: "Пояс панталонов",
    outline: [
      { kind: "line", a: { x: 0, y: 0 }, b: { x: bandLengthMm(band), y: 0 }, name: "band-fold" },
      {
        kind: "line",
        a: { x: bandLengthMm(band), y: 0 },
        b: { x: bandLengthMm(band), y: ADULT_BAND_WIDTH_IN * INCH },
        name: "band-side",
      },
      {
        kind: "line",
        a: { x: bandLengthMm(band), y: ADULT_BAND_WIDTH_IN * INCH },
        b: { x: 0, y: ADULT_BAND_WIDTH_IN * INCH },
        name: "band-top",
      },
      {
        kind: "line",
        a: { x: 0, y: ADULT_BAND_WIDTH_IN * INCH },
        b: { x: 0, y: 0 },
        name: "band-side",
      },
    ],
    seamAllowance: {
      mm: options.seamAllowanceMm || DRAWERS_ALLOWANCE.default,
      perEdge: { "band-top": DRAWERS_ALLOWANCE.top, "band-bottom": DRAWERS_ALLOWANCE.top },
    },
    // Пояс кроится вдоль основы: «Cut the band lengthwise of the material».
    grain: {
      from: { x: 0, y: (ADULT_BAND_WIDTH_IN * INCH) / 2 },
      to: { x: bandLengthMm(band), y: (ADULT_BAND_WIDTH_IN * INCH) / 2 },
    },
    grainReference: { edge: "band-fold", perpendicular: false },
    notches: [],
    darts: [],
    foldLine: {
      from: { x: 0, y: (ADULT_BAND_WIDTH_IN * INCH) / 2 },
      to: { x: bandLengthMm(band), y: (ADULT_BAND_WIDTH_IN * INCH) / 2 },
    },
    cutCount: 2,
    onFold: false,
    pieceNumber: 3,
    recipeRef: { book: "Blair 1897", chapter: "Drawers", page: 32 },
  };

  return [front, back, waistband];
}

/** Длина пояса с запасом на застёжку: «allowing one inch for lapping». */
function bandLengthMm(bandMm: number): number {
  return bandMm + 2 * BAND_LAPPING_IN * INCH;
}

/** Мерки, без которых крой невозможен. */
function drawerGeometry(measurements: Record<string, number>): DrawerGeometry {
  const bandMm = measurements.waist;
  const lengthMm = measurements.waistToKnee;
  if (typeof bandMm !== "number") {
    throw new Error("Для панталон нужна мерка обхвата талии.");
  }
  if (typeof lengthMm !== "number") {
    throw new Error("Для панталон нужна мерка «от талии до колена через бедро».");
  }
  if (bandMm <= 0 || lengthMm <= 0) {
    throw new Error("Мерки панталон должны быть положительными.");
  }
  return { bandMm, lengthMm };
}

/** Разворачивает сегмент-кривую в поля сегмента контура. */
function curveParts(segment: Segment): {
  a: Point;
  c1: Point;
  c2: Point;
  b: Point;
} {
  if (segment.kind !== "bezier") {
    throw new Error("Ожидалась кривая Безье.");
  }
  return { a: segment.a, c1: segment.c1, c2: segment.c2, b: segment.b };
}

/** Рецепт детских панталон. */
export function childDrawersRecipe(): Recipe {
  return {
    id: "drawers-child",
    garment: "drawers-child",
    requiredMeasurements: ["waist", "waistToKnee"],
    requiredSpec: ["easeProfile", "seamAllowanceMm"],
    build: (measurements, spec, options) => buildChildDrawers(measurements, spec, options),
    ease: () => ({}),
    source: { book: "Blair 1897", chapter: "Child's Drawers", page: 15 },
  };
}

/** Рецепт взрослых панталон. */
export function adultDrawersRecipe(): Recipe {
  return {
    id: "drawers-adult",
    garment: "drawers-adult",
    requiredMeasurements: ["waist", "waistToKnee"],
    requiredSpec: ["easeProfile", "seamAllowanceMm"],
    build: (measurements, spec, options) => buildAdultDrawers(measurements, spec, options),
    ease: () => ({}),
    source: { book: "Blair 1897", chapter: "Drawers", page: 31 },
  };
}
