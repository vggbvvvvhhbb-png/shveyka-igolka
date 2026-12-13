import type { PatternPiece, Point, SeamInterface, Segment } from "../pattern/contracts";
import { segmentLength } from "../pattern/geometry";
import { readRegistry } from "../registry/paths";

/**
 * Базовое имя ребра.
 *
 * Разрезанное ребро состоит из кусков «waist», «waist#2», «waist#3». Для
 * контролёра это всё ещё одно ребро — длины надо складывать, — поэтому группировка
 * идёт по базовому имени.
 */
function baseEdgeName(name: string): string {
  const marker = name.indexOf("#");
  return marker < 0 ? name : name.slice(0, marker);
}

/**
 * Граф швов: единственное место, где решается, сойдутся ли швы.
 *
 * Модуль отвечает на три вопроса, и ответы на них должны быть одни и те же
 * везде — в наборе контраста поставщика (CT-2, CT-3) и в контролёре выкройки.
 * Раньше парность проверялась дважды: по совпадению имён рёбер (`walkSeams`) и
 * по графу швов. Две правды — значит, одна из них всегда врёт; при пустом графе
 * врёт та, что молчит, и отчёт говорит «проверено», хотя проверять было нечем.
 * Теперь механизм один, и он — граф.
 *
 * Три проверки:
 *
 * 1. **Целостность.** Шов, ссылающийся на несуществующую деталь или ребро, —
 *    висячий: его нельзя ни выполнить, ни проверить. Это ошибка, а не
 *    предупреждение.
 * 2. **Парность.** Стороны шва должны сходиться по длине в пределах
 *    объявленного допуска. Прибавка объявляется **до** измерения, иначе
 *    проверка превращается в тождество «|L₁−L₂| ≤ |L₁−L₂|».
 * 3. **Пары надсечек.** Надсечка должна стоять напротив парной: с обеих
 *    сторон шва и на одной и той же дуге.
 *
 * Честность проверок: у каждой есть ненулевая способность провалиться. Шов с
 * пустым графом, шов без источника прибавки и шов без источника соответствия
 * дают статус «проверять нечем», а не «успех».
 */

/** Коды замечаний графа швов. */
export type SeamGraphCode =
  /** Граф пуст — парность проверять нечем. */
  | "SEAM_GRAPH_EMPTY"
  /** Шов ссылается на деталь или ребро, которых нет. */
  | "DANGLING_SEAM"
  /** Стороны шва не сходятся по длине. */
  | "SEAM_MISMATCH"
  /** Надсечка пары стоит только с одной стороны или не напротив. */
  | "NOTCH_PAIR"
  /** Проверять нечем: нет источника нормы. */
  | "SEAM_UNVERIFIABLE"
  /** Деталь не связана швами ни с кем. */
  | "PIECE_UNATTACHED"
  /** Шов, объявленный таблицей соответствия, в граф не попал. */
  | "SEAM_GRAPH_INCOMPLETE";

/** Какая проверка дала замечание. */
export type SeamGraphCheck = "integrity" | "parity" | "notches";

/** Замечание графа швов. */
export type SeamGraphFinding = {
  /** Код замечания. */
  code: SeamGraphCode;
  /** Проверка, к которой относится замечание. */
  check: SeamGraphCheck;
  /**
   * Характер замечания:
   *
   * - `fail` — нарушение;
   * - `unverifiable` — проверить нечем (нет источника нормы);
   * - `note` — сведения для человека, ошибки в себе не содержащие.
   */
  kind: "fail" | "unverifiable" | "note";
  /** Объяснение для человека. */
  human: string;
  /** Детали, которых касается замечание. */
  pieces: string[];
  /** Шов, к которому относится замечание. */
  seamId: string | null;
};

/* ── Геометрия рёбер ──────────────────────────────────────────────────────── */

/**
 * Точки отрезка.
 *
 * Кривую Безье мы разбиваем набором точек: для проверок нужен хордовый
 * обход, а не точная кривая. Плотность достаточна, чтобы ошибка была
 * заведомо меньше любого допуска набора.
 */
export function segmentPoints(segment: Segment): Point[] {
  if (segment.kind === "line") return [segment.a, segment.b];
  if (segment.kind === "bezier") {
    const steps = 24;
    const out: Point[] = [];
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const u = 1 - t;
      out.push({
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
      });
    }
    return out;
  }
  // Дуга: шаг в 2°.
  const steps = Math.max(8, Math.ceil((Math.abs(segment.to - segment.from) / Math.PI) * 90));
  const out: Point[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const angle = segment.from + ((segment.to - segment.from) * i) / steps;
    out.push({
      x: segment.center.x + segment.r * Math.cos(angle),
      y: segment.center.y + segment.r * Math.sin(angle),
    });
  }
  return out;
}

/** Расстояние между точками. */
export function pointDistance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Длина ломаной по точкам. */
export function polylineLength(points: Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) total += pointDistance(points[i - 1], points[i]);
  return total;
}

/** Точки ребра детали по имени. */
export function edgePoints(piece: PatternPiece, edge: string): Point[] {
  const points: Point[] = [];
  for (const segment of piece.outline) {
    if (segment.name !== edge) continue;
    const seg = segmentPoints(segment);
    if (points.length === 0) points.push(...seg);
    else points.push(...seg.slice(1));
  }
  return points;
}

/** Длина ребра детали, миллиметры. */
export function edgeLength(piece: PatternPiece, edge: string): number {
  let total = 0;
  for (const segment of piece.outline) {
    if (segment.name !== edge) continue;
    total += segmentLength(segment);
  }
  return total;
}

/** Есть ли у детали ребро с таким именем. */
export function hasEdge(piece: PatternPiece, edge: string): boolean {
  return piece.outline.some((segment) => segment.name === edge);
}

/**
 * Точка на ребре по доле длины дуги (инвариант «надсечки по дуге»).
 *
 * Доля переводится в расстояние по **дуге**: длина ребра считается точно, по
 * формуле Гаусса-Лёжандра, а не по ломаной. Ломаная короче дуги, и надсечка,
 * поставленная по ломаной, вставала бы на миллиметр раньше срока.
 */
export function pointOnEdge(piece: PatternPiece, edge: string, t: number): Point | null {
  const segments = piece.outline.filter((segment) => segment.name === edge);
  if (segments.length === 0) return null;
  let total = 0;
  for (const segment of segments) total += segmentLength(segment);
  if (total <= 0) return segmentStartOf(segments[0]);

  const target = total * Math.min(Math.max(t, 0), 1);
  let walked = 0;
  for (const segment of segments) {
    const length = segmentLength(segment);
    if (walked + length >= target) {
      return pointAtArc(segment, target - walked);
    }
    walked += length;
  }
  return pointAtArc(segments[segments.length - 1], segmentLength(segments[segments.length - 1]));
}

/** Начало сегмента. */
function segmentStartOf(segment: Segment): Point {
  if (segment.kind === "arc") {
    return {
      x: segment.center.x + segment.r * Math.cos(segment.from),
      y: segment.center.y + segment.r * Math.sin(segment.from),
    };
  }
  return segment.a;
}

/**
 * Точка на сегменте на расстоянии `distance` от его начала по дуге.
 *
 * Для кривой Безье точка ищется по ломаной: погрешность шага в 1/24 длины
 * кривой — доли миллиметра, на два порядка меньше допуска надсечки.
 */
function pointAtArc(segment: Segment, distance: number): Point {
  if (segment.kind === "line") {
    const length = segmentLength(segment);
    const ratio = length === 0 ? 0 : Math.min(Math.max(distance / length, 0), 1);
    return {
      x: segment.a.x + (segment.b.x - segment.a.x) * ratio,
      y: segment.a.y + (segment.b.y - segment.a.y) * ratio,
    };
  }
  if (segment.kind === "arc") {
    const length = segmentLength(segment);
    const ratio = length === 0 ? 0 : Math.min(Math.max(distance / length, 0), 1);
    const sweep = segment.to - segment.from;
    const angle = segment.from + (sweep === 0 ? Math.PI * 2 : sweep) * ratio;
    return {
      x: segment.center.x + segment.r * Math.cos(angle),
      y: segment.center.y + segment.r * Math.sin(angle),
    };
  }
  const points = segmentPoints(segment);
  const total = polylineLength(points);
  if (total <= 0) return segment.a;
  const target = total * Math.min(Math.max(distance / segmentLength(segment), 0), 1);
  let walked = 0;
  for (let i = 1; i < points.length; i += 1) {
    const step = pointDistance(points[i - 1], points[i]);
    if (walked + step >= target) {
      const rest = target - walked;
      const ratio = step === 0 ? 0 : rest / step;
      return {
        x: points[i - 1].x + (points[i].x - points[i - 1].x) * ratio,
        y: points[i - 1].y + (points[i].y - points[i - 1].y) * ratio,
      };
    }
    walked += step;
  }
  return points[points.length - 1];
}

/* ── Нормы допусков ───────────────────────────────────────────────────────── */

/** Допуски из реестра бюджетов. */
export type SeamTolerances = {
  /** Допуск разницы длин парных швов, мм (гейт 1). */
  pairedSeamsMm: number;
  /** Допуск расхождения надсечек по дуге, мм (CT-3). */
  notchArcMm: number;
};

/**
 * Допуски читаются из реестра, а не из кода: у каждого числа должен быть
 * источник (конституция §13.1, инвариант 27).
 *
 * Значения по умолчанию — страховка на случай, если реестр недоступен; при
 * нормальном запуске берутся из него.
 */
export function seamTolerances(): SeamTolerances {
  const budgets = readRegistry<{ norms: Record<string, { value?: unknown }> }>("budgets.json");
  const paired = budgets.norms.pairedSeams?.value;
  const notch = budgets.norms.notchArcPosition?.value;
  return {
    pairedSeamsMm: typeof paired === "number" ? paired : 2,
    notchArcMm: typeof notch === "number" ? notch : 0.5,
  };
}

/* ── Проверки графа ───────────────────────────────────────────────────────── */

/** Надсечка стороны шва: пара, ребро и расстояние по дуге. */
type SideNotch = {
  pair: string;
  edge: string;
  /** Деталь, которой принадлежит ребро. */
  piece: string;
  /** Доля длины ребра, где стоит надсечка. */
  t: number;
  /** Расстояние по дуге от начала ребра, мм. */
  arcMm: number;
};

/**
 * Надсечки стороны шва.
 *
 * Расстояние считается от того края ребра, с которого его считает
 * поставщик (`arcFrom`): окат рукава обходится от плеча, а пройма переда — от
 * низа проймы, и расстояния от «начала» у них не равны, хотя надсечки стоят
 * напротив.
 */
function collectNotches(
  byId: Map<string, PatternPiece>,
  edges: SeamInterface["edgesA"]
): SideNotch[] {
  const result: SideNotch[] = [];
  for (const item of edges) {
    const piece = byId.get(item.piece);
    if (!piece) continue;
    const length = edgeLength(piece, item.edge);
    if (length <= 0) continue;
    for (const notch of piece.notches) {
      if (notch.edge !== item.edge) continue;
      const fromEnd = notch.arcFrom === "end";
      const fraction = fromEnd ? 1 - notch.t : notch.t;
      result.push({
        pair: notch.pair,
        edge: item.edge,
        piece: item.piece,
        t: notch.t,
        arcMm: fraction * length,
      });
    }
  }
  return result;
}

/** Длина стороны шва с учётом кратности рёбер. */
export function seamSideLength(
  byId: Map<string, PatternPiece>,
  edges: SeamInterface["edgesA"]
): number {
  let total = 0;
  for (const item of edges) {
    const piece = byId.get(item.piece);
    if (!piece) continue;
    total += edgeLength(piece, item.edge) * (item.copies ?? 1);
  }
  return total;
}

/** Человеческое описание шва: какие рёбра с какими. */
export function describeSeamSides(seam: SeamInterface): string {
  const side = (edges: SeamInterface["edgesA"]) =>
    edges.map((edge) => `${edge.piece}/${edge.edge}`).join(" + ");
  return `${side(seam.edgesA)} ↔ ${side(seam.edgesB)}`;
}

/** Имя шва для человека. */
function seamName(seam: SeamInterface): string {
  return seam.id ? `«${seam.id}»` : describeSeamSides(seam);
}

/**
 * Проверка графа швов.
 *
 * Возвращает список замечаний; пустой список — значит, граф согласован.
 * Замечания делятся на нарушения (`fail`), «проверять нечем» (`unverifiable`)
 * и сведения (`note`): молчать здесь нельзя, иначе отчёт скажет «проверено»
 * там, где проверять было нечем.
 *
 * `declaredSeams` — швы, объявленные таблицей соответствия. Это второй
 * источник правды о составе швов: без него граф, из которого выпал шов,
 * выглядит полным, и человек получает изделие не в том виде, в каком мы
 * его обещали. Проверка включается, только когда источник назван.
 */
export function checkSeamGraph(
  pieces: PatternPiece[],
  seams: SeamInterface[],
  declaredSeams?: readonly string[]
): SeamGraphFinding[] {
  const findings: SeamGraphFinding[] = [];
  const byId = new Map(pieces.map((piece) => [piece.id, piece]));
  const tolerances = seamTolerances();

  if (seams.length === 0) {
    findings.push({
      code: "SEAM_GRAPH_EMPTY",
      check: "integrity",
      kind: "unverifiable",
      human:
        "Граф швов пуст: парность швов и совпадение надсечек не проверялись. " +
        "Форма без графа — это выключенный датчик, а не проверенная выкройка.",
      pieces: [],
      seamId: null,
    });
    findings.push(...checkGraphComplete(seams, declaredSeams));
    return findings;
  }

  const connected = new Set<string>();

  for (const seam of seams) {
    const label = seamName(seam);
    const seamPieces = [...new Set([...seam.edgesA, ...seam.edgesB].map((edge) => edge.piece))];

    // 1. Целостность: висячий шов.
    const missing: string[] = [];
    for (const edge of [...seam.edgesA, ...seam.edgesB]) {
      const piece = byId.get(edge.piece);
      if (!piece) {
        missing.push(`${edge.piece}/${edge.edge} — детали нет в комплекте`);
        continue;
      }
      if (!hasEdge(piece, edge.edge)) {
        missing.push(`${edge.piece}/${edge.edge} — такого ребра на детали нет`);
        continue;
      }
      connected.add(edge.piece);
    }
    if (missing.length > 0) {
      findings.push({
        code: "DANGLING_SEAM",
        check: "integrity",
        kind: "fail",
        human:
          `Шов ${label} ссылается на то, чего нет в комплекте: ${missing.join("; ")}. ` +
          "Такой шов нельзя ни сшить, ни проверить.",
        pieces: seamPieces,
        seamId: seam.id ?? null,
      });
      continue;
    }

    // 2. Парность сторон.
    findings.push(...checkParity(byId, seam, tolerances));
    // 3. Пары надсечек.
    findings.push(...checkNotchPairs(byId, seam, tolerances));
  }

  // 4. Детали, не связанные швами: их порядок сборки не утверждён.
  const unattached = pieces.filter((piece) => !connected.has(piece.id));
  if (unattached.length > 0) {
    findings.push({
      code: "PIECE_UNATTACHED",
      check: "integrity",
      kind: "note",
      human:
        `Швами не связаны детали: ${unattached.map((piece) => piece.name).join(", ")}. ` +
        "Порядок сборки для них не выведен из графа — он остаётся инструкцией дизайна.",
      pieces: unattached.map((piece) => piece.id),
      seamId: null,
    });
  }

  // 5. Полнота графа: объявленные швы должны в нём быть.
  findings.push(...checkGraphComplete(seams, declaredSeams));

  return findings;
}

/**
 * Полнота графа: все швы, объявленные таблицей соответствия, должны быть и
 * в графе.
 *
 * Шов выпадает из графа, когда ребро не найдено в контуре детали: так
 * поставщик меняет имя ребра, а мы узнаём об этом только по тому, что шва
 * нет. Без этой проверки отчёт говорил бы «ошибок нет» при выкройке, из
 * которой выпал кусок сборки.
 */
function checkGraphComplete(
  seams: SeamInterface[],
  declaredSeams?: readonly string[]
): SeamGraphFinding[] {
  if (!declaredSeams || declaredSeams.length === 0) return [];
  const built = new Set(seams.map((seam) => seam.id).filter((id): id is string => Boolean(id)));
  const missing = declaredSeams.filter((id) => !built.has(id));
  if (missing.length === 0) return [];
  return [
    {
      code: "SEAM_GRAPH_INCOMPLETE",
      check: "integrity",
      kind: "fail",
      human:
        `Швы, объявленные таблицей соответствия, в граф не попали: ${missing.join(", ")}. ` +
        "Изделие собрано не так, как мы обещали: часть швов в выкройке отсутствует.",
      pieces: [],
      seamId: null,
    },
  ];
}

/**
 * Парность сторон шва.
 *
 * Правило зависит от режима шва:
 *
 * - `arc-length` — стороны сшиваются по всей длине: расхождение не больше
 *   объявленной прибавки плюс допуск набора;
 * - `eased` — сторона A растягивается (резинка, манжета): она короче стороны B
 *   на объявленную долю;
 * - `gathered` — сторона A собирается: она длиннее стороны B на объявленную
 *   долю.
 *
 * Объявленная прибавка и объявленная доля приходят извне (таблица
 * соответствия поставщика). Без источника проверка невозможна, и шов получает
 * статус «проверять нечем», а не «пройден».
 */
function checkParity(
  byId: Map<string, PatternPiece>,
  seam: SeamInterface,
  tolerances: SeamTolerances
): SeamGraphFinding[] {
  const label = seamName(seam);
  const mode = seam.mode ?? "arc-length";
  const lengthA = seamSideLength(byId, seam.edgesA);
  const lengthB = seamSideLength(byId, seam.edgesB);
  const pieces = [...new Set([...seam.edgesA, ...seam.edgesB].map((edge) => edge.piece))];

  if (lengthA <= 0 || lengthB <= 0) {
    return [
      {
        code: "SEAM_MISMATCH",
        check: "parity",
        kind: "fail",
        human: `Шов ${label}: у стороны нет длины — ребро не найдено в контуре детали.`,
        pieces,
        seamId: seam.id ?? null,
      },
    ];
  }

  if (!seam.declaredEaseSource) {
    return [
      {
        code: "SEAM_UNVERIFIABLE",
        check: "parity",
        kind: "unverifiable",
        human:
          `Шов ${label}: нет источника объявленной прибавки — равенство сторон проверить нечем. ` +
          "Проверка «|L₁−L₂| ≤ |L₁−L₂|» ничего не проверяет.",
        pieces,
        seamId: seam.id ?? null,
      },
    ];
  }

  if (mode === "arc-length") {
    const diff = Math.abs(lengthA - lengthB) - seam.declaredEaseMm;
    if (diff > tolerances.pairedSeamsMm) {
      return [
        {
          code: "SEAM_MISMATCH",
          check: "parity",
          kind: "fail",
          human:
            `Шов ${label}: стороны ${lengthA.toFixed(1)} мм и ${lengthB.toFixed(1)} мм — ` +
            `расхождение ${diff.toFixed(1)} мм больше допуска ${tolerances.pairedSeamsMm} мм. ` +
            "Деталь с такой разницей не сойдётся.",
          pieces,
          seamId: seam.id ?? null,
        },
      ];
    }
    return [];
  }

  const fraction = seam.declaredEaseFraction;
  if (fraction === null || fraction === undefined) {
    return [
      {
        code: "SEAM_UNVERIFIABLE",
        check: "parity",
        kind: "unverifiable",
        human:
          `Шов ${label}: шов с растяжением, но объявленная доля растяжения не названа — ` +
          "проверять нечего.",
        pieces,
        seamId: seam.id ?? null,
      },
    ];
  }
  const factor = mode === "eased" ? 1 - fraction : 1 + fraction;
  const diff = Math.abs(lengthA - lengthB * factor);
  if (diff > tolerances.pairedSeamsMm) {
    return [
      {
        code: "SEAM_MISMATCH",
        check: "parity",
        kind: "fail",
        human:
          `Шов ${label}: стороны ${lengthA.toFixed(1)} мм и ${lengthB.toFixed(1)} мм — ` +
          `ожидалось ${(lengthB * factor).toFixed(1)} мм (${mode === "eased" ? "растяжение" : "сборка"} ` +
          `${(fraction * 100).toFixed(0)} %), расхождение ${diff.toFixed(1)} мм ` +
          `больше допуска ${tolerances.pairedSeamsMm} мм.`,
        pieces,
        seamId: seam.id ?? null,
      },
    ];
  }
  return [];
}

/**
 * Пары надсечек: надсечка должна стоять напротив парной.
 *
 * Пара надсечек названа одинаково с обеих сторон шва; сравниваются расстояния
 * по дуге от соответствующего края ребра.
 *
 * Способ сверки зависит от происхождения шва:
 *
 * — **объявленный** шов: таблица соответствия говорит, с какого края ребра
 *   считать расстояние, и стороны сравниваются по дуге;
 * — **выведенный** шов: пары никто не объявлял, стороны ограничены общими
 *   точками конструкции, и пара надсечек стоит в одной точке. Её видно по
 *   координатам. Отсчёт по дуге от «начала ребра» здесь даёт сотни
 *   миллиметров там, где расхождения нет: сшиваемые рёбра обходятся навстречу
 *   друг другу, и «начало» у них разное.
 *
 * Допуск в обоих случаях один (бюджет `notchArcPosition`), и в обоих случаях
 * это миллиметры: у объявленного шва — к расстоянию по дуге, у выведенного — к
 * расстоянию между точками. Величина разная по смыслу, число одно.
 */
function checkNotchPairs(
  byId: Map<string, PatternPiece>,
  seam: SeamInterface,
  tolerances: SeamTolerances
): SeamGraphFinding[] {
  const label = seamName(seam);
  const pieces = [...new Set([...seam.edgesA, ...seam.edgesB].map((edge) => edge.piece))];

  if (!seam.correspondenceSource) {
    return [
      {
        code: "SEAM_UNVERIFIABLE",
        check: "notches",
        kind: "unverifiable",
        human:
          `Шов ${label}: нет источника соответствия точек шва — совпадение надсечек ` +
          "не проверялось.",
        pieces,
        seamId: seam.id ?? null,
      },
    ];
  }

  const notchesA = collectNotches(byId, seam.edgesA);
  const notchesB = collectNotches(byId, seam.edgesB);
  if (notchesA.length === 0 && notchesB.length === 0) return [];

  const tolerance = seam.notchToleranceMm ?? tolerances.notchArcMm;
  const findings: SeamGraphFinding[] = [];
  // Выведенный шов: пары надсечек никто не объявлял, и «с одной стороны» — не
  // дефект, а факт разметки поставщика (подкладка воротника, например, надсечек
  // не имеет вовсе). Такое — предупреждение: сверить детали по надсечке нельзя,
  // но и «детали сядут не с той стороны» сказать нельзя: пара не объявлена.
  const derived = seam.origin === "derived";

  if (notchesA.length === 0 || notchesB.length === 0) {
    findings.push({
      code: "NOTCH_PAIR",
      check: "notches",
      kind: derived ? "unverifiable" : "fail",
      human: derived
        ? `Шов ${label}: надсечки есть только с одной стороны (${notchesA.length} и ${notchesB.length}) — ` +
          "пара не объявлена, сверить детали по надсечке нельзя."
        : `Шов ${label}: надсечки есть только с одной стороны (${notchesA.length} и ${notchesB.length}) — ` +
          "детали сядут не с той стороны.",
      pieces,
      seamId: seam.id ?? null,
    });
    return findings;
  }

  for (const notchA of notchesA) {
    const partner = notchesB.find((notch) => notch.pair === notchA.pair);
    if (!partner) {
      findings.push({
        code: "NOTCH_PAIR",
        check: "notches",
        kind: derived ? "unverifiable" : "fail",
        human: derived
          ? `Шов ${label}: надсечка пары «${notchA.pair}» есть на ребре «${notchA.edge}», ` +
            "а парной надсечки на другой стороне шва нет — пара не объявлена."
          : `Шов ${label}: надсечка пары «${notchA.pair}» есть на ребре «${notchA.edge}», ` +
            "но парной надсечки на другой стороне шва нет.",
        pieces,
        seamId: seam.id ?? null,
      });
      continue;
    }
    const shift = derived
      ? pointShiftMm(byId, notchA, partner)
      : Math.abs(notchA.arcMm - partner.arcMm);
    if (shift === null) {
      // Точку надсечки построить не удалось: мерить нечем. Мера по дуге для
      // выведенного шва здесь не годится — она даёт сотни миллиметров на
      // заведомо совпадающих деталях, то есть ровно ту ложную тревогу, которую
      // починка и убирает.
      findings.push({
        code: "NOTCH_PAIR",
        check: "notches",
        kind: "unverifiable",
        human:
          `Шов ${label}: пара «${notchA.pair}» — сверить детали по надсечке нельзя: ` +
          "точка надсечки не строится по контуру детали.",
        pieces,
        seamId: seam.id ?? null,
      });
      continue;
    }
    if (shift > tolerance) {
      findings.push({
        code: "NOTCH_PAIR",
        check: "notches",
        kind: "fail",
        human: derived
          ? `Шов ${label}: пара «${notchA.pair}» — расхождение ${shift.toFixed(2)} мм ` +
            `(допуск ${tolerance.toFixed(2)} мм). Надсечки стоят не напротив друг друга.`
          : `Шов ${label}: пара «${notchA.pair}» — расхождение по дуге ${shift.toFixed(2)} мм ` +
            `(допуск ${tolerance.toFixed(2)} мм). Надсечки стоят не напротив друг друга.`,
        pieces,
        seamId: seam.id ?? null,
      });
    }
  }

  return findings;
}

/**
 * Расхождение пары надсечек по координатам, мм.
 *
 * Для выведенного шва это честная мера: стороны ограничены общими точками
 * конструкции, и пара надсечек стоит в одной точке — координаты совпадают.
 *
 * Мера требует, чтобы детали стояли в сборочном положении: у форм
 * поставщика они стоят (выкройка строится по общим точкам конструкции), а у
 * разнесённых по листу детальлей расстояние между надсечками ничего бы не
 * значило.
 *
 * Если точку построить не удалось (ребра нет в контуре), возвращается `null`:
 * мерить нечем, и подменять это мерой по дуге нельзя — она для выведенного
 * шва даёт сотни миллиметров там, где расхождения нет. На практике сюда не
 * дойти: шов, ссылающийся на несуществующее ребро, ловится раньше — как
 * висячий шов, — и до сверки надсечек не доходит. Но если дойдёт, сказать
 * «сверить нечем» честнее, чем выдать чужую меру за эту.
 */
function pointShiftMm(byId: Map<string, PatternPiece>, a: SideNotch, b: SideNotch): number | null {
  const pieceA = byId.get(a.piece);
  const pieceB = byId.get(b.piece);
  const pointA = pieceA ? pointOnEdge(pieceA, a.edge, a.t) : null;
  const pointB = pieceB ? pointOnEdge(pieceB, b.edge, b.t) : null;
  if (!pointA || !pointB) return null;
  return Math.hypot(pointA.x - pointB.x, pointA.y - pointB.y);
}

/**
 * Сторона объявленного шва: деталь и её рёбра.
 *
 * Рёбер может быть несколько: разрезанное ребро («waist», «waist#2») — это
 * один шов, и длина стороны складывается из кусков.
 */
export type DeclaredSeamSide = {
  /** Деталь стороны. */
  piece: PatternPiece;
  /** Рёбра стороны, по порядку объявления. */
  edges: string[];
};

/**
 * Пара объявленных швов: две стороны, которые сшиваются друг с другом.
 */
export type DeclaredSeamPair = {
  /** Базовое имя ребра — общее имя шва. */
  base: string;
  /** Первая сторона. */
  a: DeclaredSeamSide;
  /** Вторая сторона. */
  b: DeclaredSeamSide;
};

/**
 * Объявленные пары швов: единственный источник правды о том, что с чем сшивается.
 *
 * Пара — это **объявление**, а не совпадение имён. Проверка парности идёт по
 * `seamEdges` детали: ребро, которое рецепт назвал швом, и ребро с тем же
 * именем у другой детали, — это один шов.
 *
 * Почему не по совпадению имён: имя ребра — это подпись, а не приговор. Две
 * детали могут называть разные края одинаково («waist» на талии переда и на
 * талии спинки — разные края разных деталей), и сравнивать их длины —
 * значит сравнивать несравнимое. Именно так рождались ложные ошибки гейта 1:
 * каждая восьмая хорошая выкройка получала ошибку шва там, где шва нет.
 *
 * Пара образуется, когда одно базовое имя объявлено ровно двумя деталями. Три
 * и больше — не пара: такой шов (клин в круговой юбке, панель в клиньях) не
 * выражается парой, и молчать о нём честнее, чем сравнивать наугад.
 */
export function declaredSeamPairs(pieces: PatternPiece[]): DeclaredSeamPair[] {
  /** Базовое имя → деталь → её рёбра с этим именем. */
  const byBase = new Map<string, Map<string, DeclaredSeamSide>>();

  for (const piece of pieces) {
    for (const edgeName of piece.seamEdges ?? []) {
      const base = baseEdgeName(edgeName);
      const byPiece = byBase.get(base) ?? new Map<string, DeclaredSeamSide>();
      const existing = byPiece.get(piece.id);
      if (existing) existing.edges.push(edgeName);
      else byPiece.set(piece.id, { piece, edges: [edgeName] });
      byBase.set(base, byPiece);
    }
  }

  const pairs: DeclaredSeamPair[] = [];
  for (const [base, byPiece] of byBase) {
    if (byPiece.size !== 2) continue;
    const [a, b] = [...byPiece.values()];
    // Ребро объявлено швом, но в контуре его нет: пара не проверяема.
    if (!a.edges.every((edge) => hasEdge(a.piece, edge))) continue;
    if (!b.edges.every((edge) => hasEdge(b.piece, edge))) continue;
    pairs.push({ base, a, b });
  }

  return pairs;
}

/**
 * Генерирует граф швов из деталей собственной базы.
 *
 * Для наших рецептов нет таблицы соответствия поставщика, но детали имеют
 * `seamEdges` — имена рёбер, которые должны сшиваться. Пары собирает
 * `declaredSeamPairs`: единственное место, где решается, какие рёбра — шов.
 *
 * Источники норм:
 * - `declaredEaseMm` / `declaredEaseSource`: бюджет `pairedSeams` (гейт 1)
 * - `notchToleranceMm` / `notchToleranceSource`: бюджет `notchArcPosition` (CT-3)
 * - `correspondenceSource`: «recipe:edge-name-pairing» — парность по объявлению
 *
 * Это позволяет гейту 1 (SEAM_MISMATCH) работать и для собственной базы.
 */
export function generateSeamGraphFromPieces(
  pieces: PatternPiece[],
  tolerances?: SeamTolerances
): SeamInterface[] {
  const tol = tolerances ?? seamTolerances();

  return declaredSeamPairs(pieces).map((pair, index) => ({
    id: `auto-${pair.base}-${index + 1}`,
    edgesA: pair.a.edges.map((edge) => ({
      piece: pair.a.piece.id,
      edge,
      copies: pair.a.piece.onFold ? 2 : 1,
    })),
    edgesB: pair.b.edges.map((edge) => ({
      piece: pair.b.piece.id,
      edge,
      copies: pair.b.piece.onFold ? 2 : 1,
    })),
    declaredEaseMm: 0, // посадка равна 0 для обычных швов; прибавка считается в рецепте
    declaredEaseSource: "budget:pairedSeams",
    declaredEaseFraction: null,
    notchToleranceMm: tol.notchArcMm,
    notchToleranceSource: "budget:notchArcPosition",
    seamType: "plain",
    mode: "arc-length",
    correspondenceSource: "recipe:edge-name-pairing",
  }));
}
