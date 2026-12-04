/**
 * Новая база: брюки.
 *
 * Брюки строятся от трёх опорных вещей: подъём (глубина промежности), обхват
 * бёдер и длина штанины. Всё остальное выводится.
 *
 * Главная тонкость — промежность. Кривые сиденья переда и спинки не
 * сравнивают друг с другом (это не шов, а две половины одного сиденья):
 * сравнивать надо их *сумму* с дугой тела. Так и сделано здесь, и именно
 * поэтому контроль больше не ругается на расхождение в 98 мм.
 *
 * Второе: у кривых сиденья должна совпадать длина — их сшивают друг с другом.
 * Форма спинки задана глубиной сиденья, а форма переда подбирается под неё
 * численно: передняя кривая уходит глубже и становится длиннее.
 */

import type { Dart, Grain, Notch, Segment } from "@shveyka/core/pattern/contracts";
import { curveThrough, distance, line, type P } from "./curves";
import type { DraftPiece } from "./torso";
import { TROUSERS_TABLE } from "./tables";

/** Мерки брюк — те, что форма студии спрашивает для брюк. */
export type TrousersMeasures = {
  /** Обхват талии. */
  waistMm: number;
  /** Обхват бёдер. */
  hipMm: number;
  /** Длина переда от талии до низа. */
  frontLengthMm: number;
  /** Длина от талии до колена. */
  kneeLengthMm: number;
  /** Ширина низа брюк (обе ноги вместе). */
  bottomWidthMm: number;
  /** Глубина сиденья (подъём). */
  crotchDepthMm: number;
};

/** Как строятся брюки. */
export type TrousersOptions = {
  /** Прибавка к обхвату талии, мм. */
  easeWaistMm: number;
  /** Прибавка к обхвату бёдер, мм. */
  easeHipMm: number;
  /** Ширина пояса в сложенном виде, мм. */
  bandWidthMm: number;
  /** Застёжка пояса: на сколько пояс длиннее талии, мм. */
  bandOverlapMm: number;
};

/** Комплект брюк. */
export type TrousersDraft = {
  front: DraftPiece;
  back: DraftPiece;
  band: DraftPiece;
  /** Длина шва сиденья: сумма кривых переда и спинки, мм. */
  crotchSeamMm: number;
  /** Ширина штанины по бедру, мм. */
  thighWidthMm: number;
};

/** Строит брюки. */
export function draftTrousers(measures: TrousersMeasures, options: TrousersOptions): TrousersDraft {
  const t = TROUSERS_TABLE;

  const waistTotal = measures.waistMm + options.easeWaistMm;
  const hipTotal = measures.hipMm + options.easeHipMm;

  const waistQuarter = waistTotal / 4;
  const hipQuarter = (hipTotal * t.hipBalanceFront) / 2;

  // Подавление талии: насколько бедро шире талии.
  const suppression = hipQuarter - waistQuarter;
  // Часть уходит в боковой шов, часть — в вытачки.
  const sideSlant = suppression * t.frontSideSlantShare;
  const waistWidth = hipQuarter - sideSlant;
  const dartIntake = waistWidth - waistQuarter;

  // Штанина: обхват бедра как доля обхвата бёдер.
  const thighGirth = hipTotal * t.thighOfHip;
  const thighWidth = thighGirth / Math.PI;
  // Точка промежности: делит бедро на две половины (перед и спинку).
  const crotchX = (hipQuarter * 2 - thighWidth) / 2;

  const rise = measures.crotchDepthMm;

  // Подъём: линия от талии до начала кривой сиденья. У переда он короче
  // (спереди ткань уходит в промежность раньше), у спинки — глубже.
  const frontRise: P = { x: 0, y: -(rise - t.backRiseExtraMm) };
  const backRise: P = { x: 0, y: -rise };
  // Промежность: точка, где сходятся кривые сиденья переда и спинки.
  const crotchPoint: P = { x: crotchX, y: -rise };

  const kneeY = -measures.kneeLengthMm;
  const hemY = -measures.frontLengthMm;
  const hipY = crotchPoint.y + t.hipAboveCrotchMm;

  // Ширина штанины по колену и по низу. Доля ширины по колену — из таблицы
  // (со статусом сверки), чтобы число не жило в коде отдельно от данных.
  const hemWidth = measures.bottomWidthMm / 2;
  const kneeWidth = Math.max(hemWidth + 15, thighWidth * t.kneeOfThigh);
  // Низ может быть шире колена (широкая штанина) — тогда низ не сужаем.

  // ── Кривые сиденья ───────────────────────────────────────────────────────
  // Форма спинки задана глубиной сиденья, форма переда подбирается под неё:
  // кривые сшивают друг с другом, и длины у них обязаны совпасть.
  const backCrotch = curveThrough(
    crotchCurvePoints(backRise, crotchPoint, t.seatDepthMm),
    "crotch-back"
  );
  const frontCrotch = curveOfLength(
    frontRise,
    crotchPoint,
    curveLength(backCrotch),
    "crotch-front"
  );

  // ── Вытачки ──────────────────────────────────────────────────────────────
  const frontDart: Dart = {
    apex: { x: waistWidth * t.frontDartAtShare, y: -rise * 0.52 },
    legs: [
      { x: waistWidth * t.frontDartAtShare - dartIntake / 2, y: 0 },
      { x: waistWidth * t.frontDartAtShare + dartIntake / 2, y: 0 },
    ],
    widthMm: dartIntake,
    edgeName: "dart-front",
  };
  const backDart1: Dart = {
    apex: { x: waistWidth * t.backDart1AtShare, y: -rise * 0.62 },
    legs: [
      { x: waistWidth * t.backDart1AtShare - dartIntake / 4, y: 0 },
      { x: waistWidth * t.backDart1AtShare + dartIntake / 4, y: 0 },
    ],
    widthMm: dartIntake / 2,
    edgeName: "dart-back-1",
  };
  const backDart2: Dart = {
    apex: { x: waistWidth * t.backDart2AtShare, y: -rise * 0.62 },
    legs: [
      { x: waistWidth * t.backDart2AtShare - dartIntake / 4, y: 0 },
      { x: waistWidth * t.backDart2AtShare + dartIntake / 4, y: 0 },
    ],
    widthMm: dartIntake / 2,
    edgeName: "dart-back-2",
  };

  // ── Половины ─────────────────────────────────────────────────────────────
  const front = buildTrouserHalf({
    id: "trousers-front",
    name: "Передняя половинка брюк",
    centreName: "cf-trousers",
    risePoint: frontRise,
    crotch: frontCrotch,
    crotchPoint,
    crotchEdgeName: "crotch-front",
    darts: [frontDart],
    waistWidth,
    hipQuarter,
    crotchX,
    thighWidth,
    kneeWidth,
    hemWidth,
    hipY,
    kneeY,
    hemY,
  });

  const back = buildTrouserHalf({
    id: "trousers-back",
    name: "Задняя половинка брюк",
    centreName: "cb-trousers",
    risePoint: backRise,
    crotch: backCrotch,
    crotchPoint,
    crotchEdgeName: "crotch-back",
    darts: [backDart1, backDart2],
    waistWidth,
    hipQuarter,
    crotchX,
    thighWidth,
    kneeWidth,
    hemWidth,
    hipY,
    kneeY,
    hemY,
  });

  // ── Пояс ─────────────────────────────────────────────────────────────────
  const bandLength = waistTotal + options.bandOverlapMm;
  const bandWidth = options.bandWidthMm;
  const band: DraftPiece = {
    id: "trousers-waistband",
    name: "Пояс брюк",
    outline: [
      line({ x: 0, y: 0 }, { x: bandLength, y: 0 }, "band-top"),
      // Край пояса под застёжку сходится наискосок — так он не «топорный».
      line({ x: bandLength, y: 0 }, { x: bandLength - bandWidth * 0.6, y: bandWidth }, "band-end"),
      line(
        { x: bandLength - bandWidth * 0.6, y: bandWidth },
        { x: 0, y: bandWidth },
        "band-bottom"
      ),
      line({ x: 0, y: bandWidth }, { x: 0, y: 0 }, "band-end"),
    ],
    darts: [],
    notches: [],
    grain: { from: { x: 0, y: bandWidth / 2 }, to: { x: bandLength, y: bandWidth / 2 } },
    grainReference: { edge: "band-top", perpendicular: false },
    seamEdges: [],
  };

  const crotchSeamMm =
    frontCrotch.reduce((sum, segment) => sum + segmentLength(segment), 0) +
    backCrotch.reduce((sum, segment) => sum + segmentLength(segment), 0);

  return { front, back, band, crotchSeamMm, thighWidthMm: thighWidth };
}

/**
 * Опорные точки кривой сиденья.
 *
 * Кривая идёт от подъёма к промежности и прогибается вниз: чем больше
 * прогиб, тем длиннее кривая. Прогиб нужен один — он задаёт форму сиденья.
 */
function crotchCurvePoints(start: P, crotch: P, sagMm: number): P[] {
  const dx = crotch.x - start.x;
  const dy = crotch.y - start.y;
  return [
    start,
    { x: start.x + dx * 0.35, y: start.y + dy * 0.35 - sagMm * 0.85 },
    { x: start.x + dx * 0.72, y: start.y + dy * 0.72 - sagMm * 0.45 },
    crotch,
  ];
}

/**
 * Кривая сиденья заданной длины.
 *
 * Кривые сиденья переда и спинки сшиваются друг с другом, поэтому длины у
 * них обязаны совпадать. Форма переда подбирается численно: прогиб ищется
 * делением отрезка, пока длина не совпадёт с эталонной.
 */
function curveOfLength(start: P, crotch: P, targetMm: number, name: string): Segment[] {
  let low = -60;
  let high = 60;
  let best = curveThrough(crotchCurvePoints(start, crotch, 0), name);
  for (let step = 0; step < 28; step += 1) {
    const middle = (low + high) / 2;
    const curve = curveThrough(crotchCurvePoints(start, crotch, middle), name);
    if (curveLength(curve) < targetMm) {
      low = middle;
    } else {
      high = middle;
      best = curve;
    }
  }
  return best;
}

/** Длина кривой по сумме длин её кусков. */
function curveLength(segments: Segment[]): number {
  return segments.reduce((sum, segment) => sum + segmentLength(segment), 0);
}

/** Длина сегмента по дуге. */
function segmentLength(segment: Segment): number {
  if (segment.kind === "line") return distance(segment.a, segment.b);
  if (segment.kind === "bezier") {
    // Численная длина: 24 отрезка достаточно для точности до долей миллиметра.
    let sum = 0;
    let previous = segment.a;
    for (let i = 1; i <= 24; i += 1) {
      const t = i / 24;
      const u = 1 - t;
      const point = {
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
      sum += distance(previous, point);
      previous = point;
    }
    return sum;
  }
  return Math.abs(segment.to - segment.from) * segment.r;
}

/** Общие куски построения половины брюк. */
type HalfInput = {
  id: string;
  name: string;
  centreName: string;
  risePoint: P;
  crotch: Segment[];
  crotchPoint: P;
  crotchEdgeName: string;
  darts: Dart[];
  waistWidth: number;
  hipQuarter: number;
  crotchX: number;
  thighWidth: number;
  kneeWidth: number;
  hemWidth: number;
  hipY: number;
  kneeY: number;
  hemY: number;
};

/** Половина брюк: перед или спинка. */
function buildTrouserHalf(input: HalfInput): DraftPiece {
  const { crotch, crotchPoint, crotchX } = input;

  // Боковой шов: талия → бедро → колено → низ.
  const hipSide: P = { x: input.hipQuarter, y: input.hipY };
  const kneeSide: P = { x: crotchX + input.kneeWidth / 2, y: input.kneeY };
  const hemSide: P = { x: crotchX + input.hemWidth / 2, y: input.hemY };
  const waistSide: P = { x: input.waistWidth, y: 0 };

  // Шаговый шов: от промежности вниз, с лёгким наклоном наружу.
  const kneeInseam: P = { x: crotchX + 2, y: input.kneeY };
  const hemInseam: P = { x: crotchX + 4, y: input.hemY };

  const outline: Segment[] = [];
  // Центр переда/спинки: от талии до подъёма.
  outline.push(line({ x: 0, y: 0 }, input.risePoint, input.centreName));
  // Кривая сиденья: от подъёма к промежности.
  outline.push(...crotch);
  outline.push(line(crotchPoint, kneeInseam, "inseam"));
  outline.push(line(kneeInseam, hemInseam, "inseam#2"));
  outline.push(line(hemInseam, hemSide, "hem-trousers"));
  outline.push(line(hemSide, kneeSide, "side-trousers#2"));
  outline.push(line(kneeSide, hipSide, "side-trousers"));
  outline.push(line(hipSide, waistSide, "side-trousers"));
  outline.push(...waistEdge(waistSide, input.darts, "waist-trousers"));

  const grain: Grain = {
    from: { x: crotchX + input.thighWidth / 4, y: input.hipY },
    to: { x: crotchX + input.thighWidth / 4, y: input.hemY + 60 },
  };

  const notches: Notch[] = [
    { edge: "side-trousers", t: 0.5, pair: "side" },
    { edge: "inseam", t: 0.5, pair: "inseam" },
    { edge: input.crotchEdgeName, t: 0.5, pair: "crotch" },
  ];

  const allowanceOverrides: Record<string, number> = {};
  for (const dart of input.darts) {
    if (dart.edgeName) allowanceOverrides[dart.edgeName] = 0;
  }

  return {
    id: input.id,
    name: input.name,
    outline,
    darts: input.darts,
    notches,
    grain,
    grainReference: { edge: "waist-trousers", perpendicular: true },
    seamEdges: [],
    allowanceOverrides,
  };
}

/**
 * Линия талии половины брюк: два куска и рот вытачки между ними.
 *
 * Рот вытачки не входит в сумму: когда вытачку сшивают, ткань на талии
 * становится короче. Поэтому контроль суммы по талии видит «сшитую» талию.
 */
function waistEdge(waist: P, darts: Dart[], name: string): Segment[] {
  const segments: Segment[] = [];
  const sorted = [...darts].sort((a, b) => b.legs[0].x - a.legs[0].x);
  let cursor = waist.x;
  for (const dart of sorted) {
    const [legA, legB] = dart.legs;
    const from = Math.min(legA.x, legB.x);
    const to = Math.max(legA.x, legB.x);
    if (cursor > to) {
      segments.push(line({ x: cursor, y: 0 }, { x: to, y: 0 }, name));
    }
    const dartName = dart.edgeName ?? `${name}-dart`;
    segments.push(line({ x: to, y: 0 }, dart.apex, dartName));
    segments.push(line(dart.apex, { x: from, y: 0 }, dartName));
    cursor = from;
  }
  if (cursor > 0) {
    segments.push(line({ x: cursor, y: 0 }, { x: 0, y: 0 }, name));
  }
  return segments;
}
