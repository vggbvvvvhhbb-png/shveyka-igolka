/**
 * Класс изделия: то, что человек просит, и то, что лежит в каталоге.
 *
 * Главное свойство этого модуля — **класс не подменяется**. Человек просит
 * «юбку-карандаш», а в каталоге лежит «юбка на резинке»: это два разных
 * изделия, и второе нельзя выдать за первое. Раньше ближайшая запись
 * каталога подставлялась вместо запрошенной, и человек получал инструкцию
 * «выкроите два прямоугольника» вместо юбки-карандаш.
 *
 * Поэтому класс здесь — не украшение, а проверяемое свойство: по нему
 * решается, можно ли отвечать записью каталога, или надо честно сказать,
 * что такого изделия в базе нет.
 *
 * Словарь классов — в одном месте, чтобы каталог и студия говорили об
 * одних и тех же вещах. Классы делятся на два вида:
 *
 * - **классы каталога** — есть запись в базе (юбка на резинке, прямое
 *   платье, блузка, наволочка, шторы, постельный комплект);
 * - **классы без записи** — человек их называет, а в базе их нет
 *   (юбка-карандаш, юбка клиньевая, платье А-силуэта, приталенный жакет).
 *   Для них ответ — честный отказ, а не соседняя запись.
 *
 * Модуль чистый: ни сети, ни БД, ни файлов. Его можно покрыть тестом.
 */

/** Идентификатор класса изделия. */
export type GarmentClassId =
  | "pencil-skirt"
  | "gored-skirt"
  | "a-line-dress"
  | "fitted-jacket"
  | "boxy-jacket"
  | "elastic-skirt"
  | "straight-dress"
  | "shirt-dress"
  | "blouse"
  | "pillowcase"
  | "curtains"
  | "bedding"
  | "trousers";

/** Описание класса изделия. */
export type GarmentClass = {
  /** Идентификатор: он же ключ в реестре классов и в каталоге. */
  id: GarmentClassId;
  /** Название для человека. */
  label: string;
  /**
   * Типы изделий каталога, которые этому классу соответствуют.
   *
   * Пустой список означает: в базе этого класса нет. Это не ошибка словаря,
   * а факт о базе, и по нему строится честный отказ.
   */
  catalogTypes: readonly string[];
  /**
   * Слова, по которым класс узнают в свободном тексте.
   *
   * Слова от нижнего регистра и без дефисов: «юбка-карандаш» и «юбка
   * карандаш» — одно и то же.
   */
  hints: readonly string[];
};

/**
 * Словарь классов.
 *
 * Порядок записи — порядок приоритета: если в тексте нашлись слова двух
 * классов, побеждает тот, у которого совпало более длинное слово, а при
 * равенстве — тот, кто стоит выше в этом списке.
 */
export const GARMENT_CLASSES: Record<GarmentClassId, GarmentClass> = {
  "pencil-skirt": {
    id: "pencil-skirt",
    label: "Юбка-карандаш",
    catalogTypes: [],
    hints: ["карандаш", "pencil skirt", "юбка карандаш", "юбка-карандаш"],
  },
  "gored-skirt": {
    id: "gored-skirt",
    label: "Юбка клиньевая",
    catalogTypes: [],
    hints: ["клиньев", "клиньевая", "клиньевые", "клиньями", "gored"],
  },
  "a-line-dress": {
    id: "a-line-dress",
    label: "Платье А-силуэта",
    catalogTypes: [],
    hints: ["а-силуэт", "асилуэт", "a-line", "a line"],
  },
  "fitted-jacket": {
    id: "fitted-jacket",
    label: "Приталенный жакет",
    catalogTypes: [],
    hints: ["жакет", "пиджак", "приталенный жакет", "приталенный пиджак"],
  },
  "boxy-jacket": {
    id: "boxy-jacket",
    label: "Жакет прямой/коробчатый",
    catalogTypes: [],
    hints: [
      "жакет в пижамном стиле",
      "пижамный жакет",
      "прямой и свободный жакет",
      "прямой свободный жакет",
      "без вытачек жакет",
      "без рельефов жакет",
      "коробчатый жакет",
      "коробчатый пиджак",
      "прямой силуэт жакет",
      "boxy jacket",
    ],
  },
  "elastic-skirt": {
    id: "elastic-skirt",
    label: "Юбка на резинке",
    catalogTypes: ["skirt_elastic"],
    hints: ["на резинке", "резинке", "elastic"],
  },
  "straight-dress": {
    id: "straight-dress",
    label: "Прямое платье",
    catalogTypes: ["dress_straight"],
    hints: ["прямое платье", "прямой силуэт"],
  },
  "shirt-dress": {
    id: "shirt-dress",
    label: "Платье-рубашка",
    // В базе платье-рубашки нет: «Простое прямое платье» — это платье на
    // потайной молнии, а платье-рубашка застёгивается вперёд и имеет воротник.
    // Это разные изделия, и одно нельзя выдать за другое.
    catalogTypes: [],
    hints: ["платье-рубашка", "рубашка-платье", "shirt dress"],
  },
  blouse: {
    id: "blouse",
    label: "Блузка с рукавом и манжетами",
    catalogTypes: ["blouse_with_sleeves"],
    hints: ["блузка", "блузку"],
  },
  pillowcase: {
    id: "pillowcase",
    label: "Наволочка",
    catalogTypes: ["pillowcase"],
    hints: ["наволочка", "наволочку"],
  },
  curtains: {
    id: "curtains",
    label: "Шторы",
    catalogTypes: ["curtains"],
    hints: ["шторы", "штора", "штору", "занавес"],
  },
  bedding: {
    id: "bedding",
    label: "Постельный комплект",
    catalogTypes: ["bedding_set"],
    hints: ["постельный комплект", "пододеяльник", "простыня", "простыню"],
  },
  trousers: {
    id: "trousers",
    label: "Брюки классические",
    catalogTypes: ["trousers"],
    hints: ["брюки", "брюк", "штаны", "джинсы", "шорты", "trousers", "pants", "slacks"],
  },
};

/** Все идентификаторы классов — по порядку словаря. */
export const GARMENT_CLASS_IDS = Object.keys(GARMENT_CLASSES) as GarmentClassId[];

/**
 * Приводит текст к виду, в котором ищутся слова класса.
 *
 * Регистр, «ё» и дефисы приводятся к общему виду: «Юбка-карандаш»,
 * «юбка карандаш» и «юбка—карандаш» — один и тот же замысел.
 */
export function normalizeClassText(text: string): string {
  return text
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[-–—_/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Определяет класс изделия по замыслу человека.
 *
 * Возвращает `null`, если класс не назван: «юбка» без уточнений — это не
 * «юбка на резинке» и не «юбка-карандаш», и гадать здесь нельзя.
 *
 * Приоритет подсказок:
 * 1. Количество слов в подсказке (многословные важнее однословных)
 * 2. Длина подсказки в символах
 * 3. Порядок в словаре (GARMENT_CLASS_IDS)
 *
 * «Юбка-карандаш на резинке» — это юбка-карандаш, а не юбка на резинке:
 * форма изделия важнее способа её кроя.
 */
export function detectGarmentClass(text: string): GarmentClassId | null {
  const normalized = normalizeClassText(text);
  if (!normalized) return null;

  let bestMatch: {
    id: GarmentClassId;
    hintWords: number;
    hintLength: number;
    dictOrder: number;
  } | null = null;

  for (let dictOrder = 0; dictOrder < GARMENT_CLASS_IDS.length; dictOrder++) {
    const id = GARMENT_CLASS_IDS[dictOrder];
    for (const hint of GARMENT_CLASSES[id].hints) {
      const normalizedHint = normalizeClassText(hint);
      if (normalized.includes(normalizedHint)) {
        const hintWords = normalizedHint.split(" ").length;
        const hintLength = normalizedHint.length;
        if (
          !bestMatch ||
          hintWords > bestMatch.hintWords ||
          (hintWords === bestMatch.hintWords && hintLength > bestMatch.hintLength) ||
          (hintWords === bestMatch.hintWords && hintLength === bestMatch.hintLength && dictOrder < bestMatch.dictOrder)
        ) {
          bestMatch = { id, hintWords, hintLength, dictOrder };
        }
      }
    }
  }

  return bestMatch?.id ?? null;
}

/** Класс записи каталога по её типу изделия. */
export function garmentClassOfCatalogType(garmentType: string): GarmentClassId | null {
  for (const id of GARMENT_CLASS_IDS) {
    if (GARMENT_CLASSES[id].catalogTypes.includes(garmentType)) return id;
  }
  return null;
}

/** Типы изделий каталога, которые соответствуют классу. */
export function catalogTypesOfGarmentClass(classId: GarmentClassId): readonly string[] {
  return GARMENT_CLASSES[classId].catalogTypes;
}

/** Название класса для человека. */
export function garmentClassLabel(classId: GarmentClassId): string {
  return GARMENT_CLASSES[classId].label;
}

/**
 * Есть ли в каталоге запись этого класса.
 *
 * Ответ «нет» — не ошибка, а повод для честного отказа: сказать человеку,
 * чего в базе нет, вместо того чтобы подставить соседнее изделие.
 */
export function hasCatalogGarment(classId: GarmentClassId): boolean {
  return GARMENT_CLASSES[classId].catalogTypes.length > 0;
}

/** Запись каталога в том виде, в каком о ней известен класс. */
export type ClassMention = {
  /** Название записи: по нему видно, какое изделие запись описывает. */
  name: string;
  /** Класс изделия записи; `undefined` — у тканей и швов класса нет. */
  garmentClass?: GarmentClassId;
};

/**
 * Называет ли текст изделие этого класса.
 *
 * Сравнение — по основе слова, как в поиске по каталогу: «наволочка»,
 * «наволочки» и «наволочку» — одно и то же изделие. Сравнение по полному
 * слову не годилось бы: падежная форма не входила бы в подсказку, и запись
 * «Постельный комплект (… 2 наволочки)» перестала бы отвечать на вопрос
 * про наволочку.
 *
 * Многословная подсказка («платье-рубашка») сравнивается целиком, по
 * основам каждого слова: основа первого слова «платье» сама по себе ничего
 * не значит — иначе на вопрос про платье-рубашку подходило бы любое платье.
 */
export function mentionsGarmentClass(classId: GarmentClassId, text: string): boolean {
  const normalized = normalizeClassText(text);
  if (!normalized) return false;
  const textStems = normalized.split(" ").map((word) => word.slice(0, 5));

  for (const hint of GARMENT_CLASSES[classId].hints) {
    const needle = normalizeClassText(hint);
    if (normalized.includes(needle)) return true;

    const hintWords = needle.split(" ").filter((word) => word.length > 0);
    if (hintWords.length === 0) continue;

    if (hintWords.length === 1) {
      if (textStems.includes(hintWords[0].slice(0, 5))) return true;
      continue;
    }

    // Многословная подсказка: ищем подряд идущие слова с теми же основами.
    const hintStems = hintWords.map((word) => word.slice(0, 5));
    for (let start = 0; start + hintStems.length <= textStems.length; start++) {
      const slice = textStems.slice(start, start + hintStems.length);
      if (slice.every((stem, index) => stem === hintStems[index])) return true;
    }
  }
  return false;
}

/**
 * Совместима ли запись каталога с запрошенным классом.
 *
 * Правило одно: **изделие другого класса не выдаётся за запрошенное**.
 *
 * - запись того же класса — совместима;
 * - запись без класса (ткань, шов) — совместима: материал не заменяет изделие,
 *   его можно предложить как помощь;
 * - запись другого класса — совместима только если сама называет нужное
 *   изделие: «Постельный комплект (… 2 наволочки)» честно отвечает на
 *   вопрос про наволочку, а «Юбка на резинке» не отвечает на вопрос про
 *   юбку-карандаш.
 */
export function isClassCompatible(classId: GarmentClassId, entry: ClassMention): boolean {
  if (entry.garmentClass === classId) return true;
  if (entry.garmentClass === undefined) return true;
  return mentionsGarmentClass(classId, entry.name);
}
