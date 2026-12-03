/**
 * Новая база: юбка со сборкой.
 *
 * Сборка — это не «просто волна»: длина линии талии юбки больше талии
 * изделия ровно на величину сборки, и именно поэтому юбка собирается, а не
 * растягивается. Размах низа задаётся отдельно.
 */

import type { Segment } from "@shveyka/core/pattern/contracts";
import { curveThrough, line, type P } from "./curves";
import type { DraftPiece } from "./torso";
import { SKIRT_TABLE } from "./tables";

/** Как строится юбка. */
export type SkirtOptions = {
  /** Талия изделия (сшитая), мм. */
  waistTotalMm: number;
  /** Обхват бёдер, мм. */
  hipMm: number;
  /** Сборка по талии, мм. */
  gathersMm?: number;
  /** Размах низа: во сколько раз больше обхвата бёдер. */
  hemOfHip?: number;
  /** Длина юбки от талии, мм. */
  lengthMm: number;
};

/** Строит юбку: две половины (перед и спинка) со сборкой по талии. */
export function draftGatheredSkirt(options: SkirtOptions): DraftPiece[] {
  const gathers = options.gathersMm ?? SKIRT_TABLE.gatherMm;
  const hemOfHip = options.hemOfHip ?? SKIRT_TABLE.hemOfHip;

  // Талия юбки — это талия изделия плюс сборка. Юбка состоит из двух
  // половин, и каждая берёт половину талии юбки.
  const waistCut = options.waistTotalMm + gathers;
  const hemTotal = options.hipMm * hemOfHip;
  const hemHalf = hemTotal / 2;
  const waistHalf = waistCut / 2;
  const hemY = -options.lengthMm;

  return [
    buildPanel("skirt-front", "Юбка (перед)", waistHalf, hemHalf, hemY),
    buildPanel("skirt-back", "Юбка (спинка)", waistHalf, hemHalf, hemY),
  ];
}

/** Половина юбки: талия, расклешение, низ. */
function buildPanel(
  id: string,
  name: string,
  waistHalf: number,
  hemHalf: number,
  hemY: number
): DraftPiece {
  const waistRight: P = { x: waistHalf, y: 0 };
  const hemRight: P = { x: hemHalf, y: hemY };
  const hemCentre: P = { x: 0, y: hemY };
  const waistCentre: P = { x: 0, y: 0 };

  const outline: Segment[] = [
    line(waistCentre, waistRight, "gather-waist"),
    // Боковой шов юбки: пологое расширение, а не прямая трапеция.
    ...curveThrough(
      [
        waistRight,
        { x: waistHalf + (hemHalf - waistHalf) * 0.35, y: hemY * 0.35 },
        { x: waistHalf + (hemHalf - waistHalf) * 0.72, y: hemY * 0.72 },
        hemRight,
      ],
      "skirt-side"
    ),
    // Низ чуть провисает — так юбка выглядит тканью, а не картоном.
    ...curveThrough(
      [hemRight, { x: hemHalf * 0.5, y: hemY - Math.abs(hemHalf - waistHalf) * 0.06 }, hemCentre],
      "hem"
    ),
    line(hemCentre, waistCentre, "skirt-centre"),
  ];

  return {
    id,
    name,
    outline,
    darts: [],
    notches: [],
    // Долевая юбки идёт вертикально: расклешение идёт по нити, и кроить
    // юбку «по диагонали» нельзя.
    grain: {
      from: { x: waistHalf * 0.5, y: hemY * 0.12 },
      to: { x: waistHalf * 0.5, y: hemY * 0.9 },
    },
    grainReference: { edge: "gather-waist", perpendicular: true },
    seamEdges: [],
  };
}
