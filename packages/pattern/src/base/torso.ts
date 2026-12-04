/**
 * Новая база: корпус (лиф, жакет, ночная рубашка).
 *
 * Построение closed-form: каждая точка чертежа выводится из мерок по
 * формуле, записанной здесь, и никаких «примерно на глаз».
 *
 * Порядок расчёта (его нельзя переставлять — шаги опираются друг на друга):
 *
 * 1. Обхваты с прибавкой → ширины переда и спинки на уровне груди и талии.
 * 2. Вертикальная сетка: линия плеча, бок шеи, точки плеча, линия проймы.
 * 3. Боковой шов: уклон задаёт вытачку, а не наоборот.
 * 4. Длина бокового шва переда и спинки обязана совпасть — иначе изделие не
 *    сойдётся. Расхождение убирается глубиной проймы спинки, а не «на глаз».
 * 5. Пройма, горловина, плечо — по точкам, у которых есть смысл.
 */

import type { Dart, Grain, Notch, Segment } from "@shveyka/core/pattern/contracts";
import {
  bezierLength,
  bezierParameterAtShare,
  curve,
  curveThrough,
  distance,
  line,
  reverseSegments,
  splitBezier,
  type BezierSegment,
  type P,
} from "./curves";
import { TORSO_TABLE } from "./tables";

/** Мерки корпуса в миллиметрах — те, что форма студии уже спрашивает. */
export type TorsoMeasures = {
  /** Обхват шеи. */
  neckMm: number;
  /** Обхват груди. */
  bustMm: number;
  /** Обхват талии. */
  waistMm: number;
  /** Обхват бёдер. */
  hipMm: number;
  /** Длина спины: от шеи до талии. */
  backLengthMm: number;
  /** Ширина спины поперёк лопаток. */
  backWidthMm: number;
  /** Длина плеча: от проймы до бока шеи. */
  shoulderMm: number;
  /** Глубина проймы. */
  armholeDepthMm: number;
};

/** Как строится корпус. */
export type TorsoOptions = {
  /** Прибавка к обхвату груди, мм. */
  easeBustMm: number;
  /** Прибавка к обхвату талии, мм. */
  easeWaistMm: number;
  /** Длина изделия от линии плеча до низа, мм. */
  lengthMm: number;
  /** Лацкан на полочке (жакет). */
  lapel: boolean;
  /** Форма горловины переда. */
  neckline: "round" | "scoop" | "v";
  /**
   * На сколько подмышка поднята, мм.
   *
   * Подкладка кроится с поднятой подмышкой: её пройма меньше проймы изделия,
   * и подкладка не тянет рукав. Для самого изделия это значение — ноль.
   */
  armholeRiseMm?: number;
};

/** Внутренняя линия детали: талия, линия переката лацкана. */
export type InternalLine = {
  from: P;
  to: P;
  /** Назначение: «талия», «перекат лацкана». */
  kind: string;
};

/** Ребро-эталон долевой. */
export type GrainReference = {
  edge: string;
  perpendicular: boolean;
};

/** Черновик детали: всё, что нужно собрать в лекало. */
export type DraftPiece = {
  id: string;
  name: string;
  outline: Segment[];
  darts: Dart[];
  notches: Notch[];
  grain: Grain;
  grainReference?: GrainReference;
  internalLines?: InternalLine[];
  seamEdges?: string[];
  /** Пройма — из неё строится рукав. */
  armhole?: Segment[];
  /** Горловина — из неё строится воротник. */
  neckline?: Segment[];
  /** Отрезок линии талии: по нему считается «сшитая» талия детали. */
  waistSegments?: Segment[];
  /**
   * Рёбра, у которых свой припуск.
   *
   * У вытачки припуск срезают: вытачка вырезана в контур, и полоска припуска
   * в её узкой пасти пересекла бы сама себя. На настоящей выкройке у вытачки
   * припуска нет — припуск идёт по талии и обрывается у рта вытачки.
   */
  allowanceOverrides?: Record<string, number>;
  /**
   * Вырез воротника: точка и её доля длины дуги горловины.
   *
   * Доля считается по геометрии построенной кривой, а не берётся из таблицы:
   * так контролёр может проверить, что вырез стоит на нужной доле дуги, а не
   * там, где получилось.
   */
  lapelNotch?: { point: P; share: number };
  /**
   * Край детали, вдоль которого строится подборт.
   *
   * Обход идёт в том же направлении, что и контур детали, поэтому подборот
   * смещается вправо от обхода — внутрь детали.
   */
  facingEdge?: Segment[];
};

/** Опорные точки построения: к ним привязываются остальные детали. */
export type TorsoLandmarks = {
  /** Линия плеча по высоте. */
  shoulderLineY: number;
  /** Бок шеи переда. */
  frontNeckShoulder: P;
  /** Бок шеи спинки. */
  backNeckShoulder: P;
  /** Точка плеча переда. */
  frontShoulderTip: P;
  /** Точка плеча спинки. */
  backShoulderTip: P;
  /** Основание шеи по центру переда. */
  frontNeckCenter: P;
  /** Основание шеи по центру спинки. */
  backNeckCenter: P;
  /** Пройма переда: подмышка. */
  frontUnderarm: P;
  /** Пройма спинки: подмышка. */
  backUnderarm: P;
  /** Точка груди (вершина вытачки переда). */
  bustPoint: P;
  /** Талия переда: от центра переда до бока. */
  frontWaist: P;
  /** Талия спинки: от центра спинки до бока. */
  backWaist: P;
  /** Низ переда. */
  frontHem: P;
  /** Низ спинки. */
  backHem: P;
  /** Высота низа. */
  hemY: number;
  /** Ширина полочки по груди. */
  frontBustWidth: number;
  /** Ширина спинки по груди. */
  backBustWidth: number;
  /** Ширина полочки по талии (по линии шва). */
  frontWaistWidth: number;
  /** Ширина спинки по талии (по линии шва). */
  backWaistWidth: number;
  /** Рост вытачки переда: от талии до вершины, мм. */
  frontDartHeightMm: number;
  /** Рост вытачек спинки. */
  backDartHeightMm: number;
};

/** Результат построения корпуса. */
export type TorsoDraft = {
  front: DraftPiece;
  back: DraftPiece;
  landmarks: TorsoLandmarks;
};

/**
 * Строит корпус: полочку и спинку.
 *
 * Полочка и спинка строятся вместе — иначе не получится сделать боковые швы
 * одинаковой длины, а это условие, без которого изделие просто не сойдётся.
 */
export function draftTorso(measures: TorsoMeasures, options: TorsoOptions): TorsoDraft {
  const t = TORSO_TABLE;

  // ── 1. Обхваты и ширины ───────────────────────────────────────────────────
  const bustTotal = measures.bustMm + options.easeBustMm;
  const waistTotal = measures.waistMm + options.easeWaistMm;

  const frontBustWidth = (bustTotal * t.bustBalanceFront) / 2;
  const backBustWidth = (bustTotal * (1 - t.bustBalanceFront)) / 2;
  // По талии полочка и спинка равны: разница уходит в вытачки, а не в расклад.
  const waistQuarter = waistTotal / 4;

  // ── 2. Вертикальная сетка ────────────────────────────────────────────────
  const shoulderLineY = measures.backLengthMm - t.backNeckRiseMm;
  const backTipY = shoulderLineY - t.shoulderDropMm;
  const frontTipY = shoulderLineY - t.shoulderDropMm - t.frontShoulderExtraMm;
  const neckDrop =
    options.neckline === "v"
      ? t.frontNeckDropVmm
      : options.neckline === "scoop"
        ? t.frontNeckDropScoopMm
        : t.frontNeckDropMm;
  const frontNeckCenterY = shoulderLineY - neckDrop;
  const backNeckCenterY = measures.backLengthMm;

  // Низ изделия: ниже линии плеча на длину изделия. Если низ совпал с
  // талией — деталь кроется по талии (лиф), иначе это цельнокроёное изделие.
  const hemY = shoulderLineY - options.lengthMm;
  const isBodice = Math.abs(hemY) < 0.5;

  // ── 3. Горизонтальная сетка ──────────────────────────────────────────────
  // Ширина горловины — доля обхвата шеи (в таблице, со статусом сверки).
  const neckWidth = measures.neckMm * t.neckWidthShare;
  const shoulderRun = (drop: number) =>
    Math.sqrt(Math.max(0, measures.shoulderMm ** 2 - drop ** 2));
  const backTipX = neckWidth + shoulderRun(shoulderLineY - backTipY);
  const frontTipX = neckWidth + shoulderRun(shoulderLineY - frontTipY);

  const frontNeckShoulder: P = { x: neckWidth, y: shoulderLineY };
  const backNeckShoulder: P = { x: neckWidth, y: shoulderLineY };
  const frontShoulderTip: P = { x: frontTipX, y: frontTipY };
  const backShoulderTip: P = { x: backTipX, y: backTipY };
  const frontNeckCenter: P = { x: 0, y: frontNeckCenterY };
  const backNeckCenter: P = { x: 0, y: backNeckCenterY };

  // ── 4. Боковой шов и вытачки ─────────────────────────────────────────────
  // Уклон бока забирает часть разницы «грудь минус талия». Остальное —
  // вытачка: она и должна снимать грудь, а не подменять бок.
  const frontSuppression = frontBustWidth - waistQuarter;
  const backSuppression = backBustWidth - waistQuarter;
  const frontSlant = frontSuppression * t.frontSideSlantShare;
  const backSlant = backSuppression * t.backSideSlantShare;
  const frontWaistWidth = frontBustWidth - frontSlant;
  const backWaistWidth = backBustWidth - backSlant;
  const frontDartMm = frontWaistWidth - waistQuarter;
  const backDartMm = backWaistWidth - waistQuarter;

  // Линия проймы: глубина проймы отсчитывается от линии плеча.
  const underarmY = shoulderLineY - measures.armholeDepthMm;
  // Подмышка может быть поднята (подкладка): тогда пройма короче, и подкладка
  // не тянет рукав.
  const frontUnderarmY = underarmY + (options.armholeRiseMm ?? 0);

  const frontFlare = frontSuppression * t.hemFlareShare;
  const backFlare = backSuppression * t.hemFlareShare;
  const frontHem: P = { x: frontWaistWidth + frontFlare, y: hemY };
  const backHem: P = { x: backWaistWidth + backFlare, y: hemY };

  // Боковой шов переда и спинки должен совпасть до миллиметра. Считаем его
  // длину по переду и подгоняем под неё глубину проймы спинки: пройма спинки
  // чуть глубже, и это правда — так строят все современные основы.
  //
  // Важно: сравниваются именно те куски бока, которые в этой детали есть.
  // У лифа бок идёт от проймы до талии, у жакета — от проймы до низа, и
  // подгонять надо одно и то же.
  const frontSideUpper = distance(
    { x: frontBustWidth, y: frontUnderarmY },
    { x: frontWaistWidth, y: 0 }
  );
  const frontSideLower = isBodice ? 0 : distance({ x: frontWaistWidth, y: 0 }, frontHem);
  const backSideLower = isBodice ? 0 : distance({ x: backWaistWidth, y: 0 }, backHem);
  const backSideUpper = Math.max(1, frontSideUpper + frontSideLower - backSideLower);
  const backUnderarmY = Math.sqrt(Math.max(1, backSideUpper ** 2 - backSlant ** 2));

  const frontUnderarm: P = { x: frontBustWidth, y: frontUnderarmY };
  const backUnderarm: P = { x: backBustWidth, y: backUnderarmY };
  const frontWaist: P = { x: frontWaistWidth, y: 0 };
  const backWaist: P = { x: backWaistWidth, y: 0 };

  // ── 5. Пройма ─────────────────────────────────────────────────────────────
  // Точка груди стоит на пройме: пройма переда выбрана у груди, и вершина
  // вытачки должна стоять ровно на ней.
  const bustPoint: P = {
    x: frontBustWidth - frontBustWidth * t.bustPointInsetShare,
    y: underarmY + t.bustPointRiseMm,
  };
  const backPoint: P = { x: backBustWidth, y: backUnderarmY + t.backPointRiseMm };

  const frontArmhole = curveThrough([frontUnderarm, bustPoint, frontShoulderTip], "armhole-front");
  const backArmhole = curveThrough([backUnderarm, backPoint, backShoulderTip], "armhole-back");

  // ── 6. Горловина ──────────────────────────────────────────────────────────
  const frontNeck = necklineBezier(frontNeckShoulder, frontNeckCenter, options.neckline);
  const backNeckPoints: P[] = [
    backNeckShoulder,
    { x: neckWidth * 0.5, y: shoulderLineY + (backNeckCenterY - shoulderLineY) * 0.4 },
    backNeckCenter,
  ];
  // Горловина спинки: в центре спинки касательная горизонтальна. Иначе
  // горловина заканчивается углом, и воротник по ней построить нельзя: его
  // отложенная часть на этом углу заворачивалась бы сама в себя.
  const backMid = backNeckPoints[1];
  const backNeckCurve = curve(
    backNeckShoulder,
    {
      x: backNeckShoulder.x + (backMid.x - backNeckShoulder.x) * 0.98,
      y: backNeckShoulder.y + (backMid.y - backNeckShoulder.y) * 0.98,
    },
    {
      x: backNeckCenter.x + Math.abs(backMid.x - backNeckCenter.x) * 0.64,
      y: backNeckCenter.y,
    },
    backNeckCenter,
    "neck-back"
  );

  // ── 7. Вытачки ────────────────────────────────────────────────────────────
  // Вершина вытачки переда стоит под точкой груди: вытачка снимает грудь.
  // Рот вытачки — под вершиной, поэтому ноги равны и контроль не ругается.
  const frontDart = buildDart(
    frontDartMm,
    bustPoint.x,
    bustPoint.y - t.dartApexBelowMm,
    "dart-front"
  );
  const backDartApexY = backUnderarmY - t.dartApexBelowMm;
  const backDart1 = buildDart(
    backDartMm / 2,
    backWaistWidth * t.backDart1AtShare,
    backDartApexY,
    "dart-back-1"
  );
  const backDart2 = buildDart(
    backDartMm / 2,
    backWaistWidth * t.backDart2AtShare,
    backDartApexY,
    "dart-back-2"
  );

  const landmarks: TorsoLandmarks = {
    shoulderLineY,
    frontNeckShoulder,
    backNeckShoulder,
    frontShoulderTip,
    backShoulderTip,
    frontNeckCenter,
    backNeckCenter,
    frontUnderarm,
    backUnderarm,
    bustPoint,
    frontWaist,
    backWaist,
    frontHem,
    backHem,
    hemY,
    frontBustWidth,
    backBustWidth,
    frontWaistWidth,
    backWaistWidth,
    frontDartHeightMm: bustPoint.y - t.dartApexBelowMm,
    backDartHeightMm: backDartApexY,
  };

  // ── 8. Сборка деталей ─────────────────────────────────────────────────────
  const front = buildFrontPiece(options, landmarks, frontArmhole, frontNeck, [frontDart]);
  const back = buildBackPiece(options, landmarks, backArmhole, backNeckPoints, backNeckCurve, [
    backDart1,
    backDart2,
  ]);

  return { front, back, landmarks };
}

/**
 * Горловина переда: кривая от бока шеи к вырезу.
 *
 * Форма задаётся двумя углами: у бока шеи горловина уходит вниз полого, у
 * выреза — круче (для лацкана это угол лацкана). Прямая между двумя точками
 * тут не годится: она превращает вырез воротника в диагональ, а воротник в
 * плечах — в клинья, и на этом же крутом угле линия припуска заворачивается
 * сама на себя.
 *
 * У круглой и вырезной горловины в центре переда касательная вертикальна:
 * там самая низкая точка горловины.
 */
function necklineBezier(shoulder: P, center: P, style: TorsoOptions["neckline"]): BezierSegment {
  const t = TORSO_TABLE;
  const handle = distance(shoulder, center) * t.frontNeckCurveHandleShare;
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

  // Касательная в начале: вниз и к центру переда.
  const startAngle = toRadians(t.frontNeckTangentDeg);
  const start = { x: -Math.cos(startAngle), y: -Math.sin(startAngle) };
  // Касательная в конце: у выреза лацкана — под углом лацкана, у круглой
  // горловины — строго вниз.
  const endAngle = style === "v" ? toRadians(t.frontNeckVLapAngleDeg) : Math.PI / 2;
  const end = { x: -Math.cos(endAngle), y: -Math.sin(endAngle) };

  return curve(
    shoulder,
    { x: shoulder.x + start.x * handle, y: shoulder.y + start.y * handle },
    { x: center.x - end.x * handle, y: center.y - end.y * handle },
    center,
    "neck-front"
  );
}

/**
 * Доля длины дуги кривой, на которой стоит точка разделения.
 *
 * Считается по геометрии: длина первой половины делится на длину всей
 * кривой. Это и есть «доля дуги», на которой стоит вырез воротника, — и
 * именно её проверяет контролёр.
 */
function arcShare(left: BezierSegment, right: BezierSegment): number {
  const leftLength = bezierLength(left);
  const total = leftLength + bezierLength(right);
  return total > 0 ? leftLength / total : 0;
}

/**
 * Вытачка: рот на талии, вершина — под точкой груди.
 *
 * Имя ребра вытачки не начинается с «waist» намеренно: рот вытачки в талию
 * не входит, и контроль суммы по талии не должен его считать.
 */ function buildDart(intakeMm: number, centerX: number, apexY: number, edgeName: string): Dart {
  const half = Math.max(0, intakeMm / 2);
  return {
    apex: { x: centerX, y: apexY },
    legs: [
      { x: centerX - half, y: 0 },
      { x: centerX + half, y: 0 },
    ],
    widthMm: intakeMm,
    edgeName,
  };
}

/** Полочка. */
function buildFrontPiece(
  options: TorsoOptions,
  landmarks: TorsoLandmarks,
  armhole: Segment[],
  neckline: BezierSegment,
  darts: Dart[]
): DraftPiece {
  const t = TORSO_TABLE;
  const isBodice = Math.abs(landmarks.hemY) < 0.5;

  // Точка перелома лацкана: ниже неё полочка идёт ровно по центру переда.
  const breakPoint: P = {
    x: 0,
    y: landmarks.frontNeckCenter.y - (options.lapel ? t.lapelDepthMm : 0),
  };

  // Вырез воротника — точка на горловине переда. Он стоит на кривой, а не на
  // хорде: на кривой это разные места, поэтому «середина» здесь не годится.
  const notchParameter = options.lapel ? bezierParameterAtShare(neckline, t.lapelNotchShare) : 1;
  const [neckSide, neckRest] = splitBezier(neckline, notchParameter);
  const notchPoint = options.lapel ? neckSide.b : landmarks.frontNeckCenter;
  // Доля дуги горловины, на которой стоит вырез, — по геометрии построенной
  // кривой. Именно её проверяет контролёр: вырез должен стоять там, где
  // говорит таблица, а не там, где получилось.
  const notchShare = options.lapel ? arcShare(neckSide, neckRest) : 0;
  // Контур идёт от выреза (или от центра переда) вверх, к боку шеи.
  const neckPath = reverseSegments([neckSide]);

  const outline: Segment[] = [];
  const internalLines: InternalLine[] = [];
  // Край подборта: передний край, лацкан, горловина и плечо. Подборт идёт
  // по этому краю от низа переда до конца плеча.
  const facingEdge: Segment[] = [];

  const cfFront = isBodice
    ? line({ x: 0, y: 0 }, breakPoint, "cf-front")
    : line({ x: 0, y: landmarks.hemY }, breakPoint, "cf-front");
  outline.push(cfFront);
  facingEdge.push(cfFront);
  if (options.lapel) {
    const lapelFront = line(breakPoint, notchPoint, "lapel-front");
    outline.push(lapelFront);
    facingEdge.push(lapelFront);
  }
  for (const segment of neckPath) {
    outline.push(segment);
    facingEdge.push(segment);
  }
  const shoulderFront = line(
    landmarks.frontNeckShoulder,
    landmarks.frontShoulderTip,
    "shoulder-front"
  );
  outline.push(shoulderFront);
  facingEdge.push(shoulderFront);
  // Пройма идёт от плеча вниз, к подмышке: в этом направлении контур идёт
  // по часовой стрелке и замыкается.
  outline.push(...reverseSegments(armhole));
  outline.push(line(landmarks.frontUnderarm, landmarks.frontWaist, "side"));

  const waistSegments = waistEdge(landmarks.frontWaist, darts, "waist-front");

  if (isBodice) {
    // Низ детали — линия талии: полочка начинается с центра переда на талии.
    outline.push(...waistSegments);
  } else {
    outline.push(line(landmarks.frontWaist, landmarks.frontHem, "side#2"));
    outline.push(line(landmarks.frontHem, { x: 0, y: landmarks.hemY }, "hem-front"));
    // Талия внутри детали: жакет не кроится по талии, но мерять её надо.
    internalLines.push(...waistLine(landmarks.frontWaist, darts, "талия"));
  }

  if (options.lapel) {
    // Линия переката: по ней лацкан ложится на полочку.
    internalLines.push({
      from: breakPoint,
      to: landmarks.frontNeckShoulder,
      kind: "перекат лацкана",
    });
  }

  return {
    id: "bodice-front",
    name: "Полочка",
    outline,
    darts,
    notches: frontNotches(isBodice),
    grain: {
      from: { x: landmarks.frontBustWidth * 0.5, y: landmarks.shoulderLineY - 40 },
      to: { x: landmarks.frontBustWidth * 0.5, y: landmarks.hemY + 60 },
    },
    grainReference: {
      edge: isBodice ? "waist-front" : "hem-front",
      perpendicular: true,
    },
    internalLines,
    seamEdges: isBodice
      ? ["waist-front", "side", "armhole-front", "shoulder-front"]
      : ["side", "armhole-front", "shoulder-front"],
    armhole,
    neckline: neckPath,
    waistSegments,
    allowanceOverrides: dartAllowance(darts),
    lapelNotch: options.lapel ? { point: notchPoint, share: notchShare } : undefined,
    facingEdge,
  };
}

/** Спинка. */
function buildBackPiece(
  options: TorsoOptions,
  landmarks: TorsoLandmarks,
  armhole: Segment[],
  neckPoints: P[],
  neckCurve: Segment,
  darts: Dart[]
): DraftPiece {
  const isBodice = Math.abs(landmarks.hemY) < 0.5;

  const outline: Segment[] = [];
  const internalLines: InternalLine[] = [];
  // Край подборта: задний край, горловина спинки и плечо. Подборт идёт по
  // этому краю от низа спинки до конца плеча.
  const facingEdge: Segment[] = [];

  const cbBack = isBodice
    ? line({ x: 0, y: 0 }, landmarks.backNeckCenter, "cb-back")
    : line({ x: 0, y: landmarks.hemY }, landmarks.backNeckCenter, "cb-back");
  outline.push(cbBack);
  facingEdge.push(cbBack);
  for (const segment of reverseSegments([neckCurve])) {
    outline.push(segment);
    facingEdge.push(segment);
  }
  const shoulderBack = line(landmarks.backNeckShoulder, landmarks.backShoulderTip, "shoulder-back");
  outline.push(shoulderBack);
  facingEdge.push(shoulderBack);
  outline.push(...reverseSegments(armhole));
  outline.push(line(landmarks.backUnderarm, landmarks.backWaist, "side"));

  const waistSegments = waistEdge(landmarks.backWaist, darts, "waist-back");

  if (isBodice) {
    outline.push(...waistSegments);
  } else {
    outline.push(line(landmarks.backWaist, landmarks.backHem, "side#2"));
    outline.push(line(landmarks.backHem, { x: 0, y: landmarks.hemY }, "hem-back"));
    internalLines.push(...waistLine(landmarks.backWaist, darts, "талия"));
  }

  return {
    id: "bodice-back",
    name: "Спинка",
    outline,
    darts,
    notches: backNotches(isBodice),
    grain: {
      from: { x: landmarks.backBustWidth * 0.5, y: landmarks.shoulderLineY - 40 },
      to: { x: landmarks.backBustWidth * 0.5, y: landmarks.hemY + 60 },
    },
    grainReference: {
      edge: isBodice ? "waist-back" : "hem-back",
      perpendicular: true,
    },
    internalLines,
    seamEdges: isBodice
      ? ["waist-back", "side", "armhole-back", "shoulder-back"]
      : ["side", "armhole-back", "shoulder-back"],
    armhole,
    neckline: [neckCurve],
    waistSegments,
    allowanceOverrides: dartAllowance(darts),
    facingEdge,
  };
}

/** Надсечки полочки. */
function frontNotches(isBodice: boolean): Notch[] {
  const notches: Notch[] = [
    { edge: "side", t: 0.5, pair: "side" },
    { edge: "armhole-front", t: 0.5, pair: "armhole" },
    { edge: "shoulder-front", t: 0.5, pair: "shoulder" },
  ];
  if (isBodice) {
    notches.push({ edge: "waist-front", t: 0.5, pair: "waist" });
  }
  return notches;
}

/** Надсечки спинки. */
function backNotches(isBodice: boolean): Notch[] {
  const notches: Notch[] = [
    { edge: "side", t: 0.5, pair: "side" },
    { edge: "armhole-back", t: 0.5, pair: "armhole" },
    { edge: "shoulder-back", t: 0.5, pair: "shoulder" },
  ];
  if (isBodice) {
    notches.push({ edge: "waist-back", t: 0.5, pair: "waist" });
  }
  return notches;
}

/**
 * Припуск у вытачки срезают.
 *
 * Вытачка вырезана в контур, и полоска припуска в её узкой пасти пересекла бы
 * сама себя. На настоящей выкройке у вытачки припуска нет: припуск идёт по
 * талии и обрывается у рта вытачки.
 */
function dartAllowance(darts: Dart[]): Record<string, number> {
  const overrides: Record<string, number> = {};
  for (const dart of darts) {
    if (dart.edgeName) overrides[dart.edgeName] = 0;
  }
  return overrides;
}

/**
 * Линия талии детали: два куска, между ними — рот вытачки.
 *
 * Рот вытачки в линию талии не входит: когда вытачку сшивают, ткань на талии
 * становится короче. Поэтому контроль суммы по талии считает именно эти два
 * куска — они и есть «сшитая» талия детали.
 *
 * Контур идёт от бока к центру переда, поэтому куски строятся справа налево.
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
    // Ноги вытачки — часть контура: на настоящей выкройке вытачка вырезана.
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

/** Линия талии внутри детали (жакет): та же, но не по контуру. */
function waistLine(waist: P, darts: Dart[], kind: string): InternalLine[] {
  const lines: InternalLine[] = [];
  const sorted = [...darts].sort((a, b) => b.legs[0].x - a.legs[0].x);
  let cursor = waist.x;
  for (const dart of sorted) {
    const [legA, legB] = dart.legs;
    const from = Math.min(legA.x, legB.x);
    const to = Math.max(legA.x, legB.x);
    if (cursor > to) {
      lines.push({ from: { x: cursor, y: 0 }, to: { x: to, y: 0 }, kind });
    }
    cursor = from;
  }
  if (cursor > 0) {
    lines.push({ from: { x: cursor, y: 0 }, to: { x: 0, y: 0 }, kind });
  }
  return lines;
}
