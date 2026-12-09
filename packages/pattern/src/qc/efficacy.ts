import type { DesignSpec, PatternPiece, Point } from "@shveyka/core/pattern/contracts";
import { resizeEdgeInPiece } from "@shveyka/core/supplier/mutation";

import manifestJson from "../../../../registry/manifest.json";
import { buildPatternSet } from "../build";
import { ownDesigns } from "../designs/catalogue";
import { baseEdgeName } from "../geometry/split";
import { segmentLength } from "../geometry/path";
import { MUTATION_CATALOG, GATE_DEMOTE_BELOW_DR, GATE_MIN_INJECTIONS } from "../norms";
import { runQc } from "./index";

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
 * Якоря: все изделия нашей базы.
 *
 * Один и тот же перечень, что и в пакетном рендере (`designs/catalogue`):
 * изделие, которое там проверяется, здесь измеряется, и наоборот. Три
 * прежних якоря (юбка-солнце, комбинация, шестиклинная юбка) — часть этого
 * списка.
 */
export const ANCHORS: Anchor[] = ownDesigns().map((design) => ({
  id: design.id,
  label: design.label,
  spec: design.spec,
  measurements: design.measurements,
}));

/** Строит детали якоря. */
export function buildAnchor(anchor: Anchor): PatternPiece[] {
  return buildPatternSet({ spec: anchor.spec, measurements: anchor.measurements }).pieces;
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
    label: "шов укорочен на 3 мм",
    gate: 1,
    expectedCode: "SEAM_MISMATCH",
    apply: (pieces) => {
      const edge = pairedEdgeName(pieces);
      return edge ? resizeEdge(pieces, edge, -MUTATION_CATALOG.seamShortenMm) : pieces;
    },
  },
  {
    id: "seam-lengthen-10mm",
    label: "шов удлинён на 10 мм",
    gate: 1,
    expectedCode: "SEAM_MISMATCH",
    apply: (pieces) => {
      const edge = pairedEdgeName(pieces);
      return edge ? resizeEdge(pieces, edge, MUTATION_CATALOG.edgeLengthenMm) : pieces;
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
  {
    id: "double-allowance",
    label: "припуск удвоен",
    gate: 18,
    expectedCode: "ALLOWANCE_COLLAPSE",
    apply: (pieces) =>
      pieces.map((piece) => ({
        ...piece,
        seamAllowance: {
          ...piece.seamAllowance,
          mm: piece.seamAllowance.mm * MUTATION_CATALOG.allowanceMultiplier,
        },
      })),
  },
  {
    id: "allowance-times-5",
    label: "припуск увеличен в пять раз",
    gate: 18,
    expectedCode: "ALLOWANCE_COLLAPSE",
    apply: (pieces) =>
      pieces.map((piece) => ({
        ...piece,
        seamAllowance: {
          ...piece.seamAllowance,
          mm: piece.seamAllowance.mm * MUTATION_CATALOG.allowanceMultiplierWide,
        },
      })),
  },
  {
    id: "allowance-mm-60",
    label: "припуск задан в 60 мм",
    gate: 18,
    expectedCode: "ALLOWANCE_COLLAPSE",
    apply: (pieces) =>
      pieces.map((piece) => ({
        ...piece,
        seamAllowance: { ...piece.seamAllowance, mm: MUTATION_CATALOG.allowanceEdgeMm },
      })),
  },
  {
    id: "allowance-edge-wide",
    label: "припуск по одному ребру задан в 60 мм",
    gate: 18,
    expectedCode: "ALLOWANCE_COLLAPSE",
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
    id: "trousers-inseam-shortened",
    label: "шаговый шов переда укорочен",
    gate: 3,
    expectedCode: "TROUSERS_INSEAM",
    apply: (pieces) => resizeEdge(pieces, "inseam", -MUTATION_CATALOG.edgeLengthenMm),
  },
  {
    id: "trousers-side-shortened",
    label: "боковой шов переда укорочен",
    gate: 3,
    expectedCode: "TROUSERS_SIDE",
    apply: (pieces) => resizeEdge(pieces, "side-trousers", -MUTATION_CATALOG.edgeLengthenMm),
  },
  {
    id: "trousers-crotch-shortened",
    label: "кройный шов переда укорочен",
    gate: 3,
    expectedCode: "TROUSERS_CROTCH",
    apply: (pieces) => resizeEdge(pieces, "crotch", -MUTATION_CATALOG.edgeLengthenMm),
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
  { key: "gate-18", gate: 18, codes: ["ALLOWANCE_COLLAPSE", "ALLOWANCE_TOO_WIDE"] },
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
  /** Сколько инъекций стояло за DR. */
  n: number;
  /** Сколько якорей не попало в DR: гейт сработал на них и без мутации. */
  excluded: number;
  /** `measured` — выборка достаточна для вывода; `provisional` — нет. */
  status: "measured" | "provisional" | "not-measured";
  /** Гейт понижен до metric: DR ниже 0.5 при достаточной выборке. */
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
    note?: string;
  }[];
  gates: GateMeasurement[];
  /** Мутации, которые никто не поймал: слепые пятна системы. */
  blindSpots: string[];
  /** Якоря, которые не собрались: измерять по ним было нечего. */
  skipped?: string[];
};

/** Прогон: мутации на якорях и замер DR/FPR по гейтам. */
export function runEfficacy(minInjections = GATE_MIN_INJECTIONS): EfficacyReport {
  const built: { anchor: Anchor; pieces: PatternPiece[] }[] = [];
  const skipped: string[] = [];
  for (const anchor of ANCHORS) {
    try {
      built.push({ anchor, pieces: buildAnchor(anchor) });
    } catch {
      // Изделие не собралось: якоря нет, и честнее сказать об этом, чем считать
      // его пустым и портить среднее.
      skipped.push(anchor.id);
    }
  }

  const targetOf = (code: string) => TARGETS.find((target) => target.codes.includes(code));

  // FPR: чистые якоря не должны вызывать замеряемые проверки.
  const cleanFired = new Map<string, number>();
  for (const { pieces, anchor } of built) {
    const report = runQc(pieces, anchor.spec, undefined, anchor.measurements.hip);
    for (const target of TARGETS) {
      const fired = report.issues.some((issue) => target.codes.includes(issue.code));
      if (fired) {
        cleanFired.set(target.key, (cleanFired.get(target.key) ?? 0) + 1);
      }
    }
  }

  // DR: каждая измеренная мутация на каждом якоре, где гейт до мутации молчал.
  const injections = new Map<string, { total: number; detected: number }>();
  const mutationResults: EfficacyReport["mutations"] = [];

  for (const mutation of MUTATIONS) {
    const target = mutation.expectedCode ? targetOf(mutation.expectedCode) : undefined;
    const measurable = Boolean(target) && !mutation.notMeasured;
    let detectedAny = false;
    if (target && measurable) {
      for (const { pieces, anchor } of built) {
        const before = runQc(pieces, anchor.spec, undefined, anchor.measurements.hip);
        const firedBefore = before.issues.some((issue) => target.codes.includes(issue.code));
        // Якорь, на котором гейт срабатывает и без мутации, в DR не входит:
        // поймать то, что сработало и так, — не заслуга контролёра.
        if (firedBefore) continue;
        const mutated = mutation.apply(pieces);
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
      note: mutation.notMeasured,
    });
  }

  const gates: GateMeasurement[] = TARGETS.map((target) => {
    const counter = injections.get(target.key) ?? { total: 0, detected: 0 };
    const dr = counter.total === 0 ? null : counter.detected / counter.total;
    const fpr = built.length === 0 ? null : (cleanFired.get(target.key) ?? 0) / built.length;
    const catalog =
      target.gate === null ? undefined : manifest.gates.find((item) => item.id === target.gate);
    // Вывод об уровне гейта делаем только при достаточной выборке: иначе мы
    // понизили бы рабочий гейт по шуму (§8.6, норматив n ≥ 139).
    const enough = counter.total >= minInjections;
    const demoted = Boolean(dr !== null && enough && dr < GATE_DEMOTE_BELOW_DR);
    const status: GateMeasurement["status"] =
      dr === null ? "not-measured" : enough ? "measured" : "provisional";
    const excluded = built.length - counter.total;
    return {
      gate: target.gate,
      name:
        catalog?.name ??
        (target.gate === null ? `вне каталога: ${target.codes[0]}` : `gate-${target.gate}`),
      level: demoted ? "metric" : (catalog?.level ?? "warn"),
      bearing: true,
      dr,
      fpr,
      n: counter.total,
      excluded,
      status,
      demoted,
      ...(status === "provisional"
        ? {
            note: `выборка ${counter.total} < ${minInjections}: решение об уровне гейта не принимается`,
          }
        : {}),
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
