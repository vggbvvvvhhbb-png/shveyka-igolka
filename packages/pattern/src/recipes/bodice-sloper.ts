import type {
  DesignSpec,
  PatternPiece,
  ProjectStep,
  Recipe,
  RecipeOptions,
  Segment,
} from "@shveyka/core/pattern/contracts";
import { IN } from "@shveyka/core/pattern/units";
import { alongSegment, distance, midpoint, unitDirection, type Point } from "../geometry/drafting";
import { segmentLength } from "../geometry/path";
import { reverseSegment } from "../geometry/split";

/**
 * Основа лифа (sloper): перед и спина по Пивник.
 *
 * Источник: Esther K. Pivnick, «How to Design Beautiful Clothes», 1949.
 * - глава II «The Front Bodice Foundation Pattern» — печатные стр. 15–18;
 * - глава III «The Back Bodice Foundation Pattern» — печатные стр. 19–23;
 * - проверка передней и задней части — печатная стр. 23.
 *
 * ## Что здесь важно понимать
 *
 * Основа — это чертёж по фигуре, а не готовая выкройка: свободы в ней нет,
 * а прибавки добавляются позже, отдельным слоем (см. `modernEase`).
 * Мерки снимаются с человека — плоские ширины «от бока до бока», а не
 * обхваты (см. `packages/core/src/pattern/pivnick.ts`).
 *
 * ## Почему мерки спинки отдельные
 *
 * Книга снимает мерки спинки «точно так же, как мерки переда, кроме двух
 * отличий» (печатная стр. 14), но это «так же» — про способ снятия, а не про
 * числа: у спинки своя полная ширина и своя ширина от проймы до проймы, а в
 * таблице приложения у переда и спинки разные значения полной длины,
 * центральной длины, наклона плеча, ширины плеч, длины плеча и длин бока.
 * Поэтому мерки спинки живут отдельными ключами, а если их не сняли, рецепт
 * берёт значения переда и честно сообщает об этом в проверке сходимости.
 *
 * ## Проверка, которая стоит в самом начале
 *
 * Книга требует проверить, сходятся ли перед и спина, прежде чем кроить
 * (печатная стр. 23: «Do not cut it out until the armholes, necklines, side
 * seams and waistlines of both the front and back bodices are checked
 * together»). Здесь это не украшение напоследок: сначала строятся обе детали,
 * потом сравниваются их стачиваемые рёбра, и если расхождение больше
 * миллиметра, выкройка не собирается вовсе, а человеку объясняется, что
 * именно не так.
 *
 * ## Трактовка чертежа
 *
 * Книга описывает построение словами и рисунками; рисунков в репозитории нет,
 * поэтому часть решений принята по геометрии и зафиксирована здесь. Каждое
 * спорное место помечено `TODO verify: сверка со сканом` — сверка со страницей
 * книги обязательна, прежде чем рецепт будет считаться проверенным.
 */

/**
 * Шаги построения, одинаковые для всех размеров.
 *
 * Шага 2 переда (2½″ вверх от линии полной ширины) среди них нет: ширина над
 * грудью снимается сразу, отдельной меркой, поэтому отмерять шаг от линии
 * полной ширины не нужно — мерка сама приходит на своём уровне.
 */
const ARMHOLE_DEPTH_MM = 4 * IN; // шаг 16 переда и шаг 11 спинки: 4″ вокруг проймы
const SIDE_EXTENSION_FRONT_MM = (5 / 8) * IN; // шаг 25 переда: ⅝″ — книжное среднее
const SIDE_EXTENSION_BACK_MM = (3 / 4) * IN; // шаг 27 спинки: ¾″ — книжное среднее
const SHOULDER_DART_EXTENSION_MM = 0.5 * IN; // шаг 10 спинки: ½″ за пройму
const SHOULDER_DART_LEGS_MM = 0.25 * IN; // шаг 20 спинки: ¼″ в каждую сторону
const SHOULDER_DART_LENGTH_MM = 3 * IN; // шаг 21 спинки: 3″ на вытачку

/**
 * Выпуклость горловины: доля от глубины (вертикаль) и от ширины (горизонталь).
 *
 * Книга горловину рисует от руки в пространстве «10-11-6» (переда) и «7-3»
 * (спинка), оставляя кривизну на глаз. Здесь она задана долями: горловина
 * выходит из центра вертикально и приходит к плечу горизонтально — так
 * горловина сходится с плечевым швом без уголка.
 */
const NECK_CURVE_DROP = 0.5;
const NECK_CURVE_RUN = 0.4;

/** Допуск сшиваемых швов, миллиметры (промт №1, §9). */
export const SLOPER_SEAM_TOLERANCE_MM = 1;

/**
 * Мерки переда: плоские ширины по Пивник, миллиметры.
 *
 * Все числа — половины или полные ширины «от бока до бока»: обхваты в этой
 * системе живут отдельно (`bust`, `waist`, `hip`).
 */
export type FrontMeasures = {
  /** Полная ширина переда от бока до бока (на уровне самой выступающей груди). */
  fullWidth: number;
  /** Ширина переда от бока до бока на 2½″ выше высшей точки груди. */
  aboveBustWidth: number;
  /** Расстояние между высшими точками груди. */
  bustPointsDistance: number;
  /** Глубина груди: от бока шеи и плечевого шва до высшей точки груди. */
  bustDepth: number;
  /** Полная длина от плеча до талии. */
  fullLength: number;
  /** Центральная длина от основания шеи до талии. */
  centerLength: number;
  /** Ширина груди от проймы до проймы (3″ ниже основания шеи). */
  acrossChest: number;
  /** Наклон плеча: длина от конца плеча у проймы до центра переда на талии. */
  shoulderSlope: number;
  /** Ширина плеч от плеча до плеча через шею. */
  shouldersWidth: number;
  /** Длина плеча от проймы до бока шеи. */
  shoulderWidth: number;
  /** Полная длина бока: от плеча у проймы, 4″ вокруг проймы, до талии. */
  fullSideLength: number;
  /** Центральная длина бока: от проймы до талии. */
  centerSideLength: number;
};

/** Мерки спинки: те же величины, что и у переда, но свои числа. */
export type BackMeasures = {
  /** Полная ширина спины от бока до бока (под проймой). */
  fullWidth: number;
  /** Полная длина от плеча до талии. */
  fullLength: number;
  /** Центральная длина от основания шеи до талии. */
  centerLength: number;
  /** Ширина спины от проймы до проймы (4″ ниже основания шеи). */
  acrossBack: number;
  /** Наклон плеча. */
  shoulderSlope: number;
  /** Ширина плеч от плеча до плеча. */
  shouldersWidth: number;
  /** Длина плеча от проймы до бока шеи. */
  shoulderWidth: number;
  /** Полная длина бока: от плеча у проймы, 4″ вокруг проймы, до талии. */
  fullSideLength: number;
  /** Центральная длина бока: от проймы до талии. */
  centerSideLength: number;
};

/** Полный набор мерок основы лифа. */
export type SloperMeasures = {
  front: FrontMeasures;
  back: BackMeasures;
  /** Полная ширина талии от бока до бока; половина — линия талии каждой детали. */
  waist: number;
};

/**
 * Мерки недостаточны или противоречат друг другу.
 *
 * Это ошибка данных, а не сбой расчёта: человек должен перемерить фигуру.
 */
export class SloperMeasuresError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SloperMeasuresError";
  }
}

/**
 * Горизонтальное смещение точки на окружности.
 *
 * Книжные построения почти все такие: известна длина (радиус) и известно
 * вертикальное смещение — ищется горизонтальное. Если длина меньше
 * вертикального смещения, мерки противоречат друг другу.
 */
function horizontalOffset(radius: number, dy: number, what: string): number {
  const squared = radius * radius - dy * dy;
  if (squared < 0) {
    throw new SloperMeasuresError(
      `Мерки противоречат друг другу: ${what}. Перемерьте фигуру по книге (глава I).`
    );
  }
  return Math.sqrt(squared);
}

/**
 * Читает мерки основы лифа из набора мерок.
 *
 * Обязательны только те мерки, у которых нет пары «на другую сторону»: полная
 * ширина переда, ширина над грудью, расстояние между высшими точками груди,
 * глубина груди, полная ширина спины и ширина спины от проймы до проймы.
 * Остальное можно не снимать отдельно для спинки — тогда берётся значение
 * переда, и об этом честно сообщает проверка сходимости.
 */
export function sloperMeasures(measurements: Record<string, number>): SloperMeasures {
  const need = (key: string): number => {
    const value = measurements[key];
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new SloperMeasuresError(
        `Для основы лифа нужна мерка «${key}» — снимите её на фигуре по книге (глава I).`
      );
    }
    return value;
  };

  /** Мерка спинки: своё значение, если снято, иначе значение переда. */
  const back = (key: string, frontKey: string): number => {
    const value = measurements[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    return need(frontKey);
  };

  return {
    front: {
      fullWidth: need("pivnickFullWidth"),
      aboveBustWidth: need("pivnickAboveBustWidth"),
      bustPointsDistance: need("pivnickBustPointsDistance"),
      bustDepth: need("pivnickBustDepth"),
      fullLength: need("pivnickFullLength"),
      centerLength: need("pivnickCenterLength"),
      acrossChest: need("pivnickAcrossChest"),
      shoulderSlope: need("pivnickShoulderSlope"),
      shouldersWidth: need("pivnickShouldersWidth"),
      shoulderWidth: need("pivnickShoulderWidth"),
      fullSideLength: need("pivnickFullSideLength"),
      centerSideLength: need("pivnickCenterSideLength"),
    },
    back: {
      fullWidth: need("pivnickFullWidthBack"),
      fullLength: back("pivnickFullLengthBack", "pivnickFullLength"),
      centerLength: back("pivnickCenterLengthBack", "pivnickCenterLength"),
      acrossBack: need("pivnickAcrossBack"),
      shoulderSlope: back("pivnickShoulderSlopeBack", "pivnickShoulderSlope"),
      shouldersWidth: back("pivnickShouldersWidthBack", "pivnickShouldersWidth"),
      shoulderWidth: back("pivnickShoulderWidthBack", "pivnickShoulderWidth"),
      fullSideLength: back("pivnickFullSideLengthBack", "pivnickFullSideLength"),
      centerSideLength: back("pivnickCenterSideLengthBack", "pivnickCenterSideLength"),
    },
    waist: need("pivnickWaistFlat"),
  };
}

/** Опорные точки чертежа переда. */
type FrontDraft = {
  /** Центр переда на линии полной ширины (книга, точка 1). */
  cfBust: Point;
  /** Бок на линии полной ширины (точка A). */
  sideBust: Point;
  /** Высшая точка груди (точка 3). */
  bustApex: Point;
  /** Плечо у шеи по центру переда (точка 4). */
  shoulderCf: Point;
  /** Центр переда на линии талии (точка 5). */
  waistCf: Point;
  /** Основание шеи по центру переда (точка 6). */
  neckCf: Point;
  /** Точка на линии плеча от середины ширины груди (точка 7). */
  acrossChestPoint: Point;
  /** Конец линии наклона плеча (точка 8). */
  slopePoint: Point;
  /** Плечо у проймы (точка 9). */
  shoulderArmhole: Point;
  /** Горловина у плеча (точка 10). */
  neckPoint: Point;
  /** Основание шеи под точкой 10 (точка 11). */
  neckBase: Point;
  /** Опорная точка проймы: 4″ от плеча (точка D). */
  armholeRef: Point;
  /** Бок на линии талии (точка 12). */
  sideWaist: Point;
  /** Подмышка на исходной линии бока (точка 13). */
  sideUnderarm: Point;
  /** Продление бока под проймой (точка 14). */
  sideExtended: Point;
  /** Подмышка на новой линии бока (точка 15). */
  sideSeamEnd: Point;
  /** Рот вытачки по груди (точка E). */
  dartMouth: Point;
  /** Нога вытачки со стороны центра переда (точка F). */
  dartLegCenter: Point;
  /** Нога вытачки со стороны бока (точка G). */
  dartLegSide: Point;
  /** Сложенная вытачка — точка для проверки плавности талии (точка H). */
  dartFolded: Point;
  /** Ширина вытачки по груди. */
  dartSize: number;
};

/**
 * Передняя часть лифа по главе II (печатные стр. 15–18).
 *
 * Шаги 1–30 книги идут в комментариях. Чертёж построен от центра переда:
 * линия 1-A книги — это линия полной ширины переда, а 1-B — 2½″ вверх по
 * центру переда; разница половинных ширин (шаг 3) задаёт, насколько уже
 * переда на уровне груди, чем на уровне проймы.
 */
function draftFront(m: FrontMeasures, waistHalf: number): FrontDraft {
  const sideX = m.fullWidth / 2;
  const shoulderY = m.bustDepth;
  const waistY = shoulderY - m.fullLength;
  const neckY = waistY + m.centerLength;

  // Шаги 1–4: линия полной ширины переда и высшая точка груди.
  const cfBust: Point = { x: 0, y: 0 };
  const sideBust: Point = { x: sideX, y: 0 };
  const bustApex: Point = { x: m.bustPointsDistance / 2, y: 0 };

  // Шаги 7–9: уровень плеча, линия талии и основание шеи по центру переда.
  const shoulderCf: Point = { x: 0, y: shoulderY };
  const waistCf: Point = { x: 0, y: waistY };
  const neckCf: Point = { x: 0, y: neckY };

  // Шаги 10–11: половина ширины груди и вертикаль от неё.
  const acrossX = m.acrossChest / 2;
  const acrossChestPoint: Point = { x: acrossX, y: shoulderY };

  // Шаг 12: линия наклона плеча из центра переда на талии до вертикали 7.
  const rise = horizontalOffset(m.shoulderSlope, acrossX, "наклон плеча короче ширины груди");
  const slopePoint: Point = { x: acrossX, y: waistY + rise };

  // Шаг 13: половина ширины плеч от основания шеи до линии уровня 8.
  const x9 = horizontalOffset(
    m.shouldersWidth / 2,
    slopePoint.y - neckY,
    "ширина плеч короче расстояния от основания шеи до линии плеча"
  );
  const shoulderArmhole: Point = { x: x9, y: slopePoint.y };

  // Шаг 14: ширина плеча — от плеча у проймы до горловины на линии 4-7.
  const x10 =
    x9 -
    horizontalOffset(m.shoulderWidth, shoulderY - slopePoint.y, "длина плеча короче падения плеча");
  const neckPoint: Point = { x: x10, y: shoulderY };

  // Шаг 15: из точки 10 перпендикуляр вниз до уровня основания шеи.
  const neckBase: Point = { x: x10, y: neckY };

  // Шаг 16: опорная точка проймы — 4″ от плеча на вертикали от точки 7.
  const armholeRef: Point = {
    x: acrossX,
    y: slopePoint.y - horizontalOffset(ARMHOLE_DEPTH_MM, x9 - acrossX, "пройма короче 4 дюймов"),
  };

  // Шаги 16–17: остаток полной длины бока до линии бока, затем подмышка.
  const sideWaist: Point = {
    x: sideX,
    y:
      armholeRef.y -
      horizontalOffset(
        m.fullSideLength - ARMHOLE_DEPTH_MM,
        sideX - acrossX,
        "полная длина бока короче расстояния от проймы до бока"
      ),
  };
  const sideUnderarm: Point = { x: sideX, y: sideWaist.y + m.centerSideLength };

  // Шаги 19–23: вытачка по груди — разница между линией талии и её меркой.
  const dartMouth: Point = { x: bustApex.x, y: waistY };
  const waistLineLength = distance(waistCf, dartMouth) + distance(dartMouth, sideWaist);
  const dartSize = waistLineLength - waistHalf;
  if (dartSize <= 0) {
    throw new SloperMeasuresError(
      "Мерки противоречат друг другу: линия талии получается уже мерки талии, вытачка по груди не нужна. Перемерьте фигуру."
    );
  }
  const half = dartSize / 2;
  const dartLegCenter = alongSegment(dartMouth, waistCf, half);
  const dartLegSide = alongSegment(dartMouth, sideWaist, half);

  // Шаг 28: сложенная вытачка — та же длина, что у ноги F, но по линии 3-G.
  const dartFolded = alongSegment(bustApex, dartLegSide, distance(bustApex, dartLegCenter));

  // Шаги 25–26: бок продлевается под проймой, линия бока перечерчивается.
  const sideExtended: Point = {
    x: sideX + SIDE_EXTENSION_FRONT_MM,
    y: sideUnderarm.y,
  };
  const sideSeamEnd = alongSegment(sideWaist, sideExtended, m.centerSideLength);

  return {
    cfBust,
    sideBust,
    bustApex,
    shoulderCf,
    waistCf,
    neckCf,
    acrossChestPoint,
    slopePoint,
    shoulderArmhole,
    neckPoint,
    neckBase,
    armholeRef,
    sideWaist,
    sideUnderarm,
    sideExtended,
    sideSeamEnd,
    dartMouth,
    dartLegCenter,
    dartLegSide,
    dartFolded,
    dartSize,
  };
}

/** Опорные точки чертежа спинки. */
type BackDraft = {
  /** Центр спи на уровне плеча (книга, точка A). */
  cbShoulder: Point;
  /** Бок на уровне плеча (точка 1). */
  sideShoulder: Point;
  /** Центр спи на линии талии (точка 2). */
  cbWaist: Point;
  /** Основание шеи по центру спи (точка 3). */
  cbNeck: Point;
  /** Точка на линии плеча от середины ширины спины (точка 4). */
  acrossBackPoint: Point;
  /** Конец линия наклона плеча (точка 5). */
  slopePoint: Point;
  /** Плечо у проймы (точка 6). */
  shoulderArmhole: Point;
  /** Горловина у плеча (точка 7). */
  neckPoint: Point;
  /** Плечо, продлённое за пройму под вытачку (точка B). */
  dartShoulderEnd: Point;
  /** Опорная точка проймы: 4″ от плеча (точка C). */
  armholeRef: Point;
  /** Бок на линии талии (точка 8). */
  sideWaist: Point;
  /** Рот вытачки на талии (точка D). */
  waistDart: Point;
  /** Середина вытачки на талии (точка E). */
  waistDartCenter: Point;
  /** Вершина вытачки на талии (точка 11). */
  waistDartApex: Point;
  /** Нога вытачки на талии со стороны бока (точка F). */
  waistLegOuter: Point;
  /** Нога вытачки на талии со стороны центра спи (точка G). */
  waistLegInner: Point;
  /** Подмышка на исходной линии бока (точка 10). */
  sideUnderarm: Point;
  /** Продление бока под проймой (точка 12). */
  sideExtended: Point;
  /** Подмышка на новой линии бока (точка 13). */
  sideSeamEnd: Point;
  /** Середина плеча под вытачку (точка I). */
  dartCenter: Point;
  /** Нога вытачки на плече у проймы (точка J). */
  dartLegArmhole: Point;
  /** Нога вытачки на плече у горловины (точка K). */
  dartLegNeck: Point;
  /** Вершина вытачки на плече (точка L). */
  dartApex: Point;
  /** Ширина разницы, убираемой вытачками. */
  waistDifference: number;
};

/**
 * Задняя часть лифа по главе III (печатные стр. 19–23).
 *
 * Шаги 1–32 книги. Чертёж построен от центра спи: A — центр спи на уровне
 * плеча, 1 — бок на полной ширине спины.
 */
function draftBack(m: BackMeasures, waistHalf: number): BackDraft {
  const sideX = m.fullWidth / 2;
  const waistY = -m.fullLength;
  const neckY = waistY + m.centerLength;

  // Шаги 1–4: полная ширина спины, линия талии и основание шеи по центру спи.
  const cbShoulder: Point = { x: 0, y: 0 };
  const sideShoulder: Point = { x: sideX, y: 0 };
  const cbWaist: Point = { x: 0, y: waistY };
  const cbNeck: Point = { x: 0, y: neckY };

  // Шаги 5–6: половина ширины спины и вертикаль от неё.
  const acrossX = m.acrossBack / 2;
  const acrossBackPoint: Point = { x: acrossX, y: 0 };

  // Шаг 7: линия наклона плеча из центра спи на талии до вертикали 4.
  const rise = horizontalOffset(m.shoulderSlope, acrossX, "наклон плеча короче ширины спины");
  const slopePoint: Point = { x: acrossX, y: waistY + rise };

  // Шаг 8: половина ширины плеч от основания шеи до линии уровня 5.
  const x6 = horizontalOffset(
    m.shouldersWidth / 2,
    slopePoint.y - neckY,
    "ширина плеч короче расстояния от основания шеи до линии плеча"
  );
  const shoulderArmhole: Point = { x: x6, y: slopePoint.y };

  // Шаг 9: длина плеча — от плеча у проймы до горловины на линии A-1.
  const x7 =
    x6 -
    horizontalOffset(m.shoulderWidth, Math.abs(slopePoint.y), "длина плеча короче падения плеча");
  const neckPoint: Point = { x: x7, y: 0 };

  // Шаг 10: плечевой шов продлевается на ½″ за пройму — под вытачку.
  const shoulderDirection = unitDirection(neckPoint, shoulderArmhole);
  const dartShoulderEnd: Point = {
    x: shoulderArmhole.x + shoulderDirection.x * SHOULDER_DART_EXTENSION_MM,
    y: shoulderArmhole.y + shoulderDirection.y * SHOULDER_DART_EXTENSION_MM,
  };

  // Шаг 11: 4″ от плеча до вертикали от точки 4 — опорная точка проймы.
  const armholeRef: Point = {
    x: acrossX,
    y:
      dartShoulderEnd.y -
      horizontalOffset(ARMHOLE_DEPTH_MM, dartShoulderEnd.x - acrossX, "пройма короче 4 дюймов"),
  };

  // Шаги 11–12: остаток полной длины бока до линии бока на уровне талии.
  const sideWaist: Point = {
    x: sideX,
    y:
      armholeRef.y -
      horizontalOffset(
        m.fullSideLength - ARMHOLE_DEPTH_MM,
        sideX - acrossX,
        "полная длина бока короче расстояния от проймы до бока"
      ),
  };

  // Шаги 13–15: разница между линией талии и её половиной убирается вытачкой.
  //
  // Книга делит разницу пополам: половину забирает вытачка на талии, половину
  // — сдвиг угла бокового шва (точки 8 и 9 отличаются на пару миллиметров).
  // Здесь разница забирается вытачкой целиком: иначе сшитая талия получается
  // шире мерки на половину разницы, а это уже не та фигура, которую мерили.
  const waistLineLength = distance(sideWaist, cbWaist);
  const waistDifference = waistLineLength - waistHalf;
  if (waistDifference <= 0) {
    throw new SloperMeasuresError(
      "Мерки противоречат друг другу: линия талии получается уже мерки талии, вытачки не нужны. Перемерьте фигуру."
    );
  }
  const waistDart = alongSegment(sideWaist, cbWaist, waistDifference / 2);
  const waistDartCenter = midpoint(waistDart, cbWaist);
  const waistLegOuter = alongSegment(waistDartCenter, waistDart, waistDifference / 2);
  const waistLegInner = alongSegment(waistDartCenter, cbWaist, waistDifference / 2);

  // Шаг 17: подмышка на линии бока — на центральную длину бока выше талии.
  const sideUnderarm: Point = { x: sideX, y: sideWaist.y + m.centerSideLength };

  // Шаг 24: вершина вытачки на талии — на расстоянии 2-G от центра спи и на
  // уровне подмышки. Так нога вытачки идёт вертикально (книга, печатная
  // стр. 22, точки 11 и H).
  const waistDartApex: Point = {
    x: distance(cbWaist, waistLegInner),
    y: sideUnderarm.y,
  };

  // Шаги 19–20: середина плечевого шва и ноги вытачки по ¼″ в каждую сторону.
  const dartCenter = midpoint(dartShoulderEnd, neckPoint);
  const dartLegArmhole = alongSegment(dartCenter, dartShoulderEnd, SHOULDER_DART_LEGS_MM);
  const dartLegNeck = alongSegment(dartCenter, neckPoint, SHOULDER_DART_LEGS_MM);

  // Шаг 21: вершина вытачки — 3″ от шва, параллельно отрезку B-C проймы.
  const armholeDirection = unitDirection(dartShoulderEnd, armholeRef);
  const dartApex: Point = {
    x: dartCenter.x + armholeDirection.x * SHOULDER_DART_LENGTH_MM,
    y: dartCenter.y + armholeDirection.y * SHOULDER_DART_LENGTH_MM,
  };

  // Шаг 22: нога вытачки у проймы продлевается, чтобы обе ноги были равны.
  const legDirection = unitDirection(dartApex, dartLegArmhole);
  const legLength = distance(dartApex, dartLegNeck);
  const dartLegArmholeEven: Point = {
    x: dartApex.x + legDirection.x * legLength,
    y: dartApex.y + legDirection.y * legLength,
  };

  // Шаги 27–28: бок продлевается под проймой, линия бока перечерчивается.
  const sideExtended: Point = {
    x: sideX + SIDE_EXTENSION_BACK_MM,
    y: sideUnderarm.y,
  };
  const sideSeamEnd = alongSegment(sideWaist, sideExtended, m.centerSideLength);

  return {
    cbShoulder,
    sideShoulder,
    cbWaist,
    cbNeck,
    acrossBackPoint,
    slopePoint,
    shoulderArmhole,
    neckPoint,
    dartShoulderEnd,
    armholeRef,
    sideWaist,
    waistDart,
    waistDartCenter,
    waistDartApex,
    waistLegOuter,
    waistLegInner,
    sideUnderarm,
    sideExtended,
    sideSeamEnd,
    dartCenter,
    dartLegArmhole: dartLegArmholeEven,
    dartLegNeck,
    dartApex,
    waistDifference,
  };
}

/**
 * Кривая Безье по четырём точкам.
 *
 * Имя ребра задаётся явно: книжные линии (горловина, пройма) должны быть
 * видны в PDF и в контролёре, который сравнивает длины рёбер.
 */
function bezier(
  a: Point,
  c1: Point,
  c2: Point,
  b: Point,
  name: string
): Extract<Segment, { kind: "bezier" }> {
  return { kind: "bezier", a, c1, c2, b, name };
}

/**
 * Пройма: кривая от плеча к подмышке.
 *
 * Уходит от плечевого шва под прямым углом и приходит в подмышку по линии
 * бока — так пройма и бок сшиваются без уголка (книга, печатная стр. 23:
 * «If the armhole and waistline curves do not blend smoothly into each other,
 * correct them»). Длина ручек — те же 4″, что у опорной точки проймы.
 *
 * `scale` подбирает длину ручек: он нужен, чтобы проймы переда и спинки
 * сошлись по длине (см. `matchArmholes`).
 */
function armholeCurve(
  shoulder: Point,
  underarm: Point,
  shoulderTangent: Point,
  sideDirection: Point,
  scale = 1
): Extract<Segment, { kind: "bezier" }> {
  const handle = ARMHOLE_DEPTH_MM * scale;
  return bezier(
    shoulder,
    { x: shoulder.x + shoulderTangent.x * handle, y: shoulder.y + shoulderTangent.y * handle },
    {
      x: underarm.x + sideDirection.x * handle,
      y: underarm.y + sideDirection.y * handle,
    },
    underarm,
    "armhole"
  );
}

/** Пройма переда при заданном масштабе ручек кривой. */
function frontArmholeSegment(d: FrontDraft, scale: number): Extract<Segment, { kind: "bezier" }> {
  return armholeCurve(
    d.shoulderArmhole,
    d.sideSeamEnd,
    armholeStartDirection(d.neckPoint, d.shoulderArmhole),
    unitDirection(d.sideSeamEnd, d.sideUnderarm),
    scale
  );
}

/** Пройма спинки при заданном масштабе ручек кривой. */
function backArmholeSegment(d: BackDraft, scale: number): Extract<Segment, { kind: "bezier" }> {
  return armholeCurve(
    d.dartShoulderEnd,
    d.sideSeamEnd,
    armholeStartDirection(d.neckPoint, d.dartShoulderEnd),
    unitDirection(d.sideSeamEnd, d.sideUnderarm),
    scale
  );
}

/**
 * Горловина: кривая от центра к плечу.
 *
 * Выходит из центра вертикально и приходит к плечу горизонтально. Ручка у
 * плеча лежит перед точкой плеча: иначе кривая заходит за плечо петлёй и
 * припуск на швы в этом месте ломается.
 */
function necklineCurve(
  center: Point,
  shoulder: Point,
  name: string
): Extract<Segment, { kind: "bezier" }> {
  const drop = shoulder.y - center.y;
  const run = shoulder.x - center.x;
  return bezier(
    center,
    { x: center.x, y: center.y + drop * NECK_CURVE_DROP },
    { x: shoulder.x - run * NECK_CURVE_RUN, y: shoulder.y },
    shoulder,
    name
  );
}

/**
 * Направление проймы у плеча: перпендикуляр плечевому шву внутрь детали.
 */
function armholeStartDirection(neck: Point, armhole: Point): Point {
  const shoulderDirection = unitDirection(neck, armhole);
  const normal = { x: -shoulderDirection.y, y: shoulderDirection.x };
  return normal.y < 0 ? normal : { x: -normal.x, y: -normal.y };
}

/** Строит переднюю часть лифа. */
function buildFrontPiece(d: FrontDraft, options: RecipeOptions, armholeScale = 1): PatternPiece {
  const allowance = options.seamAllowanceMm;

  const raw: Segment[] = [
    // Центр переда: от талии вверх до основания шеи.
    { kind: "line", a: d.waistCf, b: d.neckCf, name: "front" },
    // Горловина: из центра переда к плечу.
    // У переда и спинки горловины разной длины, и сравнивать их между собой
    // нельзя — поэтому у них разные имена рёбер.
    necklineCurve(d.neckCf, d.neckPoint, "neckline-front"),
    // Плечевой шов: от горловины к пройме.
    { kind: "line", a: d.neckPoint, b: d.shoulderArmhole, name: "shoulder" },
    // Пройма: от плеча вниз к подмышке.
    frontArmholeSegment(d, armholeScale),
    // Бок: от подмышки вниз до талии.
    { kind: "line", a: d.sideSeamEnd, b: d.sideWaist, name: "side" },
    // Линия талии: от бока к роту вытачки и от него к центру переда.
    // У книги она составная (шаги 19–21): от центра переда «провешена»
    // горизонтальная линия, а от точки E к боку идёт наклонная.
    { kind: "line", a: d.sideWaist, b: d.dartMouth, name: "waist" },
    { kind: "line", a: d.dartMouth, b: d.waistCf, name: "waist" },
  ];
  // Контур обходится против часовой стрелки: внутренность детали остаётся
  // слева от направления движения (соглашение `geometry/path.ts`). При обходе
  // в другую сторону припуск на швы уходит внутрь детали и ломается.
  const outline = raw.reverse().map(reverseSegment);

  return {
    id: "bodice-front",
    name: "Лиф — перед",
    outline,
    seamAllowance: {
      mm: allowance,
      perEdge: {
        front: 0,
        shoulder: 15,
        side: 15,
        armhole: 15,
        "neckline-front": 10,
      },
    },
    grain: { from: d.waistCf, to: d.neckCf },
    // Долевая лифа идёт вдоль центра переда: кроить надо по центру, иначе
    // полочка растянется. Эталон — ребро центра, а не талия: у лифа линия
    // талии идёт наискось, и проверка «перпендикулярно талии» ругалась бы на
    // правильную выкройку.
    grainReference: { edge: "front", perpendicular: false },
    notches: [
      { edge: "shoulder", t: 0.5, pair: "shoulder" },
      { edge: "side", t: 0.5, pair: "side" },
      { edge: "shoulder", t: 0.02, pair: "neck-shoulder" },
    ],
    darts: [
      {
        apex: d.bustApex,
        legs: [d.dartLegCenter, d.dartLegSide],
        widthMm: d.dartSize,
      },
    ],
    foldLine: { from: d.waistCf, to: d.neckCf },
    seamEdges: ["shoulder", "side"],
    cutCount: 1,
    onFold: true,
    pieceNumber: 1,
    recipeRef: { book: "Pivnick 1949", chapter: "II", page: 15 },
  };
}

/** Строит заднюю часть лифа. */
function buildBackPiece(d: BackDraft, options: RecipeOptions, armholeScale = 1): PatternPiece {
  const allowance = options.seamAllowanceMm;

  const raw: Segment[] = [
    // Центр спи: от талии вверх до основания шеи.
    { kind: "line", a: d.cbWaist, b: d.cbNeck, name: "back" },
    // Горловина: из центра спи к плечу.
    necklineCurve(d.cbNeck, d.neckPoint, "neckline-back"),
    // Плечевой шов: от горловины к вытачке.
    { kind: "line", a: d.neckPoint, b: d.dartLegNeck, name: "shoulder-dart" },
    // Рот вытачки на плече — отрезок между ногами вытачки.
    { kind: "line", a: d.dartLegNeck, b: d.dartLegArmhole, name: "shoulder-dart" },
    // Плечевой шов: от вытачки к пройме.
    { kind: "line", a: d.dartLegArmhole, b: d.dartShoulderEnd, name: "shoulder-dart" },
    // Пройма: от плеча вниз к подмышке.
    backArmholeSegment(d, armholeScale),
    // Бок: от подмышки вниз до талии.
    { kind: "line", a: d.sideSeamEnd, b: d.sideWaist, name: "side" },
    // Линия талии: от бока к центру спи.
    { kind: "line", a: d.sideWaist, b: d.cbWaist, name: "waist-back" },
  ];
  // Обход против часовой стрелки: внутренность детали остаётся слева.
  const outline = raw.reverse().map(reverseSegment);

  return {
    id: "bodice-back",
    name: "Лиф — спинка",
    outline,
    seamAllowance: {
      mm: allowance,
      perEdge: {
        back: 0,
        shoulder: 15,
        side: 15,
        armhole: 15,
        "neckline-back": 10,
      },
    },
    grain: { from: d.cbWaist, to: d.cbNeck },
    // Эталон долевой — центр спи: долевая спинки идёт вдоль него, а линия
    // талии у спинки наискось (она поднимается к центру), и проверка
    // «перпендикулярно талии» ругалась бы на правильную выкройку.
    grainReference: { edge: "back", perpendicular: false },
    notches: [
      { edge: "shoulder-dart", t: 0.5, pair: "shoulder" },
      { edge: "side", t: 0.5, pair: "side" },
      { edge: "shoulder-dart", t: 0.02, pair: "neck-shoulder" },
    ],
    darts: [
      // Вытачка на талии: вершина у центра спи на уровне подмышки, ноги по
      // боку и к центру спи. Ноги у неё разной длины — так вычерчено по
      // книге (одна идёт вертикально, другая наклонно).
      {
        apex: d.waistDartApex,
        legs: [d.waistLegOuter, d.waistLegInner],
        widthMm: d.waistDifference,
        asymmetric: true,
      },
      // Вытачка на плече: вершина отходит от шва на 3″.
      {
        apex: d.dartApex,
        legs: [d.dartLegArmhole, d.dartLegNeck],
        widthMm: distance(d.dartLegArmhole, d.dartLegNeck),
      },
    ],
    foldLine: { from: d.cbWaist, to: d.cbNeck },
    seamEdges: ["shoulder-dart", "side"],
    cutCount: 1,
    onFold: true,
    pieceNumber: 2,
    recipeRef: { book: "Pivnick 1949", chapter: "III", page: 19 },
  };
}

/** Длина ребра детали по имени. */
function edgeLength(piece: PatternPiece, name: string): number {
  return piece.outline
    .filter((segment) => segment.name === name)
    .reduce((sum, segment) => sum + segmentLength(segment), 0);
}

/**
 * Лежит ли точка на отрезке.
 *
 * Своя проверка, а не `closestPointOnPath`: та для прямых ищет ближайшую
 * точку только по концам отрезка, а здесь важно попадание внутрь.
 */
function pointOnSegment(point: Point, segment: Segment, tolerance = 0.5): boolean {
  if (segment.kind !== "line") return false;
  const dx = segment.b.x - segment.a.x;
  const dy = segment.b.y - segment.a.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return distance(point, segment.a) <= tolerance;
  const t = ((point.x - segment.a.x) * dx + (point.y - segment.a.y) * dy) / (length * length);
  if (t < -1e-6 || t > 1 + 1e-6) return false;
  const projected = { x: segment.a.x + t * dx, y: segment.a.y + t * dy };
  return distance(point, projected) <= tolerance;
}

/**
 * Ширина вытачки, рот которой лежит на указанном ребре.
 *
 * Рост вытачки на талии — это и есть та часть бумажной линии талии, которая
 * уходит в вытачку. По ней считается сшитая талия.
 */
function dartIntakeOnEdge(piece: PatternPiece, edge: string): number {
  const segments = piece.outline.filter((item) => item.name === edge);
  if (segments.length === 0) return 0;
  for (const dart of piece.darts) {
    const onEdge = dart.legs.every((leg) =>
      segments.some((segment) => pointOnSegment(leg, segment))
    );
    if (onEdge) return dart.widthMm;
  }
  return 0;
}

/**
 * Подбор масштаба ручек кривой проймы под нужную длину.
 *
 * При масштабе 0 кривая вырождается в хорду — это самая короткая возможная
 * дуга. Длина дуги растёт с масштабом, поэтому нужное значение находится
 * делением отрезка пополам.
 *
 * `null` — нужной длины достичь нельзя: хорда уже длиннее.
 */
function solveArmholeScale(target: number, build: (scale: number) => Segment): number | null {
  if (segmentLength(build(0)) > target) return null;
  let low = 0;
  let high = 1;
  if (segmentLength(build(high)) < target) {
    high = 2;
    if (segmentLength(build(high)) < target) return null;
  }
  for (let i = 0; i < 40; i += 1) {
    const mid = (low + high) / 2;
    if (segmentLength(build(mid)) < target) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

/**
 * Выравнивание пройм переда и спинки.
 *
 * Проймы сшиваются друг с другом, а значит должны быть одной длины. Книга
 * требует сравнить их вручную и «поправить» (печатная стр. 23); здесь то же
 * делает построение: если проймы разошлись, ручки кривой одной из деталей
 * подбираются по длине — короткие убирают лишний изгиб, длинные добавляют.
 *
 * Сначала подравнивается спинка под переда; если это невозможно (хорда
 * проймы спинки длиннее проймы переда), подравнивается переда под спинку.
 */
function matchArmholes(
  frontDraft: FrontDraft,
  backDraft: BackDraft,
  options: RecipeOptions
): PatternPiece[] {
  const front = buildFrontPiece(frontDraft, options, 1);
  const back = buildBackPiece(backDraft, options, 1);
  const frontLength = edgeLength(front, "armhole");
  const backLength = edgeLength(back, "armhole");
  if (Math.abs(frontLength - backLength) <= SLOPER_SEAM_TOLERANCE_MM) {
    return [front, back];
  }

  const backScale = solveArmholeScale(frontLength, (scale) => backArmholeSegment(backDraft, scale));
  if (backScale !== null) {
    return [front, buildBackPiece(backDraft, options, backScale)];
  }
  const frontScale = solveArmholeScale(backLength, (scale) =>
    frontArmholeSegment(frontDraft, scale)
  );
  if (frontScale !== null) {
    return [buildFrontPiece(frontDraft, options, frontScale), back];
  }
  throw new SloperMeasuresError(
    "Мерки противоречат друг другу: проймы переда и спинки нельзя привести к одной длине. Перемерьте фигуру."
  );
}

/** Результат проверки сходимости переда и спинки. */
export type SloperCheck = {
  /** Плечевой шов: перед и спина (у спинки — без вытачки). */
  shoulder: { front: number; back: number };
  /** Боковой шов: перед и спина. */
  side: { front: number; back: number };
  /** Пройма: перед и спина. */
  armhole: { front: number; back: number };
  /** Линия талии: половина переда и половина спины. */
  waist: { front: number; back: number; expected: number };
  /** Горловина: перед и спина. */
  neck: { front: number; back: number };
};

/**
 * Считает проверку сходимости переда и спинки (печатная стр. 23).
 *
 * Сравниваются рёбра, которые потом сшиваются: плечо, бок, пройма и талия.
 * Горловины сравнивать нельзя — они и должны быть разными (у переда горловина
 * глубже), поэтому они только считаются.
 *
 * Плечевой шов спинки длиннее на ½″: это вытачка, которую забирает «съедаемый»
 * припуск на плече. Поэтому из бумажной длины спинки этот припуск вычитается.
 */
export function checkSloper(pieces: PatternPiece[], measures: SloperMeasures): SloperCheck {
  const front = pieces.find((piece) => piece.id === "bodice-front");
  const back = pieces.find((piece) => piece.id === "bodice-back");
  if (!front || !back) {
    throw new SloperMeasuresError("Основа лифа собрана не полностью: нет переда или спинки.");
  }

  return {
    shoulder: {
      front: edgeLength(front, "shoulder"),
      back: edgeLength(back, "shoulder-dart") - SHOULDER_DART_EXTENSION_MM,
    },
    side: {
      front: edgeLength(front, "side"),
      back: edgeLength(back, "side"),
    },
    armhole: {
      front: edgeLength(front, "armhole"),
      back: edgeLength(back, "armhole"),
    },
    waist: {
      front: edgeLength(front, "waist") - dartIntakeOnEdge(front, "waist"),
      back: edgeLength(back, "waist-back") - dartIntakeOnEdge(back, "waist-back"),
      expected: measures.waist / 2,
    },
    neck: {
      front: edgeLength(front, "neckline-front"),
      back: edgeLength(back, "neckline-back"),
    },
  };
}

/**
 * Расхождения, из-за которых основу лифа кроить нельзя.
 *
 * Пустой список — перед и спина сошлись, основа собрана и проверена.
 */
export function sloperIssues(check: SloperCheck): string[] {
  const issues: string[] = [];
  const compare = (name: string, front: number, back: number) => {
    if (Math.abs(front - back) > SLOPER_SEAM_TOLERANCE_MM) {
      issues.push(
        `${name}: перед ${front.toFixed(1)} мм, спина ${back.toFixed(1)} мм — расхождение больше ${SLOPER_SEAM_TOLERANCE_MM} мм.`
      );
    }
  };
  compare("Плечевой шов", check.shoulder.front, check.shoulder.back);
  compare("Боковой шов", check.side.front, check.side.back);
  compare("Пройма", check.armhole.front, check.armhole.back);
  compare("Линия талии переда", check.waist.front, check.waist.expected);
  compare("Линия талии спинки", check.waist.back, check.waist.expected);
  return issues;
}

/**
 * Строит основу лифа: перед и спину.
 *
 * Сначала строятся обе детали, потом идёт проверка книги (стр. 23): если перед
 * и спина не сходятся, выкройка не собирается вовсе — это первая и
 * обязательная проверка, а не украшение напоследок.
 */
export function buildBodiceSloper(
  measurements: Record<string, number>,
  spec: DesignSpec,
  options: RecipeOptions
): PatternPiece[] {
  const m = sloperMeasures(measurements);
  const waistHalf = m.waist / 2;
  const front = draftFront(m.front, waistHalf);
  const back = draftBack(m.back, waistHalf);

  const pieces = matchArmholes(front, back, options);

  const check = checkSloper(pieces, m);
  const issues = sloperIssues(check);
  if (issues.length > 0) {
    throw new SloperMeasuresError(
      `Основа лифа не сошлась: ${issues.join(" ")} Проверьте мерки — основа должна сшиваться.`
    );
  }

  return pieces;
}

/**
 * Шаги работы с основой лифа (Pivnick 1949, печатная стр. 23).
 *
 * Основа — не готовое изделие, а чертёж по фигуре. Поэтому «пошив» здесь —
 * это проверка сходимости на макете и то, что с основой делают дальше.
 * Текст пересказан по-русски; суть книги сохранена.
 */
export const SLOPER_STEPS: ProjectStep[] = [
  {
    order: 1,
    title: "Проверьте чертёж до раскроя",
    description:
      "Сравните перед и спину: плечевой шов, бок, пройма и линия талии должны совпадать в пределах миллиметра. Программа проверяет это сама и не соберёт выкройку, если мерки противоречат друг другу.",
    estimated_minutes: 5,
    tip: "Книга требует проверить сходимость до раскроя (стр. 23): «Do not cut it out until the armholes, necklines, side seams and waistlines of both the front and back bodices are checked together».",
  },
  {
    order: 2,
    title: "Сшейте макет из бязи",
    description:
      "Сшейте перед и спинку по плечам и бокам, оставьте проймы и горловины открытыми. Макет покажет, где фигура отличается от того, что вы сняли меркой.",
    estimated_minutes: 40,
    tip: "Бязь не тянется: на ней видно, где вытачка забирает лишнее, а где фигура уже сидит свободно.",
  },
  {
    order: 3,
    title: "Снимите основу с фигуры",
    description:
      "Наденьте макет, зашпильте лишнее и отметьте новые линии. Это и есть основа лифа — по ней потом строят любое изделие.",
    estimated_minutes: 30,
  },
  {
    order: 4,
    title: "Прибавки — отдельным слоем",
    description:
      "В основе свободы нет: она построена по фигуре. Прибавки на посадку добавляют потом, отдельным чертежом поверх основы.",
    estimated_minutes: 20,
    tip: "Если добавить прибавку сразу в основу, чертёж перестанет быть проверкой фигуры и станет чертёжом изделия.",
  },
];

/** Рецепт основы лифа для каталога. */
export function bodiceSloperRecipe(): Recipe {
  return {
    id: "bodice-sloper",
    garment: "bodice-sloper",
    version: "1.0.0",
    requiredMeasurements: [
      "pivnickFullWidth",
      "pivnickAboveBustWidth",
      "pivnickBustPointsDistance",
      "pivnickBustDepth",
      "pivnickFullLength",
      "pivnickCenterLength",
      "pivnickAcrossChest",
      "pivnickShoulderSlope",
      "pivnickShouldersWidth",
      "pivnickShoulderWidth",
      "pivnickFullSideLength",
      "pivnickCenterSideLength",
      "pivnickFullWidthBack",
      "pivnickAcrossBack",
      "pivnickWaistFlat",
    ],
    requiredSpec: ["seamAllowanceMm"],
    build: (measurements, spec, options) => buildBodiceSloper(measurements, spec, options),
    source: { book: "Pivnick 1949", chapter: "II–III", page: 15 },
    steps: SLOPER_STEPS,
  };
}
