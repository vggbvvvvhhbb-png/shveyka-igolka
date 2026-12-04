/**
 * Новая база: подкладка.
 *
 * Подкладка — та же деталь, построенная по тем же меркам, но с меньшей
 * прибавкой: подкладку кроют на десяток миллиметров меньше основной ткани,
 * иначе она тянет пройму и рукав садится в складку.
 *
 * Подкладка строится **той же базой**, а не уменьшенной копией чертежа:
 * копия потеряла бы вытачки и посадку, а подкладка обязана повторять их
 * один в один.
 *
 * Что совпадает с изделием, а что нет:
 *
 * - горловина, плечо и передний край — совпадают: подкладка пришивается к
 *   изделию по горловине, по плечу и по переднему краю;
 * - пройма — меньше: это и есть смысл запаса, подкладка не должна тянуть
 *   рукав;
 * - боковой шов — чуть иначе: подкладка уже, и её бок свободнее.
 */

import type { Segment } from "@shveyka/core/pattern/contracts";
import { draftTorso, type DraftPiece, type TorsoMeasures, type TorsoOptions } from "./torso";
import { LINING_TABLE } from "./tables";

/** Как строится подкладка. */
export type LiningOptions = {
  /** Длина изделия, мм. */
  lengthMm: number;
  /** Прибавка изделия: подкладка строится с прибавкой минус запас. */
  ease: { bustMm: number; waistMm: number };
  /** На сколько подкладка меньше основной детали, мм. */
  easeDeltaMm?: number;
  /** Есть ли лацкан: подкладка повторяет изделие. */
  lapel?: boolean;
  /** Форма горловины: подкладка повторяет изделие. */
  neckline?: TorsoOptions["neckline"];
};

/** Результат построения подкладки. */
export type LiningDraft = {
  front: DraftPiece;
  back: DraftPiece;
};

/** Строит подкладку переда и спинки. */
export function draftLining(measures: TorsoMeasures, options: LiningOptions): LiningDraft {
  const delta = options.easeDeltaMm ?? LINING_TABLE.easeDeltaMm;
  const torso = draftTorso(measures, {
    easeBustMm: Math.max(0, options.ease.bustMm - delta),
    easeWaistMm: Math.max(0, options.ease.waistMm - delta),
    lengthMm: options.lengthMm,
    // Подмышка поднята: пройма подкладки короче проймы изделия, и подкладка
    // не тянет рукав.
    armholeRiseMm: delta,
    lapel: options.lapel ?? true,
    neckline: options.neckline ?? "v",
  });

  return {
    front: renameEdges(torso.front, "lining"),
    back: renameEdges(torso.back, "lining"),
  };
}

/**
 * Переименовать рёбра детали.
 *
 * Подкладка несёт те же рёбра, что и изделие, но короче: пройма у неё
 * меньше, бок — иначе. Если оставить имена как есть, контролёр сравнит
 * длину шва подкладки с длиной шва изделия и объявит изделие несшитым,
 * хотя шов подкладки с изделием не сшивается.
 *
 * Поэтому у подкладки свои имена рёбер — и своя долевая, и свой эталон,
 * и свои надсечки.
 */
function renameEdges(piece: DraftPiece, prefix: string): DraftPiece {
  const outline: Segment[] = piece.outline.map((segment) => ({
    ...segment,
    name: segment.name ? `${prefix}-${segment.name}` : segment.name,
  }));
  return {
    ...piece,
    id: `${prefix}-${piece.id}`,
    name: `Подкладка: ${piece.name.toLowerCase()}`,
    outline,
    grainReference: piece.grainReference
      ? { ...piece.grainReference, edge: `${prefix}-${piece.grainReference.edge}` }
      : undefined,
    seamEdges: piece.seamEdges?.map((edge) => `${prefix}-${edge}`),
    notches: piece.notches.map((notch) => ({
      ...notch,
      edge: `${prefix}-${notch.edge}`,
    })),
    // Талия подкладки — своя линия: она уже изделия, и в сумму талии
    // изделия не входит.
    internalLines: piece.internalLines?.map((line) => ({
      ...line,
      kind: line.kind === "талия" ? "талия подкладки" : line.kind,
    })),
    // Вырез воротника у подкладки не проверяется: под лацканом его не видно,
    // и «горловина» подкладки — это край, который прячется под подбортом.
    lapelNotch: undefined,
  };
}
