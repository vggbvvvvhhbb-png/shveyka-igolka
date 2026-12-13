import type { Point, Segment } from "@shveyka/core/pattern/contracts";
import {
  distanceToSegment,
  segmentEnd,
  segmentLength,
  segmentPointAt,
  segmentStart,
} from "../geometry/path";
import { splitSegmentAtT } from "../geometry/split";

/**
 * Перевод имён рёбер формы поставщика в наш словарь.
 *
 * Проблема, которую модуль решает (решение 73, часть 4): у FreeSewing контур
 * детали собран одним безымянным путём `seam`, а смысловые пути (`frontArmhole`,
 * `frontCollar`, `hemBase`) лежат рядом отдельными объектами. Имя ребра
 * получалось только у тех отрезков, чьи концы совпали с вершинами контура, —
 * то есть почти ни у кого. Без имён не работают ни проверки швов, ни надсечки,
 * ни долевая: всё это опирается на имя ребра.
 *
 * Решение — перевод по геометрии, а не по совпадению имён:
 *
 * 1. именованный путь поставщика сэмплируется;
 * 2. для каждого сегмента контура считается, какая доля его сэмплов совпадает
 *    с сэмплами пути (допуск — `EDGE_MATCH_TOLERANCE_MM`);
 * 3. путь, закрывающий сегмент целиком, даёт этому сегменту имя;
 * 4. путь, закрывающий сегмент частично, разрезает его: не названное целиком
 *    ребро не должно получать имя целиком.
 *
 * Проверено измерением на FreeSewing 4.10.2 (05.12.2026, эталоное тело):
 * именованные пути на контуре совпадают с ним в пределах 0.000 мм, внутренние
 * линии (`chest`, `waist`, `dart`) — не совпадают ни с одной точкой контура.
 */

/** Допуск, в котором путь поставщика считается совпавшим с контуром, мм. */
export const EDGE_MATCH_TOLERANCE_MM = 0.05;

/** Доля сегмента контура, которую путь должен закрывать, чтобы назвать ребро. */
export const EDGE_COVERAGE_FULL = 0.95;

/**
 * Доля, с которой путь считается покрывающим сегмент частично.
 *
 * Ниже этой доли совпадение считается случайным: два разных пути могут
 * пересечься в одной точке, и это не делает ни один из них ребром.
 */
export const EDGE_COVERAGE_PART = 0.5;

/** Сколько сэмплов берём с одного сегмента. */
const SAMPLES_PER_SEGMENT = 32;

/** Именованный путь поставщика — кандидат в ребро контура. */
export type SupplierNamedPath = {
  /** Имя пути у поставщика: «frontArmhole». */
  name: string;
  /** Геометрия пути в нашем контракте. */
  segments: Segment[];
  /**
   * Имя в нашем словаре, если оно уже переведено.
   *
   * Нужно при наследовании имён: там кандидат — уже наше ребро, и переводить
   * его второй раз нельзя.
   */
  ourName?: string;
};

/** Как переводить. */
export type TranslateOptions = {
  /**
   * Именовать только безымянные сегменты.
   *
   * Режим наследования: ребро, названное по собственным путям детали, не
   * трогается, даже если совпало с чужим.
   */
  onlyUnnamed?: boolean;
  /**
   * Пути, которые ребрами не считаются.
   *
   * У поставщика рядом с настоящими рёбрами лежат построительные пути: линия
   * разреза и её половины. Они тоже лежат на контуре и по геометрии от ребра
   * не отличаются — отличаются только именем. Список явный и проверяемый
   * измерением, а не «на глаз».
   */
  ignore?: readonly string[];
};

/** Что удалось перевести. */
export type EdgeTranslation = {
  /** Контур с проставленными именами рёбер. */
  outline: Segment[];
  /** Пути, которыми названы рёбра контура. */
  named: string[];
  /** Пути, оказавшиеся внутренними линиями детали. */
  internal: string[];
  /** Пути, которые не легли ни на контур, ни внутрь детали. */
  unknown: string[];
};

/**
 * Словарь имён поставщика в наш.
 *
 * Имена без перевода оставляем как есть: они не мешают контролёру (он смотрит
 * на конкретные наши имена), но остаются в отчёте — видно, чьё это ребро.
 */
const EDGE_NAME_MAP: Record<string, string> = {
  waist: "waist",
  frontArmhole: "armhole-front",
  backArmhole: "armhole-back",
  sleevecap: "sleeveCap",
  sleeveCap: "sleeveCap",
  frontCollar: "neck-front",
  backCollar: "neck-back",
  hemBase: "hem",
  hem: "hem",
  vent: "vent",
  centerFront: "center-front",
  centerBack: "center-back",
  side: "side",
  shoulder: "shoulder",
  sleeve: "sleeve-under",
  underarm: "underarm",
};

/** Имя ребра в нашем словаре: известные переводим, остальные оставляем. */
export function ourEdgeName(supplierName: string): string {
  return EDGE_NAME_MAP[supplierName] ?? supplierName;
}

/**
 * Именованное ребро детали: его сегменты и длины.
 *
 * Ребро — это один или несколько сегментов с одинаковым именем: у поставщика
 * длинная сторона может состоять из нескольких отрезков. Надсечка привязывается
 * к ребру целиком, поэтому доли считаются от начала ребра, а не от начала
 * сегмента.
 */
export type NamedEdge = {
  /** Имя ребра в нашем словаре. */
  name: string;
  /** Сегменты ребра — по порядку обхода. */
  segments: Segment[];
  /** Длина каждого сегмента. */
  lengths: number[];
  /** Суммарная длина ребра. */
  total: number;
};

/**
 * Именованные рёбра детали.
 *
 * Живёт здесь, а не в адаптере: и перевод детали, и вывод графа швов считают
 * длины рёбер одинаково, и одна реализация нужна обеим.
 */
export function collectNamedEdges(segments: Segment[]): NamedEdge[] {
  const map = new Map<string, NamedEdge>();
  for (const segment of segments) {
    if (!segment.name) continue;
    const edge = map.get(segment.name) ?? {
      name: segment.name,
      segments: [],
      lengths: [],
      total: 0,
    };
    const length = segmentLength(segment);
    edge.segments.push(segment);
    edge.lengths.push(length);
    edge.total += length;
    map.set(segment.name, edge);
  }
  return [...map.values()];
}

/** Сэмплы сегмента: для кривых — плотная сетка по параметру. */
function segmentSamples(segment: Segment, count = SAMPLES_PER_SEGMENT): Point[] {
  const out: Point[] = [];
  for (let i = 0; i <= count; i++) out.push(segmentPointAt(segment, i / count));
  return out;
}

/** Расстояние от точки до ближайшего сегмента набора. */
export function nearestSegmentDistance(segments: Segment[], point: Point): number {
  let best = Number.POSITIVE_INFINITY;
  for (const segment of segments) {
    const delta = distanceToSegment(segment, point);
    if (delta < best) best = delta;
  }
  return best;
}

/**
 * Покрытие: какая доля сэмплов сегмента совпадает с пути поставщика.
 *
 * Расстояние считается точно (до кривой, а не до её хорды): грубая оценка
 * на длинной стороне давала ошибку в миллиметры, и внутренние линии детали
 * (линия талии, линия груди) ошибочно считались не относящимися к детали.
 */
function coverage(
  segment: Segment,
  pathSegments: Segment[]
): { share: number; fromT: number; toT: number } {
  const own = segmentSamples(segment);
  let hits = 0;
  let firstIndex: number | null = null;
  let lastIndex = 0;
  for (let i = 0; i < own.length; i++) {
    if (nearestSegmentDistance(pathSegments, own[i]) <= EDGE_MATCH_TOLERANCE_MM) {
      hits++;
      if (firstIndex === null) firstIndex = i;
      lastIndex = i;
    }
  }
  const step = own.length > 1 ? 1 / (own.length - 1) : 1;
  return {
    share: hits / own.length,
    fromT: firstIndex === null ? 0 : firstIndex * step,
    toT: lastIndex * step,
  };
}

/**
 * Интервал ребра, названный одним именем.
 *
 * Интервал, а не одна точка: путь поставщика может закрывать часть стороны
 * детали, и тогда ребро — это кусок стороны, а не вся сторона.
 */
type EdgeRange = {
  /** Имя ребра в нашем словаре. */
  name: string;
  /** Начало интервала по параметру сегмента. */
  fromT: number;
  /** Конец интервала по параметру сегмента. */
  toT: number;
};

/**
 * Перевод имён рёбер формы поставщика.
 *
 * Возвращает контур с именами и разбор: что оказалось ребром, что — внутренней
 * линией, что не опознано. Разбор нужен отчёту: молчаливый отказ перевести
 * ребро выглядел бы как «рёбер нет».
 */
export function translateEdgeNames(
  outline: Segment[],
  paths: SupplierNamedPath[],
  options: TranslateOptions = {}
): EdgeTranslation {
  const named: string[] = [];
  const internal: string[] = [];
  const unknown: string[] = [];

  /** Интервалы имён по сегментам контура. */
  const ranges = new Map<number, EdgeRange[]>();

  for (const path of paths) {
    if (path.segments.length === 0) continue;
    if (options.ignore?.includes(path.name)) continue;

    /** Сегменты контура, которые путь закрывает целиком или частично. */
    const hits: Array<{ index: number; share: number; fromT: number; toT: number }> = [];
    for (let index = 0; index < outline.length; index++) {
      const result = coverage(outline[index], path.segments);
      if (result.share >= EDGE_COVERAGE_PART) {
        hits.push({ index, share: result.share, fromT: result.fromT, toT: result.toT });
      }
    }

    if (hits.length === 0) {
      // Путь не лежит на контуре. Внутренняя линия или построительная геометрия.
      //
      // Проверка идёт по всем сегментам, даже если имена расставлены таблицей
      // соответствия: иначе внутренняя линия детали (линия талии, линия
      // груди) объявлялась бы «неопознанной» и терялась вместе с долевой,
      // которая строится по ней.
      if (isInternalLine(path, outline)) internal.push(path.name);
      else unknown.push(path.name);
      continue;
    }

    const ourName = path.ourName ?? ourEdgeName(path.name);

    // Имена сегментов, которым путь даёт имя. В режиме наследования
    // (`onlyUnnamed`) уже названные сегменты не трогаются: ребро, названное
    // таблицей соответствия, переименовывать нельзя.
    const applicable = options.onlyUnnamed ? hits.filter((hit) => !outline[hit.index].name) : hits;
    if (applicable.length === 0) {
      // Путь лежит на контуре, но это ребро уже названо: ни переименовывать, ни
      // считать внутренней линией его нельзя.
      named.push(path.name);
      continue;
    }

    // Путь закрывает контур: именуем покрытый интервал. Если закрыт целиком
    // сегмент — это весь сегмент; если частично — ребро начинается или
    // кончается внутри сегмента, и его надо отрезать.
    for (const hit of applicable) {
      const range: EdgeRange =
        hit.share >= EDGE_COVERAGE_FULL
          ? { name: ourName, fromT: 0, toT: 1 }
          : { name: ourName, fromT: hit.fromT, toT: hit.toT };
      const list = ranges.get(hit.index) ?? [];
      list.push(range);
      ranges.set(hit.index, list);
      named.push(path.name);
    }
  }

  return {
    outline: applyNames(outline, ranges),
    named,
    internal,
    unknown,
  };
}

/**
 * Разрез сегментов контура по интервалам и проставление имён.
 *
 * Интервалы режутся все сразу: иначе имя попало бы не на тот кусок.
 */
function applyNames(outline: Segment[], ranges: Map<number, EdgeRange[]>): Segment[] {
  const result: Segment[] = [];

  for (let index = 0; index < outline.length; index++) {
    const segment = outline[index];
    const list = ranges.get(index);
    if (!list || list.length === 0) {
      result.push(segment);
      continue;
    }

    // Интервалы по параметру: сливаем пересекающиеся, чтобы не резать дважды.
    const sorted = [...list].sort((a, b) => a.fromT - b.fromT);
    const merged: EdgeRange[] = [];
    for (const range of sorted) {
      const last = merged[merged.length - 1];
      if (last && range.fromT <= last.toT + 1e-6) {
        last.toT = Math.max(last.toT, range.toT);
        continue;
      }
      merged.push({ ...range });
    }

    // Режем сегмент по границам интервалов и именуем куски.
    let rest: Segment = segment;
    let restFrom = 0;
    let consumed = false;
    for (const range of merged) {
      if (range.fromT > restFrom + 1e-6) {
        const [head, tail] = splitSegmentAtT(rest, (range.fromT - restFrom) / (1 - restFrom));
        result.push(head);
        rest = tail;
        restFrom = range.fromT;
      }
      if (range.toT >= 1 - 1e-6) {
        result.push({ ...rest, name: range.name });
        consumed = true;
        break;
      }
      const span = (range.toT - range.fromT) / (1 - restFrom);
      const [head, tail] = splitSegmentAtT(rest, span);
      result.push({ ...head, name: range.name });
      rest = tail;
      restFrom = range.toT;
    }
    if (!consumed) result.push(rest);
  }

  return result;
}

/**
 * Внутренняя линия детали: оба конца пути лежат на контуре, а сам путь — нет.
 *
 * Так отличивается линия груди или линия талии от построительной геометрии:
 * построительная геометрия ни с одним концом на контур не попадает.
 */
export function isInternalLine(path: SupplierNamedPath, outline: Segment[]): boolean {
  if (path.segments.length === 0) return false;
  const first = path.segments[0];
  const last = path.segments[path.segments.length - 1];
  const from = first.kind === "arc" ? segmentStart(first) : first.a;
  const to = last.kind === "arc" ? segmentEnd(last) : last.b;
  return (
    nearestSegmentDistance(outline, from) <= EDGE_MATCH_TOLERANCE_MM &&
    nearestSegmentDistance(outline, to) <= EDGE_MATCH_TOLERANCE_MM
  );
}
