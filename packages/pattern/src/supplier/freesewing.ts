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
import {
  distanceToSegment,
  flattenSegment,
  projectOnSegment,
  segmentLength,
} from "../geometry/path";
import { nearestSegmentDistance, translateEdgeNames, type SupplierNamedPath } from "./edges";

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
  garmentClass:
    | "shirt"
    | "jacket"
    | "pants"
    | "block"
    | "sweater"
    | "top"
    | "vest"
    | "skirt"
    | "overalls";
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
  {
    // Ширина итерации 2: каталог FreeSewing 4.10.2 — 73 дизайна, и мы
    // берём из них те, что дают разные классы изделий. Брючные блоки нужны,
    // чтобы ширина измерялась не только на рубашках и жакетах.
    id: "titan",
    label: "Брючный блок (Titan)",
    garmentClass: "pants",
    load: async () => (await import("@freesewing/titan")).Titan as unknown as FsDesign,
  },
  {
    id: "cornelius",
    label: "Велосипедные брюки (Cornelius)",
    garmentClass: "pants",
    load: async () => (await import("@freesewing/cornelius")).Cornelius as unknown as FsDesign,
  },
  {
    id: "shelly",
    label: "Рубашка с реглином (Shelly)",
    garmentClass: "shirt",
    load: async () => (await import("@freesewing/shelly")).Shelly as unknown as FsDesign,
  },
  {
    id: "toni",
    label: "Приталенный топ (Toni)",
    garmentClass: "shirt",
    load: async () => (await import("@freesewing/toni")).Toni as unknown as FsDesign,
  },
  {
    // Каталог растёт по классам изделий, а не по числу шаблонов: пока в
    // мерках поставщика не измерены разные тела, измерять нечего. Свитер,
    // футболка, жилет, юбка и комбинезон добавляют классы, которых у нас
    // не было (проверено по описаниям пакетов 4.10.2 в npm, 05.12.2026).
    id: "sven",
    label: "Свитер (Sven)",
    garmentClass: "sweater",
    load: async () => (await import("@freesewing/sven")).Sven as unknown as FsDesign,
  },
  {
    id: "teagan",
    label: "Футболка (Teagan)",
    garmentClass: "top",
    load: async () => (await import("@freesewing/teagan")).Teagan as unknown as FsDesign,
  },
  {
    id: "wahid",
    label: "Жилет (Wahid)",
    garmentClass: "vest",
    load: async () => (await import("@freesewing/wahid")).Wahid as unknown as FsDesign,
  },
  {
    id: "sarah",
    label: "Юбка (Sarah)",
    garmentClass: "skirt",
    load: async () => (await import("@freesewing/sarah")).Sarah as unknown as FsDesign,
  },
  {
    id: "opal",
    label: "Комбинезон (Opal)",
    garmentClass: "overalls",
    load: async () => (await import("@freesewing/opal")).Opal as unknown as FsDesign,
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

/**
 * Допуск, в котором надсечка считается лежащей на ребре, миллиметры.
 *
 * Надсечка у поставщика может стоять чуть в стороне от контура: у FreeSewing
 * она рисуется короткой чертой от точки, и сама точка прижата к линии шва.
 * Полмиллиметра — щедро, но меньше расстояния до любой соседней линии: иначе
 * метка на внутренней линии приклеилась бы к ребру.
 */
const NOTCH_ON_EDGE_TOLERANCE_MM = 0.5;

/**
 * Расстояние от точки до контура детали.
 *
 * Считается точно, до самой кривой: грубая оценка «по хорде» на длинной
 * стороне расходилась с истиной на миллиметры, и надсечка на контуре
 * объявлялась лежащей в стороне от него.
 */
function nearestContourDistance(segments: Segment[], point: Point): number {
  let best = Number.POSITIVE_INFINITY;
  for (const segment of segments) {
    const delta = distanceToSegment(segment, point);
    if (delta < best) best = delta;
  }
  return best;
}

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

/**
 * Построительные пути поставщика — ребрами не считаются.
 *
 * У FreeSewing рядом с настоящими рёбрами лежат служебные пути: линия разреза
 * (`pathToSplit`) и её половины (`split1`, `split2`). Они лежат на контуре и
 * по геометрии от ребра не отличаются — отличаются только именем.
 *
 * Проверено измерением (FreeSewing 4.10.2, 05.12.2026, эталоное тело): линия
 * разреза перекрывает контур детали на 52 % — это пересечение, а не ребро.
 * Если считать её ребром, в отчёте появляется ребро с бессмысленным именем и
 * ложная долевая на нём.
 */
const FREESEWING_CONSTRUCTION_PATHS = ["pathToSplit", "split1", "split2"] as const;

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

/**
 * Согласование существительного с числом.
 *
 * Отчёт читает человек: «1 надсечка», «2 надсечки», «5 надсечек». Написанное
 * «1 надсечек» выглядит как ошибка, и доверия к отчёту после этого меньше.
 */
function countWord(count: number, one: string, few: string, many: string): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  if (mod100 >= 11 && mod100 <= 14) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

/** Слово «деталь» в нужном числе. */
function pieceWord(count: number): string {
  return countWord(count, "деталь", "детали", "деталей");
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

/** Именованное ребро детали: его сегменты и длины. */
type NamedEdge = {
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
 * Ребро — это один или несколько сегментов с одинаковым именем: у поставщика
 * длинная сторона может состоять из нескольких отрезков. Надсечка привязывается
 * к ребру целиком, поэтому доли считаются от начала ребра, а не от начала
 * сегмента.
 */
function collectNamedEdges(segments: Segment[]): NamedEdge[] {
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

/**
 * Длина дуги от начала сегмента до точки на нём.
 *
 * Для прямой — точное произведение; для кривой — по развёрнутой ломаной:
 * ошибка на порядок допуска сериализации, а не миллиметры.
 */
function arcLengthAt(segment: Segment, point: Point): number {
  if (segment.kind === "line") {
    const length = segmentLength(segment);
    return length * projectOnSegment(segment, point).t;
  }
  const flat = flattenSegment(segment, 0.02);
  let walked = 0;
  let best = Number.POSITIVE_INFINITY;
  let bestLength = 0;
  for (let i = 0; i < flat.length; i++) {
    if (i > 0) walked += Math.hypot(flat[i].x - flat[i - 1].x, flat[i].y - flat[i - 1].y);
    const delta = Math.hypot(flat[i].x - point.x, flat[i].y - point.y);
    if (delta < best) {
      best = delta;
      bestLength = walked;
    }
  }
  return bestLength;
}

/**
 * Где на ребре лежит точка: доля длины ребра и расстояние до него.
 */
function shareOnEdge(edge: NamedEdge, point: Point): { share: number; distance: number } {
  let best = { distance: Number.POSITIVE_INFINITY, share: 0 };
  let before = 0;
  for (let i = 0; i < edge.segments.length; i++) {
    const projection = projectOnSegment(edge.segments[i], point);
    if (projection.distance < best.distance) {
      best = {
        distance: projection.distance,
        share:
          edge.total > 0
            ? (before + arcLengthAt(edge.segments[i], projection.point)) / edge.total
            : 0,
      };
    }
    before += edge.lengths[i];
  }
  return best;
}

/**
 * Именованные пути детали — кандидаты в рёбра контура.
 *
 * У поставщика контур собран одним путём `seam`, а смысловые пути лежат
 * рядом отдельными объектами. Имена рёбер даются по геометрии: путь,
 * закрывающий сегмент контура, называет его (см. `supplier/edges.ts`).
 */
function collectNamedPaths(paths: Record<string, FsPath>): SupplierNamedPath[] {
  const named: SupplierNamedPath[] = [];
  for (const [pathName, path] of Object.entries(paths)) {
    if (pathName === "seam" || pathName === "saBase" || pathName === "sa") continue;
    if (pathName.startsWith("__macro_")) continue;
    const pathSegments = opsToSegments(path);
    if (pathSegments.length === 0) continue;
    named.push({ name: pathName, segments: pathSegments });
  }
  return named;
}

/** Деталь, собранная из данных FreeSewing. */
type ConvertedPiece = {
  /** Имя детали у поставщика: «brian.front». */
  partName: string;
  piece: PatternPiece;
  /** Надсечки поставщика: привязываются к рёбрам после наследования имён. */
  notchSnippets: NotchSnippet[];
  /**
   * Внутренние линии детали — полной геометрией.
   *
   * В контракте детали внутренние линии хранятся отрезком (начало, конец),
   * а у поставщика они бывают кривыми: обтачка кармана — дуга. Для ответа на
   * вопрос «лежит ли надсечка на внутренней линии» нужна настоящая кривая,
   * иначе расстояние считается до хорды и метка не узнаётся.
   */
  internalSegments: Segment[];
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
/**
 * Что удалось сделать с деталью поставщика.
 *
 * Три исхода, и их нельзя смешивать:
 *
 * — `piece` — деталь прочитана;
 * — `empty` — поставщик сам ничего не нарисовал (деталь за выключенной
 *   опцией: у Cornelius «legbandKeystone» рисуется только при
 *   `cuffStyle: keystone`, иначе часть пустая);
 * — `unreadable` — деталь у поставщика есть, а прочитать её нечем: контур
 *   лежит не в пути `seam` и не в пути `outline`. Это потеря детали, и
 *   комплект с такой потерей не выдаётся.
 */
type ConvertOutcome =
  | { kind: "piece"; value: ConvertedPiece }
  | { kind: "empty" }
  | { kind: "unreadable" };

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
  warnings: string[]
): ConvertOutcome {
  const paths = data.paths ?? {};
  /**
   * Контур детали.
   *
   * У большинства дизайнов он лежит в пути `seam`. Часть дизайнов собирает
   * контур иначе: у Toni (пакет 4.10.2, `src/utils.mjs`, функция
   * `buildOutlinePaths`) контур называется `outline`, а зеркальная половина —
   * `mirroredOutline`. Проверено по исходникам 05.12.2026.
   */
  const contourPath = paths["seam"] ?? paths["outline"];
  if (!contourPath) {
    const named = Object.keys(paths).filter((name) => !name.startsWith("__macro_"));
    if (named.length === 0) {
      // Деталь пустая: поставщик не нарисовал её в этой сборке (опция выключена).
      warnings.push(
        `Деталь «${supplierPartName}»: поставщик не нарисовал её в этой сборке — деталь пустая`
      );
      return { kind: "empty" };
    }
    warnings.push(
      `Деталь «${supplierPartName}»: нет пути линии шва (seam) и контура (outline) — ` +
        `деталь пропущена, пути [${named.join(", ")}]`
    );
    return { kind: "unreadable" };
  }

  let segments = opsToSegments(contourPath);
  if (segments.length === 0) {
    warnings.push(`Деталь «${supplierPartName}»: линия шва пуста — деталь пропущена`);
    return { kind: "unreadable" };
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

  const internalLines: Array<{ from: Point; to: Point; kind?: string }> = [];
  /** Внутренние линии полной геометрией: нужны, чтобы отличить метку от шовного знака. */
  const internalPathSegments: Segment[] = [];
  const foldPaths: FsPath[] = [];
  const grainPaths: FsPath[] = [];

  // Служебные пути (долевая, линия сгиба) — отдельно от рёбер.
  for (const [pathName, path] of Object.entries(paths)) {
    if (pathName.startsWith("__macro_grainline")) grainPaths.push(path);
    else if (pathName.startsWith("__macro_cutonfold")) foldPaths.push(path);
  }

  const namedPaths = collectNamedPaths(paths);

  const translation = translateEdgeNames(segments, namedPaths, {
    ignore: FREESEWING_CONSTRUCTION_PATHS,
  });
  segments = translation.outline;

  // Внутренние линии детали: линия груди, линия талии. Они не часть контура,
  // но по ним считается долевая и они нужны человеку.
  for (const path of namedPaths) {
    if (!translation.internal.includes(path.name)) continue;
    internalLines.push({
      from: segmentStart(path.segments[0]),
      to: segmentEnd(path.segments[path.segments.length - 1]),
      kind: path.name,
    });
    internalPathSegments.push(...path.segments);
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

  // Надсечки поставщика собираем отдельно: привязать их к ребру можно
  // только после того, как итоговые имена рёбер известны, — а они становятся
  // известны после наследования имён (см. `inheritEdgeNames`).
  const notchSnippets: NotchSnippet[] = [];
  for (const [snippetName, snippet] of Object.entries(data.snippets ?? {})) {
    // У поставщика два вида надсечек: «notch» и «bnotch» (задний шов
    // переда). Оба — надсечки, и обе надо перенести.
    if (snippet.def !== "notch" && snippet.def !== "bnotch") continue;
    if (!snippet.anchor) continue;
    notchSnippets.push({ name: snippetName, anchor: snippet.anchor });
  }

  const piece: PatternPiece = {
    id: `${templateId}:${supplierPartName}`,
    name: pieceName(supplierPartName),
    outline: segments,
    seamAllowance: { mm: seamAllowanceMm },
    grain,
    notches: [],
    darts: [],
    cutCount: 1,
    onFold: Boolean(foldLine),
    pieceNumber: 0,
    recipeRef: null,
    ...(foldLine ? { foldLine } : {}),
    ...(internalLines.length > 0 ? { internalLines } : {}),
    ...(pieceClassFor(supplierPartName) ? { pieceClass: pieceClassFor(supplierPartName) } : {}),
  };

  return {
    kind: "piece",
    value: {
      partName: supplierPartName,
      piece,
      notchSnippets,
      internalSegments: internalPathSegments,
    },
  };
}

/**
 * Надсечка поставщика: имя сниппета и точка на детали.
 */
type NotchSnippet = {
  /** Имя сниппета: «armholePitch-notch». */
  name: string;
  /** Точка, к которой надсечка привязана. */
  anchor: Point;
};

/**
 * Привязка надсечек к рёбрам детали.
 *
 * Разделение смыслов:
 *
 * — надсечка на контуре — шовный знак: она привязывается к именованному
 *   ребру и попадает в граф швов;
 * — надсечка на внутренней линии — метка (обтачка кармана, линия расклада
 *   кармана): шовным знаком она не является, и в граф швов не попадает.
 *   Если принять её за шовный знак, в графе появится интерфейс, которого на
 *   изделии нет, и человек будет искать несуществующий шов.
 */
function attachNotches(
  piece: PatternPiece,
  snippets: NotchSnippet[],
  internalSegments: Segment[],
  pairNames: Map<string, string>,
  warnings: string[]
): Array<{ pair: string; edge: string; paired: boolean }> {
  const edges = collectNamedEdges(piece.outline);
  const notches: Notch[] = [];
  const notchPairs: Array<{ pair: string; edge: string; paired: boolean }> = [];
  /** Метки на внутренних линиях: в шов не идут, в отчёт — идут. */
  const labels: string[] = [];
  /** Надсечки, которым не нашлось ребра: их имена и расстояния. */
  const orphans: Array<{ name: string; distance: number }> = [];

  for (const snippet of snippets) {
    const anchor = snippet.anchor;

    // Сначала смотрим, не метка ли это: точка на внутренней линии детали.
    const toContour = nearestContourDistance(piece.outline, anchor);
    const toInternal = nearestSegmentDistance(internalSegments, anchor);
    if (toInternal <= NOTCH_ON_EDGE_TOLERANCE_MM && toContour > NOTCH_ON_EDGE_TOLERANCE_MM) {
      labels.push(snippet.name);
      continue;
    }

    // Ищем ближайшее именованное ребро: надсечка привязывается к ребру по
    // имени, а не по номеру сегмента.
    let bestEdge: string | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    let bestShare = 0;
    for (const edge of edges) {
      const found = shareOnEdge(edge, anchor);
      if (found.distance < bestDistance) {
        bestDistance = found.distance;
        bestEdge = edge.name;
        bestShare = found.share;
      }
    }
    if (!bestEdge || bestDistance > NOTCH_ON_EDGE_TOLERANCE_MM) {
      orphans.push({ name: snippet.name, distance: bestDistance });
      continue;
    }
    // Пара шва берётся только из таблицы соответствия.
    //
    // Одинаковое имя надсечки у двух деталей ещё не значит, что эти детали
    // сшиваются: у FreeSewing «armholePitch» стоит и на переда, и на спинке,
    // а сшиваются они с рукавом. Если пары выводить по совпадению имён, в
    // графе появляется шов, которого в изделии нет: человек будет искать
    // несуществующий шов, а комплект макета укажет ему неверный порядок сборки.
    // Поэтому без записи в таблице пара не выводится вовсе — остаётся честный
    // статус «интерфейсы не выведены».
    const mapped = pairNames.get(snippet.name);
    const pair = mapped ?? snippet.name;
    notches.push({ edge: bestEdge, t: bestShare, pair });
    notchPairs.push({ pair, edge: bestEdge, paired: mapped !== undefined });
  }

  if (labels.length > 0) {
    warnings.push(
      `Деталь «${piece.name}»: ${countWord(labels.length, "метка", "метки", "меток")} на внутренних линиях ` +
        `(${labels.join(", ")}) — шовными знаками не считаются`
    );
  }
  if (orphans.length > 0) {
    // Одно сообщение на деталь, а не по одному на надсечку: иначе отчёт
    // превращается в список, где не видно главного — что часть надсечек
    // выпала из-за отсутствия имён у рёбер.
    const named = edges.length > 0;
    const nearest = named ? Math.min(...orphans.map((orphan) => orphan.distance)) : null;
    warnings.push(
      `Деталь «${piece.name}»: ${countWord(orphans.length, "надсечка", "надсечки", "надсечек")} без ребра ` +
        `(${orphans.map((orphan) => orphan.name).join(", ")}) — ` +
        (named
          ? `ближайшее ребро в ${nearest?.toFixed(1)} мм, рёбра детали без смысловых имён`
          : "у детали нет ни одного ребра с смысловым именем")
    );
  }

  piece.notches = notches;
  return notchPairs;
}

/**
 * Наследование имён рёбер: готовая деталь против базовой.
 *
 * FreeSewing собирает сложные детали из базовых: жакет — это переработанная
 * рубашка. Если ребро готовой детали геометрически совпадает с именованным
 * ребром базы, имя наследуется — по геометрии, а не по догадке.
 *
 * Имена берутся из всех деталей набора, включая скрытые: скрытые детали —
 * это база, и смысловые имена («пройма переда», «горловина переда») лежат
 * именно в ней. Видимые детали набора — это уже переработанные версии, и
 * собственных имён у них почти нет.
 *
 * Проверено измерением на FreeSewing 4.10.2 (05.12.2026): пройма спинки
 * жакета совпадает с проймой базовой рубашки на 100 %, а перед жакета — уже
 * переработан (вытачка и подрезка бока), и имя не наследуется: совпадения
 * нет даже частичного.
 */
function inheritEdgeNames(pieces: PatternPiece[], candidates: SupplierNamedPath[]): void {
  if (candidates.length === 0) return;
  for (const piece of pieces) {
    if (piece.outline.every((segment) => segment.name)) continue;
    const translation = translateEdgeNames(piece.outline, candidates, { onlyUnnamed: true });
    piece.outline = translation.outline;
  }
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
      /** Собранные детали: их надсечки привязываются после наследования имён. */
      const convertedParts: ConvertedPiece[] = [];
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

      const droppedParts: string[] = [];
      for (const [partName, partData] of Object.entries(setParts)) {
        // Скрытые детали — зависимости построения, а не детали раскроя.
        if (partData.hidden) continue;
        const outcome = convertPart(
          program.templateId,
          partName,
          partData,
          program.seamAllowanceMm,
          warnings
        );
        if (outcome.kind === "empty") continue;
        if (outcome.kind === "unreadable") {
          // Деталь есть у поставщика, а прочитать её нечем: комплект неполон.
          droppedParts.push(partName);
          continue;
        }
        const converted = outcome.value;
        converted.piece.pieceNumber = pieces.length + 1;
        pieces.push(converted.piece);
        convertedParts.push(converted);
      }

      // Наследование имён рёбер: готовая деталь против базовой (см.
      // `inheritEdgeNames`). После этого известны итоговые имена рёбер, и
      // только теперь надсечки можно привязать к ребру по имени.
      const inherited: SupplierNamedPath[] = [];
      for (const [, partData] of Object.entries(setParts)) {
        const seamPath = partData.paths?.["seam"];
        if (!seamPath) continue;
        const own = opsToSegments(seamPath);
        if (own.length === 0) continue;
        const translation = translateEdgeNames(own, collectNamedPaths(partData.paths ?? {}), {
          ignore: FREESEWING_CONSTRUCTION_PATHS,
        });
        for (const segment of translation.outline) {
          if (!segment.name) continue;
          inherited.push({ name: segment.name, ourName: segment.name, segments: [segment] });
        }
      }
      inheritEdgeNames(pieces, inherited);

      for (const converted of convertedParts) {
        const pairs = attachNotches(
          converted.piece,
          converted.notchSnippets,
          converted.internalSegments,
          pairNamesFor(converted.partName),
          warnings
        );
        for (const pair of pairs) {
          // Пара без записи в таблице соответствия швом не является: надсечка
          // остаётся меткой на детали, но интерфейс из неё не выводится.
          if (!pair.paired) continue;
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
      if (links.length === 0) {
        // Таблицы соответствия для этой основы нет — значит, пары швов не
        // выводятся вовсе. Это честный статус, а не пустой граф: порядок
        // сборки по такой форме берётся из инструкции дизайна.
        warnings.push(
          `Основа «${program.templateId}»: пары швов не выведены — таблица соответствия ` +
            `надсечек для этой основы не заполнена, поэтому порядок сборки по ней мы не утверждаем`
        );
      }
      for (const [pair, entries] of notchIndex) {
        if (entries.length !== 2) {
          warnings.push(
            `Шов «${pair}»: надсечка попала на ${entries.length} ${pieceWord(entries.length)} вместо двух — интерфейс не выведен`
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
        droppedParts,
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
