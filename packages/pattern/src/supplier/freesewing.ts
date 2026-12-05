/// <reference path="./freesewing-modules.d.ts" />

import type {
  CapabilityMatrix,
  GeometryBundle,
  MappedMeasurements,
  MeasurementLoss,
  SupplierAdapter,
  SupplierHealth,
  SupplierProgram,
} from "@shveyka/core/supplier/contract";
import { CapabilityMatrixSchema, canonicalSettingsDigest } from "@shveyka/core/supplier/contract";
import { mapMeasurementsToFreesewing } from "@shveyka/core/supplier/measure-map";
import { readRegistry } from "@shveyka/core/registry/registry";
import type { Notch, PatternPiece, Point, Segment } from "@shveyka/core/pattern/contracts";

/**
 * Адаптер FreeSewing — первый поставщик формы (§2.2, §16.3).
 *
 * Закон раздела (§1.4-1): поставщик владеет формой, мы владеем смыслом. Мы
 * не правим чужую геометрию — мы переводим её в наш контракт детали, задаём
 * припуск (владелец один: мы), читаем опции обратно и честно перечисляем
 * то, чего не хватило.
 *
 * Что проверено на FreeSewing 4.10.2 (05.12.2026, прогон, не чтение):
 * — линия шва лежит в пути `seam`, а припуск рисует отдельный путь `sa`,
 *   и только если задан `sa`; по умолчанию припуска нет (FS-1);
 * — при `sa > 0` поставщик сам строит `saBase.offset(sa)` — второй владелец
 *   припуска, поэтому мы строим с `sa: 0` и считаем припуск сами (FS-14);
 * — опции в процентах НЕ срезаются до `min/max` начерно: при `chestEase: 5`
 *   (500 %) `absoluteOptions.chestEase` = 4500 мм (FS-4 в коде не подтвердился)
 *   — значит клампить обязаны мы, иначе одна опция даёт мусор;
 * — смысл мерок груди подменяет plugin-bust, но только если включён
 *   `draftForHighBust` И задана `highBust` И НЕ задана `bust`; мы всегда
 *   передаём `bust` явно, поэтому подмены не происходит (FS-5);
 * — обязательные мерки шаблона лежат в `patternConfig.measurements`;
 * — надсечки — это snippets с `def: "notch"`, долевая — макрос
 *   `__macro_grainline_*`, линия сгиба — макрос `__macro_cutonfold_*`.
 */

/** Точка в системе координат FreeSewing. */
type FsPoint = { x: number; y: number };

/** Операция пути FreeSewing. */
type FsOp = {
  type: "move" | "line" | "curve" | "close" | "noop";
  to?: FsPoint;
  cp1?: FsPoint;
  cp2?: FsPoint;
};

/** Путь FreeSewing. */
type FsPath = {
  ops?: FsOp[];
  hidden?: boolean;
  attributes?: { as?: () => Record<string, string> };
};

/** Сниппет FreeSewing (надсечка, логотип). */
type FsSnippet = { def?: string; anchor?: FsPoint };

/** Данные детали после построения. */
type FsPartData = {
  paths?: Record<string, FsPath>;
  snippets?: Record<string, FsSnippet>;
  hidden?: boolean;
};

/** Конструктор шаблона FreeSewing. */
export type FsDesign = {
  new (sets: Record<string, unknown>): FsPattern;
  patternConfig?: {
    measurements?: string[];
    optionalMeasurements?: string[];
    options?: Record<string, { pct?: number; min?: number; max?: number }>;
  };
};

type FsPattern = {
  draft(): FsDrafted;
};

type FsDrafted = {
  parts?: Record<string, Record<string, FsPartData>>;
  settings?: Array<{
    options?: Record<string, number>;
    absoluteOptions?: Record<string, number | null>;
  }>;
};

/** Шаблон в нашем каталоге поставщиков. */
export type FreesewingTemplate = {
  /** Идентификатор шаблона: «brian», «jaeger», «bent». */
  id: string;
  /** Название для человека. */
  label: string;
  /**
   * Класс изделия в нашем словаре.
   *
   * `block` — корпусной блок (мерочный каркас), а не изделие: именно такой
   * шаблон FreeSewing называется «body block». Путать его с изделием нельзя:
   * блок — это основа, из которой потом строят изделие.
   */
  garmentClass: "shirt" | "jacket" | "pants" | "block";
  /** Загрузчик шаблона. */
  load: () => Promise<FsDesign>;
};

/**
 * Каталог шаблонов FreeSewing.
 *
 * Список маленький и явный: подключение нового шаблона — это решение с
 * лицензионной и методической проверкой, а не автозагрузка из npm.
 */
export const FREESEWING_TEMPLATES: FreesewingTemplate[] = [
  {
    id: "brian",
    label: "Рубашка (Brian)",
    garmentClass: "shirt",
    load: async () => (await import("@freesewing/brian")).Brian as unknown as FsDesign,
  },
  {
    id: "jaeger",
    label: "Жакет (Jaeger)",
    garmentClass: "jacket",
    load: async () => (await import("@freesewing/jaeger")).Jaeger as unknown as FsDesign,
  },
  {
    id: "bent",
    // Bent — это не брюки: такого шаблона у FreeSewing нет. «Bent body
    // block» — корпусной блок (мерочный каркас мужской сорочки) с
    // двухдетальным рукавом, собранный на деталях Brian с другими опциями
    // (проверено по исходнику пакета @freesewing/bent 4.10.2, 05.12.2026).
    // Название «Брюки» было нашей ошибкой — исправлено в решении 72.
    label: "Корпусной блок (Bent)",
    garmentClass: "block",
    load: async () => (await import("@freesewing/bent")).Bent as unknown as FsDesign,
  },
];

/** Шаблон по идентификатору. */
export function freesewingTemplate(id: string): FreesewingTemplate | undefined {
  return FREESEWING_TEMPLATES.find((t) => t.id === id);
}

/** Загруженный шаблон: конструктор и его конфигурация. */
export type LoadedFreesewingTemplate = {
  id: string;
  label: string;
  garmentClass: FreesewingTemplate["garmentClass"];
  /** Конструктор шаблона FreeSewing. */
  design: FsDesign;
};

/**
 * Загрузка шаблонов с их конструкторами.
 *
 * Нужна измерителю возможностей: он строит шаблон сам, с теми настройками,
 * которые проверяет (припуск, разворот, подмена мерок), — а не через
 * адаптер, который эти настройки нарочно фиксирует.
 */
export async function loadFreesewingTemplates(): Promise<LoadedFreesewingTemplate[]> {
  const loaded: LoadedFreesewingTemplate[] = [];
  for (const template of FREESEWING_TEMPLATES) {
    loaded.push({
      id: template.id,
      label: template.label,
      garmentClass: template.garmentClass,
      design: await template.load(),
    });
  }
  return loaded;
}

/**
 * Допуски потерь точности из реестра бюджетов.
 *
 * Числа норм живут в `registry/budgets.json` (таблица `measure-map`), а код
 * ссылается на строки (§17.4): иначе допуск потерянной точности оказался бы
 * в двух местах сразу.
 */
function measureTolerances(): Record<string, number> {
  const budgets = readRegistry<{ norms: Record<string, { value?: unknown }> }>("budgets.json");
  const result: Record<string, number> = {};
  for (const [key, entry] of Object.entries(budgets.norms ?? {})) {
    if (!key.startsWith("measureMap")) continue;
    if (typeof entry.value === "number") result[key] = entry.value;
  }
  return result;
}

/**
 * Соответствие надсечек: какая надсечка с какой сшивается.
 *
 * FreeSewing не строит граф швов: в дизайне есть только надсечки, и какая
 * из них парная — знает сам дизайн. Совпадение имён не годится: надсечка
 * «armholePitchNotch» есть и на переда, и на спинке, но сшиваются они не
 * друг с другом, а с окатом рукава. Поэтому соответствие задаётся таблицей
 * по шаблонам; пустая таблица даёт честный статус «интерфейсы не выведены»,
 * а не выдуманный граф.
 */
export type NotchCorrespondence = {
  /** Надсечка на первом шаблоне детали. */
  notch: string;
  /** Деталь-партнёр: идентификатор детали у поставщика. */
  partner: string;
  /** Надсечка на партнёре. */
  partnerNotch: string;
  /**
   * Имя пары шва в нашем словаре.
   *
   * У поставщика имена надсечек несимметричны: на рукаве это `frontNotch` и
   * `backNotch`, на проймах — `armholePitchNotch` с обеих сторон. Для графа
   * швов нужен общий смысловой идентификатор пары, иначе проверка «надсечки
   * совпадают» сравнивает несравнимое.
   */
  pair: string;
};

/**
 * Таблица соответствия по шаблонам.
 *
 * Заполнение проверено по исходникам дизайна (05.12.2026): у рукава рубашки
 * Brian надсечки `frontNotch` и `backNotch` садятся на проймы переда и
 * спинки, а те надсечки на проймах называются `armholePitchNotch`.
 */
export const FREESEWING_NOTCH_CORRESPONDENCE: Record<string, NotchCorrespondence[]> = {
  brian: [
    {
      notch: "frontNotch",
      partner: "brian.front",
      partnerNotch: "armholePitchNotch",
      pair: "armhole-front",
    },
    {
      notch: "backNotch",
      partner: "brian.back",
      partnerNotch: "armholePitchNotch",
      pair: "armhole-back",
    },
  ],
};

/**
 * Карточка поставщика из реестра: версия и digest зафиксированного пакета.
 *
 * Digest берётся из реестра, а не вычисляется на лету: версия поставщика —
 * часть нашего продукта (§1.4-3), и она меняется только через протокол
 * решений.
 */
function supplierCard(): { version: string | null; digest: string | null } | undefined {
  const registry = readRegistry<{
    suppliers: Array<{ id: string; version: string | null; digest?: string | null }>;
  }>("suppliers.json");
  const card = registry.suppliers.find((supplier) => supplier.id === "freesewing");
  return card ? { version: card.version, digest: card.digest ?? null } : undefined;
}

// ============================================================================
// ГЕОМЕТРИЯ: перевод путей FreeSewing в наш контракт
// ============================================================================

/** Допуск совпадения точек, миллиметры. */
const POINT_TOLERANCE_MM = 0.05;

/** Точки пути в порядке обхода. */
function pathPoints(path: FsPath): FsPoint[] {
  const points: FsPoint[] = [];
  for (const op of path.ops ?? []) {
    if (op.type === "move" && op.to) points.push(op.to);
    else if ((op.type === "line" || op.type === "curve") && op.to) points.push(op.to);
  }
  return points;
}

/** Операции пути в наши сегменты. */
function opsToSegments(path: FsPath): Segment[] {
  const segments: Segment[] = [];
  let current: Point | null = null;
  let start: Point | null = null;
  for (const op of path.ops ?? []) {
    if (op.type === "move" && op.to) {
      current = op.to;
      start = op.to;
      continue;
    }
    if (!current) continue;
    if (op.type === "line" && op.to) {
      segments.push({ kind: "line", a: current, b: op.to });
      current = op.to;
      continue;
    }
    if (op.type === "curve" && op.to && op.cp1 && op.cp2) {
      segments.push({ kind: "bezier", a: current, c1: op.cp1, c2: op.cp2, b: op.to });
      current = op.to;
      continue;
    }
    if (op.type === "close" && start) {
      // Замыкающий отрезок у поставщика бывает нулевой длины: путь уже пришёл
      // в свою первую точку, и `close` добавляет вырожденное ребро. Такое
      // ребро ломает построение припуска: на вырожденной вершине линия
      // припуска «схлопывается» и пересекает сама себя (измерено 05.12.2026,
      // FS-19: пять деталей жакета Jaeger — стойка воротника, карман, подкладка
      // кармана, внутренний карман и его обтачка).
      if (distance(current, start) > POINT_TOLERANCE_MM) {
        segments.push({ kind: "line", a: current, b: start });
      }
      current = start;
    }
  }
  return segments;
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Начало сегмента: у дуги — точка на окружности. */
function segmentStart(segment: Segment): Point {
  if (segment.kind === "arc") {
    return {
      x: segment.center.x + segment.r * Math.cos(segment.from),
      y: segment.center.y + segment.r * Math.sin(segment.from),
    };
  }
  return segment.a;
}

/** Конец сегмента: у дуги — точка на окружности. */
function segmentEnd(segment: Segment): Point {
  if (segment.kind === "arc") {
    return {
      x: segment.center.x + segment.r * Math.cos(segment.to),
      y: segment.center.y + segment.r * Math.sin(segment.to),
    };
  }
  return segment.b;
}

/** Расстояние от точки до отрезка. */
function distanceToSegment(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq === 0) return distance(point, a);
  let t = ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSq;
  t = Math.min(Math.max(t, 0), 1);
  return distance(point, { x: a.x + t * dx, y: a.y + t * dy });
}

/**
 * Промежуточные точки кривой.
 *
 * Шаг выбран плотным: по этим точкам ищется положение надсечки, и при
 * редкой сетке расстояние до «ближайшей точки» оказывается в несколько
 * миллиметров — надсечка уходит с ребра, и шов не находится.
 */
function segmentSamples(segment: Segment, steps = 160): Point[] {
  if (segment.kind === "line") return [segment.a, segment.b];
  if (segment.kind === "bezier") {
    const out: Point[] = [];
    for (let i = 0; i <= steps; i++) {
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
  const out: Point[] = [];
  const stepsArc = Math.max(8, Math.ceil((Math.abs(segment.to - segment.from) / Math.PI) * 60));
  for (let i = 0; i <= stepsArc; i++) {
    const angle = segment.from + ((segment.to - segment.from) * i) / stepsArc;
    out.push({
      x: segment.center.x + segment.r * Math.cos(angle),
      y: segment.center.y + segment.r * Math.sin(angle),
    });
  }
  return out;
}

/** Точки и длины рёбер контура: по имени ребра — ломаная с накопленной длиной. */
function edgePolylines(
  segments: Segment[]
): Map<string, { points: Point[]; cumulative: number[] }> {
  const map = new Map<string, { points: Point[]; cumulative: number[] }>();
  for (const segment of segments) {
    if (!segment.name) continue;
    const samples = segmentSamples(segment);
    const entry = map.get(segment.name) ?? { points: [], cumulative: [] };
    const startIndex = entry.points.length === 0 ? 0 : 1;
    for (let i = startIndex; i < samples.length; i++) {
      const previous = entry.points[entry.points.length - 1];
      const walked = previous
        ? entry.cumulative[entry.cumulative.length - 1] + distance(previous, samples[i])
        : 0;
      entry.points.push(samples[i]);
      entry.cumulative.push(walked);
    }
    map.set(segment.name, entry);
  }
  return map;
}

/** Название ребра в нашем словаре по названию у поставщика. */
const EDGE_NAME_MAP: Record<string, string> = {
  waist: "waist",
  frontArmhole: "armhole-front",
  backArmhole: "armhole-back",
  sleevecap: "sleeveCap",
  frontCollar: "neck-front",
  backCollar: "neck-back",
};

/** Имя ребра в нашем словаре: переводим известные, остальные оставляем как есть. */
function ourEdgeName(supplierName: string): string {
  return EDGE_NAME_MAP[supplierName] ?? supplierName;
}

/** Имя детали в нашем словаре классов. */
function pieceClassFor(supplierPartName: string): PatternPiece["pieceClass"] | undefined {
  const tail = supplierPartName.split(".").slice(1).join(".");
  const table: Record<
    string,
    {
      klass: NonNullable<PatternPiece["pieceClass"]>["klass"];
      part?: "upper" | "under" | "left" | "right" | "stand" | "fall";
    }
  > = {
    front: { klass: "body-front" },
    back: { klass: "body-back" },
    sleeve: { klass: "sleeve" },
    collar: { klass: "collar" },
    collarStand: { klass: "collar-stand" },
    frontFacing: { klass: "facing" },
    backFacing: { klass: "facing" },
    frontLining: { klass: "lining" },
    backLining: { klass: "lining" },
    pocket: { klass: "pocket" },
    cuff: { klass: "cuff" },
    placket: { klass: "placket" },
    waistband: { klass: "waistband" },
    // Двухдетальный рукав (Bent): верхняя и нижняя часть.
    topsleeve: { klass: "sleeve" },
    undersleeve: { klass: "sleeve" },
  };
  const found = table[tail];
  if (!found) return undefined;
  return { ...found, key: tail };
}

/** Название детали для человека. */
function pieceName(supplierPartName: string): string {
  const tail = supplierPartName.split(".").slice(1).join(".");
  const table: Record<string, string> = {
    front: "Перед",
    back: "Спинка",
    sleeve: "Рукав",
    collar: "Воротник",
    collarStand: "Стойка воротника",
    underCollar: "Подкладка воротника",
    frontFacing: "Подборт переда",
    backFacing: "Подборт спинки",
    frontLining: "Подкладка переда",
    backLining: "Подкладка спинки",
    pocket: "Карман",
    pocketLining: "Подкладка кармана",
    chestPocketWelt: "Обтачка нагрудного кармана",
    chestPocketBag: "Мешок нагрудного кармана",
    topSleeve: "Верхняя часть рукава",
    underSleeve: "Нижняя часть рукава",
    // Двухдетальный рукав (Bent) — имена деталей у поставщика строчные.
    topsleeve: "Верхняя часть рукава",
    undersleeve: "Нижняя часть рукава",
  };
  return table[tail] ?? tail;
}

/** Деталь, собранная из данных FreeSewing. */
type ConvertedPiece = {
  piece: PatternPiece;
  /** Пары надсечек, через которые выводится граф швов. */
  notchPairs: Array<{ pair: string; edge: string }>;
};

/**
 * Перевод детали FreeSewing в наш контракт.
 *
 * Линия шва — путь `seam`. Остальные пути детали разбираются по геометрии:
 * если концы пути совпадают с вершинами контура, это имя ребра контура;
 * если концы лежат на контуре, но не в вершинах — внутренняя линия
 * (линия груди, линия талии). Всё остальное — вспомогательная геометрия
 * построения, и в выдачу не попадает.
 *
 * Идентификатор детали — с именем шаблона впереди: у поставщика идентификаторы
 * деталей не уникальны между шаблонами (Bent собран на деталях Brian, поэтому
 * его детали называются `brian.front` и `brian.back` — те же имена, что у
 * рубашки Brian). Без префикса два разных изделия делили бы один ключ.
 */
function convertPart(
  templateId: string,
  supplierPartName: string,
  data: FsPartData,
  seamAllowanceMm: number,
  warnings: string[],
  pairNames: Map<string, string>
): ConvertedPiece | null {
  const paths = data.paths ?? {};
  const seamPath = paths["seam"];
  if (!seamPath) {
    warnings.push(`Деталь «${supplierPartName}»: нет пути линии шва (seam) — деталь пропущена`);
    return null;
  }

  const segments = opsToSegments(seamPath);
  if (segments.length === 0) {
    warnings.push(`Деталь «${supplierPartName}»: линия шва пуста — деталь пропущена`);
    return null;
  }

  // Замыкание контура. FreeSewing рисует линию шва незамкнутой и закрывает её
  // сам в рендерере; в нашем контракте контур детали обязан быть замкнутым
  // (гейт 6). Недостающая сторона у этих шаблонов — плечевой шов, то есть
  // прямая между последней и первой вершиной.
  const firstStart = segmentStart(segments[0]);
  const lastEnd = segmentEnd(segments[segments.length - 1]);
  if (distance(firstStart, lastEnd) > POINT_TOLERANCE_MM) {
    segments.push({ kind: "line", a: lastEnd, b: firstStart });
    warnings.push(
      `Деталь «${supplierPartName}»: линия шва у поставщика разомкнута — замкнули прямой стороной ` +
        `(${distance(lastEnd, firstStart).toFixed(1)} мм)`
    );
  }

  // Вершины контура: начало и концы сегментов.
  const vertices: Point[] = [];
  for (const segment of segments) vertices.push(segmentStart(segment));
  vertices.push(segmentEnd(segments[segments.length - 1]));

  /** Имя ребра по индексу вершины. */
  const findVertex = (point: Point): number =>
    vertices.findIndex((v) => distance(v, point) <= POINT_TOLERANCE_MM);

  const internalLines: Array<{ from: Point; to: Point; kind?: string }> = [];
  const foldPaths: FsPath[] = [];
  const grainPaths: FsPath[] = [];

  for (const [pathName, path] of Object.entries(paths)) {
    if (pathName === "seam" || pathName === "saBase" || pathName === "sa") continue;
    if (pathName.startsWith("__macro_grainline")) {
      grainPaths.push(path);
      continue;
    }
    if (pathName.startsWith("__macro_cutonfold")) {
      foldPaths.push(path);
      continue;
    }
    if (pathName.startsWith("__macro_")) continue;

    const points = pathPoints(path);
    if (points.length < 2) continue;
    const from = points[0];
    const to = points[points.length - 1];

    const fromIndex = findVertex(from);
    const toIndex = findVertex(to);
    if (fromIndex >= 0 && toIndex >= 0 && fromIndex !== toIndex) {
      // Путь совпадает с участком контура: это имя ребра.
      //
      // Сегмент i идёт от вершины i к вершине i+1, поэтому путь от вершины
      // `from` до вершины `to` закрывает сегменты from…to-1 по кругу. Сдвиг на
      // одно ребро здесь означал бы, что имя достаётся не тому участку, а
      // надсечки на нём перестают находиться.
      const name = ourEdgeName(pathName);
      const count = segments.length;
      let index = fromIndex;
      for (let step = 0; step < count; step++) {
        const segment = segments[index];
        if (!segment.name) segment.name = name;
        index = (index + 1) % count;
        if (index === toIndex) break;
      }
      continue;
    }

    // Внутренняя линия: концы лежат на контуре, но не в вершинах.
    const onContour = (point: Point): boolean =>
      segments.some(
        (segment) =>
          distanceToSegment(point, segmentStart(segment), segmentEnd(segment)) <= POINT_TOLERANCE_MM
      );
    if (onContour(from) && onContour(to)) {
      internalLines.push({ from, to, kind: pathName });
    }
  }

  // Долевая: макрос, если он есть, иначе — перпендикуляр к линии талии.
  //
  // Талия у рубашки — не ребро контура, а внутренняя линия, поэтому ищем её
  // и там, и там: долевая должна быть перпендикулярна именно ей.
  let grain: { from: Point; to: Point };
  if (grainPaths.length > 0) {
    const grainPoints = pathPoints(grainPaths[0]);
    grain = { from: grainPoints[0], to: grainPoints[grainPoints.length - 1] };
  } else {
    const waistEdge = segments.find((segment) => segment.name === "waist");
    const waistLine = waistEdge
      ? { from: segmentStart(waistEdge), to: segmentEnd(waistEdge) }
      : internalLines.find((line) => line.kind === "waist");
    if (waistLine) {
      // Перпендикуляр к талии: наш смысловой слой, форма остаётся поставщика.
      const mid: Point = {
        x: (waistLine.from.x + waistLine.to.x) / 2,
        y: (waistLine.from.y + waistLine.to.y) / 2,
      };
      const dx = waistLine.to.x - waistLine.from.x;
      const dy = waistLine.to.y - waistLine.from.y;
      const length = Math.hypot(dx, dy) || 1;
      const half = 30;
      grain = {
        from: { x: mid.x - (dy / length) * half, y: mid.y + (dx / length) * half },
        to: { x: mid.x + (dy / length) * half, y: mid.y - (dx / length) * half },
      };
      warnings.push(
        `Деталь «${supplierPartName}»: долевая не нарисована поставщиком — построена перпендикулярно линии талии`
      );
    } else {
      const first = segments[0];
      grain = { from: segmentStart(first), to: segmentEnd(first) };
      warnings.push(
        `Деталь «${supplierPartName}»: долевая не задана — взята первая сторона контура`
      );
    }
  }

  // Линия сгиба.
  let foldLine: { from: Point; to: Point } | undefined;
  if (foldPaths.length > 0) {
    const foldPoints = pathPoints(foldPaths[0]);
    foldLine = { from: foldPoints[0], to: foldPoints[foldPoints.length - 1] };
  }

  // Надсечки: сниппеты с def «notch».
  const polylines = edgePolylines(segments);
  const notches: Notch[] = [];
  const notchPairs: Array<{ pair: string; edge: string }> = [];
  for (const [snippetName, snippet] of Object.entries(data.snippets ?? {})) {
    // У поставщика два вида надсечек: «notch» и «bnotch» (задний шов
    // переда). Оба — надсечки, и обе надо перенести.
    if (snippet.def !== "notch" && snippet.def !== "bnotch") continue;
    if (!snippet.anchor) continue;
    let bestEdge: string | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    let bestShare = 0;
    for (const [edgeName, polyline] of polylines) {
      const total = polyline.cumulative[polyline.cumulative.length - 1] ?? 0;
      if (total <= 0) continue;
      for (let i = 0; i < polyline.points.length; i++) {
        const delta = distance(polyline.points[i], snippet.anchor);
        if (delta < bestDistance) {
          bestDistance = delta;
          bestEdge = edgeName;
          bestShare = polyline.cumulative[i] / total;
        }
      }
    }
    if (!bestEdge || bestDistance > 1) {
      warnings.push(
        `Деталь «${supplierPartName}»: надсечка «${snippetName}» не нашла ребро (ближе ${bestDistance.toFixed(2)} мм) — пропущена`
      );
      continue;
    }
    notches.push({ edge: bestEdge, t: bestShare, pair: pairNames.get(snippetName) ?? snippetName });
    notchPairs.push({ pair: pairNames.get(snippetName) ?? snippetName, edge: bestEdge });
  }

  const piece: PatternPiece = {
    id: `${templateId}:${supplierPartName}`,
    name: pieceName(supplierPartName),
    outline: segments,
    seamAllowance: { mm: seamAllowanceMm },
    grain,
    notches,
    darts: [],
    cutCount: 1,
    onFold: Boolean(foldLine),
    pieceNumber: 0,
    recipeRef: null,
    ...(foldLine ? { foldLine } : {}),
    ...(internalLines.length > 0 ? { internalLines } : {}),
    ...(pieceClassFor(supplierPartName) ? { pieceClass: pieceClassFor(supplierPartName) } : {}),
  };

  return { piece, notchPairs };
}

// ============================================================================
// АДАПТЕР
// ============================================================================

/** Описание шаблона, загруженного вместе с его конструктором. */
type LoadedTemplate = {
  template: FreesewingTemplate;
  design: FsDesign;
};

/**
 * Создание адаптера FreeSewing.
 *
 * Шаблоны грузятся заранее: список обязательных мерок нужен уже при
 * сопоставлении мерок, а он лежит в конфигурации шаблона.
 */
export async function createFreesewingAdapter(): Promise<SupplierAdapter> {
  const loaded: LoadedTemplate[] = [];
  for (const template of FREESEWING_TEMPLATES) {
    loaded.push({ template, design: await template.load() });
  }

  const byId = new Map(loaded.map((item) => [item.template.id, item]));
  const durations: number[] = [];

  /** Опции шаблона с их диапазонами. */
  const optionDefs = (
    design: FsDesign
  ): Record<string, { pct?: number; min?: number; max?: number }> =>
    design.patternConfig?.options ?? {};

  /**
   * Кламп опции по диапазону самого шаблона.
   *
   * FreeSewing 4.10.2 диапазоны не применяет: опция `chestEase: 5` (500 %)
   * даёт припуск 4500 мм. Значит границы держим мы — иначе одна опция
   * превращает выкройку в мусор, не ловя его ни одна проверка.
   */
  const clampOption = (
    design: FsDesign,
    name: string,
    requested: number
  ): { effective: number; clamped: boolean } => {
    const definition = optionDefs(design)[name];
    if (!definition || definition.min === undefined || definition.max === undefined) {
      return { effective: requested, clamped: false };
    }
    const min = definition.min / 100;
    const max = definition.max / 100;
    const effective = Math.min(Math.max(requested, min), max);
    return { effective, clamped: Math.abs(effective - requested) > 1e-9 };
  };

  const adapter: SupplierAdapter = {
    id: "freesewing",
    version: supplierCard()?.version ?? "4.10.2",
    digest: supplierCard()?.digest ?? "unverified",
    licenseCode: "MIT",
    licenseData: "NOASSERTION",

    capabilities(): CapabilityMatrix {
      const parsed = CapabilityMatrixSchema.safeParse(readRegistry<unknown>("capabilities.json"));
      if (!parsed.success) {
        // Матрица не прочитана — заявлять ничего нельзя (гейт 24).
        return {
          generator: "scripts/capability-probe.ts",
          probedAt: null,
          status: "unprobed",
          suppliers: {},
        };
      }
      return parsed.data;
    },

    mapMeasurements(measurements, program): MappedMeasurements {
      const base = mapMeasurementsToFreesewing(measurements, measureTolerances());
      const mapped: Record<string, number> = { ...base.mapped };
      const lossy: MeasurementLoss[] = [...base.lossy];

      if (!program) {
        return { mapped, unmapped: [], derived: base.derived, lossy };
      }

      const entry = byId.get(program.templateId);
      if (!entry) {
        return {
          mapped,
          unmapped: [`__unknown_template:${program.templateId}`],
          derived: base.derived,
          lossy,
        };
      }

      const required = entry.design.patternConfig?.measurements ?? [];
      const optional = entry.design.patternConfig?.optionalMeasurements ?? [];

      // Мерки, уже приведённые в словарь поставщика, берём как есть: у
      // FreeSewing свой словарь обхватов, и форма студии должна со временем
      // научиться его спрашивать (см. решение 71: словарь мерок расширяется).
      for (const key of [...required, ...optional]) {
        if (mapped[key] !== undefined) continue;
        const direct = measurements[key];
        if (typeof direct !== "number" || !Number.isFinite(direct)) continue;
        mapped[key] = direct;
        lossy.push({
          from: key,
          to: key,
          kind: "direction",
          detail: `Мерка «${key}» взята в словаре поставщика без перевода: нашего соответствия нет`,
        });
      }

      const unmapped: string[] = [];
      for (const key of required) {
        if (mapped[key] !== undefined) continue;
        if (base.derived.includes(key)) continue;
        unmapped.push(key);
      }
      for (const key of optional) {
        if (mapped[key] === undefined) {
          lossy.push({
            from: key,
            to: key,
            kind: "missing",
            detail: `Мерка «${key}» у шаблона необязательная, но не задана: дизайн может строиться иначе`,
          });
        }
      }
      return { mapped, unmapped, derived: base.derived, lossy };
    },

    compile(program: SupplierProgram, mapped: MappedMeasurements): GeometryBundle {
      const entry = byId.get(program.templateId);
      if (!entry) {
        throw new Error(`Неизвестный шаблон FreeSewing: ${program.templateId}`);
      }
      if (mapped.unmapped.length > 0) {
        throw new Error(
          `Не хватает мерок для шаблона ${program.templateId}: ${mapped.unmapped.join(", ")}`
        );
      }

      const warnings: string[] = [];
      const design = entry.design;

      // Опции: кламим сами по диапазонам шаблона.
      const options: Record<string, number> = {};
      const achievedOptions: Record<string, number> = {};
      for (const [name, requested] of Object.entries(program.options)) {
        const { effective, clamped } = clampOption(design, name, requested);
        options[name] = effective;
        achievedOptions[name] = effective;
        if (clamped) {
          warnings.push(
            `Опция «${name}»: просили ${requested}, шаблон допускает ` +
              `${optionDefs(design)[name]?.min}%…${optionDefs(design)[name]?.max}% — срезано до ${effective}`
          );
        }
      }

      const started = Date.now();
      const pattern = new design({
        measurements: mapped.mapped,
        options,
        units: "mm",
        // Припуск — наш (FS-1, FS-14): у поставщика он по умолчанию отсутствует.
        sa: 0,
        // Раскладка — наша (FS-9).
        layout: false,
        // Все детали комплекта, а не только видимые зависимости.
        complete: true,
        // Долевая и припуск рисуются нашими средствами.
        expand: true,
      });
      const drafted = pattern.draft();
      durations.push(Date.now() - started);

      const setParts: Record<string, FsPartData> = drafted.parts?.[0] ?? {};
      const pieces: PatternPiece[] = [];
      /** Индекс надсечек по смысловой паре шва: пара → детали и рёбра. */
      const notchIndex = new Map<string, Array<{ pieceId: string; edge: string }>>();
      const links = FREESEWING_NOTCH_CORRESPONDENCE[program.templateId] ?? [];

      /**
       * Имена пар надсечек для одной детали.
       *
       * У поставщика имена несимметричны, поэтому смысловое имя пары берётся
       * из таблицы соответствия, а не из имени сниппета.
       */
      const pairNamesFor = (pieceId: string): Map<string, string> => {
        const map = new Map<string, string>();
        for (const link of links) {
          if (link.partner === pieceId) map.set(link.partnerNotch, link.pair);
          else map.set(link.notch, link.pair);
        }
        return map;
      };

      for (const [partName, partData] of Object.entries(setParts)) {
        // Скрытые детали — зависимости построения, а не детали раскроя.
        if (partData.hidden) continue;
        const converted = convertPart(
          program.templateId,
          partName,
          partData,
          program.seamAllowanceMm,
          warnings,
          pairNamesFor(partName)
        );
        if (!converted) continue;
        converted.piece.pieceNumber = pieces.length + 1;
        pieces.push(converted.piece);
        for (const pair of converted.notchPairs) {
          const entries = notchIndex.get(pair.pair) ?? [];
          entries.push({ pieceId: converted.piece.id, edge: pair.edge });
          notchIndex.set(pair.pair, entries);
        }
      }

      /**
       * Граф швов: по смысловым парам надсечек.
       *
       * Прибавку объявить нечем — источника нет: у дизайна нет параметра
       * посадки оката, а наши таблицы прибавок описывают наши изделия. Поэтому
       * такие интерфейсы получают статус `unverifiable`, а не `pass`:
       * проверка парности без заявленной прибавки не проверяет ничего.
       */
      const seams: GeometryBundle["seams"] = [];
      for (const [pair, entries] of notchIndex) {
        if (entries.length !== 2) {
          warnings.push(
            `Шов «${pair}»: надсечка попала на ${entries.length} деталей вместо двух — интерфейс не выведен`
          );
          continue;
        }
        seams.push({
          edgeA: { piece: entries[0].pieceId, edge: entries[0].edge },
          edgeB: { piece: entries[1].pieceId, edge: entries[1].edge },
          declaredEaseMm: 0,
          declaredEaseSource: null,
          // Соответствия точек шва у поставщика нет: пары надсечек взяты из
          // таблицы соответствия, а не из геометрии.
          correspondenceSource: null,
          seamType: "plain",
          mode: "arc-length",
        });
      }

      return {
        pieces,
        seams,
        // Припуск считаем мы: у поставщика он по умолчанию отсутствует.
        allowanceOwner: "own",
        provenance: {
          supplierId: "freesewing",
          supplierVersion: "4.10.2",
          supplierDigest: adapter.digest,
          baseProgramId: program.templateId,
          // Дайджест покрывает весь вход: мерки и применённые опции целиком
          // (FS-15). Хэш одной мерки не покрыл бы multisets, где разные детали
          // строятся разными мерками.
          settingsDigest: canonicalSettingsDigest({
            programId: program.templateId,
            measurements: mapped.mapped,
            options,
          }),
          delta: program.options,
          status: "corpus",
          attribution: `Основа: FreeSewing ${entry.template.label} v4.10.2, MIT, мерки ваши`,
        },
        achievedOptions,
        warnings,
      };
    },

    health(): SupplierHealth {
      const sorted = [...durations].sort((a, b) => a - b);
      const p95 =
        sorted.length > 0
          ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]
          : 0;
      return { ok: durations.length > 0, p95ms: p95, coldStartMs: durations[0] ?? 0 };
    },
  };

  return adapter;
}
