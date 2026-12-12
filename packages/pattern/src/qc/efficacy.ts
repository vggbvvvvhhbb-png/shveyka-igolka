import type { DesignSpec, PatternPiece, Point } from "@shveyka/core/pattern/contracts";
import { resizeEdgeInPiece } from "@shveyka/core/supplier/mutation";

import manifestJson from "../../../../registry/manifest.json";
import { buildPatternSet } from "../build";
import { ownDesigns, BASE_MEASUREMENTS } from "../designs/catalogue";
import { baseEdgeName } from "../geometry/split";
import { segmentLength, segmentPointAt } from "../geometry/path";
import {
  MUTATION_CATALOG,
  GATE_DEMOTE_BELOW_DR,
  GATE_DR_MIN,
  GATE_FPR_MAX,
  GATE_MIN_INJECTIONS,
  ALLOWANCE_NECK_MIN_SEPARATION_SAMPLES,
  ALLOWANCE_NECK_POINT_EPSILON_MM,
} from "../norms";
import { runQc } from "./index";
import { readRegistry } from "@shveyka/core/registry/paths";

/** Читает норму из реестра бюджетов с фолбэком. */
function budgetNorm(name: string, fallback: number): number {
  try {
    const budgets = readRegistry<{ norms: Record<string, { value?: unknown }> }>("budgets.json");
    const value = budgets.norms[name]?.value;
    return typeof value === "number" && Number.isFinite(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Прогон gate-efficacy (§8.6).
 *
 * Вопрос, на который отвечает этот файл: «сколько дефектов система
 * качества реально ловит?». Пока этого числа не было, у нас были зелёные
 * тесты и гейты — и мусор на выходе. Зелёный CI ничего не значит, если
 * неизвестно, какие дефекты он ловит.
 *
 * Метод: заведомо хорошие выкройки (якоря) кладём под мутации из каталога
 * §8.6 и смотрим, какой гейт сработал.
 *
 * - **DR (detection rate)** — доля мутаций, которые поймал нужный гейт.
 * - **FPR (false positive rate)** — доля заведомо хороших якорей, на которых
 *   гейт сработал впустую.
 *
 * Честная часть методики: при малом числе инъекций на класс вывод о DR
 * нельзя делать: это шум, а не измерение. Поэтому результат с малой
 * выборкой получает статус `provisional`, а авто-понижение гейта до `metric`
 * (DR < 0.5) применяется только когда инъекций хватает для вывода. Иначе мы
 * понизили бы рабочий гейт по случайности.
 *
 * Вторая честная часть: якорь, у которого нужный гейт срабатывает и без
 * мутации, в знаменатель DR не входит: поймать то, что сработало и так, —
 * не заслуга контролёра. Такой якорь считается ложным срабатыванием (FPR).
 *
 * Третья часть: мутация, которую никто не поймал, — это слепое пятно
 * системы, и оно попадает в отчёт как факт, а не как «ошибка прогона».
 */

const manifest = manifestJson;

/** Якорь: заведомо хорошая выкройка для замера. */
export type Anchor = {
  id: string;
  label: string;
  spec: DesignSpec;
  measurements: Record<string, number>;
};

/** Мутация: подложенный дефект. */
export type Mutation = {
  id: string;
  label: string;
  /** Гейт каталога §8.1, который должен поймать дефект. */
  gate: number | null;
  /** Код проверки, который ожидается. */
  expectedCode: string | null;
  /** Мутация зафиксирована, но её гейт ещё не реализован — измерить нечем. */
  notMeasured?: string;
  apply: (pieces: PatternPiece[]) => PatternPiece[];
};

/* ── Якоря ────────────────────────────────────────────────────────────────── */

/**
 * Профили мерок: одна фигура — много якорей.
 *
 * Один и тот же рецепт при разных мерках даёт разные выкройки: разная
 * геометрия, разные пары рёбер, разные места, где дефект может проявиться.
 * Пока якорь был один на рецепт, выборка DR зависела от одной фигуры, а
 * часть гейтов (посадка оката, кривые горловины) набирала инъекции только
 * на одном-двух изделиях — и n не дотягивал до норматива.
 *
 * Профили отличаются не только размером: у «длинного торса» другая длина
 * корпуса, у «широких бёдер» — другой обхват. Это разные формы, а не
 * масштаб одной и той же.
 *
 * Мерки Pivnick (в дюймах, из книги) не трогаются: это константы метода, а
 * не размер тела. Якоря с одинаковым содержимым (один и тот же рецепт при
 * одинаковых мерках) отбрасываются по хэшу — иначе одна и та же выкройка
 * считалась бы за несколько независимых наблюдений.
 */
export const MEASUREMENT_PROFILES: {
  id: string;
  label: string;
  measurements: Record<string, number>;
}[] = [
  { id: "base", label: "опорная фигура", measurements: { ...BASE_MEASUREMENTS } },
  {
    id: "small",
    label: "меньшая фигура",
    measurements: {
      ...BASE_MEASUREMENTS,
      height: 1620,
      bust: 840,
      waist: 640,
      hip: 900,
      backLength: 400,
      backWidth: 360,
      shoulderLength: 122,
      armholeDepth: 198,
      neckGirth: 340,
      armGirth: 300,
      underarmLength: 188,
    },
  },
  {
    id: "large",
    label: "большая фигура",
    measurements: {
      ...BASE_MEASUREMENTS,
      height: 1780,
      bust: 960,
      waist: 780,
      hip: 1060,
      backLength: 440,
      backWidth: 400,
      shoulderLength: 138,
      armholeDepth: 222,
      neckGirth: 380,
      armGirth: 340,
      underarmLength: 212,
    },
  },
  {
    id: "long-torso",
    label: "длинный торс",
    measurements: {
      ...BASE_MEASUREMENTS,
      backLength: 470,
      waistToKnee: 540,
      trouserFrontLength: 1080,
      trouserKneeLength: 680,
    },
  },
  {
    id: "short-torso",
    label: "короткий торс",
    measurements: {
      ...BASE_MEASUREMENTS,
      backLength: 380,
      waistToKnee: 430,
      trouserFrontLength: 960,
      trouserKneeLength: 570,
    },
  },
  {
    id: "wide-hip",
    label: "широкие бёдра",
    measurements: {
      ...BASE_MEASUREMENTS,
      hip: 1070,
      trouserBottomWidth: 420,
    },
  },
];

/**
 * Якоря: изделия нашей базы при разных мерках.
 *
 * Один и тот же перечень изделий, что и в пакетном рендере
 * (`designs/catalogue`): изделие, которое там проверяется, здесь
 * измеряется, и наоборот.
 *
 * Якоря с одинаковым содержимым отбрасываются: один и тот же рецепт при
 * одинаковых мерках — это одна выкройка, и считать её дважды — значит
 * измерять одну точку два раза.
 */
export const ANCHORS: Anchor[] = (() => {
  const seen = new Set<string>();
  const anchors: Anchor[] = [];
  for (const design of ownDesigns()) {
    for (const profile of MEASUREMENT_PROFILES) {
      const anchor: Anchor = {
        id: `${design.id}@${profile.id}`,
        label: `${design.label} (${profile.label})`,
        spec: design.spec,
        measurements: profile.measurements,
      };
      const hash = anchorHash(anchor);
      if (seen.has(hash)) continue;
      seen.add(hash);
      anchors.push(anchor);
    }
  }
  return anchors;
})();

/**
 * Хэш содержимого якоря.
 *
 * Это `generationHash` якоря в смысле конституции (§5.6): хэш канонической
 * программы и мерок. По нему якорь кладётся в кэш собранных выкроек: тот
 * же якорь — тот же хэш, другой якорь — другой хэш, и кэш не может
 * отдать чужую выкройку.
 */
export function anchorHash(anchor: Anchor): string {
  const canonical = canonicalJson({ spec: anchor.spec, measurements: anchor.measurements });
  let hash = 0x811c9dc5;
  for (let index = 0; index < canonical.length; index += 1) {
    hash ^= canonical.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

/** Канонический JSON: ключи по алфавиту, порядок не значит. */
function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([first], [second]) => (first < second ? -1 : first > second ? 1 : 0));
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(",")}}`;
}

/** Строит детали якоря. */
export function buildAnchor(anchor: Anchor): PatternPiece[] {
  return buildPatternSet({ spec: anchor.spec, measurements: anchor.measurements }).pieces;
}

/** Якорь, готовый к замеру: детали собраны, отпечаток посчитан. */
export type PreparedAnchor = {
  anchor: Anchor;
  pieces: PatternPiece[];
  fingerprint: string;
  /** Хэш содержимого: ключ кэша собранных якорей. */
  hash: string;
};

/**
 * Готовит якоря к замеру: собирает выкройки и считает их отпечатки.
 *
 * Сборка — самая дорогая часть якоря, поэтому она вынесена отдельно от
 * замера: ночной стенд кладёт собранные якоря в кэш по `generationHash` и
 * берёт их оттуда, а не собирает заново.
 *
 * Изделия, которые не собрались, возвращаются отдельно: якоря нет, и честнее
 * сказать об этом, чем считать его пустым и портить среднее.
 */
export function prepareAnchors(
  anchors: Anchor[] = ANCHORS,
  load?: (anchor: Anchor, hash: string) => PatternPiece[] | null
): {
  prepared: PreparedAnchor[];
  skipped: string[];
} {
  const prepared: PreparedAnchor[] = [];
  const skipped: string[] = [];
  for (const anchor of anchors) {
    try {
      const hash = anchorHash(anchor);
      const cached = load?.(anchor, hash) ?? null;
      const pieces = cached ?? buildAnchor(anchor);
      prepared.push({
        anchor,
        pieces,
        fingerprint: piecesFingerprint(pieces),
        hash,
      });
    } catch {
      skipped.push(anchor.id);
    }
  }
  return { prepared, skipped };
}

/**
 * Отпечаток деталей: изменила ли мутация якорь.
 *
 * Отпечаток — по контуру, припуску, вытачкам, надсечкам и долевой: это всё,
 * чем оперирует контролёр. Считается FNV-1a по строке, поэтому сравнение
 * двух наборов деталей стоит дешевле, чем их разбор.
 *
 * Смысл отпечатка: мутация, которая ничего не изменила, дефект не подложила.
 * Такая пара не должна попадать в знаменатель DR — иначе измеряется не гейт,
 * а применимость мутации к этому изделию.
 */
export function piecesFingerprint(pieces: PatternPiece[]): string {
  let hash = 0x811c9dc5;
  const push = (text: string) => {
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
  };
  for (const piece of pieces) {
    push(piece.id);
    push(`|${piece.outline.length}|`);
    for (const segment of piece.outline) {
      push(segment.kind);
      if (segment.kind === "line") {
        push(`${segment.a.x},${segment.a.y},${segment.b.x},${segment.b.y}`);
      } else if (segment.kind === "arc") {
        push(`${segment.center.x},${segment.center.y},${segment.r},${segment.from},${segment.to}`);
      } else {
        push(
          `${segment.a.x},${segment.a.y},${segment.c1.x},${segment.c1.y},` +
            `${segment.c2.x},${segment.c2.y},${segment.b.x},${segment.b.y}`
        );
      }
      push(`:${segment.name ?? ""};`);
    }
    push(JSON.stringify(piece.seamAllowance));
    push(JSON.stringify(piece.darts));
    push(JSON.stringify(piece.notches));
    push(JSON.stringify(piece.grain));
  }
  return hash.toString(16);
}

/* ── Инструменты мутаций ──────────────────────────────────────────────────── */

/** Точка, повёрнутая вокруг центра на угол в градусах. */
function rotate(point: Point, center: Point, degrees: number): Point {
  const rad = (degrees * Math.PI) / 180;
  const dx = point.x - center.x;
  const dy = point.y - center.y;
  return {
    x: center.x + dx * Math.cos(rad) - dy * Math.sin(rad),
    y: center.y + dx * Math.sin(rad) + dy * Math.cos(rad),
  };
}

/** Точка, отражённая по вертикали. */
function mirrorX(point: Point): Point {
  return { x: -point.x, y: point.y };
}

/** Начало сегмента контура: у дуги оно считается по центру и углу. */
function segmentStart(segment: PatternPiece["outline"][number]): Point {
  if (segment.kind === "arc") {
    return {
      x: segment.center.x + segment.r * Math.cos(segment.from),
      y: segment.center.y + segment.r * Math.sin(segment.from),
    };
  }
  return segment.a;
}

/** Заменяет координаты точек отрезка (для зеркала и масштаба). */
function mapSegment(
  segment: PatternPiece["outline"][number],
  fn: (point: Point) => Point
): PatternPiece["outline"][number] {
  if (segment.kind === "line") return { ...segment, a: fn(segment.a), b: fn(segment.b) };
  if (segment.kind === "bezier") {
    return {
      ...segment,
      a: fn(segment.a),
      c1: fn(segment.c1),
      c2: fn(segment.c2),
      b: fn(segment.b),
    };
  }
  return { ...segment, center: fn(segment.center) };
}

/**
 * Имя ребра, которое есть хотя бы у двух деталей.
 *
 * Парность проверяется по именам рёбер: ребро, которое есть у одной детали,
 * ни с чем не сшивается, и его длину сравнивать не с чем.
 */
function pairedEdgeName(pieces: PatternPiece[]): string | null {
  // Ребро → множество деталей, где оно есть. Парным считается ребро, которое
  // есть больше чем у одной детали: с одиночным ребром сравнивать нечего, а
  // число «больше одной» — это свойство парности, а не допуск, поэтому оно и
  // живёт здесь, в структуре данных, а не в реестре норм.
  const owners = new Map<string, Set<string>>();
  for (const piece of pieces) {
    const seen = new Set<string>();
    for (const segment of piece.outline) {
      if (!segment.name) continue;
      const base = baseEdgeName(segment.name);
      if (seen.has(base)) continue;
      seen.add(base);
      const set = owners.get(base) ?? new Set<string>();
      set.add(piece.id);
      owners.set(base, set);
    }
  }
  for (const [name, set] of owners) {
    if (set.size > 1) return name;
  }
  return null;
}

/** Меняет длину ребра у детали: `deltaMm` положителен — длиннее. */
function resizeEdge(pieces: PatternPiece[], edge: string, deltaMm: number): PatternPiece[] {
  return pieces.map((piece) => {
    if (!piece.outline.some((segment) => segment.name === edge)) return piece;
    const copy: PatternPiece = {
      ...piece,
      outline: piece.outline.map((segment) => ({ ...segment })),
    };
    try {
      resizeEdgeInPiece(copy, edge, deltaMm);
    } catch {
      // Ребра нет или оно слишком короткое: мутация не применилась, и изделие
      // остаётся как было — так считать инъекцию нельзя.
      return piece;
    }
    return copy;
  });
}

/**
 * Меняет длину ребра у ОДНОЙ детали — той, где ребро встречается первой.
 *
 * Разница между парными швами появляется, когда одну сторону меняют, а
 * вторую оставляют. Если менять ребро у всех деталей сразу, то и шов
 * переда, и шов спинки меняются одинаково — расхождения не появляется, и
 * измерять нечего. Поэтому для проверки парности ребро трогают у одной
 * детали.
 */
function resizeEdgeInOnePiece(
  pieces: PatternPiece[],
  edge: string,
  deltaMm: number
): PatternPiece[] {
  const owner = pieces.find((piece) => piece.outline.some((segment) => segment.name === edge));
  if (!owner) return pieces;
  return pieces.map((piece) => {
    if (piece.id !== owner.id) return piece;
    const copy: PatternPiece = {
      ...piece,
      outline: piece.outline.map((segment) => ({ ...segment })),
    };
    try {
      resizeEdgeInPiece(copy, edge, deltaMm);
    } catch {
      return piece;
    }
    return copy;
  });
}

/**
 * Масштабирует ВСЕ припуски детали: и общий, и те, что заданы по рёбрам.
 *
 * Общий припуск без рёберных — половина правды: у юбки-солнца припуск по
 * талии 10 мм, по низу 30 мм, и умножение только общего припуска такую
 * деталь не трогает. Дефект «припуск стал шире» затрагивает все рёбра.
 */
function scaleAllowances(piece: PatternPiece, factor: number): PatternPiece {
  const perEdge = piece.seamAllowance.perEdge ?? {};
  const scaled: Record<string, number> = {};
  for (const [name, value] of Object.entries(perEdge)) scaled[name] = value * factor;
  return {
    ...piece,
    seamAllowance: { ...piece.seamAllowance, mm: piece.seamAllowance.mm * factor, perEdge: scaled },
  };
}

/** Задаёт ВСЕ припуски детали одним числом: и общий, и по рёбрам. */
function setAllowances(piece: PatternPiece, mm: number): PatternPiece {
  const perEdge = piece.seamAllowance.perEdge ?? {};
  const flat: Record<string, number> = {};
  for (const name of Object.keys(perEdge)) flat[name] = mm;
  return { ...piece, seamAllowance: { ...piece.seamAllowance, mm, perEdge: flat } };
}

/** Припуск по ребру детали: свои припуски важнее общего. */
function allowanceFor(piece: PatternPiece, name?: string): number {
  const perEdge = piece.seamAllowance.perEdge ?? {};
  const general = piece.seamAllowance.mm;
  if (!name) return general;
  if (perEdge[name] !== undefined) return perEdge[name];
  const base = baseEdgeName(name);
  return perEdge[base] ?? general;
}

/**
 * Самое узкое место детали: минимальное расстояние между двумя разными
 * местами контура, у которых с обеих сторон есть припуск.
 *
 * Места без припуска (сгиб юбки-солнца, рёбра вытачек) не считаются: полосы
 * припуска там нет, и сойтись ей не с чем. Расстояние считается только
 * между точками, разнесёнными по контуру (иначе это одна и та же точка).
 */
function pieceNeck(piece: PatternPiece): number {
  const samples = sampleOutline(piece, 120);
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < samples.length; i += 1) {
    for (let j = i + 1; j < samples.length; j += 1) {
      // Точки должны быть разными местами детали, а не соседями по контуру.
      const separation = Math.min(j - i, samples.length - (j - i));
      if (separation < ALLOWANCE_NECK_MIN_SEPARATION_SAMPLES) continue;
      if (samples[i].allowance <= 0 || samples[j].allowance <= 0) continue;
      const distance = Math.hypot(
        samples[i].point.x - samples[j].point.x,
        samples[i].point.y - samples[j].point.y
      );
      if (distance < best) best = distance;
    }
  }
  return best;
}

/** Точка контура с её припуском. */
type OutlineSample = { point: Point; allowance: number };

/** Равномерные точки контура детали. */
function sampleOutline(piece: PatternPiece, per: number): OutlineSample[] {
  const samples: OutlineSample[] = [];
  for (const segment of piece.outline) {
    const steps = Math.max(1, Math.round(per / 6));
    const allowance = allowanceFor(piece, segment.name);
    for (let i = 0; i < steps; i += 1) {
      samples.push({ point: segmentPointAt(segment, i / steps), allowance });
    }
  }
  return samples;
}

/** Узкое место детали: считается один раз на деталь. */
const neckCache = new WeakMap<PatternPiece, number>();

/** Самое узкое место детали, где с обеих сторон есть припуск. */
function cachedNeck(piece: PatternPiece): number {
  const cached = neckCache.get(piece);
  if (cached !== undefined) return cached;
  const neck = pieceNeck(piece);
  neckCache.set(piece, neck);
  return neck;
}

/**
 * Задаёт припуск шире, чем деталь вмещает: не меньше половины её узкого
 * места плюс шаг.
 *
 * Рёбра, у которых припуска нет по замыслу (сгиб юбки-солнца), остаются без
 * припуска: у них нет полосы, и сойтись ей не с чем. Рёбра с припуском
 * поднимаются до нужной величины.
 */
function widenAllowanceOverNeck(piece: PatternPiece, stepMm: number): PatternPiece {
  const neck = cachedNeck(piece);
  if (!Number.isFinite(neck)) return piece;
  const width = neck / 2 + stepMm;
  const perEdge = piece.seamAllowance.perEdge ?? {};
  const widened: Record<string, number> = {};
  for (const [name, value] of Object.entries(perEdge)) {
    widened[name] = value > 0 ? Math.max(value, width) : value;
  }
  const general = Math.max(piece.seamAllowance.mm, width);
  return { ...piece, seamAllowance: { ...piece.seamAllowance, mm: general, perEdge: widened } };
}

/**
 * Сдвигает конец контура детали — разрыв контура, который должен сойтись.
 */
function moveContourEnd(pieces: PatternPiece[], shiftMm: number): PatternPiece[] {
  const owner = pieces.find((piece) => piece.outline.length > 2);
  if (!owner) return pieces;
  return pieces.map((piece) => {
    if (piece.id !== owner.id) return piece;
    const outline = piece.outline.map((segment) => ({ ...segment }));
    const last = outline[outline.length - 1];
    if (last.kind === "line" || last.kind === "bezier") {
      last.b = { x: last.b.x + shiftMm, y: last.b.y };
    }
    return { ...piece, outline };
  });
}

/**
 * Имя ребра вытачки: то самое, что вырезано из линии талии.
 *
 * У вытачки есть своё имя ребра (`dart`), но не у всех: ищем по вершине —
 * ребро вытачки то, что приходит в её вершину.
 */
function dartEdgeName(piece: PatternPiece): string | null {
  const dart = piece.darts[0];
  if (!dart) return null;
  if (dart.edgeName) return dart.edgeName;
  for (const segment of piece.outline) {
    if (segment.kind !== "line") continue;
    const nearA =
      Math.abs(segment.a.x - dart.apex.x) < ALLOWANCE_NECK_POINT_EPSILON_MM &&
      Math.abs(segment.a.y - dart.apex.y) < ALLOWANCE_NECK_POINT_EPSILON_MM;
    const nearB =
      Math.abs(segment.b.x - dart.apex.x) < ALLOWANCE_NECK_POINT_EPSILON_MM &&
      Math.abs(segment.b.y - dart.apex.y) < ALLOWANCE_NECK_POINT_EPSILON_MM;
    if ((nearA || nearB) && segment.name) return segment.name;
  }
  return null;
}

/* ── Каталог мутаций (§8.6) ──────────────────────────────────────────────── */

/**
 * Каталог мутаций.
 *
 * На каждый гейт — несколько способов его обойти: одна мутация показывает,
 * что гейт ловит *один* вид поломки, а не правило. Классы, к которым годятся
 * все изделия нашей базы, набирают нужную выборку инъекций; редкие классы
 * (посадка оката, швы брюк) ограничены числом якорей нужного вида — и это
 * видно в отчёте, а не прячется.
 */
export const MUTATIONS: Mutation[] = [
  {
    id: "seam-shorten-3mm",
    label: "шов одной стороны укорочен на 3 мм",
    gate: 1,
    expectedCode: "SEAM_MISMATCH",
    apply: (pieces) => {
      const edge = pairedEdgeName(pieces);
      return edge ? resizeEdgeInOnePiece(pieces, edge, -MUTATION_CATALOG.seamShortenMm) : pieces;
    },
  },
  {
    id: "seam-lengthen-10mm",
    label: "шов одной стороны удлинён на 10 мм",
    gate: 1,
    expectedCode: "SEAM_MISMATCH",
    apply: (pieces) => {
      const edge = pairedEdgeName(pieces);
      return edge ? resizeEdgeInOnePiece(pieces, edge, MUTATION_CATALOG.edgeLengthenMm) : pieces;
    },
  },
  {
    id: "piece-scale-1.05",
    label: "деталь увеличена на 5 %",
    gate: 1,
    expectedCode: "SEAM_MISMATCH",
    apply: (pieces) => {
      const edge = pairedEdgeName(pieces);
      if (!edge) return pieces;
      const owner = pieces.find((piece) => piece.outline.some((segment) => segment.name === edge));
      if (!owner) return pieces;
      const factor = MUTATION_CATALOG.scaleFactorWide;
      const center = {
        x:
          owner.outline.reduce((sum, segment) => sum + segmentStart(segment).x, 0) /
          owner.outline.length,
        y:
          owner.outline.reduce((sum, segment) => sum + segmentStart(segment).y, 0) /
          owner.outline.length,
      };
      return pieces.map((piece) =>
        piece.id === owner.id
          ? {
              ...piece,
              outline: piece.outline.map((segment) =>
                mapSegment(segment, (point) => ({
                  x: center.x + (point.x - center.x) * factor,
                  y: center.y + (point.y - center.y) * factor,
                }))
              ),
            }
          : piece
      );
    },
  },
  {
    id: "piece-stretch-1.05",
    label: "деталь растянута по ширине на 5 %",
    gate: 1,
    expectedCode: "SEAM_MISMATCH",
    apply: (pieces) => {
      const edge = pairedEdgeName(pieces);
      if (!edge) return pieces;
      const owner = pieces.find((piece) => piece.outline.some((segment) => segment.name === edge));
      if (!owner) return pieces;
      const factor = MUTATION_CATALOG.scaleFactorWide;
      return pieces.map((piece) =>
        piece.id === owner.id
          ? {
              ...piece,
              outline: piece.outline.map((segment) =>
                mapSegment(segment, (point) => ({ x: point.x * factor, y: point.y }))
              ),
            }
          : piece
      );
    },
  },
  {
    id: "notches-deleted",
    label: "надсечки детали удалены",
    gate: 5,
    expectedCode: "NOTCHES",
    apply: (pieces) => {
      const owner = pieces.find((piece) => piece.notches.length > 0);
      if (!owner) return pieces;
      return pieces.map((piece) => (piece.id === owner.id ? { ...piece, notches: [] } : piece));
    },
  },
  {
    id: "notch-edge-renamed",
    label: "надсечка переведена на другое ребро",
    gate: 5,
    expectedCode: "NOTCHES",
    apply: (pieces) => {
      const owner = pieces.find((piece) => piece.notches.length > 0);
      if (!owner) return pieces;
      return pieces.map((piece) =>
        piece.id === owner.id
          ? {
              ...piece,
              notches: piece.notches.map((notch, index) =>
                index === 0 ? { ...notch, edge: `${notch.edge}-чужое-ребро` } : notch
              ),
            }
          : piece
      );
    },
  },
  {
    id: "notch-pair-renamed",
    label: "пара надсечек переименована на одной детали",
    gate: 5,
    expectedCode: "NOTCHES",
    apply: (pieces) => {
      const owner = pieces.find((piece) => piece.notches.length > 0);
      if (!owner) return pieces;
      return pieces.map((piece) =>
        piece.id === owner.id
          ? {
              ...piece,
              notches: piece.notches.map((notch, index) =>
                index === 0 ? { ...notch, pair: `${notch.pair}-переименована` } : notch
              ),
            }
          : piece
      );
    },
  },
  {
    id: "remove-piece",
    label: "деталь убрана из комплекта",
    gate: 5,
    expectedCode: "NOTCHES",
    apply: (pieces) => (pieces.length > 1 ? pieces.slice(1) : pieces),
  },
  {
    id: "grain-rotate-30",
    label: "долевая повёрнута на 30°",
    gate: 14,
    expectedCode: "GRAIN",
    apply: (pieces) =>
      pieces.map((piece) => ({
        ...piece,
        grain: {
          from: piece.grain.from,
          to: rotate(piece.grain.to, piece.grain.from, MUTATION_CATALOG.grainRotateDeg),
        },
      })),
  },
  {
    id: "grain-moved-15mm",
    label: "долевая сдвинута на 15 мм",
    gate: 14,
    expectedCode: "GRAIN",
    apply: (pieces) =>
      pieces.map((piece) => ({
        ...piece,
        grain: {
          from: { ...piece.grain.from },
          to: {
            x: piece.grain.to.x + MUTATION_CATALOG.grainShiftMm,
            y: piece.grain.to.y,
          },
        },
      })),
  },
  {
    id: "grain-reversed",
    label: "долевая перевёрнута",
    gate: 14,
    expectedCode: "GRAIN",
    apply: (pieces) =>
      pieces.map((piece) => ({
        ...piece,
        grain: { from: piece.grain.to, to: piece.grain.from },
      })),
  },
  {
    id: "grain-arrow-shortened",
    label: "стрелка долевой укорочена",
    gate: 14,
    expectedCode: "GRAIN",
    apply: (pieces) =>
      pieces.map((piece) => ({
        ...piece,
        grain: {
          from: piece.grain.from,
          to: {
            x: piece.grain.from.x + (piece.grain.to.x - piece.grain.from.x) / 100,
            y: piece.grain.from.y + (piece.grain.to.y - piece.grain.from.y) / 100,
          },
        },
      })),
  },
  {
    id: "mirror-piece",
    label: "деталь отражена по вертикали",
    gate: 1,
    expectedCode: "SEAM_MISMATCH",
    apply: (pieces) =>
      pieces.map((piece, index) =>
        index === 0
          ? {
              ...piece,
              outline: piece.outline.map((segment) => mapSegment(segment, mirrorX)),
              grain: { from: mirrorX(piece.grain.from), to: mirrorX(piece.grain.to) },
            }
          : piece
      ),
  },
  /* ── Гейт 18: припуск на швы ──
   *
   * Четыре мутации ниже — «припуск шире, чем задумано» — в класс дефектов
   * гейта 18 не входят: гейт 18 смотрит на ВМЕНЯЕМОСТЬ припуска (влезает ли
   * он в деталь и не съедает ли он фичи детали), а более широкий припуск на
   * детали с достаточным запасом вменяем — это другой припуск, а не дефект
   * чертежа. Их оставляют в каталоге с пометкой, но измерять по ним нечего:
   * на них гейт молчит правильно. Такой дефект (готовый крой не совпадёт с
   * мерками, потому что зашили двойной припуск) ловит не гейт 18, а
   * проверка готового изделия по меркам — её в системе нет.
   */
  {
    id: "double-allowance",
    label: "припуск удвоен",
    gate: 18,
    expectedCode: null,
    notMeasured:
      "не дефект вменяемости: припуск удвоенный на детали с достаточным " +
      "запасом в деталь влезает, и гейт 18 тут молчит правильно. Дефект " +
      "готового кроя (зашили вдвое больший припуск — изделие не совпадёт с " +
      "мерками) ловит не гейт 18, а проверка готового изделия по меркам.",
    apply: (pieces) =>
      pieces.map((piece) => scaleAllowances(piece, MUTATION_CATALOG.allowanceMultiplier)),
  },
  {
    id: "allowance-times-5",
    label: "припуск увеличен в пять раз",
    gate: 18,
    expectedCode: null,
    notMeasured:
      "не дефект вменяемости: припуск в пять раз на детали с достаточным " +
      "запасом в деталь влезает. Ловить его должна проверка готового кроя " +
      "по меркам, а её в системе нет.",
    apply: (pieces) =>
      pieces.map((piece) => scaleAllowances(piece, MUTATION_CATALOG.allowanceMultiplierWide)),
  },
  {
    id: "allowance-mm-60",
    label: "припуск задан в 60 мм",
    gate: 18,
    expectedCode: null,
    notMeasured:
      "не дефект вменяемости: припуск 60 мм на детали с достаточным запасом " +
      "в деталь влезает. Ловить его должна проверка готового кроя по меркам.",
    apply: (pieces) =>
      pieces.map((piece) => setAllowances(piece, MUTATION_CATALOG.allowanceEdgeMm)),
  },
  {
    id: "allowance-edge-wide",
    label: "припуск по одному ребру задан в 60 мм",
    gate: 18,
    expectedCode: null,
    notMeasured:
      "не дефект вменяемости: широкий припуск по одному ребру на детали с " +
      "запасом в деталь влезает. Ловить его должна проверка готового кроя " +
      "по меркам.",
    apply: (pieces) =>
      pieces.map((piece) => {
        const edge = piece.outline.find((segment) => segment.name)?.name;
        if (!edge) return piece;
        return {
          ...piece,
          seamAllowance: {
            ...piece.seamAllowance,
            perEdge: {
              ...(piece.seamAllowance.perEdge ?? {}),
              [edge]: MUTATION_CATALOG.allowanceEdgeMm,
            },
          },
        };
      }),
  },
  /* ── Гейт 18: припуск шире, чем помещается в деталь ──
   *
   * Ширина припуска у деталей разная, и «широкий припуск» для круглой юбки и
   * для клапана кармана — разные числа. Поэтому величина подбирается под
   * деталь: берётся самое узкое её место, где с обеих сторон есть припуск,
   * и припуск задаётся шире половины этого места. Смысл дефекта один: полосы
   * припуска смыкаются, и деталь под ними пропадает.
   */
  ...MUTATION_CATALOG.allowanceOverFitStepMm.map((step) => ({
    id: `allowance-over-neck-${step}mm`,
    label: `припуск шире половины узкого места детали на ${step} мм`,
    gate: 18,
    expectedCode: "ALLOWANCE_AREA",
    apply: (pieces: PatternPiece[]) => pieces.map((piece) => widenAllowanceOverNeck(piece, step)),
  })),
  /* ── Гейт 18: припуск съедает конструктивный элемент ── */
  ...MUTATION_CATALOG.dartAllowanceMmSeries.map((width) => ({
    id: `allowance-dart-swallowed-${width}mm`,
    label: `припуск на ребре вытачки задан в ${width} мм`,
    gate: 18,
    expectedCode: "ALLOWANCE_FEATURE_LOST",
    apply: (pieces: PatternPiece[]) =>
      pieces.map((piece) => {
        const edge = dartEdgeName(piece);
        if (!edge) return piece;
        return {
          ...piece,
          seamAllowance: {
            ...piece.seamAllowance,
            perEdge: {
              ...(piece.seamAllowance.perEdge ?? {}),
              [edge]: width,
            },
          },
        };
      }),
  })),
  {
    id: "allowance-inward",
    label: "припуск задан внутрь детали",
    gate: 18,
    expectedCode: "ALLOWANCE_FEATURE_LOST",
    apply: (pieces) =>
      pieces.map((piece) => {
        const perEdge = piece.seamAllowance.perEdge ?? {};
        const inward: Record<string, number> = {};
        for (const [name, value] of Object.entries(perEdge)) inward[name] = -value;
        return {
          ...piece,
          seamAllowance: {
            ...piece.seamAllowance,
            mm: -piece.seamAllowance.mm,
            perEdge: inward,
          },
        };
      }),
  },
  {
    id: "contour-segment-removed",
    label: "из контура детали вычеркнут кусок",
    gate: 6,
    expectedCode: "OPEN_CONTOUR",
    apply: (pieces) => {
      const owner = pieces.find((piece) => piece.outline.length > 2);
      if (!owner) return pieces;
      return pieces.map((piece) =>
        piece.id === owner.id ? { ...piece, outline: piece.outline.slice(1) } : piece
      );
    },
  },
  {
    id: "contour-endpoint-moved",
    label: "конец контура сдвинут",
    gate: 6,
    expectedCode: "OPEN_CONTOUR",
    apply: (pieces) => {
      const owner = pieces.find((piece) => piece.outline.length > 2);
      if (!owner) return pieces;
      const shift = MUTATION_CATALOG.contourShiftMm;
      return pieces.map((piece) => {
        if (piece.id !== owner.id) return piece;
        const outline = piece.outline.map((segment) => ({ ...segment }));
        const last = outline[outline.length - 1];
        if (last.kind === "line") {
          last.b = { x: last.b.x + shift, y: last.b.y };
        } else if (last.kind === "bezier") {
          last.b = { x: last.b.x + shift, y: last.b.y };
        }
        return { ...piece, outline };
      });
    },
  },
  {
    id: "contour-segments-swapped",
    label: "куски контура переставлены местами",
    gate: 6,
    expectedCode: "OPEN_CONTOUR",
    apply: (pieces) => {
      const owner = pieces.find((piece) => piece.outline.length > 2);
      if (!owner) return pieces;
      return pieces.map((piece) => {
        if (piece.id !== owner.id) return piece;
        const outline = piece.outline.map((segment) => ({ ...segment }));
        const first = outline[0];
        outline[0] = outline[1];
        outline[1] = first;
        return { ...piece, outline };
      });
    },
  },
  {
    id: "contour-endpoint-moved-10mm",
    label: "конец контура сдвинут на 10 мм",
    gate: 6,
    expectedCode: "OPEN_CONTOUR",
    apply: (pieces) => {
      const owner = pieces.find((piece) => piece.outline.length > 2);
      if (!owner) return pieces;
      const shift = 10;
      return pieces.map((piece) => {
        if (piece.id !== owner.id) return piece;
        const outline = piece.outline.map((segment) => ({ ...segment }));
        const last = outline[outline.length - 1];
        if (last.kind === "line") {
          last.b = { x: last.b.x + shift, y: last.b.y };
        } else if (last.kind === "bezier") {
          last.b = { x: last.b.x + shift, y: last.b.y };
        }
        return { ...piece, outline };
      });
    },
  },
  {
    id: "curve-to-chord",
    label: "все кривые заменены хордами",
    gate: 17,
    expectedCode: "CURVE_REQUIRED",
    apply: (pieces) =>
      pieces.map((piece) => ({
        ...piece,
        outline: piece.outline.map((segment) =>
          segment.kind === "bezier"
            ? { kind: "line" as const, a: segment.a, b: segment.b, name: segment.name }
            : segment
        ),
      })),
  },
  {
    id: "neckline-to-chord",
    label: "горловина заменена хордой",
    gate: 17,
    expectedCode: "NECKLINE_CURVE",
    apply: (pieces) =>
      pieces.map((piece) => ({
        ...piece,
        outline: piece.outline.map((segment) =>
          segment.kind === "bezier" && segment.name && segment.name.startsWith("neck")
            ? { kind: "line" as const, a: segment.a, b: segment.b, name: segment.name }
            : segment
        ),
      })),
  },
  {
    id: "armhole-to-chord",
    label: "пройма заменена хордой",
    gate: 17,
    expectedCode: "CURVE_REQUIRED",
    apply: (pieces) =>
      pieces.map((piece) => ({
        ...piece,
        outline: piece.outline.map((segment) =>
          segment.kind === "bezier" && segment.name && segment.name.startsWith("armhole")
            ? { kind: "line" as const, a: segment.a, b: segment.b, name: segment.name }
            : segment
        ),
      })),
  },
  {
    id: "neckline-to-chord-partial",
    label: "горловина частично заменена хордой",
    gate: 17,
    expectedCode: "NECKLINE_CURVE",
    apply: (pieces) =>
      pieces.map((piece) => ({
        ...piece,
        outline: piece.outline.map((segment) =>
          segment.kind === "bezier" && segment.name && segment.name.startsWith("neck")
            ? { kind: "line" as const, a: segment.a, b: segment.b, name: segment.name }
            : segment
        ),
      })),
  },
  {
    id: "all-bezier-to-line",
    label: "все Безье заменены на отрезки",
    gate: 17,
    expectedCode: "CURVE_REQUIRED",
    apply: (pieces) =>
      pieces.map((piece) => ({
        ...piece,
        outline: piece.outline.map((segment) =>
          segment.kind === "bezier"
            ? { kind: "line" as const, a: segment.a, b: segment.b, name: segment.name }
            : segment
        ),
      })),
  },
  {
    id: "sleeve-cap-shortened",
    label: "окат укорочен на 20 мм",
    gate: 2,
    expectedCode: "SLEEVE_EASE",
    apply: (pieces) => resizeEdge(pieces, "sleeveCap", -MUTATION_CATALOG.sleeveCapShortenMm),
  },
  {
    id: "armhole-lengthened",
    label: "пройма удлинена на 20 мм",
    gate: 2,
    expectedCode: "SLEEVE_EASE",
    apply: (pieces) =>
      pieces.flatMap((piece) => {
        const armhole = piece.outline.find((segment) => segment.name?.startsWith("armhole"));
        if (!armhole?.name) return [piece];
        const copy: PatternPiece = {
          ...piece,
          outline: piece.outline.map((segment) => ({ ...segment })),
        };
        try {
          resizeEdgeInPiece(copy, armhole.name, MUTATION_CATALOG.sleeveCapShortenMm);
        } catch {
          return [piece];
        }
        return [copy];
      }),
  },
  {
    id: "sleeve-cap-shortened-10mm",
    label: "окат укорочен на 10 мм",
    gate: 2,
    expectedCode: "SLEEVE_EASE",
    apply: (pieces) => resizeEdge(pieces, "sleeveCap", -10),
  },
  {
    id: "sleeve-cap-shortened-30mm",
    label: "окат укорочен на 30 мм",
    gate: 2,
    expectedCode: "SLEEVE_EASE",
    apply: (pieces) => resizeEdge(pieces, "sleeveCap", -30),
  },
  {
    id: "armhole-lengthened-10mm",
    label: "пройма удлинена на 10 мм",
    gate: 2,
    expectedCode: "SLEEVE_EASE",
    apply: (pieces) =>
      pieces.flatMap((piece) => {
        const armhole = piece.outline.find((segment) => segment.name?.startsWith("armhole"));
        if (!armhole?.name) return [piece];
        const copy: PatternPiece = {
          ...piece,
          outline: piece.outline.map((segment) => ({ ...segment })),
        };
        try {
          resizeEdgeInPiece(copy, armhole.name, 10);
        } catch {
          return [piece];
        }
        return [copy];
      }),
  },
  {
    id: "armhole-lengthened-30mm",
    label: "пройма удлинена на 30 мм",
    gate: 2,
    expectedCode: "SLEEVE_EASE",
    apply: (pieces) =>
      pieces.flatMap((piece) => {
        const armhole = piece.outline.find((segment) => segment.name?.startsWith("armhole"));
        if (!armhole?.name) return [piece];
        const copy: PatternPiece = {
          ...piece,
          outline: piece.outline.map((segment) => ({ ...segment })),
        };
        try {
          resizeEdgeInPiece(copy, armhole.name, 30);
        } catch {
          return [piece];
        }
        return [copy];
      }),
  },
  {
    id: "trousers-inseam-shortened",
    label: "шаговый шов переда укорочен",
    gate: 3,
    expectedCode: "TROUSERS_INSEAM",
    apply: (pieces) => resizeEdgeInOnePiece(pieces, "inseam", -MUTATION_CATALOG.edgeLengthenMm),
  },
  {
    id: "trousers-side-shortened",
    label: "боковой шов переда укорочен",
    gate: 3,
    expectedCode: "TROUSERS_SIDE",
    apply: (pieces) =>
      resizeEdgeInOnePiece(pieces, "side-trousers", -MUTATION_CATALOG.edgeLengthenMm),
  },
  {
    id: "trousers-crotch-shortened",
    label: "кройный шов переда укорочен",
    gate: 3,
    expectedCode: "TROUSERS_CROTCH",
    apply: (pieces) => resizeEdgeInOnePiece(pieces, "crotch", -MUTATION_CATALOG.edgeLengthenMm),
  },
  {
    id: "trousers-inseam-shortened-5mm",
    label: "шаговый шов переда укорочен на 5 мм",
    gate: 3,
    expectedCode: "TROUSERS_INSEAM",
    apply: (pieces) => resizeEdgeInOnePiece(pieces, "inseam", -5),
  },
  {
    id: "trousers-side-shortened-5mm",
    label: "боковой шов переда укорочен на 5 мм",
    gate: 3,
    expectedCode: "TROUSERS_SIDE",
    apply: (pieces) => resizeEdgeInOnePiece(pieces, "side-trousers", -5),
  },
  {
    id: "trousers-crotch-shortened-5mm",
    label: "кройный шов переда укорочен на 5 мм",
    gate: 3,
    expectedCode: "TROUSERS_CROTCH",
    apply: (pieces) => resizeEdgeInOnePiece(pieces, "crotch", -5),
  },
  {
    id: "dart-shift-5mm",
    label: "вытачка сдвинута на 5 мм",
    gate: null,
    expectedCode: "DART_LEGS",
    apply: (pieces) =>
      pieces.map((piece) => {
        if (piece.darts.length === 0) return piece;
        return {
          ...piece,
          darts: piece.darts.map((item, index) =>
            index === 0
              ? {
                  ...item,
                  legs: [
                    item.legs[0],
                    { x: item.legs[1].x + MUTATION_CATALOG.dartShiftMm, y: item.legs[1].y },
                  ],
                }
              : item
          ),
        };
      }),
  },
  {
    id: "dart-leg-moved",
    label: "нога вытачки сдвинута",
    gate: null,
    expectedCode: "DART_LEGS",
    apply: (pieces) =>
      pieces.map((piece) => {
        if (piece.darts.length === 0) return piece;
        return {
          ...piece,
          darts: piece.darts.map((item, index) =>
            index === 0
              ? {
                  ...item,
                  legs: [
                    item.legs[0],
                    { x: item.legs[1].x, y: item.legs[1].y + MUTATION_CATALOG.dartShiftMm },
                  ],
                }
              : item
          ),
        };
      }),
  },
  {
    id: "dart-shift-3mm",
    label: "вытачка сдвинута на 3 мм",
    gate: null,
    expectedCode: "DART_LEGS",
    apply: (pieces) =>
      pieces.map((piece) => {
        if (piece.darts.length === 0) return piece;
        return {
          ...piece,
          darts: piece.darts.map((item, index) =>
            index === 0
              ? {
                  ...item,
                  legs: [item.legs[0], { x: item.legs[1].x + 3, y: item.legs[1].y }],
                }
              : item
          ),
        };
      }),
  },
  {
    id: "dart-shift-8mm",
    label: "вытачка сдвинута на 8 мм",
    gate: null,
    expectedCode: "DART_LEGS",
    apply: (pieces) =>
      pieces.map((piece) => {
        if (piece.darts.length === 0) return piece;
        return {
          ...piece,
          darts: piece.darts.map((item, index) =>
            index === 0
              ? {
                  ...item,
                  legs: [item.legs[0], { x: item.legs[1].x + 8, y: item.legs[1].y }],
                }
              : item
          ),
        };
      }),
  },
  {
    id: "dart-leg-moved-3mm",
    label: "нога вытачки сдвинута на 3 мм",
    gate: null,
    expectedCode: "DART_LEGS",
    apply: (pieces) =>
      pieces.map((piece) => {
        if (piece.darts.length === 0) return piece;
        return {
          ...piece,
          darts: piece.darts.map((item, index) =>
            index === 0
              ? {
                  ...item,
                  legs: [item.legs[0], { x: item.legs[1].x, y: item.legs[1].y + 3 }],
                }
              : item
          ),
        };
      }),
  },
  {
    id: "dart-leg-moved-8mm",
    label: "нога вытачки сдвинута на 8 мм",
    gate: null,
    expectedCode: "DART_LEGS",
    apply: (pieces) =>
      pieces.map((piece) => {
        if (piece.darts.length === 0) return piece;
        return {
          ...piece,
          darts: piece.darts.map((item, index) =>
            index === 0
              ? {
                  ...item,
                  legs: [item.legs[0], { x: item.legs[1].x, y: item.legs[1].y + 8 }],
                }
              : item
          ),
        };
      }),
  },
  {
    id: "notch-shift-5mm",
    label: "надсечка сдвинута на 5 мм",
    gate: 5,
    expectedCode: "NOTCHES",
    notMeasured:
      "своя база проверяет наличие надсечек, а не их положение: сдвиг надсечки " +
      "остаётся незамеченным — это слепое пятно гейта 5",
    apply: (pieces) =>
      pieces.map((piece) => {
        if (piece.notches.length === 0) return piece;
        const notch = piece.notches[0];
        const edge = piece.outline.find((segment) => segment.name === notch.edge);
        if (!edge) return piece;
        const length = segmentLength(edge);
        if (length === 0) return piece;
        return {
          ...piece,
          notches: piece.notches.map((item, index) =>
            index === 0 ? { ...item, t: item.t + MUTATION_CATALOG.notchShiftMm / length } : item
          ),
        };
      }),
  },
  {
    id: "swap-upper-under",
    label: "верх и низ изделия переставлены",
    gate: null,
    expectedCode: null,
    notMeasured: "в каталоге нет гейта на перестановку частей изделия (§8.1)",
    apply: (pieces) => {
      if (pieces.length < 2) return pieces;
      const [a, b, ...rest] = pieces;
      return [
        { ...b, id: a.id, name: a.name, pieceNumber: a.pieceNumber },
        { ...a, id: b.id, name: b.name, pieceNumber: b.pieceNumber },
        ...rest,
      ];
    },
  },
  {
    id: "scale-1.02",
    label: "выкройка увеличена на 2%",
    gate: 13,
    expectedCode: null,
    notMeasured: "гейт 13 (детерминизм) проверяет повторяемость, а не масштаб",
    apply: (pieces) =>
      pieces.map((piece) => ({
        ...piece,
        outline: piece.outline.map((segment) =>
          mapSegment(segment, (point) => ({
            x: point.x * MUTATION_CATALOG.scaleFactor,
            y: point.y * MUTATION_CATALOG.scaleFactor,
          }))
        ),
        grain: {
          from: {
            x: piece.grain.from.x * MUTATION_CATALOG.scaleFactor,
            y: piece.grain.from.y * MUTATION_CATALOG.scaleFactor,
          },
          to: {
            x: piece.grain.to.x * MUTATION_CATALOG.scaleFactor,
            y: piece.grain.to.y * MUTATION_CATALOG.scaleFactor,
          },
        },
      })),
  },
  {
    id: "not-wearable",
    label: "изделие не надевается (горловина уже головы)",
    gate: 27,
    expectedCode: null,
    notMeasured: "гейт 27 (изделие надевается) в main не реализован",
    apply: (pieces) =>
      pieces.map((piece) => ({
        ...piece,
        outline: piece.outline.map((segment) =>
          mapSegment(segment, (point) => ({
            x: point.x * MUTATION_CATALOG.wearableScaleFactor,
            y: point.y,
          }))
        ),
      })),
  },
  {
    id: "delta-topology-break",
    label: "топология дельты сломана (деталь пропала из графа)",
    gate: 29,
    expectedCode: null,
    notMeasured: "гейт 29 (топология дельты) требует графа швов — его нет (Б.2)",
    apply: (pieces) => (pieces.length > 2 ? pieces.filter((_, index) => index !== 1) : pieces),
  },
  /* ── Дополнительные мутации для набора n ≥ 48 на класс ── */
  {
    id: "sleeve-cap-shortened-5mm",
    label: "окат укорочен на 5 мм",
    gate: 2,
    expectedCode: "SLEEVE_EASE",
    apply: (pieces) => resizeEdge(pieces, "sleeveCap", -5),
  },
  {
    id: "sleeve-cap-shortened-15mm",
    label: "окат укорочен на 15 мм",
    gate: 2,
    expectedCode: "SLEEVE_EASE",
    apply: (pieces) => resizeEdge(pieces, "sleeveCap", -15),
  },
  {
    id: "sleeve-cap-lengthened-5mm",
    label: "окат удлинён на 5 мм",
    gate: 2,
    expectedCode: "SLEEVE_EASE",
    apply: (pieces) => resizeEdge(pieces, "sleeveCap", 5),
  },
  {
    id: "sleeve-cap-lengthened-15mm",
    label: "окат удлинён на 15 мм",
    gate: 2,
    expectedCode: "SLEEVE_EASE",
    apply: (pieces) => resizeEdge(pieces, "sleeveCap", 15),
  },
  {
    id: "armhole-lengthened-5mm",
    label: "пройма удлинена на 5 мм",
    gate: 2,
    expectedCode: "SLEEVE_EASE",
    apply: (pieces) =>
      pieces.flatMap((piece) => {
        const armhole = piece.outline.find((segment) => segment.name?.startsWith("armhole"));
        if (!armhole?.name) return [piece];
        const copy: PatternPiece = {
          ...piece,
          outline: piece.outline.map((segment) => ({ ...segment })),
        };
        try {
          resizeEdgeInPiece(copy, armhole.name, 5);
        } catch {
          return [piece];
        }
        return [copy];
      }),
  },
  {
    id: "armhole-lengthened-15mm",
    label: "пройма удлинена на 15 мм",
    gate: 2,
    expectedCode: "SLEEVE_EASE",
    apply: (pieces) =>
      pieces.flatMap((piece) => {
        const armhole = piece.outline.find((segment) => segment.name?.startsWith("armhole"));
        if (!armhole?.name) return [piece];
        const copy: PatternPiece = {
          ...piece,
          outline: piece.outline.map((segment) => ({ ...segment })),
        };
        try {
          resizeEdgeInPiece(copy, armhole.name, 15);
        } catch {
          return [piece];
        }
        return [copy];
      }),
  },
  {
    id: "armhole-shortened-5mm",
    label: "пройма укорочена на 5 мм",
    gate: 2,
    expectedCode: "SLEEVE_EASE",
    apply: (pieces) =>
      pieces.flatMap((piece) => {
        const armhole = piece.outline.find((segment) => segment.name?.startsWith("armhole"));
        if (!armhole?.name) return [piece];
        const copy: PatternPiece = {
          ...piece,
          outline: piece.outline.map((segment) => ({ ...segment })),
        };
        try {
          resizeEdgeInPiece(copy, armhole.name, -5);
        } catch {
          return [piece];
        }
        return [copy];
      }),
  },
  {
    id: "armhole-shortened-15mm",
    label: "пройма укорочена на 15 мм",
    gate: 2,
    expectedCode: "SLEEVE_EASE",
    apply: (pieces) =>
      pieces.flatMap((piece) => {
        const armhole = piece.outline.find((segment) => segment.name?.startsWith("armhole"));
        if (!armhole?.name) return [piece];
        const copy: PatternPiece = {
          ...piece,
          outline: piece.outline.map((segment) => ({ ...segment })),
        };
        try {
          resizeEdgeInPiece(copy, armhole.name, -15);
        } catch {
          return [piece];
        }
        return [copy];
      }),
  },
  {
    id: "trousers-inseam-shortened-15mm",
    label: "шаговый шов переда укорочен на 15 мм",
    gate: 3,
    expectedCode: "TROUSERS_INSEAM",
    apply: (pieces) => resizeEdge(pieces, "inseam", -15),
  },
  {
    id: "trousers-side-shortened-15mm",
    label: "боковой шов переда укорочен на 15 мм",
    gate: 3,
    expectedCode: "TROUSERS_SIDE",
    apply: (pieces) => resizeEdge(pieces, "side-trousers", -15),
  },
  {
    id: "trousers-crotch-shortened-15mm",
    label: "кройный шов переда укорочен на 15 мм",
    gate: 3,
    expectedCode: "TROUSERS_CROTCH",
    apply: (pieces) => resizeEdge(pieces, "crotch", -15),
  },
  {
    id: "trousers-inseam-lengthened-5mm",
    label: "шаговый шов переда удлинён на 5 мм",
    gate: 3,
    expectedCode: "TROUSERS_INSEAM",
    apply: (pieces) => resizeEdge(pieces, "inseam", 5),
  },
  {
    id: "trousers-side-lengthened-5mm",
    label: "боковой шов переда удлинён на 5 мм",
    gate: 3,
    expectedCode: "TROUSERS_SIDE",
    apply: (pieces) => resizeEdge(pieces, "side-trousers", 5),
  },
  {
    id: "trousers-crotch-lengthened-5mm",
    label: "кройный шов переда удлинён на 5 мм",
    gate: 3,
    expectedCode: "TROUSERS_CROTCH",
    apply: (pieces) => resizeEdge(pieces, "crotch", 5),
  },
  {
    id: "contour-endpoint-moved-15mm",
    label: "конец контура сдвинут на 15 мм",
    gate: 6,
    expectedCode: "OPEN_CONTOUR",
    apply: (pieces) => {
      const owner = pieces.find((piece) => piece.outline.length > 2);
      if (!owner) return pieces;
      const shift = 15;
      return pieces.map((piece) => {
        if (piece.id !== owner.id) return piece;
        const outline = piece.outline.map((segment) => ({ ...segment }));
        const last = outline[outline.length - 1];
        if (last.kind === "line") {
          last.b = { x: last.b.x + shift, y: last.b.y };
        } else if (last.kind === "bezier") {
          last.b = { x: last.b.x + shift, y: last.b.y };
        }
        return { ...piece, outline };
      });
    },
  },
  {
    id: "contour-segment-removed-middle",
    label: "из середины контура удалён кусок",
    gate: 6,
    expectedCode: "OPEN_CONTOUR",
    apply: (pieces) => {
      const owner = pieces.find((piece) => piece.outline.length > 3);
      if (!owner) return pieces;
      return pieces.map((piece) => {
        if (piece.id !== owner.id) return piece;
        const outline = piece.outline.map((segment) => ({ ...segment }));
        const mid = Math.floor(outline.length / 2);
        outline.splice(mid, 1);
        return { ...piece, outline };
      });
    },
  },
  {
    id: "neckline-bezier-to-arc",
    label: "горловина Безье заменена на дугу",
    gate: 17,
    expectedCode: "NECKLINE_CURVE",
    apply: (pieces) =>
      pieces.map((piece) => ({
        ...piece,
        outline: piece.outline.map((segment) =>
          segment.kind === "bezier" && segment.name && segment.name.startsWith("neck")
            ? {
                kind: "arc" as const,
                center: { x: (segment.a.x + segment.b.x) / 2, y: (segment.a.y + segment.b.y) / 2 },
                r: Math.hypot(segment.b.x - segment.a.x, segment.b.y - segment.a.y) / 2,
                from: 0,
                to: Math.PI,
                name: segment.name,
              }
            : segment
        ),
      })),
  },
  {
    id: "armhole-bezier-to-arc",
    label: "пройма Безье заменена на дугу",
    gate: 17,
    expectedCode: "CURVE_REQUIRED",
    apply: (pieces) =>
      pieces.map((piece) => ({
        ...piece,
        outline: piece.outline.map((segment) =>
          segment.kind === "bezier" && segment.name && segment.name.startsWith("armhole")
            ? {
                kind: "arc" as const,
                center: { x: (segment.a.x + segment.b.x) / 2, y: (segment.a.y + segment.b.y) / 2 },
                r: Math.hypot(segment.b.x - segment.a.x, segment.b.y - segment.a.y) / 2,
                from: 0,
                to: Math.PI,
                name: segment.name,
              }
            : segment
        ),
      })),
  },
  {
    id: "sleeve-cap-bezier-to-arc",
    label: "окат Безье заменён на дугу",
    gate: 17,
    expectedCode: "CURVE_REQUIRED",
    apply: (pieces) =>
      pieces.map((piece) => ({
        ...piece,
        outline: piece.outline.map((segment) =>
          segment.kind === "bezier" && segment.name === "sleeveCap"
            ? {
                kind: "arc" as const,
                center: { x: (segment.a.x + segment.b.x) / 2, y: (segment.a.y + segment.b.y) / 2 },
                r: Math.hypot(segment.b.x - segment.a.x, segment.b.y - segment.a.y) / 2,
                from: 0,
                to: Math.PI,
                name: segment.name,
              }
            : segment
        ),
      })),
  },
  {
    id: "dart-shift-10mm",
    label: "вытачка сдвинута на 10 мм",
    gate: null,
    expectedCode: "DART_LEGS",
    apply: (pieces) =>
      pieces.map((piece) => {
        if (piece.darts.length === 0) return piece;
        return {
          ...piece,
          darts: piece.darts.map((item, index) =>
            index === 0
              ? {
                  ...item,
                  legs: [item.legs[0], { x: item.legs[1].x + 10, y: item.legs[1].y }],
                }
              : item
          ),
        };
      }),
  },
  {
    id: "dart-shift-15mm",
    label: "вытачка сдвинута на 15 мм",
    gate: null,
    expectedCode: "DART_LEGS",
    apply: (pieces) =>
      pieces.map((piece) => {
        if (piece.darts.length === 0) return piece;
        return {
          ...piece,
          darts: piece.darts.map((item, index) =>
            index === 0
              ? {
                  ...item,
                  legs: [item.legs[0], { x: item.legs[1].x + 15, y: item.legs[1].y }],
                }
              : item
          ),
        };
      }),
  },
  {
    id: "dart-leg-moved-10mm",
    label: "нога вытачки сдвинута на 10 мм",
    gate: null,
    expectedCode: "DART_LEGS",
    apply: (pieces) =>
      pieces.map((piece) => {
        if (piece.darts.length === 0) return piece;
        return {
          ...piece,
          darts: piece.darts.map((item, index) =>
            index === 0
              ? {
                  ...item,
                  legs: [item.legs[0], { x: item.legs[1].x, y: item.legs[1].y + 10 }],
                }
              : item
          ),
        };
      }),
  },
  {
    id: "dart-leg-moved-15mm",
    label: "нога вытачки сдвинута на 15 мм",
    gate: null,
    expectedCode: "DART_LEGS",
    apply: (pieces) =>
      pieces.map((piece) => {
        if (piece.darts.length === 0) return piece;
        return {
          ...piece,
          darts: piece.darts.map((item, index) =>
            index === 0
              ? {
                  ...item,
                  legs: [item.legs[0], { x: item.legs[1].x, y: item.legs[1].y + 15 }],
                }
              : item
          ),
        };
      }),
  },
  {
    id: "dart-both-legs-shifted",
    label: "обе ноги вытачки сдвинуты",
    gate: null,
    expectedCode: "DART_LEGS",
    apply: (pieces) =>
      pieces.map((piece) => {
        if (piece.darts.length === 0) return piece;
        return {
          ...piece,
          darts: piece.darts.map((item, index) =>
            index === 0
              ? {
                  ...item,
                  legs: [
                    { x: item.legs[0].x + 3, y: item.legs[0].y + 3 },
                    { x: item.legs[1].x - 3, y: item.legs[1].y - 3 },
                  ],
                }
              : item
          ),
        };
      }),
  },
  {
    id: "dart-angle-changed",
    label: "угол вытачки изменён",
    gate: null,
    expectedCode: "DART_LEGS",
    apply: (pieces) =>
      pieces.map((piece) => {
        if (piece.darts.length === 0) return piece;
        return {
          ...piece,
          darts: piece.darts.map((item, index) =>
            index === 0
              ? {
                  ...item,
                  legs: [item.legs[0], { x: item.legs[1].x + 5, y: item.legs[1].y + 5 }],
                }
              : item
          ),
        };
      }),
  },
  {
    id: "dart-length-changed",
    label: "длина вытачки изменена",
    gate: null,
    expectedCode: "DART_LEGS",
    apply: (pieces) =>
      pieces.map((piece) => {
        if (piece.darts.length === 0) return piece;
        return {
          ...piece,
          darts: piece.darts.map((item, index) =>
            index === 0
              ? {
                  ...item,
                  legs: [
                    item.legs[0],
                    {
                      x: item.legs[1].x * budgetNorm("dartLegMultiplier", 1.2),
                      y: item.legs[1].y * budgetNorm("dartLegMultiplier", 1.2),
                    },
                  ],
                }
              : item
          ),
        };
      }),
  },
  /* ── Параметризация: одна поломка, разная величина отклонения ──
   *
   * Величины берутся из каталога мутаций (`registry/budgets.json`), а не из
   * кода: сколько именно миллиметров отклонения закладывать — это параметр
   * прогона, и он зафиксирован в реестре.
   */
  ...MUTATION_CATALOG.seamShiftMm.map((value) => ({
    id: `seam-shorten-one-${value}mm`,
    label: `шов одной стороны укорочен на ${value} мм`,
    gate: 1,
    expectedCode: "SEAM_MISMATCH",
    apply: (pieces: PatternPiece[]) => {
      const edge = pairedEdgeName(pieces);
      return edge ? resizeEdgeInOnePiece(pieces, edge, -value) : pieces;
    },
  })),
  ...MUTATION_CATALOG.seamShiftMm.map((value) => ({
    id: `seam-lengthen-one-${value}mm`,
    label: `шов одной стороны удлинён на ${value} мм`,
    gate: 1,
    expectedCode: "SEAM_MISMATCH",
    apply: (pieces: PatternPiece[]) => {
      const edge = pairedEdgeName(pieces);
      return edge ? resizeEdgeInOnePiece(pieces, edge, value) : pieces;
    },
  })),
  ...MUTATION_CATALOG.contourShiftMmSeries.map((value) => ({
    id: `contour-endpoint-moved-one-${value}mm`,
    label: `конец контура сдвинут на ${value} мм`,
    gate: 6,
    expectedCode: "OPEN_CONTOUR",
    apply: (pieces: PatternPiece[]) => moveContourEnd(pieces, value),
  })),
  ...MUTATION_CATALOG.grainAngleDeg.map((value) => ({
    id: `grain-rotate-${value}deg`,
    label: `долевая повёрнута на ${value}°`,
    gate: 14,
    expectedCode: "GRAIN",
    apply: (pieces: PatternPiece[]) =>
      pieces.map((piece) => ({
        ...piece,
        grain: {
          from: piece.grain.from,
          to: rotate(piece.grain.to, piece.grain.from, value),
        },
      })),
  })),
  ...MUTATION_CATALOG.grainShiftMmSeries.map((value) => ({
    id: `grain-moved-${value}mm`,
    label: `долевая сдвинута на ${value} мм`,
    gate: 14,
    expectedCode: "GRAIN",
    apply: (pieces: PatternPiece[]) =>
      pieces.map((piece) => ({
        ...piece,
        grain: {
          from: { ...piece.grain.from },
          to: { x: piece.grain.to.x + value, y: piece.grain.to.y },
        },
      })),
  })),
  /* ── Гейт 5: надсечки ── */
  {
    id: "notches-one-piece-cleared",
    label: "надсечки у одной детали пары сняты",
    gate: 5,
    expectedCode: "NOTCHES",
    apply: (pieces) => {
      const owner = pieces.find((piece) => piece.notches.length > 0);
      if (!owner) return pieces;
      return pieces.map((piece) => (piece.id === owner.id ? { ...piece, notches: [] } : piece));
    },
  },
  {
    id: "notch-one-edge-removed",
    label: "надсечка снята с одного ребра",
    gate: 5,
    expectedCode: "NOTCHES",
    apply: (pieces) =>
      pieces.map((piece) => {
        if (piece.notches.length < 2) return piece;
        return { ...piece, notches: piece.notches.slice(1) };
      }),
  },
  {
    id: "notch-pair-mixed",
    label: "пара надсечек переименована у одной детали",
    gate: 5,
    expectedCode: "NOTCHES",
    apply: (pieces) =>
      pieces.map((piece) => {
        if (piece.notches.length === 0) return piece;
        return {
          ...piece,
          notches: piece.notches.map((notch, index) =>
            index === 0 ? { ...notch, pair: `${notch.pair}-у-одной-детали` } : notch
          ),
        };
      }),
  },
  {
    id: "seam-edge-without-notch",
    label: "детали объявлен сшиваемое ребро без надсечки",
    gate: 5,
    expectedCode: "NOTCHES",
    apply: (pieces) =>
      pieces.map((piece) => {
        if (!piece.seamEdges || piece.seamEdges.length === 0) return piece;
        const seam = piece.seamEdges[0];
        const hasNotch = piece.notches.some(
          (notch) => baseEdgeName(notch.edge) === baseEdgeName(seam)
        );
        if (hasNotch) return piece;
        return { ...piece, seamEdges: [...piece.seamEdges, seam] };
      }),
  },
  {
    id: "notch-edge-swapped",
    label: "надсечки переставлены между рёбрами",
    gate: 5,
    expectedCode: "NOTCHES",
    apply: (pieces) =>
      pieces.map((piece) => {
        if (piece.notches.length < 2) return piece;
        const edges = [...new Set(piece.notches.map((notch) => notch.edge))];
        if (edges.length < 2) return piece;
        return {
          ...piece,
          notches: piece.notches.map((notch, index) =>
            index === 0 ? { ...notch, edge: edges[1] } : notch
          ),
        };
      }),
  },
  /* ── Гейт 17: кривая, построенная прямой ── */
  ...MUTATION_CATALOG.curveEdges.map((edge) => ({
    id: `curve-edge-to-chord-${edge}`,
    label: `ребро «${edge}» построено прямой`,
    gate: 17,
    expectedCode: edge.startsWith("neck") ? "NECKLINE_CURVE" : "CURVE_REQUIRED",
    apply: (pieces: PatternPiece[]) =>
      pieces.map((piece) => ({
        ...piece,
        outline: piece.outline.map((segment) =>
          segment.kind === "bezier" && segment.name === edge
            ? { kind: "line" as const, a: segment.a, b: segment.b, name: segment.name }
            : segment
        ),
      })),
  })),
];

/* ── Замер ────────────────────────────────────────────────────────────────── */

/** Что ловит каждый гейт: коды проверок контролёра. */
export const TARGETS: { key: string; gate: number | null; codes: string[] }[] = [
  { key: "gate-1", gate: 1, codes: ["SEAM_MISMATCH"] },
  { key: "gate-2", gate: 2, codes: ["SLEEVE_EASE"] },
  {
    key: "gate-3",
    gate: 3,
    codes: ["TROUSERS_INSEAM", "TROUSERS_SIDE", "TROUSERS_CROTCH"],
  },
  { key: "gate-5", gate: 5, codes: ["NOTCHES"] },
  { key: "gate-6", gate: 6, codes: ["OPEN_CONTOUR"] },
  { key: "gate-14", gate: 14, codes: ["GRAIN"] },
  { key: "gate-17", gate: 17, codes: ["NECKLINE_CURVE", "CURVE_REQUIRED"] },
  {
    key: "gate-18",
    gate: 18,
    codes: ["ALLOWANCE_COLLAPSE", "ALLOWANCE_TOO_WIDE", "ALLOWANCE_AREA", "ALLOWANCE_FEATURE_LOST"],
  },
  { key: "dart-legs", gate: null, codes: ["DART_LEGS"] },
];

/** Замер одного гейта. */
export type GateMeasurement = {
  gate: number | null;
  name: string;
  level: string;
  bearing: boolean;
  dr: number | null;
  fpr: number | null;
  /** Сколько чистых якорей стояло за FPR: без знаменателя доля не читается. */
  fprN?: number;
  /** Сколько инъекций стояло за DR. */
  n: number;
  /** Сколько якорей не попало в DR: гейт сработал на них и без мутации. */
  excluded: number;
  /**
   * Сколько пар не попало в DR, потому что мутация ничего не изменила.
   *
   * Такой пары не было: дефект не подложен, и «не поймал» здесь ничего не
   * значит. Считать её инъекцией — значит измерять не мутацию, а её
   * неприменимость к изделию.
   */
  notApplied: number;
  /** `measured` — выборка достаточна для вывода; `provisional` — нет. */
  status: "measured" | "provisional" | "not-measured";
  /** Гейт понижен до metric: не держит норматив DR/FPR при достаточной выборке. */
  demoted: boolean;
  note?: string;
};

/** Отчёт по прогону. */
export type EfficacyReport = {
  measuredAt: string;
  anchors: { id: string; label: string; pieces: number }[];
  mutations: {
    id: string;
    label: string;
    gate: number | null;
    measured: boolean;
    detected: boolean;
    /** Сколько якорей мутация изменила. */
    applied: number;
    /** Сколько якорей мутация не изменила: к ним дефект неприменим. */
    notApplied: number;
    note?: string;
  }[];
  gates: GateMeasurement[];
  /** Мутации, которые никто не поймал: слепые пятна системы. */
  blindSpots: string[];
  /** Якоря, которые не собрались: измерять по ним было нечего. */
  skipped?: string[];
};

/** Причина понижения гейта: почему он перестал быть error-гейтом (§8.6). */
export type DemotionReason = "theater" | "below-dr-norm" | "above-fpr-norm";

/**
 * Почему гейт понижается до уровня `metric` (§8.6).
 *
 * Правило одно, а причин у него три:
 *
 * - `theater` — DR < 0.5: гейт не ловит дефекты, держать его как error нельзя;
 * - `below-dr-norm` — DR < 0.90: error-гейт в DoD допустим только при DR ≥ 0.90;
 * - `above-fpr-norm` — FPR > 0.02: гейт забраковывает больше 2 % хороших выкроек.
 *
 * Условия, без которых понижения не происходит:
 *
 * - гейт не error — норматив §8.6 обязателен только для error-гейтов, а
 *   понижать warn-гейт до metric значит ослабить контроль без причины;
 * - выборка достаточна — иначе рабочий гейт понизили бы по шуму.
 *
 * Решение вынесено отдельной функцией, чтобы правило можно было проверить
 * само по себе, а не только по итогам прогона.
 */
export function demotionReason(
  dr: number | null,
  fpr: number | null,
  injections: number,
  catalogLevel: string,
  minInjections: number = GATE_MIN_INJECTIONS
): DemotionReason | null {
  if (catalogLevel !== "error") return null;
  if (dr === null) return null;
  if (injections < minInjections) return null;
  if (dr < GATE_DEMOTE_BELOW_DR) return "theater";
  if (dr < GATE_DR_MIN) return "below-dr-norm";
  if (fpr !== null && fpr > GATE_FPR_MAX) return "above-fpr-norm";
  return null;
}

/**
 * Понижается ли гейт до уровня `metric`.
 *
 * Тонкая обёртка над `demotionReason`: правило одно, причина нужна для
 * записи в реестре, а для проверки достаточно ответа «да/нет».
 */
export function shouldDemoteGate(
  dr: number | null,
  fpr: number | null,
  injections: number,
  catalogLevel: string,
  minInjections: number = GATE_MIN_INJECTIONS
): boolean {
  return demotionReason(dr, fpr, injections, catalogLevel, minInjections) !== null;
}

/**
 * Заметка к замеру гейта: почему он понижен или почему решение не принято.
 *
 * Заметка объясняет понижение, а не прячет его: «театр» и «не держит норматив
 * DoD» — разные вещи, и видно, какой именно случай у гейта.
 */
function gateNote(
  target: (typeof TARGETS)[number],
  reason: DemotionReason | null,
  dr: number | null,
  fpr: number | null,
  injections: number,
  minInjections: number
): string | undefined {
  const drText = dr === null ? "—" : dr.toFixed(2);
  const fprText = fpr === null ? "—" : fpr.toFixed(2);
  if (reason === "theater") {
    return `театр: DR ${drText} < ${GATE_DEMOTE_BELOW_DR} — гейт не ловит дефекты, задача на переписывание (§8.6)`;
  }
  if (reason === "below-dr-norm") {
    return `не держит норматив DoD: DR ${drText} < ${GATE_DR_MIN} — понижен до metric (§8.6)`;
  }
  if (reason === "above-fpr-norm") {
    return `не держит норматив DoD: FPR ${fprText} > ${GATE_FPR_MAX} — понижен до metric (§8.6)`;
  }
  if (dr === null) return undefined;
  if (injections < minInjections) {
    return `выборка ${injections} < ${minInjections}: решение об уровне гейта не принимается`;
  }
  if (target.gate === null) {
    return "вне каталога гейтов: норматив §8.6 к нему не применяется";
  }
  const catalogLevel = manifest.gates.find((item) => item.id === target.gate)?.level ?? "warn";
  if (catalogLevel !== "error" && (dr < GATE_DR_MIN || (fpr !== null && fpr > GATE_FPR_MAX))) {
    return `не держит норматив error-гейта (DR ${drText}, FPR ${fprText}) — уровень ${catalogLevel}: норматив обязателен только для error-гейтов`;
  }
  return undefined;
}

/**
 * Прогон: мутации на якорях и замер DR/FPR по гейтам.
 *
 * Якоря можно передать готовыми (`prepareAnchors`): ночной стенд кладёт
 * собранные выкройки в кэш по `generationHash` и не собирает их заново.
 */
export function runEfficacy(
  minInjections = GATE_MIN_INJECTIONS,
  prepared: PreparedAnchor[] = prepareAnchors().prepared
): EfficacyReport {
  const built = prepared;
  const skipped: string[] = ANCHORS.filter(
    (anchor) => !built.some((item) => item.anchor.id === anchor.id)
  ).map((anchor) => anchor.id);

  const targetOf = (code: string) => TARGETS.find((target) => target.codes.includes(code));

  // Отчёт по чистому якорю считается один раз на якорь: он не меняется от
  // мутации, а пересчитывать его для каждой мутации — половина времени
  // прогона.
  const cleanReports = new Map<string, { issues: string[] }>();
  for (const { pieces, anchor } of built) {
    const report = runQc(pieces, anchor.spec, undefined, anchor.measurements.hip);
    cleanReports.set(anchor.id, { issues: report.issues.map((issue) => issue.code) });
  }

  // FPR: чистые якоря не должны вызывать замеряемые проверки.
  const cleanFired = new Map<string, number>();
  for (const { anchor } of built) {
    const codes = cleanReports.get(anchor.id)?.issues ?? [];
    for (const target of TARGETS) {
      const fired = codes.some((code) => target.codes.includes(code));
      if (fired) {
        cleanFired.set(target.key, (cleanFired.get(target.key) ?? 0) + 1);
      }
    }
  }

  // DR: каждая измеренная мутация на каждом якоре, где гейт до мутации молчал.
  const injections = new Map<string, { total: number; detected: number }>();
  // Пары, где мутация не изменила якорь: дефект не был подложен, и такая пара
  // не стоит ничего — ни в DR, ни в FPR.
  const notAppliedByTarget = new Map<string, number>();
  const mutationResults: EfficacyReport["mutations"] = [];

  for (const mutation of MUTATIONS) {
    const target = mutation.expectedCode ? targetOf(mutation.expectedCode) : undefined;
    const measurable = Boolean(target) && !mutation.notMeasured;
    let detectedAny = false;
    let appliedCount = 0;
    let notAppliedCount = 0;
    if (target && measurable) {
      for (const { pieces, anchor, fingerprint } of built) {
        const before = cleanReports.get(anchor.id)?.issues ?? [];
        const firedBefore = before.some((code) => target.codes.includes(code));
        // Якорь, на котором гейт срабатывает и без мутации, в DR не входит:
        // поймать то, что сработало и так, — не заслуга контролёра.
        if (firedBefore) continue;
        const mutated = mutation.apply(pieces);
        // Мутация, которая ничего не изменила, дефект не подложила: такой
        // пары в замере нет. Иначе гейт «не поймал» то, чего и не было, —
        // и DR измерял бы не гейт, а применимость мутации к изделию.
        if (piecesFingerprint(mutated) === fingerprint) {
          notAppliedCount += 1;
          notAppliedByTarget.set(target.key, (notAppliedByTarget.get(target.key) ?? 0) + 1);
          continue;
        }
        appliedCount += 1;
        const report = runQc(mutated, anchor.spec, undefined, anchor.measurements.hip);
        const detected = report.issues.some((issue) => target.codes.includes(issue.code));
        detectedAny = detectedAny || detected;
        const counter = injections.get(target.key) ?? { total: 0, detected: 0 };
        counter.total += 1;
        if (detected) counter.detected += 1;
        injections.set(target.key, counter);
      }
    }
    mutationResults.push({
      id: mutation.id,
      label: mutation.label,
      gate: mutation.gate,
      measured: measurable,
      detected: detectedAny,
      applied: appliedCount,
      notApplied: notAppliedCount,
      note: mutation.notMeasured,
    });
  }

  const gates: GateMeasurement[] = TARGETS.map((target) => {
    const counter = injections.get(target.key) ?? { total: 0, detected: 0 };
    const dr = counter.total === 0 ? null : counter.detected / counter.total;
    // Якори, выбывшие из DR: на них гейт срабатывает и без мутации. Их
    // считает FPR — как ложные срабатывания.
    const excluded = cleanFired.get(target.key) ?? 0;
    const fpr = built.length === 0 ? null : excluded / built.length;
    const catalog =
      target.gate === null ? undefined : manifest.gates.find((item) => item.id === target.gate);
    const catalogLevel = catalog?.level ?? "warn";
    // Вывод об уровне гейта делаем только при достаточной выборке: иначе мы
    // понизили бы рабочий гейт по шуму (§8.6, норматив n ≥ 139).
    const enough = counter.total >= minInjections;
    const reason = demotionReason(dr, fpr, counter.total, catalogLevel, minInjections);
    const demoted = reason !== null;
    const status: GateMeasurement["status"] =
      dr === null ? "not-measured" : enough ? "measured" : "provisional";
    const note = gateNote(target, reason, dr, fpr, counter.total, minInjections);
    return {
      gate: target.gate,
      name:
        catalog?.name ??
        (target.gate === null ? `вне каталога: ${target.codes[0]}` : `gate-${target.gate}`),
      level: demoted ? "metric" : catalogLevel,
      bearing: true,
      dr,
      fpr,
      /** Сколько чистых якорей стояло за FPR: без этого FPR не читается. */
      fprN: built.length,
      n: counter.total,
      excluded,
      notApplied: notAppliedByTarget.get(target.key) ?? 0,
      status,
      demoted,
      ...(note ? { note } : {}),
    };
  });

  const blindSpots = mutationResults
    .filter((mutation) => mutation.measured && !mutation.detected)
    .map((mutation) => mutation.id);

  return {
    measuredAt: new Date().toISOString().slice(0, 10),
    anchors: built.map(({ anchor, pieces }) => ({
      id: anchor.id,
      label: anchor.label,
      pieces: pieces.length,
    })),
    mutations: mutationResults,
    gates,
    blindSpots,
    ...(skipped.length > 0 ? { skipped } : {}),
  };
}
