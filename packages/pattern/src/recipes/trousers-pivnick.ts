import type {
  DesignSpec,
  PatternPiece,
  Point,
  Recipe,
  RecipeOptions,
  Segment,
} from "@shveyka/core/pattern/contracts";
import {
  trouserBackLengthMm,
  trouserFrontLengthMm,
  trouserSideLengthMm,
} from "@shveyka/core/pattern/trousers";
import { missingMeasurements } from "@shveyka/core/pattern/measurements";
import { IN } from "@shveyka/core/pattern/units";

/**
 * Мужские классические брюки по Pivnick 1949, глава XX.
 *
 * Источник: Esther K. Pivnick, «How to Design Beautiful Clothes», 1949,
 * глава XX «TROUSERS, SLACKS OR SHORTS», печатные страницы 261–268
 * (в файле `pivnickdesignclothes1949.txt` — строки 10779–11120, смещение
 * печатных страниц +8).
 *
 * ## Что взято из книги, а что построено нами
 *
 * Из книги — вся геометрия передней и задней половинки: шаги 9–58, точки
 * A…S и 1…23, надсечки F/P/R и 8/5/10, долевая M–L (перед) и L–1 (спинка),
 * равенство шаговых швов (примечание к шагу 55).
 *
 * Своими руками построены гульфик, пояс, карман и подкладка: в книжном
 * корпусе их нет («построение ширинки, подкладки брюк, пояса и карманов в
 * книжном корпусе отсутствует»). Эти детали помечены `recipeRef: null`, и в
 * интерфейсе у них видно подпись «методика Швейки, не сверена с книгой».
 *
 * ## Как устроен чертёж
 *
 * Ось x — вправо, ось y — вниз. Точка A — центр переда на талии; книжная
 * линия A–B идёт вниз по центру переда ноги и равна длине переда. Линия D–C
 * — боковая опорная линия, параллельная A–B; расстояние между ними равно
 * четверти обхвата бёдер (шаг 10). Прямая M–L — долевая: она проходит по
 * линии L–K и попадает ровно на уровень талии, потому что K лежит на
 * уровне E, а L — на уровне низа (шаги 16–18).
 *
 * Ключевая особенность книжного чертежа: линия талии в нём идёт не
 * перпендикулярно долевой, а с уклоном в дюйм — «The side length of the
 * trouser is 1 inch longer than the center front length» (стр. 262). Уклон
 * талии — это и есть та самая разница между длиной переда и длиной бока.
 * Проверять долевую поэтому правильно не по талии, а по низу: в книжном
 * чертеже низ перпендикулярен долевой, и именно это нужно крою. Поэтому у
 * деталей брюк эталон долевой — ребро `hem`, а не `waist`.
 *
 * ## Кривые
 *
 * Книга говорит «плавная кривая» там, где численного отклонения нет. Такие
 * кривые заданы отклонением от хорды в долях её длины — так же, как в
 * других книжных рецептах этого пакета (см. `drawers-blair`): 4 % для
 * бокового шва, 6 % для кривой сиденья.
 */

/** Дюйм из книги — 25,4 мм. */
const INCH = IN;

/**
 * Припуски на швы, миллиметры.
 *
 * Книга построения без припусков: «These patterns are without seams. Seams
 * must be allowed throughout the entire pattern» (стр. 268). Значит, припуск
 * добавляет код, а не книга.
 */
export const TROUSERS_ALLOWANCE = {
  /** Общий припуск. */
  default: 15,
  /** Боковой шов, шаговый шов, гульфик: ⅝″. */
  side: 15,
  /** Линия талии и линия пояса: подгиб под пояс. */
  waist: 10,
  /** Низ: подгибка 1½″. */
  hem: 40,
  /** Крит: припуск узкий, иначе кривая не строится. */
  crotch: 10,
} as const;

/**
 * Современные прибавки к обхватам брюк.
 *
 * Книга меряет талию «без прибавки» и бёдра «с небольшой прибавкой»
 * (стр. 262), дальнейшую свободу закладывает в построение. Поэтому
 * прибавка профиля прибавляется к обхватам здесь, в рецепте, а не в мерку.
 */
export const TROUSERS_EASE = {
  fitted: { waistMm: 20, hipMm: 20 },
  classic: { waistMm: 40, hipMm: 60 },
  loose: { waistMm: 80, hipMm: 100 },
  knit: { waistMm: 10, hipMm: 30 },
} as const;

/**
 * Отклонение книжной кривой от хорды, доля длины хорды.
 *
 * В книге численного отклонения нет («smoothly curved»), поэтому доля
 * взята та же, что и в других книжных рецептах пакета: небольшое, но
 * заметное на глаз отклонение.
 */
const CURVE_BULGE = {
  /** Боковой шов переда и спинки. */
  side: 0.04,
  /** Верхняя часть шагового шва (кривая сиденья). */
  crotch: 0.06,
  /** Нижняя часть шагового шва. */
  inseam: 0.03,
} as const;

// ---------------------------------------------------------------------------
// ГЕОМЕТРИЧЕСКИЕ ПОМОЩНИКИ
// ---------------------------------------------------------------------------

/** Точка на плоскости чертежа. */
type P = Point;

/** Единичный вектор от `a` к `b`. */
function unit(a: P, b: P): P {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return { x: 0, y: 1 };
  return { x: dx / length, y: dy / length };
}

/** Точка на расстоянии `distance` от `from` в направлении `dir`. */
function along(from: P, dir: P, distance: number): P {
  return { x: from.x + dir.x * distance, y: from.y + dir.y * distance };
}

/** Середина отрезка. */
function middle(a: P, b: P): P {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** Пересечение прямых `a1-a2` и `b1-b2`. */
function intersect(a1: P, a2: P, b1: P, b2: P): P {
  const da = { x: a2.x - a1.x, y: a2.y - a1.y };
  const db = { x: b2.x - b1.x, y: b2.y - b1.y };
  const denominator = da.x * db.y - da.y * db.x;
  if (Math.abs(denominator) < 1e-9) {
    // Прямые параллельны: возвращаем ближайшую к `b1` точку первой прямой.
    return { x: a1.x, y: a1.y };
  }
  const t = ((b1.x - a1.x) * db.y - (b1.y - a1.y) * db.x) / denominator;
  return { x: a1.x + da.x * t, y: a1.y + da.y * t };
}

/** Прямая. */
function line(a: P, b: P, name: string): Segment {
  return { kind: "line", a, b, name };
}

/** Кубическая кривая Безье. */
function curve(a: P, c1: P, c2: P, b: P, name: string): Extract<Segment, { kind: "bezier" }> {
  return { kind: "bezier", a, c1, c2, b, name };
}

/**
 * Плавная кривая между двумя точками: отклонение от хорды `bulge`.
 *
 * Положительное `bulge` отклоняет кривую влево от направления `a → b`
 * (внутренняя нормаль повёрнута против часовой стрелки).
 */
function smoothCurve(a: P, b: P, bulge: number, name: string): Segment {
  const dir = unit(a, b);
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const normal = { x: -dir.y, y: dir.x };
  const offset = bulge * length;
  return curve(
    a,
    {
      x: a.x + (dir.x * length) / 3 + normal.x * offset,
      y: a.y + (dir.y * length) / 3 + normal.y * offset,
    },
    {
      x: a.x + (dir.x * length * 2) / 3 + normal.x * offset,
      y: a.y + (dir.y * length * 2) / 3 + normal.y * offset,
    },
    b,
    name
  );
}

/**
 * Кривая с заданными касательными на концах.
 *
 * Нужна там, где книга требует «плавную» линию, но её вид задан
 * соседними рёбрами: кривая сиденья должна приходить в точку J вертикально,
 * как начинается шаговый шов.
 */
function curveWithTangents(
  a: P,
  dirA: P,
  b: P,
  dirB: P,
  name: string
): Extract<Segment, { kind: "bezier" }> {
  const chord = Math.hypot(b.x - a.x, b.y - a.y);
  const handleA = chord / 3;
  const handleB = chord / 3;
  return curve(
    a,
    { x: a.x + dirA.x * handleA, y: a.y + dirA.y * handleA },
    { x: b.x - dirB.x * handleB, y: b.y - dirB.y * handleB },
    b,
    name
  );
}

/**
 * Сегмент с обратным направлением.
 *
 * Кривые удобно задавать в том направлении, в котором их строит книга, а в
 * контуре детали обход идёт по часовой стрелке. Разворот сохраняет форму
 * кривой — в отличие от «кривой с обратной выпуклостью».
 */
function reverseSegment(segment: Segment): Segment {
  if (segment.kind === "line") {
    return { kind: "line", a: segment.b, b: segment.a, name: segment.name };
  }
  if (segment.kind === "bezier") {
    return {
      kind: "bezier",
      a: segment.b,
      c1: segment.c2,
      c2: segment.c1,
      b: segment.a,
      name: segment.name,
    };
  }
  return { ...segment, from: segment.to, to: segment.from };
}

// ---------------------------------------------------------------------------
// МЕРКИ
// ---------------------------------------------------------------------------

/** Мерки, из которых строится крой брюк, миллиметры. */
export type TrousersMeasures = {
  /** Длина переда: от талии вниз по центру переда ноги до низа. */
  frontLength: number;
  /** Длина от талии до колена. */
  kneeLength: number;
  /** Ширина низа брюк в сложенном виде. */
  bottomWidth: number;
  /** Глубина сидения (снимается сидя). */
  crotchDepth: number;
  /** Обхват талии с прибавкой профиля. */
  waist: number;
  /** Обхват бёдер с прибавкой профиля. */
  hip: number;
  /** Длина бока: длина переда + 1″ (стр. 262). */
  sideLength: number;
  /** Длина центра спинки: длина переда + 1½″ (стр. 262). */
  backLength: number;
};

/**
 * Мерки, без которых крой брюк невозможен.
 *
 * Длина переда — единственная мерка, у которой есть обходной путь: если её не
 * дали, но дан внутренний шаг, длина переда считается как шаг плюс глубина
 * сидения (см. `trouserFrontLengthMm`). Остальные мерки снимаются с человека.
 */
export function missingTrouserMeasurements(measurements: Record<string, number>): string[] {
  const missing = missingMeasurements(measurements, [
    "waist",
    "hip",
    "trouserKneeLength",
    "trouserBottomWidth",
    "trouserCrotchDepth",
  ]);
  const hasLength =
    typeof measurements.trouserFrontLength === "number" ||
    typeof measurements.trouserInseamLength === "number";
  if (!hasLength) missing.push("trouserFrontLength");
  return missing;
}

/**
 * Собирает мерки для построения из набора мерок человека и профиля свободы.
 *
 * Возвращает `null`, если мерок не хватает: построение без них невозможно,
 * и это ошибка данных, а не падение в середине расчёта.
 */
export function trousersMeasures(
  measurements: Record<string, number>,
  options: RecipeOptions
): TrousersMeasures | null {
  const crotchDepth = measurements.trouserCrotchDepth;
  if (typeof crotchDepth !== "number" || !Number.isFinite(crotchDepth)) return null;
  const frontLength = trouserFrontLengthMm(measurements, crotchDepth);
  if (frontLength === undefined) return null;
  const kneeLength = measurements.trouserKneeLength;
  const bottomWidth = measurements.trouserBottomWidth;
  const waist = measurements.waist;
  const hip = measurements.hip;
  if (
    typeof kneeLength !== "number" ||
    typeof bottomWidth !== "number" ||
    typeof waist !== "number" ||
    typeof hip !== "number"
  ) {
    return null;
  }
  return {
    frontLength,
    kneeLength,
    bottomWidth,
    crotchDepth,
    waist: waist + (options.modernEase.waistMm ?? 0),
    hip: hip + (options.modernEase.hipMm ?? 0),
    sideLength: trouserSideLengthMm(frontLength),
    backLength: trouserBackLengthMm(frontLength),
  };
}

// ---------------------------------------------------------------------------
// ПЕРЕДНЯЯ ПОЛОВИНКА: ШАГИ 9–26
// ---------------------------------------------------------------------------

/** Точки книжного чертежа передней половинки. */
export type TrouserFrontDraft = {
  /** Центр переда на талии. */
  A: P;
  /** Центр переда внизу. */
  B: P;
  /** Боковая точка на уровне бёдер (¼ обхвата бёдер от B). */
  C: P;
  /** Верх боковой опорной линии: на дюйм выше A. */
  D: P;
  /** Подъём на линии переда. */
  E: P;
  /** Та же высота на боковой линии. */
  F: P;
  /** Колено на линии переда. */
  G: P;
  /** Колено на боковой линии. */
  H: P;
  /** Точка на полдюйма левее подъёма. */
  I: P;
  /** Начало кривой сиденья. */
  J: P;
  /** Середина отрезка F–J. */
  K: P;
  /** Низ долевой. */
  L: P;
  /** Верх долевой, на линии талии. */
  M: P;
  /** Бок на талии (¼ обхвата талии). */
  N: P;
  /** Низ у бока. */
  O: P;
  /** Пересечение бокового шва с линией колена. */
  P: P;
  /** Низ у шагового шва. */
  Q: P;
  /** Шаговый шов на уровне колена. */
  R: P;
  /** Начало кривой сиденья на линии переда. */
  S: P;
};

/**
 * Строит чертёж передней половинки по шагам 9–26.
 *
 * Шаги и их смысл:
 *
 * - 9: линия A–B длиной в длину переда;
 * - 10: от B перпендикуляр на ¼ обхвата бёдер до C;
 * - 11: от C параллельно A–B на длину бока до D (D на дюйм выше A);
 * - 12: от A глубина сидения до E, от E перпендикуляр до боковой линии до F;
 * - 13: от A длина до колена до G, от G параллельно E–F до H;
 * - 14: прямая F–E продлевается за E на полдюйма до I, из A проводится A–I;
 * - 15: от I по продолжению на ¼ отрезка E–F до J;
 * - 16: середина F–J — точка K;
 * - 17: от B по B–C на расстояние E–K откладывается L;
 * - 18: по лучу L–K на длину переда откладывается M (это верх долевой);
 * - 19: от A по линии талии на ¼ обхвата талии откладывается N;
 * - 20: от L по L–C на ¼ ширины низа минус ¼″ откладывается O;
 * - 21: прямая F–O пересекает линию колена H–G в точке P;
 * - 22: прямая L–B продлевается за B, от L на расстояние L–O откладывается Q;
 * - 23: прямая H–G продлевается за G, от G на расстояние B–Q откладывается R;
 * - 25: от I по прямой I–A на расстояние E–J откладывается S;
 * - 26: вырезать по линии O–P–F–N–M–A–S–J–R–Q–L–O.
 */
export function draftTrouserFront(m: TrousersMeasures): TrouserFrontDraft {
  const hipQuarter = m.hip / 4;
  const waistQuarter = m.waist / 4;

  // 9. Линия переда: A — талия, B — низ.
  const A: P = { x: 0, y: 0 };
  const B: P = { x: 0, y: m.frontLength };

  // 10–11. Боковая опорная линия D–C и её верхняя точка D.
  const C: P = { x: hipQuarter, y: m.frontLength };
  const D: P = { x: hipQuarter, y: m.frontLength - m.sideLength };

  // 12–13. Подъём, бок на уровне подъёма, колено.
  const E: P = { x: 0, y: m.crotchDepth };
  const F: P = { x: hipQuarter, y: m.crotchDepth };
  const G: P = { x: 0, y: m.kneeLength };
  const H: P = { x: hipQuarter, y: m.kneeLength };

  // 14–15. Полдюйма за подъёмом и начало кривой сиденья.
  const I: P = { x: -INCH / 2, y: m.crotchDepth };
  const J: P = { x: I.x - hipQuarter / 4, y: m.crotchDepth };

  // 16. Середина F–J.
  const K: P = middle(F, J);

  // 17–18. Долевая: L внизу, M на линии талии.
  const L: P = { x: K.x, y: m.frontLength };
  const M: P = { x: K.x, y: 0 };

  // 19. Бок на талии: четверть обхвата талии по ломаной A–M–D.
  // Ломаная, а не прямая: точка M — изгиб линии талии, и обход по ней даёт
  // ровно четверть обхвата длиной самой линии талии.
  const aToM = Math.hypot(M.x - A.x, M.y - A.y);
  const N: P =
    waistQuarter <= aToM
      ? along(A, unit(A, M), waistQuarter)
      : along(M, unit(M, D), waistQuarter - aToM);

  // 20. Низ у бока: четверть ширины низа минус четверть дюйма.
  const hemHalf = m.bottomWidth / 4 - INCH / 4;
  const O: P = { x: L.x + hemHalf, y: m.frontLength };

  // 21. Пересечение бокового шва F–O с линией колена.
  const P_point: P = intersect(F, O, G, H);

  // 22–23. Низ у шагового шва и шаговый шов на уровне колена.
  const Q: P = { x: L.x - hemHalf, y: m.frontLength };
  const R: P = { x: G.x - Math.abs(Q.x - B.x), y: m.kneeLength };

  // 25. Начало кривой сиденья на линии переда.
  const S: P = along(I, unit(I, A), Math.abs(J.x - E.x));

  return {
    A,
    B,
    C,
    D,
    E,
    F,
    G,
    H,
    I,
    J,
    K,
    L,
    M,
    N,
    O,
    P: P_point,
    Q,
    R,
    S,
  };
}

/**
 * Контур передней половинки по линии O–P–F–N–M–A–S–J–R–Q–L–O (шаг 26).
 *
 * Обход — по часовой стрелке на экране (вниз по правому краю, потом влево по
 * низу), как в остальных книжных рецептах пакета.
 *
 * `pleatMm` — складка на талии (рис. 11–12): линия талии продолжается за
 * точку N на 1–1½″, а боковой шов перечерчивается из новой точки в F.
 * Продолжение талии и есть запас ткани под складку; в готовом изделии она
 * уходит под пояс. Сама стрелка (заутюженная складка) совпадает с долевой
 * M–L: книга прямо требует, чтобы «the crease of the pleat» продолжала
 * «the crease in the front of the trouser leg».
 */
export function trouserFrontOutline(draft: TrouserFrontDraft, pleatMm = 0): Segment[] {
  const { A, F, J, L, M, N, O, Q, R, S } = draft;

  // Продолжение линии талии за точку N — запас под складку.
  const waistDir = unit(M, N);
  const Z: P = along(N, waistDir, pleatMm);

  // Кривая сиденья: приходит в J вертикально, как начинается шаговый шов.
  const crotchCurve = curveWithTangents(S, unit(A, S), J, { x: 0, y: 1 }, "crotch");

  // Верхняя часть шагового шва: от J к R, с вертикальными касательными.
  const inseamUpper = curveWithTangents(J, { x: 0, y: 1 }, R, { x: 0, y: 1 }, "inseam");

  // Боковой шов: без складки он идёт от подъёма F к точке N, а со складкой —
  // к продолжению талии Z (рис. 11: «drawing a new side seam line into point F»).
  const sideTop = reverseSegment(
    smoothCurve(pleatMm > 0 ? Z : N, F, CURVE_BULGE.side, "side-front-upper")
  );

  return [
    // Боковой шов: от низа до подъёма (P лежит на прямой O–F).
    line(O, F, "side-front-lower"),
    // Боковой шов от подъёма до талии: плавная кривая F–N (шаг 19).
    sideTop,
    // Складка: запас талии за точкой N.
    ...(pleatMm > 0 ? [line(Z, N, "pleat")] : []),
    // Линия талии: N → M → A.
    line(N, M, "waist"),
    line(M, A, "waist"),
    // Центр переда: A → S.
    line(A, S, "cf"),
    // Кривая сиденья: S → J.
    crotchCurve,
    // Шаговый шов: J → R → Q.
    inseamUpper,
    line(R, Q, "inseam"),
    // Низ: Q → L → O.
    line(Q, L, "hem-front"),
    line(L, O, "hem-front"),
  ];
}

/**
 * Длина кривой сиденья переда: S → J.
 *
 * Эта кривая — часть шагового шва, и она должна совпасть с кривой сиденья
 * спинки: их сшивают вместе.
 */
export function trouserFrontCrotchLength(draft: TrouserFrontDraft): number {
  return bezierLength(trouserFrontCrotchCurve(draft));
}

/** Кривая сиденья переда: S → J. */
function trouserFrontCrotchCurve(draft: TrouserFrontDraft): Extract<Segment, { kind: "bezier" }> {
  return curveWithTangents(
    draft.S,
    unit(draft.A, draft.S),
    draft.J,
    { x: 0, y: 1 },
    "crotch"
  ) as Extract<Segment, { kind: "bezier" }>;
}

/** Длина кубической Безье: аппроксимация четырьмя хордами. */
function bezierLength(segment: Extract<Segment, { kind: "bezier" }>): number {
  const at = (t: number): P => {
    const u = 1 - t;
    return {
      x:
        u * u * u * segment.a.x +
        3 * u * u * t * segment.c1.x +
        3 * u * t * t * segment.c2.x +
        t * t * t * segment.b.x,
      y:
        u * u * u * segment.a.y +
        3 * u * u * t * segment.c1.y +
        3 * u * t * t * segment.c2.y +
        t * t * t * segment.b.y,
    };
  };
  let sum = 0;
  let previous = at(0);
  for (let i = 1; i <= 8; i += 1) {
    const current = at(i / 8);
    sum += Math.hypot(current.x - previous.x, current.y - previous.y);
    previous = current;
  }
  return sum;
}

/** Длина шагового шва переда: J → R → Q. */
export function trouserFrontInseamLength(draft: TrouserFrontDraft): number {
  const upper = curveWithTangents(draft.J, { x: 0, y: 1 }, draft.R, { x: 0, y: 1 }, "inseam-upper");
  return bezierLength(upper) + Math.hypot(draft.Q.x - draft.R.x, draft.Q.y - draft.R.y);
}

// ---------------------------------------------------------------------------
// ЗАДНЯЯ ПОЛОВИНКА: ШАГИ 27–58
// ---------------------------------------------------------------------------

/**
 * Точки книжного чертежа задней половинки.
 *
 * Нумерация — книжная (рис. 8–10, печатные стр. 265–268): точки 1…23.
 * Точки переда (A…S) в построении спинки не перечерчиваются: по книге спинка
 * строится поверх чертежа переда («Trace the front trouser pattern on a sheet of
 * paper», шаг 27), поэтому обе половинки живут в одной системе координат.
 */
export type TrouserBackDraft = {
  /** Точка 1: верх долевой спинки, на 1½″ выше линии талии переда. */
  p1: P;
  /** Точка 2: угол угольника — пересечение долевой с линией уровня точки N. */
  p2: P;
  /** Точка 3: конец линии талии спинки со стороны бока. */
  p3: P;
  /** Точка 4: низ спинки у бока, на ½″ шире точки O. */
  p4: P;
  /** Точка 5: бок спинки на уровне колена, на ½″ шире точки P. */
  p5: P;
  /** Точка 6: пересечение прямой 3–5 с линией уровня бёдер (F–J). */
  p6: P;
  /** Точка 7: низ спинки у шагового шва, на ½″ шире точки Q. */
  p7: P;
  /** Точка 8: шаговый шов спинки на уровне колена, на ½″ шире точки R. */
  p8: P;
  /** Точка 9: начало кривой сиденья спинки, на 1/16 обхвата бёдер левее J. */
  p9: P;
  /** Точка 10: бок спинки на линии бёдер. */
  p10: P;
  /** Точка 11: середина между точкой 10 и боком переда (линия N–F). */
  p11: P;
  /** Точка 12: вершина вытачки по центру спинки, на линии бёдер. */
  p12: P;
  /** Точка 13: пересечение прямой J–12 с линией талии спинки. */
  p13: P;
  /** Точка 14: точка на прямой J–13, отложенная от J на 2·|J–9|. */
  p14: P;
  /** Точка 15: начало вытачки по центру спинки. */
  p15: P;
  /** Точка 16: вспомогательная точка вытачки, 2″ от точки 15. */
  p16: P;
  /** Точка 17: конец линии талии спинки со стороны бока. */
  p17: P;
  /** Точка 18: середина между точками 15 и 17. */
  p18: P;
  /** Точка 19: граница вытачки у бока, ближе к центру спинки. */
  p19: P;
  /** Точка 20: граница вытачки у бока, ближе к боковому шву. */
  p20: P;
  /** Точка 21: середина между точками 10 и 12. */
  p21: P;
  /** Точка 22: вершина вытачки у бока. */
  p22: P;
  /** Точка 23: конец кривой сиденья после выравнивания шагового шва. */
  p23: P;
  /**
   * Параметр точки 23 на кривой шагового шва 8 → 9.
   *
   * Нужен, чтобы вырезать из кривой ровно ту дугу, которая сравнялась с
   * шаговым швом переда (шаг 55).
   */
  p23t: number;
  /**
   * Насколько линия талии спинки длиннее четверти обхвата талии.
   *
   * Это «разница» из шага 47: её забирают вытачки — «The back waistline must
   * be reduced by means of darts to its proper size» (примечание к шагу 46).
   */
  difference: number;
};

/**
 * Строит чертёж задней половинки по шагам 27–58.
 *
 * Шаги и их смысл:
 *
 * - 27–29: спинка строится поверх чертежа переда; проводятся линии уровня
 *   бёдер (F–J), колена (P–R) и низа (O–Q);
 * - 30: от L по линии L–M откладывается длина центра спинки — точка 1;
 * - 31–32: угольник даёт точку 2 на долевой на уровне точки N; от неё по
 *   линии 2–N откладывается ¼ обхвата талии — точка 3; линия 3–1 — линия
 *   талии спинки;
 * - 33–37: от точек O, P, Q, R вбок по проведённым линиям откладывается по
 *   ½″ — точки 4, 5, 7, 8 (спинка шиже переда на ½″ с каждой стороны);
 * - 38–39: от J по линии уровня бёдер откладывается 1/16 обхвата бёдер —
 *   точка 9; из точки 8 в точку 9 идёт плавная кривая;
 * - 40–41: от точки 3 по прямой 3–6 откладывается 7″ — точка 10; через неё
 *   проводится линия бёдер спинки, параллельная линии талии 3–1;
 * - 42–43: между точкой 10 и боком переда (N–F) находится середина — точка
 *   11; от неё по линии бёдер откладывается ¼ обхвата бёдер плюс дюйм —
 *   точка 12;
 * - 44–46: прямая J–12 доходит до линии талии в точке 13; от J по этой прямой
 *   откладывается 2·|J–9| — точка 14; из 14 в 9 идёт кривая сиденья;
 * - 47–54: считается разница линии талии спинки с четвертью обхвата талии и
 *   размечаются вытачки: по центру спинки (точки 15, 16, вершина 12) и у бока
 *   (точки 17–22);
 * - 55–57: шаговый шов спинки выравнивается с шаговым швом переда — точка 23;
 *   кривая сиденья перерисовывается в точку 23, а линия 23–12–16–15
 *   становится одной непрерывной кривой;
 * - 58: вырезать по линии 4-5-6-10-17-20-22-19-15-16-12-23-8-7-4.
 */
export function draftTrouserBack(front: TrouserFrontDraft, m: TrousersMeasures): TrouserBackDraft {
  const half = INCH / 2;

  // 30. Точка 1: от L вверх по долевой на длину центра спинки.
  const p1: P = { x: front.L.x, y: front.L.y - m.backLength };

  // 31. Точка 2: угол угольника на долевой, на уровне точки N.
  const p2: P = { x: front.L.x, y: front.N.y };

  // 32. Точка 3: ¼ обхвата талии от точки 2 по линии 2–N.
  // Линия 2–N горизонтальна (длинная arm угольника перпендикулярна долевой),
  // поэтому направление задаём знаком, а не наклоном точки N.
  const waistDir: P = front.N.x >= p2.x ? { x: 1, y: 0 } : { x: -1, y: 0 };
  const p3: P = along(p2, waistDir, m.waist / 4);

  // 33–37. Спинка шише переда на ½″ с каждой стороны.
  const p4: P = { x: front.O.x + half, y: front.O.y };
  const p5: P = { x: front.P.x + half, y: front.P.y };
  const p7: P = { x: front.Q.x - half, y: front.Q.y };
  const p8: P = { x: front.R.x - half, y: front.R.y };

  // 38. Точка 9: 1/16 обхвата бёдер от J по линии уровня бёдер.
  const p9: P = { x: front.J.x - m.hip / 16, y: front.J.y };

  // 35, 40. Прямая 3–5 и точки на ней.
  const sideLineDir = unit(p3, p5);
  const p6: P = intersect(p3, p5, front.F, front.J);
  const p10: P = along(p3, sideLineDir, 7 * INCH);

  // 41–43. Линия бёдер спинки параллельна линии талии 3–1.
  const backWaistDir = unit(p1, p3);
  const sideSeamHit = intersect(p10, along(p10, backWaistDir, 1000), front.N, front.F);
  const p11: P = middle(p10, sideSeamHit);
  const p12: P = along(p11, { x: -backWaistDir.x, y: -backWaistDir.y }, m.hip / 4 + INCH);

  // 44–45. Прямая J–12 и точка 14 на ней.
  const p13: P = intersect(front.J, p12, p1, p3);
  const p14: P = along(front.J, unit(front.J, p13), 2 * Math.abs(p9.x - front.J.x));

  // 47–48. Разница линии талии спинки с четвертью обхвата талии.
  const difference = Math.max(0, Math.hypot(p3.x - p13.x, p3.y - p13.y) - m.waist / 4);
  const p15: P = along(p13, unit(p13, p3), difference / 4);
  const p17: P = along(p3, unit(p3, p13), difference / 4);

  // 51–54. Вытачка у бока: точки 18, 19, 20, 21, 22.
  const p18: P = middle(p15, p17);
  const p19: P = along(p18, unit(p18, p15), difference / 4);
  const p20: P = along(p18, unit(p18, p17), difference / 4);
  const p21: P = middle(p10, p12);
  const p22: P = along(p18, unit(p18, p21), 5 * INCH);

  // 49. Точка 16: на прямой 13–12, в 2″ от точки 15.
  const p16 = pointOnLineAtDistance(p13, p12, p15, 2 * INCH);

  // 55. Точка 23: на шаговом шве спинки, на длине шагового шва переда.
  const frontInseam = trouserFrontInseamLength(front);
  const onInseam = pointOnBackInseamAtLength(p7, p8, p9, frontInseam);
  const p23 = onInseam.point;
  const p23t = onInseam.t;

  return {
    p1,
    p2,
    p3,
    p4,
    p5,
    p6,
    p7,
    p8,
    p9,
    p10,
    p11,
    p12,
    p13,
    p14,
    p15,
    p16,
    p17,
    p18,
    p19,
    p20,
    p21,
    p22,
    p23,
    p23t,
    difference,
  };
}

/**
 * Точка на отрезке `a`–`b` на расстоянии `distance` от точки `near`.
 *
 * Нужна для точки 16: по книге она лежит на прямой 13–12 и отстоит от точки
 * 15 на 2″. Решений два (по обе стороны от точки 15) — берём то, что лежит
 * между 13 и 12, то есть ближе к вершине вытачки.
 */
function pointOnLineAtDistance(a: P, b: P, near: P, distance: number): P {
  const dir = unit(a, b);
  const d = { x: a.x - near.x, y: a.y - near.y };
  const alongComponent = d.x * dir.x + d.y * dir.y;
  const perpendicularSq = d.x * d.x + d.y * d.y - alongComponent * alongComponent;
  const discriminant = distance * distance - perpendicularSq;
  if (discriminant < 0) {
    // Точка недостижима: остаётся ближайшая точка отрезка.
    return closestPointOnSegment(a, b, near);
  }
  const root = Math.sqrt(discriminant);
  const candidates = [alongComponent + root, alongComponent - root];
  const span = Math.hypot(b.x - a.x, b.y - a.y);
  const inside = candidates
    .map((value) => ({ value, t: value / (span || 1) }))
    .filter((item) => item.t >= 0 && item.t <= 1)
    .sort((a2, b2) => b2.t - a2.t);
  const chosen = inside[0]?.value ?? candidates[0];
  return { x: a.x + dir.x * chosen, y: a.y + dir.y * chosen };
}

/** Ближайшая к `point` точка отрезка `a`–`b`. */
function closestPointOnSegment(a: P, b: P, point: P): P {
  const dir = unit(a, b);
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const t = Math.max(0, Math.min(length, (point.x - a.x) * dir.x + (point.y - a.y) * dir.y));
  return { x: a.x + dir.x * t, y: a.y + dir.y * t };
}

/**
 * Точка на шаговом шве спинки на заданной длине от точки 7.
 *
 * Шаговый шов спинки состоит из прямой 7–8 и кривой 8–9 (шаг 39), поэтому
 * длину считаем по ломаной, а потом переносим на нужную точку кривой.
 */
function pointOnBackInseamAtLength(p7: P, p8: P, p9: P, length: number): { point: P; t: number } {
  const straight = Math.hypot(p8.x - p7.x, p8.y - p7.y);
  if (length <= straight) {
    const dir = unit(p7, p8);
    return { point: { x: p7.x + dir.x * length, y: p7.y + dir.y * length }, t: 0 };
  }
  const curve = backInseamCurve(p8, p9);
  return pointAtBezierLength(curve, length - straight);
}

/** Кривая шагового шва спинки: 8 → 9 (шаг 39). */
function backInseamCurve(p8: P, p9: P): Extract<Segment, { kind: "bezier" }> {
  return curveWithTangents(p8, { x: 0, y: -1 }, p9, { x: 0, y: -1 }, "inseam-back") as Extract<
    Segment,
    { kind: "bezier" }
  >;
}

/** Точка на кубической кривой на заданной длине от её начала. */
function pointAtBezierLength(
  segment: Extract<Segment, { kind: "bezier" }>,
  target: number
): { point: P; t: number } {
  const at = (t: number): P => {
    const u = 1 - t;
    return {
      x:
        u * u * u * segment.a.x +
        3 * u * u * t * segment.c1.x +
        3 * u * t * t * segment.c2.x +
        t * t * t * segment.b.x,
      y:
        u * u * u * segment.a.y +
        3 * u * u * t * segment.c1.y +
        3 * u * t * t * segment.c2.y +
        t * t * t * segment.b.y,
    };
  };
  let previous = at(0);
  let accumulated = 0;
  const steps = 240;
  for (let i = 1; i <= steps; i += 1) {
    const current = at(i / steps);
    accumulated += Math.hypot(current.x - previous.x, current.y - previous.y);
    if (accumulated >= target) return { point: current, t: i / steps };
    previous = current;
  }
  return { point: at(1), t: 1 };
}

/**
 * Деление кубической кривой по параметру (де Кастельжо).
 *
 * Нужно, чтобы вырезать из кривой сиденья спинки ту часть, которая уже
 * сравнялась с шаговым швом переда: длина куска остаётся такой же, как длина
 * соответствующей дуги, — иначе шаговые швы разойдутся.
 */
function splitBezier(
  segment: Extract<Segment, { kind: "bezier" }>,
  t: number
): [Extract<Segment, { kind: "bezier" }>, Extract<Segment, { kind: "bezier" }>] {
  const lerp = (a: P, b: P, k: number): P => ({
    x: a.x + (b.x - a.x) * k,
    y: a.y + (b.y - a.y) * k,
  });
  const p01 = lerp(segment.a, segment.c1, t);
  const p12 = lerp(segment.c1, segment.c2, t);
  const p23 = lerp(segment.c2, segment.b, t);
  const p012 = lerp(p01, p12, t);
  const p123 = lerp(p12, p23, t);
  const p0123 = lerp(p012, p123, t);
  return [
    { kind: "bezier", a: segment.a, c1: p01, c2: p012, b: p0123, name: segment.name },
    { kind: "bezier", a: p0123, c1: p123, c2: p23, b: segment.b, name: segment.name },
  ];
}

/**
 * Контур задней половинки по линии 4-5-6-10-17-20-22-19-15-16-12-23-8-7-4 (шаг 58).
 *
 * Обход — по часовой стрелке на экране: от низа у бока вверх по боку, по
 * линии талии, вниз по кривой сиденья и обратно к низу по шаговому шву.
 */
export function trouserBackOutline(draft: TrouserBackDraft): Segment[] {
  const { p4, p5, p7, p8, p9, p10, p12, p15, p16, p17, p19, p20, p22, p23 } = draft;

  // Кривая сиденья спинки: выходит из точки 12 по направлению прямой 13–12
  // и приходит в точку 23 вертикально — так же, как кривая сиденья переда
  // приходит в точку J.
  const crotch = curveWithTangents(p12, unit(draft.p13, p12), p23, { x: 0, y: 1 }, "crotch-back");

  // Верхняя часть шагового шва: та дуга кривой 8 → 9 (шаг 39), которая
  // сравнялась с шаговым швом переда (шаг 55), развёрнутая вверх.
  const inseamUpper = reverseSegment(splitBezier(backInseamCurve(p8, p9), draft.p23t)[0]);

  return [
    // Боковой шов: от низа к колену.
    line(p4, p5, "side-back-lower"),
    // Прямая 3–5: от колена к линии бёдер (точка 10).
    line(p5, p10, "side-back-hip"),
    // Бок от линии бёдер к талии (прямая 10–17).
    line(p10, p17, "side-back-upper"),
    // Линия талии: 17 → 20 (край вытачки у бока).
    line(p17, p20, "waist"),
    // Вытачка у бока: 20 → 22 → 19.
    line(p20, p22, "dart-side"),
    line(p22, p19, "dart-side"),
    // Линия талии: 19 → 15 (край вытачки по центру спинки).
    line(p19, p15, "waist"),
    // Вытачка по центру спинки: 15 → 16 → 12.
    line(p15, p16, "dart-cb"),
    line(p16, p12, "dart-cb"),
    // Кривая сиденья спинки: 12 → 23.
    crotch,
    // Шаговой шов: 23 → 8.
    inseamUpper,
    // Шаговый шов ниже колена: 8 → 7.
    line(p8, p7, "inseam-back"),
    // Низ: 7 → 4.
    line(p7, p4, "hem-back"),
  ];
}

/** Длина кривой сиденья спинки: 12 → 23. */
export function trouserBackCrotchLength(draft: TrouserBackDraft): number {
  const curve = curveWithTangents(
    draft.p12,
    unit(draft.p13, draft.p12),
    draft.p23,
    { x: 0, y: 1 },
    "crotch-back"
  );
  return bezierLength(curve);
}

/** Длина шагового шва спинки: 7 → 8 → 23. */
export function trouserBackInseamLength(draft: TrouserBackDraft): number {
  const straight = Math.hypot(draft.p8.x - draft.p7.x, draft.p8.y - draft.p7.y);
  const arc = splitBezier(backInseamCurve(draft.p8, draft.p9), draft.p23t)[0];
  return straight + bezierLength(arc);
}

/** Длина линии талии спинки в готовом виде: от точки 17 до точки 15. */
export function trouserBackWaistLength(draft: TrouserBackDraft): number {
  const side = Math.hypot(draft.p20.x - draft.p17.x, draft.p20.y - draft.p17.y);
  const centre = Math.hypot(draft.p15.x - draft.p19.x, draft.p15.y - draft.p19.y);
  return side + centre;
}

// ---------------------------------------------------------------------------
// ДЕТАЛИ: ПОЯС, ГУЛЬФИК, КАРМАН, ПОДКЛАДКА
// ---------------------------------------------------------------------------

/**
 * Ширина пояса, миллиметры.
 *
 * Книжного пояса в главе XX нет, поэтому ширина выбрана так, как её делают
 * на классических брюках: пояс шире собственной ширины подгибки и скрывает
 * верх шва пояса.
 */
export const TROUSERS_BAND_WIDTH_MM = 35;

/**
 * Запас ткани под складку на талии, миллиметры.
 *
 * По рис. 11: «extending the waistline through point N (usually for 1 to
 * 1½ inches)». Полтора дюйма — это 38 мм.
 */
export const TROUSERS_PLEAT_MM = 38;

/** Ширина защитника гульфика, миллиметры. */
export const TROUSERS_FLY_GUARD_MM = 60;

/** Длина полосы-отрезки кармана, миллиметры. */
export const TROUSERS_POCKET_WELT_MM = 140;

/** Ширина полосы-отрезки кармана, миллиметры. */
export const TROUSERS_POCKET_WELT_HEIGHT_MM = 35;

/** Ширина прокладки пояса, миллиметры. */
export const TROUSERS_BAND_INTERFACING_MM = 25;

/** Подписи материалов для интерфейса и PDF. */
export const TROUSERS_MATERIAL_LABELS = {
  main: "основной ткани",
  lining: "подкладки",
  interfacing: "прокладки",
} as const;

/** Прямоугольная деталь. */
function rectangle(
  width: number,
  height: number,
  names: [string, string, string, string]
): Segment[] {
  const w = width;
  const h = height;
  return [
    line({ x: 0, y: 0 }, { x: w, y: 0 }, names[0]),
    line({ x: w, y: 0 }, { x: w, y: h }, names[1]),
    line({ x: w, y: h }, { x: 0, y: h }, names[2]),
    line({ x: 0, y: h }, { x: 0, y: 0 }, names[3]),
  ];
}

/**
 * Долевая, перпендикулярная ребру-эталону.
 *
 * `direction` — направление ребра-эталона; стрелка строится под прямым
 * углом к нему, поэтому проверка долевой даёт ноль отклонения, а не
 * «почти перпендикулярно».
 */
function perpendicularGrain(from: P, direction: P, length: number): { from: P; to: P } {
  // Поворот на 90° по часовой стрелке на экране: (x, y) → (−y, x).
  const normal = { x: -direction.y, y: direction.x };
  const sign = normal.y >= 0 ? 1 : -1;
  const to = {
    x: from.x + normal.x * length * sign,
    y: from.y + normal.y * length * sign,
  };
  return { from, to };
}

/**
 * Строит комплект лекал мужских классических брюк.
 *
 * Из книги взяты передняя и задняя половинки (шаги 9–58). Пояс, гульфик,
 * карман и подкладка в книжном корпусе отсутствуют, поэтому они построены
 * нами по классической технологии и помечены `recipeRef: null`: в интерфейсе
 * у них видно, что это методика Швейки, а не сверенная с Пивник методика.
 */
export function buildTrousers(
  measurements: Record<string, number>,
  spec: DesignSpec,
  options: RecipeOptions
): PatternPiece[] {
  const m = trousersMeasures(measurements, options);
  if (!m) {
    throw new Error(
      "Для построения брюк не хватает мерок: нужны обхват талии, обхват бёдер, " +
        "длина переда, длина до колена, ширина низа и глубина сидения."
    );
  }

  const front = draftTrouserFront(m);
  const back = draftTrouserBack(front, m);
  // Складка на талии: по книге линия талии продлевается за точку N на 1–1½″
  // (рис. 11). Если человек сказал «брюки без складки», запас не оставляется.
  const pleat = spec.crease ? (spec.crease.on ? spec.crease.pleatMm : 0) : TROUSERS_PLEAT_MM;

  // Ширина талии переда по контуру и ширина талии спинки после вытачки.
  const frontWaist =
    Math.hypot(front.N.x - front.M.x, front.N.y - front.M.y) +
    Math.hypot(front.M.x - front.A.x, front.M.y - front.A.y);
  const backWaistSewn = trouserBackWaistLength(back) - back.difference / 2;

  const allowance = options.seamAllowanceMm || TROUSERS_ALLOWANCE.default;

  const frontPiece: PatternPiece = {
    id: "trousers-front",
    name: "Передняя половинка брюк",
    outline: trouserFrontOutline(front, pleat),
    seamAllowance: {
      mm: allowance,
      perEdge: {
        "side-front-lower": TROUSERS_ALLOWANCE.side,
        "side-front-upper": TROUSERS_ALLOWANCE.side,
        pleat: TROUSERS_ALLOWANCE.waist,
        waist: TROUSERS_ALLOWANCE.waist,
        cf: TROUSERS_ALLOWANCE.crotch,
        crotch: TROUSERS_ALLOWANCE.crotch,
        inseam: TROUSERS_ALLOWANCE.side,
        "hem-front": TROUSERS_ALLOWANCE.hem,
      },
    },
    // Долевая и заутюженная стрелка на ноге — одна и та же линия M–L:
    // «That crease line should be marked the straight grain line of the front
    // trouser» (стр. 268).
    grain: { from: front.M, to: front.L },
    // В книжном чертеже низ перпендикулярен долевой, а талия идёт с уклоном
    // (разница между длиной переда и длиной бока), поэтому эталон долевой —
    // низ, а не талия.
    grainReference: { edge: "hem-front", perpendicular: true },
    notches: [
      { edge: "side-front-lower", t: 0.58, pair: "side-knee" },
      { edge: "side-front-upper", t: 0.05, pair: "side-hip" },
      { edge: "inseam", t: 0.97, pair: "inseam-knee" },
      { edge: "crotch", t: 0.95, pair: "crotch" },
    ],
    darts: [],
    ...(pleat > 0 ? { pleats: { edge: "pleat", count: 1, widthMm: pleat } } : {}),
    material: "main",
    materialLabel: TROUSERS_MATERIAL_LABELS.main,
    seamEdges: ["side-front-lower", "side-front-upper", "crotch", "inseam"],
    cutCount: 2,
    onFold: false,
    pieceNumber: 1,
    recipeRef: { book: "Pivnick 1949", chapter: "XX", page: 263 },
  };

  const backPiece: PatternPiece = {
    id: "trousers-back",
    name: "Задняя половинка брюк",
    outline: trouserBackOutline(back),
    seamAllowance: {
      mm: allowance,
      perEdge: {
        "side-back-lower": TROUSERS_ALLOWANCE.side,
        "side-back-hip": TROUSERS_ALLOWANCE.side,
        "side-back-upper": TROUSERS_ALLOWANCE.side,
        waist: TROUSERS_ALLOWANCE.waist,
        // Ноги вытачки — сгибаемые линии, а не режущий край: припуск на них
        // не строим, иначе припуск пересекает сам себя на острой вершине.
        "dart-side": 0,
        "dart-cb": 0,
        "crotch-back": TROUSERS_ALLOWANCE.crotch,
        "inseam-back": TROUSERS_ALLOWANCE.side,
        "hem-back": TROUSERS_ALLOWANCE.hem,
      },
    },
    grain: { from: back.p1, to: front.L },
    grainReference: { edge: "hem-back", perpendicular: true },
    notches: [
      { edge: "side-back-lower", t: 0.95, pair: "side-knee" },
      { edge: "side-back-hip", t: 0.98, pair: "side-hip" },
      { edge: "side-back-upper", t: 0.02, pair: "side-hip" },
      { edge: "inseam-back", t: 0.95, pair: "inseam-knee" },
      { edge: "crotch-back", t: 0.95, pair: "crotch" },
    ],
    darts: [
      // Вытачка по центру спинки: ноги разной длины (книга сама чертит одну
      // ногу длиной 2″, другую — до вершины на линии бёдер).
      {
        apex: back.p12,
        legs: [back.p15, back.p16],
        widthMm: back.difference / 4,
        asymmetric: true,
      },
      // Вытачка у бока: вершина смещена по линии 18–21, поэтому ноги не равны.
      {
        apex: back.p22,
        legs: [back.p19, back.p20],
        widthMm: back.difference / 2,
        asymmetric: true,
      },
    ],
    material: "main",
    materialLabel: TROUSERS_MATERIAL_LABELS.main,
    seamEdges: [
      "side-back-lower",
      "side-back-hip",
      "side-back-upper",
      "crotch-back",
      "inseam-back",
    ],
    cutCount: 2,
    onFold: false,
    pieceNumber: 2,
    recipeRef: { book: "Pivnick 1949", chapter: "XX", page: 266 },
  };

  // Пояс: длина — две талии (перед со складкой и спинка) плюс припуск на
  // боковые швы и на застёжку.
  const bandLength = 2 * (frontWaist + pleat + backWaistSewn) + 2 * TROUSERS_ALLOWANCE.side + 30;
  const bandWidth = TROUSERS_BAND_WIDTH_MM;

  const bandPiece: PatternPiece = {
    id: "trousers-waistband",
    name: "Пояс брюк",
    outline: rectangle(bandLength, bandWidth, ["band-top", "band-end", "band-bottom", "band-end"]),
    seamAllowance: {
      mm: TROUSERS_ALLOWANCE.waist,
      perEdge: {
        "band-top": TROUSERS_ALLOWANCE.waist,
        "band-bottom": TROUSERS_ALLOWANCE.waist,
        "band-end": TROUSERS_ALLOWANCE.side,
      },
    },
    // Пояс кроится вдоль нити основы.
    grain: {
      from: { x: bandLength * 0.15, y: bandWidth * 0.5 },
      to: { x: bandLength * 0.85, y: bandWidth * 0.5 },
    },
    grainReference: { edge: "band-top", perpendicular: false },
    notches: [],
    darts: [],
    material: "main",
    materialLabel: TROUSERS_MATERIAL_LABELS.main,
    cutCount: 1,
    onFold: false,
    pieceNumber: 3,
    recipeRef: null,
  };

  const bandLiningPiece: PatternPiece = {
    id: "trousers-waistband-lining",
    name: "Подкладка пояса брюк",
    outline: rectangle(bandLength, bandWidth, ["band-top", "band-end", "band-bottom", "band-end"]),
    seamAllowance: { mm: TROUSERS_ALLOWANCE.waist },
    grain: {
      from: { x: bandLength * 0.15, y: bandWidth * 0.5 },
      to: { x: bandLength * 0.85, y: bandWidth * 0.5 },
    },
    grainReference: { edge: "band-top", perpendicular: false },
    notches: [],
    darts: [],
    material: "lining",
    materialLabel: TROUSERS_MATERIAL_LABELS.lining,
    cutCount: 1,
    onFold: false,
    pieceNumber: 4,
    recipeRef: null,
  };

  const bandInterfacingPiece: PatternPiece = {
    id: "trousers-waistband-interfacing",
    name: "Прокладка пояса брюк",
    outline: rectangle(bandLength, TROUSERS_BAND_INTERFACING_MM, [
      "interfacing-top",
      "interfacing-end",
      "interfacing-bottom",
      "interfacing-end",
    ]),
    seamAllowance: { mm: TROUSERS_ALLOWANCE.waist },
    grain: {
      from: { x: bandLength * 0.15, y: TROUSERS_BAND_INTERFACING_MM * 0.5 },
      to: { x: bandLength * 0.85, y: TROUSERS_BAND_INTERFACING_MM * 0.5 },
    },
    grainReference: { edge: "interfacing-top", perpendicular: false },
    notches: [],
    darts: [],
    material: "interfacing",
    materialLabel: TROUSERS_MATERIAL_LABELS.interfacing,
    cutCount: 1,
    onFold: false,
    pieceNumber: 5,
    recipeRef: null,
  };

  const guardHeight = m.crotchDepth + 80;
  const flyGuardPiece: PatternPiece = {
    id: "trousers-fly-guard",
    name: "Гульфик (защитник)",
    outline: rectangle(TROUSERS_FLY_GUARD_MM, guardHeight, [
      "guard-top",
      "guard-side",
      "guard-bottom",
      "guard-side",
    ]),
    seamAllowance: { mm: TROUSERS_ALLOWANCE.waist },
    grain: {
      from: { x: TROUSERS_FLY_GUARD_MM * 0.5, y: guardHeight * 0.15 },
      to: { x: TROUSERS_FLY_GUARD_MM * 0.5, y: guardHeight * 0.85 },
    },
    grainReference: { edge: "guard-top", perpendicular: true },
    notches: [],
    darts: [],
    material: "lining",
    materialLabel: TROUSERS_MATERIAL_LABELS.lining,
    cutCount: 2,
    onFold: false,
    pieceNumber: 6,
    recipeRef: null,
  };

  const pocketPiece: PatternPiece = {
    id: "trousers-pocket-welt",
    name: "Карман брюк (полоса-отрезка)",
    outline: rectangle(TROUSERS_POCKET_WELT_MM, TROUSERS_POCKET_WELT_HEIGHT_MM, [
      "welt-top",
      "welt-end",
      "welt-bottom",
      "welt-end",
    ]),
    seamAllowance: {
      mm: TROUSERS_ALLOWANCE.waist,
      perEdge: {
        "welt-top": TROUSERS_ALLOWANCE.waist,
        "welt-bottom": TROUSERS_ALLOWANCE.waist,
        "welt-end": TROUSERS_ALLOWANCE.side,
      },
    },
    grain: {
      from: { x: TROUSERS_POCKET_WELT_MM * 0.15, y: TROUSERS_POCKET_WELT_HEIGHT_MM * 0.5 },
      to: { x: TROUSERS_POCKET_WELT_MM * 0.85, y: TROUSERS_POCKET_WELT_HEIGHT_MM * 0.5 },
    },
    grainReference: { edge: "welt-top", perpendicular: false },
    notches: [],
    darts: [],
    material: "main",
    materialLabel: TROUSERS_MATERIAL_LABELS.main,
    cutCount: 2,
    onFold: false,
    pieceNumber: 7,
    recipeRef: null,
  };

  // Подкладка переда: от талии вниз до уровня сидения, по центру переда —
  // по линии A–I (она же линия центра переда).
  const frontLiningPiece: PatternPiece = {
    id: "trousers-front-lining",
    name: "Подкладка передней половинки",
    outline: [
      line(front.A, front.N, "lining-waist-front"),
      smoothCurve(front.N, front.F, CURVE_BULGE.side, "lining-side-front"),
      line(front.F, front.I, "lining-bottom-front"),
      line(front.I, front.A, "lining-cf-front"),
    ],
    seamAllowance: { mm: TROUSERS_ALLOWANCE.waist },
    grain: perpendicularGrain({ x: 50, y: 0 }, unit(front.A, front.N), 250),
    grainReference: { edge: "lining-waist-front", perpendicular: true },
    notches: [],
    darts: [],
    material: "lining",
    materialLabel: TROUSERS_MATERIAL_LABELS.lining,
    cutCount: 2,
    onFold: false,
    pieceNumber: 8,
    recipeRef: null,
  };

  // Подкладка спинки (сиденье): от линии талии до линии бёдер.
  const backLiningPiece: PatternPiece = {
    id: "trousers-back-lining",
    name: "Подкладка задней половинки",
    outline: [
      line(back.p13, back.p17, "lining-waist-back"),
      line(back.p17, back.p10, "lining-side-back"),
      line(back.p10, back.p12, "lining-hip-back"),
      line(back.p12, back.p13, "lining-cb-back"),
    ],
    seamAllowance: { mm: TROUSERS_ALLOWANCE.waist },
    grain: perpendicularGrain(middle(back.p13, back.p17), unit(back.p13, back.p17), 150),
    grainReference: { edge: "lining-waist-back", perpendicular: true },
    notches: [],
    darts: [],
    material: "lining",
    materialLabel: TROUSERS_MATERIAL_LABELS.lining,
    cutCount: 2,
    onFold: false,
    pieceNumber: 9,
    recipeRef: null,
  };

  return [
    frontPiece,
    backPiece,
    bandPiece,
    bandLiningPiece,
    bandInterfacingPiece,
    flyGuardPiece,
    pocketPiece,
    frontLiningPiece,
    backLiningPiece,
  ];
}

// ---------------------------------------------------------------------------
// РЕЦЕПТ
// ---------------------------------------------------------------------------

/**
 * Рецепт мужских классических брюк.
 *
 * Построение — по Pivnick 1949, глава XX «TROUSERS, SLACKS OR SHORTS»,
 * печатные страницы 261–268. Пояс, гульфик, карман и подкладка в книжном
 * корпусе отсутствуют: они построены по классической технологии и помечены
 * `recipeRef: null`, чтобы в интерфейсе их метод не выдавался за книжный.
 */
export const trousersPivnickRecipe: Recipe = {
  id: "trousers-pivnick",
  garment: "trousers",
  version: "1.0.0",
  requiredMeasurements: [
    "waist",
    "hip",
    "trouserFrontLength",
    "trouserKneeLength",
    "trouserBottomWidth",
    "trouserCrotchDepth",
  ],
  requiredSpec: ["easeProfile", "seamAllowanceMm"],
  build: buildTrousers,
  ease: (spec) => TROUSERS_EASE[spec.easeProfile],
  sizeLimits: {
    max: { hip: 1200 },
    human: "Этот крой рассчитан на обхват бёдер не больше 120 см.",
  },
  source: { book: "Pivnick 1949", chapter: "XX", page: 261 },
  steps: [
    {
      order: 1,
      title: "Подготовка ткани",
      description:
        "Отутюжьте ткань и все детали перед раскроем. Для классических брюков берут " +
        "шерсть или шерстяную смеску с шёлком: она держит форму, а полиэстер " +
        "растягивается и обвисает в колене. Если ткань усаживается, постирайте " +
        "и высушите её до раскроя — иначе готовое изделие окажется меньше расчёта.",
      tip: "Подкладку и прокладку пояса берите из ткани, которая не тянется.",
      estimated_minutes: 40,
    },
    {
      order: 2,
      // Вытачки по книге заутюживают, а не стачивают (стр. 268), поэтому
      // шов каталога этому шагу не назначен: назначать было бы неправдой.
      pieceRefs: ["trousers-front", "trousers-back"],
      title: "Перенесите вытачки и заутюжьте стрелки",
      description:
        "Вытачки по центру спинки и у бока отметьте по линиям на лекалах, " +
        "сметайте и заутюжьте в сторону бокового шва. На передней половинке " +
        "заутюжьте складку на талии к боковому шву, а стрелку на ноге — по линии " +
        "долевой M–L, от низа вверх.",
      tip: "Утюжьте через марлевую тряпку и только по направлению долевой нити.",
      estimated_minutes: 30,
    },
    {
      order: 3,
      seam_ref: "straight-seam",
      pieceRefs: ["trousers-front", "trousers-back"],
      title: "Стачайте шаговые швы",
      description:
        "Сшейте переднюю и заднюю половинки по шаговому шву: переднюю с задней, " +
        "совмещая надсечки у колена. Шов лучше стачать на оверлоке (шов на ребро), " +
        "а если оверлока нет — на узкий зигзаг с последующей обработкой среза " +
        "искусственной бейкой.",
      tip: "Совмещайте надсечки, а не линии: сдвиг в 2 мм на длине 700 мм виден.",
      estimated_minutes: 40,
    },
    {
      order: 4,
      seam_ref: "straight-seam",
      pieceRefs: ["trousers-front", "trousers-back"],
      title: "Стачайте боковые швы",
      description:
        "Сшейте переднюю и заднюю половинки по боковому шву, совмещая надсечки " +
        "у колена и у бёдер. Шов — на ребро (оверлок), припуски 15 мм.",
      estimated_minutes: 30,
    },
    {
      order: 5,
      seam_ref: "straight-seam",
      pieceRefs: ["trousers-front", "trousers-back"],
      title: "Соедините кривую сиденья и втачайте вытачки",
      description:
        "Стачайте кривую сиденья переда со спинкой, совмещая точки J и 23 — " +
        "это и есть «кривая сиденья» готовых брюк. Прежде чем стачать кривую " +
        "сиденья, втачайте вытачку по центру спинки — с изнаночной стороны, " +
        "чтобы шов был незаметен.",
      tip:
        "Кривую сиденья стачивайте вручную, мелким стежком, если на машинке " + "получается залом.",
      estimated_minutes: 60,
    },
    {
      order: 6,
      seam_ref: "straight-seam",
      pieceRefs: ["trousers-pocket-welt", "trousers-front", "trousers-front-lining"],
      title: "Сделайте карманы",
      description:
        "Притачайте полосу-отрезку кармана к боковому шву переда под углом, " +
        "подрежьте припуск в углах, отверните и проутюжьте. Затем втачайте " +
        "мешок кармана, соединив его с подкладкой переда.",
      tip:
        "Длина полосы-отрезки в готовом виде должна быть чуть больше " +
        "глубины раскрытия кармана.",
      estimated_minutes: 90,
    },
    {
      order: 7,
      seam_ref: "straight-seam",
      pieceRefs: ["trousers-front", "trousers-fly-guard"],
      title: "Подготовьте гульфик",
      description:
        "Подогните переднюю половинку по линии центра переда с припуском на " +
        "оборот застёжки, притачайте защитник гульфика из подкладки и " +
        "установите застёжку.",
      tip: "Обметайте срез оборота застёжки на оверлоке до стачивания.",
      estimated_minutes: 60,
    },
    {
      order: 8,
      seam_ref: "straight-seam",
      pieceRefs: [
        "trousers-front-lining",
        "trousers-back-lining",
        "trousers-front",
        "trousers-back",
      ],
      title: "Подшейте подкладку",
      description:
        "Подкладку переда выкроите по лекалу подкладки, притачайте её к " +
        "подгибку низа и к боковому шву, оставив внизу и вверху открытыми края " +
        "для подшивки низа и притачивания пояса. Подкладку спинки притачайте " +
        "к подгибке низа и к среднему шву спинки.",
      estimated_minutes: 90,
    },
    {
      order: 9,
      seam_ref: "straight-seam",
      pieceRefs: [
        "trousers-waistband",
        "trousers-waistband-lining",
        "trousers-waistband-interfacing",
        "trousers-front",
        "trousers-back",
      ],
      title: "Притачайте пояс",
      description:
        "Притачайте пояс к талии: сначала к передним половинкам, с совмещением " +
        "шва по боковому шву, затем к задним. Прокладку вложите между поясом и " +
        "подкладкой пояса. В конце закрепите пояс по линии талии переда.",
      tip:
        "Перед притачиванием пояса соберите изделие примерно на 80 % и проверьте " +
        "плотно посадку на бёдрах.",
      estimated_minutes: 90,
    },
    {
      order: 10,
      seam_ref: "hem-double-fold",
      pieceRefs: ["trousers-front", "trousers-back"],
      title: "Подшейте низ и отутюжьте",
      description:
        "Подогните низ штанины на подгибку 40 мм и закрепите вручную потайным " +
        "швом, захватывая подкладку. Затем отутюжьте изделие целиком: сначала " +
        "швы, потом складки и стрелки, затем пояс и низ.",
      tip:
        "Перед окончательной утюжкой дайте брюкам отдохнуть на вешалке сутки — " +
        "они улягутся по форме ноги.",
      estimated_minutes: 60,
    },
  ],
};
