import {
  detectGarmentClass,
  garmentClassLabel,
  hasCatalogGarment,
  isClassCompatible,
  type GarmentClassId,
} from "../pattern/garmentClass";
import type { PageKind } from "./pageContext";

/** Запись каталога в плоском виде — для подсказок при мягком отказе. */
export interface PoolEntry {
  kind: PageKind;
  slug: string;
  name: string;
  aliases?: readonly string[];
  /**
   * Класс изделия записи.
   *
   * У проектов класс есть — это тип изделия из каталога. У тканей и швов его
   * нет: ткань не бывает «юбкой-карандаш», и предлагать её вместо изделия
   * можно только как материал, а не как замену изделия.
   */
  garmentClass?: GarmentClassId;
}

const words = (s: string): string[] =>
  s
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^a-zа-я0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2);

/** Грубая основа: первые 5 букв ловят «джинса / джинсовая / джинсы». */
const stems = (s: string): Set<string> => new Set(words(s).map((w) => w.slice(0, 5)));

/**
 * Ближайшие записи каталога к вопросу: пересечение основ слов, лучшие — первыми.
 *
 * Класс изделия при этом не подменяется: если человек назвал изделие
 * («юбка-карандаш»), записи другого класса («Юбка на резинке») в подсказку не
 * попадают. Иначе мягкий отказ превращался в подмену: человеку обещали
 * юбку-карандаш, а давали инструкцию кроить прямоугольник на резинке.
 *
 * Записи без класса (ткани, швы) остаются: материал и способ обработки —
 * не замена изделия.
 */
export function suggestNearest(query: string, pool: readonly PoolEntry[], limit = 3): PoolEntry[] {
  const q = stems(query);
  if (q.size === 0) return [];

  const requested = detectGarmentClass(query);

  return pool
    .map((e) => {
      const own = stems([e.name, ...(e.aliases ?? [])].join(" "));
      let hit = 0;
      for (const s of q) if (own.has(s)) hit++;
      return { e, hit };
    })
    .filter((x) => x.hit > 0)
    .filter((x) => {
      if (!requested) return true;
      return isClassCompatible(requested, {
        name: x.e.name,
        ...(x.e.garmentClass ? { garmentClass: x.e.garmentClass } : {}),
      });
    })
    .sort((a, b) => b.hit - a.hit || a.e.name.localeCompare(b.e.name, "ru"))
    .slice(0, limit)
    .map((x) => x.e);
}

/**
 * Правило мягкого отказа.
 *
 * Заменяет прежнее «В каталоге Швейки этого нет»: вместо отказа модель
 * называет, чего именно не хватает, и предлагает ближайшее из переданных
 * данных либо задаёт один уточняющий вопрос.
 */
export const SOFT_REFUSAL_RULE =
  "Если точного ответа в данных нет: не пиши просто «этого нет». Скажи, чего именно нет, " +
  "и предложи ближайшее из переданных данных ИЛИ задай один уточняющий вопрос. " +
  "Не выдумывай записи, которых нет в переданных данных.";

/**
 * Правило «класс не подменяется».
 *
 * Отдельное правило, потому что мягкий отказ без него и есть источник подмены:
 * модель честно говорит «точного нет», но тут же предлагает соседнее
 * изделие — и человек читает это как «у нас есть то, что вы просили».
 */
export const CLASS_SUBSTITUTION_RULE =
  "Если человек назвал конкретное изделие, а в переданных данных нет изделия этого класса — " +
  "не выдавай изделие другого класса за замену. Скажи прямо, что такого изделия в базе нет, " +
  "и предложи уточнить замысел или взять то, что действительно есть.";

/** Блок с ближайшими записями — подсказка модели, на что переключиться. */
export function buildFallbackBlock(
  suggestions: readonly PoolEntry[],
  options?: { requestedClass?: GarmentClassId | null }
): string {
  const requested = options?.requestedClass ?? null;

  if (requested && !hasCatalogGarment(requested)) {
    const label = garmentClassLabel(requested);
    const list = suggestions.length
      ? suggestions.map((s) => `- ${s.name} (slug: ${s.slug})`).join("\n")
      : "- подходящих записей в базе нет";
    return [
      `Человек спросил про «${label}». В базе такого изделия нет: ни проекта этого класса, ни выкройки.`,
      "Отвечай честно: скажи, что такого изделия в базе нет, и предложи уточнить замысел.",
      "Изделие другого класса за замену не выдавай.",
      "Материалы и швы, которые можно предложить как помощь:",
      list,
    ].join("\n");
  }

  if (suggestions.length === 0) return "";
  const list = suggestions.map((s) => `- ${s.name} (slug: ${s.slug})`).join("\n");
  return `По вопросу нет точных данных. Ближайшие записи каталога, которые можно предложить:\n${list}`;
}
