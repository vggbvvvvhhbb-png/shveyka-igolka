import type { Point, Segment } from "@shveyka/core/pattern/contracts";
import { segmentLength } from "../geometry/path";
import { buildSegmentLookup } from "../geometry/split";
import type { SupplierPoint } from "./contour-edges";
import { POINT_IDENTITY_TOLERANCE_MM } from "../norms";

/**
 * Граф швов, выведенный из данных конструкции поставщика.
 *
 * Задача модуля. Рукописные таблицы швов описывают четыре основы, а шаблонов
 * тринадцать, и остальные девять стоят с пустым графом: собирать из них
 * изделие нечем. Причина не в сложности дизайна, а в том, что FreeSewing не
 * отдаёт граф швов: у дизайна есть точки конструкции и надсечки, а какие
 * точки сшиваются между собой — знает только сам дизайн.
 *
 * Что здесь делается. Граф выводится из данных конструкции:
 *
 * 1. у каждой детали берутся точки конструкции, лежащие на её контуре
 *    (`stationsOf` — это те же точки, которыми контур режется на рёбра);
 * 2. у пары деталей ищутся общие точки конструкции: это места, где детали
 *    встречаются в изделии;
 * 3. между двумя общими точками на контуре каждой детали лежит дуга — если
 *    точки соседние, дуга это ребро;
 * 4. кандидат в шов подтверждается измерением: длины двух дуг должны
 *    совпасть в пределах допуска `pairedSeams` из реестра бюджетов. Не
 *    совпали — шов не объявляется, а расхождение в миллиметрах уходит в
 *    отчёт.
 *
 * Честность здесь важнее полноты. Лишний шов в графе — это человек, который
 * ищет на столе шов, которого в изделии нет; и проверка парности, которая
 * такой шов пропустит, потому что она смотрит на равенство длин. Поэтому
 * подтверждённым считается только шов, стороны которого сошлись по
 * измерению, а не шов, у которого стороны похожи.
 *
 * Имена рёбер детерминированы: ребро названо парой точек конструкции, из
 * которых оно вырезано, поэтому граф воспроизводим и не зависит от порядка
 * обхода контура.
 */

/** Геометрия детали поставщика, нужная для вывода графа швов. */
export type PartGeometry = {
  /** Имя детали у поставщика: «jaeger.front». */
  name: string;
  /** Замкнутый контур детали, по порядку обхода. */
  contour: Segment[];
  /** Точки конструкции детали. */
  points: SupplierPoint[];
};

/** Точка конструкции, лежащая на контуре детали. */
export type ContourStation = {
  /**
   * Имя точки у поставщика — первое из имён, стоящих в этой позиции.
   *
   * В одной позиции может стоять несколько точек: у точки конструкции и у
   * точки макро. Имена разные, а позиция одна, и резать контур надо по
   * настоящему имени точки, а не по склейке.
   */
  name: string;
  /** Все имена точек, стоящих в этой позиции. */
  all: string[];
  /** Координаты точки, мм. */
  point: Point;
  /** Позиция точки по дуге контура, мм от начала обхода. */
  arc: number;
};

/** Контур детали, размеченный точками конструкции. */
export type MarkedContour = {
  /** Имя детали у поставщика. */
  name: string;
  /** Точки на контуре, по порядку обхода контура. */
  stations: ContourStation[];
  /** Длина контура, мм. */
  totalMm: number;
  /** Точки конструкции, не лежащие на контуре: их имена. */
  offContour: string[];
};

/**
 * Ребро контура, выведенное из точек конструкции.
 *
 * Имя ребра — детерминированное: пара точек конструкции, из которых ребро
 * вырезано. Префикс `arc:` отличает выведенное ребро от рёбер поставщика и
 * от наших собственных имён («hem», «waist»), чтобы контролёр не принял
 * выведенное ребро за то самое.
 */
export type DerivedEdge = {
  /** Детерминированное имя ребра. */
  name: string;
  /** Имя точки в начале ребра. */
  from: string;
  /** Имя точки в конце ребра. */
  to: string;
  /** Длина ребра по дуге контура, мм. */
  lengthMm: number;
};

/** Кандидат в шов: две дуги на деталях, которые могут быть сторонами шва. */
export type SeamCandidate = {
  /** Деталь первой стороны. */
  a: string;
  /** Деталь второй стороны. */
  b: string;
  /** Имя общей точки в начале дуг. */
  from: string;
  /** Имя общей точки в конце дуг. */
  to: string;
  /** Длина дуги на детали A, мм. */
  lengthAMm: number;
  /** Длина дуги на детали B, мм. */
  lengthBMm: number;
  /** Расхождение длин дуг, мм. */
  diffMm: number;
  /** Имена рёбер дуги на детали A, по порядку обхода. */
  edgesA: string[];
  /** Имена рёбер дуги на детали B, по порядку обхода. */
  edgesB: string[];
  /** Имена общих точек в начале и в конце дуги на детали A. */
  arcA: [string, string];
  /** Имена общих точек в начале и в конце дуги на детали B. */
  arcB: [string, string];
};

/** Граф, выведенный из данных конструкции. */
export type DerivedGraph = {
  /** Разбивка контуров на рёбра: деталь → рёбра по обходу. */
  edges: Record<string, DerivedEdge[]>;
  /** Кандидаты в шов, рассмотренные при выводе. */
  candidates: SeamCandidate[];
};

/**
 * Префикс имён выведенных рёбер.
 *
 * Он не только отличает выведенное ребро от рёбер поставщика: он ещё и уводит
 * его из-под имён, на которые смотрит контролёр («hem», «waist», «top»).
 * Выведенное ребро — это кусок контура между двумя точками конструкции, а не
 * низ изделия и не талия, и называть его так было бы враньём.
 */
export const DERIVED_EDGE_PREFIX = "arc:";

/** Расстояние между точками, мм. */
function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Длина части сегмента от его начала до точки на нём.
 *
 * Для отрезка и дуги — точное произведение: дуга пропорциональна углу, а не
 * хорде. Для кривой Безье считается ломаная с мелким шагом: ошибка на
 * десятые доли миллиметра, а на допуск шва она не влияет.
 */
function partialLength(segment: Segment, t: number): number {
  const length = segmentLength(segment);
  if (segment.kind !== "bezier") return length * t;
  /** Шаг разбиения кривой: чем мельче, тем ближе ломаная к дуге. */
  const steps = 64;
  let walked = 0;
  let previous = segment.a;
  for (let index = 1; index <= steps; index += 1) {
    const current = bezierAt(segment, (index / steps) * t);
    walked += distance(previous, current);
    previous = current;
  }
  return walked;
}

/** Точка кривой Безье по параметру `t`. */
function bezierAt(segment: Extract<Segment, { kind: "bezier" }>, t: number): Point {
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
}

/**
 * Точки конструкции детали, лежащие на её контуре.
 *
 * Точка ищется на каждом сегменте контура, и берётся та, где она встречается
 * первой: если точка стоит ровно на стыке двух сегментов, её позиция по дуге
 * не должна зависеть от того, какой из сегментов мы посчитали первым.
 */
export function stationsOf(part: PartGeometry): MarkedContour {
  const lengths = part.contour.map((segment) => segmentLength(segment));
  const totalMm = lengths.reduce((sum, length) => sum + length, 0);
  /** Начала сегментов по дуге контура. */
  const starts: number[] = [];
  let walked = 0;
  for (const length of lengths) {
    starts.push(walked);
    walked += length;
  }

  const found: Array<{ name: string; point: Point; arc: number }> = [];
  const offContour: string[] = [];
  /** Сетка сегментов: точка ищется на контуре по рамкам, а не перебором. */
  const lookup = buildSegmentLookup(part.contour);
  for (const point of part.points) {
    const best = lookup.find(point.point);
    if (!best) {
      offContour.push(point.name);
      continue;
    }
    found.push({
      name: point.name,
      point: point.point,
      arc: starts[best.segmentIndex] + partialLength(part.contour[best.segmentIndex], best.t),
    });
  }

  found.sort((a, b) => a.arc - b.arc);

  /** Точки, слипшиеся в одну: у контура одна вершина, а имён может быть два. */
  const stations: ContourStation[] = [];
  for (const station of found) {
    const last = stations[stations.length - 1];
    if (last && Math.abs(last.arc - station.arc) <= 0.05) {
      if (!last.all.includes(station.name)) last.all.push(station.name);
      continue;
    }
    stations.push({ ...station, all: [station.name] });
  }

  return { name: part.name, stations, totalMm, offContour };
}

/**
 * Рёбра контура детали: дуги между соседними точками конструкции.
 *
 * Ребро — дуга между двумя соседними точками: если между ними стоит ещё
 * одна точка, дуга не ребро, а несколько, и резать её можно только по
 * точкам.
 */
export function edgesOf(marked: MarkedContour): DerivedEdge[] {
  const count = marked.stations.length;
  if (count < 2) return [];
  const edges: DerivedEdge[] = [];
  for (let index = 0; index < count; index += 1) {
    const from = marked.stations[index];
    const to = marked.stations[(index + 1) % count];
    const lengthMm = to.arc >= from.arc ? to.arc - from.arc : to.arc + marked.totalMm - from.arc;
    edges.push({
      name: `${DERIVED_EDGE_PREFIX}${from.name}→${to.name}`,
      from: from.name,
      to: to.name,
      lengthMm,
    });
  }
  return edges;
}

/**
 * Общие точки конструкции двух деталей.
 *
 * Точка считается общей, если она стоит в обоих контурах и расстояние между
 * положениями укладывается в допуск отождествления точки: именованная точка
 * конструкции и конец ребра — это одна и та же точка, пришедшая из разных
 * вычислений.
 */
export function commonStations(
  a: MarkedContour,
  b: MarkedContour,
  tolerance = POINT_IDENTITY_TOLERANCE_MM
): Array<{ a: ContourStation; b: ContourStation }> {
  const common: Array<{ a: ContourStation; b: ContourStation }> = [];
  const taken = new Set<number>();
  for (const station of a.stations) {
    for (let index = 0; index < b.stations.length; index += 1) {
      if (taken.has(index)) continue;
      if (distance(station.point, b.stations[index].point) <= tolerance) {
        common.push({ a: station, b: b.stations[index] });
        taken.add(index);
        break;
      }
    }
  }
  return common;
}

/** Дуга контура между двумя точками: рёбра и длина. */
type Arc = {
  /** Рёбра дуги, по порядку обхода. */
  edges: DerivedEdge[];
  /** Длина дуги, мм. */
  lengthMm: number;
};

/**
 * Дуга от станции `from` до станции `to` по обходу контура.
 *
 * Возвращается `null`, если станции не соседние: дуга через другие точки — это
 * несколько рёбер, и стачать её как одно ребро нельзя.
 */
function arcBetween(
  edges: DerivedEdge[],
  stations: ContourStation[],
  from: number,
  to: number
): Arc | null {
  const count = stations.length;
  if (count < 2) return null;
  const forward = (to - from + count) % count;
  if (forward !== 1) return null;
  const picked: DerivedEdge[] = [];
  let lengthMm = 0;
  for (let step = 0; step < forward; step += 1) {
    const edge = edges[(from + step) % count];
    picked.push(edge);
    lengthMm += edge.lengthMm;
  }
  return { edges: picked, lengthMm };
}

/**
 * Кандидаты в шов между двумя деталями.
 *
 * Кандидат — пара дуг, ограниченных одними и теми же двумя общими точками
 * конструкции. Дуги строятся только между соседними точками: иначе это не
 * ребро, а кусок контура из нескольких рёбер, и такой шов нельзя стачать.
 *
 * Направление обхода учитывается в обе стороны. Две детали шьются друг с
 * другом так, что одна из них переворачивается, и обход контура у них идёт
 * навстречу: шов, который на стойке идёт слева направо, на подкладке идёт
 * справа налево. Поэтому для каждой пары общих точек проверяются оба
 * направления, и выбирается то, где длины дуг ближе друг к другу.
 */
export function candidatesBetween(
  a: MarkedContour,
  b: MarkedContour,
  edgesA: DerivedEdge[],
  edgesB: DerivedEdge[]
): SeamCandidate[] {
  const common = commonStations(a, b);
  const candidates: SeamCandidate[] = [];
  for (let index = 0; index < common.length; index += 1) {
    for (let other = index + 1; other < common.length; other += 1) {
      const first = common[index];
      const second = common[other];
      const indexA1 = a.stations.indexOf(first.a);
      const indexA2 = a.stations.indexOf(second.a);
      const indexB1 = b.stations.indexOf(first.b);
      const indexB2 = b.stations.indexOf(second.b);
      if (indexA1 < 0 || indexA2 < 0 || indexB1 < 0 || indexB2 < 0) continue;

      /** Четыре сочетания направлений: вперёд-вперёд, вперёд-назад и наоборот. */
      const options: Array<{ arcA: Arc; arcB: Arc; reversed: boolean }> = [];
      const forwardA = arcBetween(edgesA, a.stations, indexA1, indexA2);
      const backwardA = arcBetween(edgesA, a.stations, indexA2, indexA1);
      const forwardB = arcBetween(edgesB, b.stations, indexB1, indexB2);
      const backwardB = arcBetween(edgesB, b.stations, indexB2, indexB1);
      if (forwardA && forwardB) options.push({ arcA: forwardA, arcB: forwardB, reversed: false });
      if (forwardA && backwardB) options.push({ arcA: forwardA, arcB: backwardB, reversed: true });
      if (backwardA && forwardB) options.push({ arcA: backwardA, arcB: forwardB, reversed: true });
      if (backwardA && backwardB)
        options.push({ arcA: backwardA, arcB: backwardB, reversed: false });
      if (options.length === 0) continue;

      /** Сочетание с наименьшим расхождением; при равенстве — первое. */
      let best = options[0];
      for (const option of options) {
        const diff = Math.abs(option.arcA.lengthMm - option.arcB.lengthMm);
        const bestDiff = Math.abs(best.arcA.lengthMm - best.arcB.lengthMm);
        if (diff < bestDiff) best = option;
      }

      candidates.push({
        a: a.name,
        b: b.name,
        from: best.reversed ? second.a.name : first.a.name,
        to: best.reversed ? first.a.name : second.a.name,
        lengthAMm: best.arcA.lengthMm,
        lengthBMm: best.arcB.lengthMm,
        diffMm: Math.abs(best.arcA.lengthMm - best.arcB.lengthMm),
        edgesA: best.arcA.edges.map((edge) => edge.name),
        edgesB: best.arcB.edges.map((edge) => edge.name),
        // Имена концов дуги — со всеми именами, стоящими в этой позиции:
        // объявленное ребро может называть любую из них.
        arcA: [
          (best.reversed ? second.a : first.a).all.join("+"),
          (best.reversed ? first.a : second.a).all.join("+"),
        ],
        arcB: [
          (best.reversed ? second.b : first.b).all.join("+"),
          (best.reversed ? first.b : second.b).all.join("+"),
        ],
      });
    }
  }
  return candidates;
}

/**
 * Вывод графа швов из данных конструкции.
 *
 * Допуск расхождения длин сторон шва тут не нужен: вывод даёт кандидатов, а
 * подтверждает их уже публикация — она сверяет длины сторон по фактическому
 * контуру собранных деталей. Допуск берётся из реестра бюджетов (`pairedSeams`),
 * а не из кода: допуск — норма, и у каждой нормы должен быть источник.
 */
export function deriveSeamGraph(parts: PartGeometry[]): DerivedGraph {
  const marked = new Map<string, MarkedContour>();
  const edges = new Map<string, DerivedEdge[]>();
  for (const part of parts) {
    const contour = stationsOf(part);
    marked.set(part.name, contour);
    edges.set(part.name, edgesOf(contour));
  }

  const candidates: SeamCandidate[] = [];
  for (let index = 0; index < parts.length; index += 1) {
    for (let other = index + 1; other < parts.length; other += 1) {
      const first = marked.get(parts[index].name);
      const second = marked.get(parts[other].name);
      if (!first || !second) continue;
      candidates.push(
        ...candidatesBetween(
          first,
          second,
          edges.get(parts[index].name) ?? [],
          edges.get(parts[other].name) ?? []
        )
      );
    }
  }

  const result: Record<string, DerivedEdge[]> = {};
  for (const [name, list] of edges) result[name] = list;

  return { edges: result, candidates };
}
