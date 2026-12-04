/**
 * Гейты геометрии построения: кривая вместо прямой, незажатый вырез,
 * вырез воротника на кривой.
 *
 * Все три гейта выросли из одной находки (04.12.2026, решение 62): горловина
 * переда была прямой, и на этом прямом угле линия припуска заворачивалась сама
 * на себя. Числа в чертеже сходились, а крой был негодный. Поэтому «кривая
 * вместо прямой» и «вырез не зажат» — теперь не пожелания, а проверки.
 *
 * Гейты строгие только для своей базы (слой 1): книжные крои — это методика и
 * история (слой 3), и ломать их нельзя.
 */

import type { PatternPiece, Point, QcIssue } from "@shveyka/core/pattern/contracts";
import { closestPointOnPath, segmentTangentAt } from "../geometry/path";
import { TORSO_TABLE } from "../base/tables";

/**
 * Рёбра, которые обязаны быть кривыми.
 *
 * Список в коде, а не в голове: там, где в изделии кривая, прямая — это дефект.
 * Названия ребра → как оно называется по-человечески.
 */
export const CURVE_REQUIRED_EDGES: Record<string, string> = {
  "neck-front": "горловина переда",
  "neck-back": "горловина спинки",
  "collar-neck": "внутренний край воротника",
  "armhole-front": "пройма переда",
  "armhole-back": "пройма спинки",
  sleeveCap: "окат рукава",
  "crotch-front": "кривая сиденья переда",
  "crotch-back": "кривая сиденья спинки",
};

/** Пределы угла выреза у бока шеи, градусы. */
export const NECK_ANGLE_MIN_DEG = 55;
export const NECK_ANGLE_MAX_DEG = 110;

/** Допуск «вырез воротника лежит на кривой», миллиметры. */
export const LAPEL_NOTCH_TOLERANCE_MM = 0.01;

/** Допуск доли дуги горловины, на которой стоит вырез воротника. */
export const LAPEL_NOTCH_SHARE_TOLERANCE = 0.02;

/**
 * Проверка: линия построения, которая в изделии кривая, построена кривой.
 *
 * Две точки — это не горловина, это отрезок хорды. На кривой это разные
 * места, и ошибка не видна в числах — она видна в припуске.
 */
export function checkCurves(pieces: PatternPiece[]): QcIssue[] {
  const issues: QcIssue[] = [];
  for (const piece of pieces) {
    const straightEdges = new Set<string>();
    for (const segment of piece.outline) {
      if (!segment.name) continue;
      if (!(segment.name in CURVE_REQUIRED_EDGES)) continue;
      if (segment.kind === "line") straightEdges.add(segment.name);
    }
    for (const name of straightEdges) {
      const title = CURVE_REQUIRED_EDGES[name];
      const isNeck = name.startsWith("neck") || name === "collar-neck";
      issues.push({
        level: "error",
        code: isNeck ? "NECKLINE_CURVE" : "CURVE_REQUIRED",
        human:
          `Ребро «${title}» детали «${piece.name}» построено прямой. ` +
          `В изделии это кривая: прямая зажимает вырез и рвёт линию припуска. ` +
          `Постройте ребро кривой.`,
        pieces: [piece.id],
      });
    }
  }
  return issues;
}

/**
 * Проверка: вырез у бока шеи не зажат.
 *
 * Угол выреза — между касательными горловин переда и спинки. Если угол
 * слишком острый, полосы припуска с двух сторон накладываются, и в вырезе не
 * остаётся места под шов: деталь не кроится.
 */
export function checkNeckAngle(pieces: PatternPiece[]): QcIssue[] {
  const front = pieces.find((piece) =>
    piece.outline.some((segment) => segment.name === "neck-front")
  );
  const back = pieces.find((piece) =>
    piece.outline.some((segment) => segment.name === "neck-back")
  );
  if (!front || !back) return [];

  const frontTangent = tangentAtSideOfNeck(front, "neck-front");
  const backTangent = tangentAtSideOfNeck(back, "neck-back");
  if (!frontTangent || !backTangent) return [];

  const angle = angleBetween(frontTangent, backTangent);
  if (angle >= NECK_ANGLE_MIN_DEG && angle <= NECK_ANGLE_MAX_DEG) return [];

  return [
    {
      level: "error",
      code: "NECK_ANGLE",
      human:
        `Угол выреза у бока шеи — ${angle.toFixed(1)}°, а нужно ` +
        `${NECK_ANGLE_MIN_DEG}°…${NECK_ANGLE_MAX_DEG}°. ` +
        `В зажатом вырезе полосы припуска накладываются, и деталь не кроится. ` +
        `Сделайте касательную горловины круче.`,
      pieces: [front.id, back.id],
    },
  ];
}

/**
 * Проверка: вырез воротника стоит на кривой горловины и на нужной доле дуги.
 *
 * Точка на кривой ставится по длине дуги, а не по доле хорды: на кривой это
 * разные места. Вырез «серединой хорды» — это другой крой: воротник в плечах
 * сходится клином.
 */
export function checkLapelNotch(pieces: PatternPiece[]): QcIssue[] {
  const issues: QcIssue[] = [];
  for (const piece of pieces) {
    const notch = piece.lapelNotch;
    if (!notch) continue;

    const neckline = piece.outline.filter((segment) => segment.name === "neck-front");
    if (neckline.length === 0) {
      issues.push({
        level: "error",
        code: "LAPEL_NOTCH",
        human:
          `У детали «${piece.name}» заявлен вырез воротника, а ребра горловины ` +
          `на контуре нет. Проверить, где стоит вырез, нечем.`,
        pieces: [piece.id],
      });
      continue;
    }

    const closest = closestPointOnPath(neckline, notch.point);
    if (closest.distance > LAPEL_NOTCH_TOLERANCE_MM) {
      issues.push({
        level: "error",
        code: "LAPEL_NOTCH",
        human:
          `Вырез воротника детали «${piece.name}» не лежит на горловине: ` +
          `расхождение ${closest.distance.toFixed(3)} мм при допуске ` +
          `${LAPEL_NOTCH_TOLERANCE_MM} мм.`,
        pieces: [piece.id],
      });
    }

    if (Math.abs(notch.share - TORSO_TABLE.lapelNotchShare) > LAPEL_NOTCH_SHARE_TOLERANCE) {
      issues.push({
        level: "error",
        code: "LAPEL_NOTCH",
        human:
          `Вырез воротника детали «${piece.name}» стоит на ` +
          `${(notch.share * 100).toFixed(1)}% длины дуги горловины, а должен ` +
          `стоять на ${(TORSO_TABLE.lapelNotchShare * 100).toFixed(0)}%. ` +
          `На хорде это другое место: воротник в плечах сойдётся клином.`,
        pieces: [piece.id],
      });
    }
  }
  return issues;
}

/**
 * Касательная горловины у бока шеи.
 *
 * Бок шеи — конец горловины, дальше от центра детали: в базе центр переда и
 * центр спинки стоят в нуле, а бок шеи — правее. По этой касательной и
 * измеряется угол выреза.
 */
function tangentAtSideOfNeck(piece: PatternPiece, edgeName: string): Point | null {
  const segment = piece.outline.find((item) => item.name === edgeName);
  if (!segment || segment.kind !== "bezier") return null;
  return segment.b.x >= segment.a.x ? segmentTangentAt(segment, 1) : segmentTangentAt(segment, 0);
}

/** Угол между двумя векторами в градусах. */
function angleBetween(a: Point, b: Point): number {
  const dot = a.x * b.x + a.y * b.y;
  const lenA = Math.hypot(a.x, a.y) || 1;
  const lenB = Math.hypot(b.x, b.y) || 1;
  const cos = Math.max(-1, Math.min(1, dot / (lenA * lenB)));
  return (Math.acos(cos) * 180) / Math.PI;
}
