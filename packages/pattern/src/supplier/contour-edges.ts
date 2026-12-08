import type { Point, Segment } from "@shveyka/core/pattern/contracts";
import { segmentLength } from "../geometry/path";
import { splitSegmentAtT, segmentTAtPoint, SPLIT_TOLERANCE_MM } from "../geometry/split";

/**
 * Рёбра контура формы поставщика — по точкам конструкции.
 *
 * Проблема, которую модуль решает. У FreeSewing контур детали собран одним
 * путём `seam`, и смысловых имён у него почти нет: у жакета Jaeger на
 * семнадцати деталях имя ребра есть только у трёх (`hem`, `vent`,
 * `armhole-back`). Проверки, которые опираются на имя ребра (парность швов,
 * посадка оката, комплектность), к такой форме неприменимы — и объявляются, а
 * не проходят.
 *
 * Откуда берутся имена. Дизайн поставщика знает свои точки: `hps`, `neck`,
 * `shoulder`, `armhole`, `sideArmhole`, `waist`, `hem`. Это ровно те вершины,
 * между которыми идёт шов: контур детали разрезается по ним, и каждый кусок
 * получает имя.
 *
 * Источник точек — данные детали поставщика (`points` в черновике), а не наш
 * словарь: только дизайн знает, где у него проходит линия шва.
 *
 * Честность: точки конструкции лежат на контуре не всегда точно (у части
 * шаблонов они сходят с линией шва на доли миллиметра), поэтому каждая точка
 * проверяется по расстоянию до контура, и точка, не дошедшая до него, ребром не
 * становится. Разрез по точке, которой на контуре нет, — ошибка таблицы, и она
 * попадает в отчёт, а не в чертёж.
 */

/** Точка конструкции поставщика: имя и координаты. */
export type SupplierPoint = {
  /** Имя точки у поставщика: «armholePitch». */
  name: string;
  /** Координаты точки, мм. */
  point: Point;
};

/** Точка конструкции, найденная на контуре детали. */
export type ContourPoint = {
  /** Имя точки у поставщика. */
  name: string;
  /** Индекс сегмента контура, на котором точка лежит. */
  segmentIndex: number;
  /** Доля длины сегмента, в которой стоит точка. */
  t: number;
  /** Расстояние от точки до контура, мм. */
  distance: number;
};

/** Ребро контура, ограниченное точками конструкции. */
export type ContourEdge = {
  /** Имя ребра в нашем словаре. */
  name: string;
  /** Имя точки в начале ребра. */
  from: string;
  /** Имя точки в конце ребра. */
  to: string;
  /** Длина ребра, мм. */
  length: number;
  /** Сегменты ребра — по порядку обхода. */
  segments: Segment[];
};

/** Ребро, объявленное таблицей соответствия. */
export type DeclaredEdge = {
  /** Имя ребра в нашем словаре. */
  name: string;
  /** Имя точки в начале ребра. */
  from: string;
  /** Имя точки в конце ребра. */
  to: string;
};

/**
 * Находит точки конструкции, лежащие на контуре, и выстраивает их по обходу.
 *
 * Точки перебираются по сегментам контура: для каждой точки ищется ближайшее
 * место на контуре, и если оно ближе допуска — точка считается вершиной ребра.
 *
 * Допуск — тот же, что и у разбиения контура (`SPLIT_TOLERANCE_MM`): больше
 * него точка прилипла бы к соседней линии и разрезала контур не там.
 */
export function findContourPoints(
  segments: Segment[],
  points: SupplierPoint[],
  tolerance = SPLIT_TOLERANCE_MM
): { onContour: ContourPoint[]; offContour: SupplierPoint[] } {
  const onContour: ContourPoint[] = [];
  const offContour: SupplierPoint[] = [];

  for (const candidate of points) {
    let best: ContourPoint | null = null;
    for (let index = 0; index < segments.length; index += 1) {
      const t = segmentTAtPoint(segments[index], candidate.point, tolerance);
      if (t === null) continue;
      const distance = distanceToSegment(segments[index], candidate.point);
      if (!best || distance < best.distance) {
        best = { name: candidate.name, segmentIndex: index, t, distance };
      }
    }
    if (best) onContour.push(best);
    else offContour.push(candidate);
  }

  onContour.sort((a, b) =>
    a.segmentIndex === b.segmentIndex ? a.t - b.t : a.segmentIndex - b.segmentIndex
  );

  return { onContour, offContour };
}

/**
 * Расстояние от точки до сегмента.
 *
 * Для кривых берётся хорда: расстояние нужно лишь для отчёта, а кривая от
 * хорды отличается на доли миллиметра — на допуск это не влияет.
 */
function distanceToSegment(segment: Segment, target: Point): number {
  if (segment.kind === "arc") {
    const start = segment.center;
    const radius = segment.r;
    const distance = Math.hypot(target.x - start.x, target.y - start.y);
    return Math.abs(distance - radius);
  }
  const a = segment.a;
  const b = segment.b;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return Math.hypot(target.x - a.x, target.y - a.y);
  const t = Math.min(
    1,
    Math.max(0, ((target.x - a.x) * dx + (target.y - a.y) * dy) / lengthSquared)
  );
  return Math.hypot(target.x - (a.x + dx * t), target.y - (a.y + dy * t));
}

/** Разбор разреза контура. */
export type ContourCut = {
  /** Контур с проставленными именами рёбер. */
  outline: Segment[];
  /** Рёбра, которые получились. */
  edges: ContourEdge[];
  /**
   * Что не сошлось с таблицей.
   *
   * Это не «предупреждение о качестве»: это ошибка нашей таблицы соответствия
   * или изменившаяся форма поставщика. Оба случая означают, что заявленный
   * шов в чертеже не появится, — и человек будет искать на столе шов, которого
   * там нет.
   */
  problems: string[];
};

/**
 * Разрезает контур детали по точкам конструкции и собирает рёбра.
 *
 * `declared` — рёбра, которые мы хотим получить: имя ребра и имена точек-границ.
 *
 * Разрез идёт по аркадному расстоянию вдоль контура, а не по индексам сегментов:
 * контур замкнут, и у детали могут быть точки, лежащие ровно на стыке двух
 * сегментов. Расстояние отсекает эти частные случаи, а индексы — нет.
 *
 * Границы ребра — две **соседние** точки разбиения: если между объявленными
 * точками стоит ещё одна, значит ребро объявлено неверно (или лишнее), и сборка
 * об этом сообщает.
 *
 * Возвращает контур с проставленными именами рёбер и разбор: какие рёбра
 * нашлись, а какие объявлены, но на контуре их нет. Разбор нужен отчёту:
 * молчаливо пропущенное ребро — это шов, которого в графе не будет, и человек
 * будет искать его на столе.
 */
export function cutContour(
  segments: Segment[],
  points: SupplierPoint[],
  declared: DeclaredEdge[]
): ContourCut {
  const problems: string[] = [];
  if (declared.length === 0) {
    return { outline: segments, edges: [], problems };
  }

  /** Координаты точек по именам. */
  const byName = new Map<string, Point>();
  for (const point of points) byName.set(point.name, point.point);

  /** Длины сегментов и их начала по аркаде. */
  const lengths = segments.map((segment) => segmentLength(segment));
  const starts: number[] = [];
  let walked = 0;
  for (const length of lengths) {
    starts.push(walked);
    walked += length;
  }

  /** Точки разбиения: имя, позиция на контуре и аркада. */
  const cuts: { name: string; arc: number }[] = [];
  for (const edge of declared) {
    for (const name of [edge.from, edge.to]) {
      if (cuts.some((cut) => cut.name === name)) continue;
      const point = byName.get(name);
      if (!point) {
        problems.push(`точка «${name}» у поставщика не объявлена`);
        continue;
      }
      let best: { segmentIndex: number; t: number } | null = null;
      for (let index = 0; index < segments.length; index += 1) {
        const t = segmentTAtPoint(segments[index], point, SPLIT_TOLERANCE_MM);
        if (t === null) continue;
        if (!best || t < best.t) best = { segmentIndex: index, t };
      }
      if (!best) {
        problems.push(`точка «${name}» не лежит на контуре детали`);
        continue;
      }
      cuts.push({ name, arc: starts[best.segmentIndex] + best.t * lengths[best.segmentIndex] });
    }
  }

  /** Точки по аркаде; в одной точке может стоять несколько имён. */
  cuts.sort((a, b) => a.arc - b.arc);
  const stations: { arc: number; names: string[] }[] = [];
  for (const cut of cuts) {
    const last = stations[stations.length - 1];
    if (last && Math.abs(last.arc - cut.arc) <= 0.05) {
      if (!last.names.includes(cut.name)) last.names.push(cut.name);
      continue;
    }
    stations.push({ arc: cut.arc, names: [cut.name] });
  }

  /** Кусок контура: отрезок аркады и его сегмент. */
  type Piece = { from: number; to: number; segment: Segment };
  const pieces: Piece[] = [];
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    const start = starts[index];
    const end = start + lengths[index];
    /** Точки разбиения внутри сегмента. */
    const inner = stations.filter(
      (station) => station.arc > start + 0.05 && station.arc < end - 0.05
    );
    if (inner.length === 0) {
      pieces.push({ from: start, to: end, segment });
      continue;
    }
    let current = segment;
    let consumed = 0;
    for (const station of inner) {
      const span = 1 - consumed;
      const local =
        span <= 0 ? 0 : (station.arc - start - consumed * lengths[index]) / (span * lengths[index]);
      const [head, tail] = splitSegmentAtT(current, local);
      pieces.push({
        from: start + consumed * lengths[index],
        to: station.arc,
        segment: head,
      });
      current = tail;
      consumed = (station.arc - start) / (lengths[index] || 1);
    }
    pieces.push({
      from: start + consumed * lengths[index],
      to: end,
      segment: current,
    });
  }

  /** Индекс станции по имени точки. */
  const stationIndex = (name: string): number =>
    stations.findIndex((station) => station.names.includes(name));

  /** Назначаем кускам рёбра. */
  const assigned = new Array<string | null>(pieces.length).fill(null);
  const edges: ContourEdge[] = [];

  for (const edge of declared) {
    const fromIndex = stationIndex(edge.from);
    const toIndex = stationIndex(edge.to);
    if (fromIndex < 0 || toIndex < 0) continue;

    const count = stations.length;
    const forward = (toIndex - fromIndex + count) % count;
    const backward = (fromIndex - toIndex + count) % count;
    // Границы ребра — соседние точки разбиения.
    if (forward !== 1 && backward !== 1) {
      problems.push(
        `ребро «${edge.name}»: между точками «${edge.from}» и «${edge.to}» стоят другие точки разбиения — ` +
          "границы ребра объявлены неверно"
      );
      continue;
    }
    if (forward !== 1) {
      // Точки соседние, но объявлены в обратном порядке обхода: ребро взяло бы
      // весь контур целиком. Это ошибка таблицы, и она должна быть видна.
      problems.push(
        `ребро «${edge.name}»: точки «${edge.from}» и «${edge.to}» объявлены в обратном порядке обхода — ` +
          "ребро должно идти от первой точки ко второй по контуру"
      );
      continue;
    }

    const fromArc = stations[fromIndex].arc;
    const toArc = stations[toIndex].arc;
    /** Ребро идёт по обходу от `from` к `to`; если `to` раньше — обход через край. */
    const wraps = fromArc > toArc;
    /** Куски ребра: по дуге от одной границы до другой. */
    const stretch: number[] = [];
    for (let index = 0; index < pieces.length; index += 1) {
      const piece = pieces[index];
      const inside = wraps
        ? piece.from >= fromArc - 0.05 || piece.to <= toArc + 0.05
        : piece.from >= fromArc - 0.05 && piece.to <= toArc + 0.05;
      if (inside) stretch.push(index);
    }
    if (stretch.length === 0) {
      problems.push(
        `ребро «${edge.name}»: между точками «${edge.from}» и «${edge.to}» на контуре нет ни одного куска — ` +
          "форма поставщика не совпадает с таблицей"
      );
      continue;
    }

    const segmentsOfEdge = stretch.map((index) => pieces[index].segment);
    for (const index of stretch) assigned[index] = edge.name;
    edges.push({
      name: edge.name,
      from: edge.from,
      to: edge.to,
      length: segmentsLength(segmentsOfEdge),
      segments: segmentsOfEdge,
    });
  }

  /** Контур с именами рёбер. */
  const outline = pieces.map((piece, index) => {
    const name = assigned[index];
    return name ? { ...piece.segment, name } : piece.segment;
  });

  /** Куски, не попавшие ни в одно ребро: это края изделия (срез, низ). */
  const loose = pieces.filter((_, index) => assigned[index] === null).length;
  if (loose > 0) {
    problems.push(
      `${loose} ${loose === 1 ? "кусок" : "кусков"} контура не входит ни в одно ребро — ` +
        "это края изделия: низ, срез, передний край"
    );
  }

  return { outline, edges, problems };
}

/** Длина набора сегментов. */
export function segmentsLength(segments: Segment[]): number {
  return segments.reduce((sum, segment) => sum + segmentLength(segment), 0);
}
