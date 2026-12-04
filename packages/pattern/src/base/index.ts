/**
 * Новая база построения: closed-form чертежи от мерок.
 *
 * Старые рецепты (Blair, Zeisler, ICS, Pivnick) не выброшены: они остаются
 * как «методика и история» и как эталон для сравнения. Но геометрию изделий
 * теперь строит эта база.
 *
 * Главное отличие от старого подхода: ни одной дюймовой константы и ни
 * одной «доли от книги». Все размеры выводятся из мерок по формулам, а
 * оставшиеся пропорции (наклон плеча, глубина горловины) собраны в
 * версионируемых таблицах `tables.ts`.
 */

export {
  BASE_TABLES_VERSION,
  COLLAR_TABLE,
  FACING_TABLE,
  LINING_TABLE,
  POCKET_TABLE,
  SLEEVE_TABLE,
  SKIRT_TABLE,
  TORSO_TABLE,
  TROUSERS_TABLE,
} from "./tables";
export {
  GARMENT_PROPORTION_GROUPS,
  PROPORTION_GROUPS,
  proportionEntries,
  type ProportionEntry,
  type ProportionGroup,
  type ProportionGroupId,
  type ProportionNote,
  type ProportionStatus,
  type ProportionStatusMap,
} from "./tables";
export {
  FREESEWING_CARD,
  SOURCE_CARDS,
  sourceCard,
  type LicenseCode,
  type Redistribution,
  type SourceCard,
} from "./sources";
export { curveThrough, distance, line, polylineLength, type P } from "./curves";
export {
  draftTorso,
  type DraftPiece,
  type InternalLine,
  type TorsoDraft,
  type TorsoLandmarks,
  type TorsoMeasures,
  type TorsoOptions,
} from "./torso";
export { draftSleeve, type SleeveDraft, type SleeveOptions } from "./sleeve";
export { draftCollar, type CollarOptions } from "./collar";
export { draftGatheredSkirt, type SkirtOptions } from "./skirt";
export { draftFacing, type FacingOptions } from "./facing";
export { draftLining, type LiningDraft, type LiningOptions } from "./lining";
export { draftPatchPocket, draftPocketFlap, type PocketAnchor } from "./pocket";
export { chainPoints, offsetChainToRight, resamplePolyline, segmentPoints } from "./chain";
export {
  draftTrousers,
  type TrousersDraft,
  type TrousersMeasures,
  type TrousersOptions,
} from "./trousers";
export { toPatternPiece, type PieceMeta } from "./piece";
export {
  BASE_EASE,
  baseJacketRecipe,
  baseNightgownRecipe,
  baseTrousersRecipe,
  buildBaseJacket,
  buildBaseNightgown,
  buildBaseTrousers,
} from "./garments";
