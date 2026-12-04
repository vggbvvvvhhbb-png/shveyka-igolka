/**
 * Карточки источников, по которым сверяются пропорции.
 *
 * У каждой карточки обязательны три поля — `licenseCode`, `licenseData`,
 * `redistribution` (V4.3, §9.2). Одного поля «лицензия» мало: код и данные
 * лицензируются по-разному, и право перепубликовывать геометрию выкроек —
 * это третий, отдельный вопрос.
 *
 * Карточка — это не украшение: показывая человеку «сверено с FreeSewing»,
 * надо честно сказать, что именно оттуда взято и под какими правами.
 */

/** Лицензия на код источника. */
export type LicenseCode = "MIT" | "BSD-1.0" | "CC-BY-4.0" | "GPL-3.0" | "LGPL-3.0" | "MPL-2.0";

/** Что можно делать с геометрией источника. */
export type Redistribution =
  /** Можно встроить как зависимость, с уведомлением. */
  | "embeddable"
  /** Можно публиковать с атрибуцией. */
  | "attribution"
  /** Только для сверки, в репозиторий — нельзя. */
  | "reference-only";

/** Карточка источника. */
export type SourceCard = {
  /** Идентификатор источника. */
  id: string;
  /** Название источника. */
  title: string;
  /** Где лежит. */
  url: string;
  /** Лицензия на код. */
  licenseCode: LicenseCode;
  /** Права на данные (геометрию выкроек, если она отдельно оговорена). */
  licenseData: string;
  /** Что можно делать с геометрией. */
  redistribution: Redistribution;
  /** Что берём из источника. */
  take: string;
  /** Чем это опасно. */
  risk: string;
  /** Что именно прочитано при проверке. */
  verified: string;
  /** Дата проверки. */
  verifiedAt: string;
};

/**
 * FreeSewing — независимый источник форм (слой 2) и эталон параметрического
 * DSL.
 *
 * Код — MIT, монорепозиторий на Codeberg. Отдельной лицензии на саму
 * геометрию выкроек не найдено, поэтому трактуем её как MIT с атрибуцией и не
 * переименовываем дизайны.
 */
export const FREESEWING_CARD: SourceCard = {
  id: "freesewing",
  title: "FreeSewing (дизайны brian и titan)",
  url: "https://codeberg.org/freesewing/freesewing",
  licenseCode: "MIT",
  licenseData:
    "Отдельной лицензии на геометрию выкроек не найдено (не проверено) — трактуем как MIT с атрибуцией.",
  redistribution: "embeddable",
  take: "Независимый источник формы (слой 2) и эталон параметрического DSL. Для сверки пропорций взяты только числа из исходного кода дизайнов: ширина горловины и глубина горловины спинки (brian), способ задания переда и спинки брюк (titan).",
  risk: "«MIT на код» ≠ «CC0 на геометрию»: права на сами выкройки отдельно не оговорены. Вендорить монорепозиторий (~793 MiB) не нужно, дизайны переименовывать нельзя.",
  verified:
    "04.12.2026: designs/brian/src/base.mjs (collarFactor 4,8; collarEase 5%; backNeckCutout 5%; armholeDepth 2%; bicepsEase 15%; acrossBackFactor 98%), designs/titan/src/front.mjs (перед и спинка задаются разными мерками), LICENSE (MIT, © 2022 Joost De Cock).",
  verifiedAt: "2026-12-04",
};

/** Все карточки источников. */
export const SOURCE_CARDS: SourceCard[] = [FREESEWING_CARD];

/** Карточка источника по идентификатору. */
export function sourceCard(id: string): SourceCard | undefined {
  return SOURCE_CARDS.find((card) => card.id === id);
}
