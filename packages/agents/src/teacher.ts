import {
  buildBookQueries,
  citationKey,
  rankCitations,
  type BookCitation,
  type BookHit,
} from "@shveyka/core/pattern/bookSearch";
import { queryTrigrams } from "@shveyka/core/pattern/books";

/**
 * Агент-«Учитель»: ищет по историческим книгам и отвечает цитатами.
 *
 * ## Зачем он нужен
 *
 * Человек спрашивает «а как в книге делают клиньевую юбку». Честный ответ на
 * такой вопрос — не пересказ, а **выдержка с номером печатной страницы**:
 * человек открывает книгу и проверяет. Поэтому «Учитель» не сочиняет текст,
 * а находит кусок книги и отдаёт его вместе со страницей.
 *
 * ## Почему поиск внедряется
 *
 * Книги лежат в базе, а пакет `agents` о базе не знает: границы пакетов в
 * проекте строгие. Поэтому поиск — это зависимость `BookSearcher`, которую
 * передаёт вызывающий код. Так тесты идут без базы и без сети.
 *
 * ## Как он ведёт себя при отказе
 *
 * Книга — это дополнение, а не условие: если поиск не ответил, «Учитель»
 * возвращает пустой результат и пишет предупреждение в журнал. Конвейер
 * «красная нить» от этого не останавливается — как и от недоступного Exa.
 */

/** Имя агента-«Учителя» в трассе. */
export const TEACHER_AGENT = "Учитель";

/** Сколько цитат уходит в промпт конструктора. */
export const MAX_CITATIONS = 5;

/** Сколько результатов берём из одного поискового запроса. */
const RESULTS_PER_QUERY = 5;

/**
 * Поиск по книгам: запрос → найденные выдержки.
 *
 * Возвращает готовые цитаты: книга, страница, раздел и текст выдержки.
 */
export type BookSearcher = (query: string, options: { limit?: number }) => Promise<BookCitation[]>;

/** Что нашёл «Учитель». */
export type TeacherResult = {
  /** Выдержки с проверяемым номером страницы. */
  citations: BookCitation[];
  /** Запросы, по которым искали: их видно в трассе. */
  queries: string[];
};

/**
 * Ищет по книгам по замыслу человека.
 *
 * Запросы собираются из русского замысла: латинские слова из него самого и
 * подсказки по найденным русским терминам. Результаты всех запросов
 * склеиваются, дубли отбрасываются, а оставшиеся ранжируются по числу
 * совпавших триграмм и режутся до `limit`.
 */
export async function searchBooksInLibrary(
  intent: string,
  searcher: BookSearcher,
  options?: { limit?: number; perQuery?: number }
): Promise<TeacherResult> {
  const limit = options?.limit ?? MAX_CITATIONS;
  const perQuery = options?.perQuery ?? RESULTS_PER_QUERY;
  const queries = buildBookQueries(intent);

  const grams = new Set<string>();
  const hits: BookHit[] = [];

  for (const query of queries) {
    for (const gram of queryTrigrams(query)) grams.add(gram);
    try {
      const found = await searcher(query, { limit: perQuery });
      hits.push(...found);
    } catch (err) {
      // Отказ поиска не должен ронять конвейер: книга — дополнение.
      console.warn("[teacher] поиск по книгам не ответил", {
        query,
        name: err instanceof Error ? err.name : "unknown",
      });
    }
  }

  // Одна и та же страница может прийти из нескольких запросов: оставляем её
  // один раз, иначе в промпте будет одно и то же двумя словами.
  const unique = new Map<string, BookHit>();
  for (const hit of hits) {
    const key = citationKey(hit);
    if (!unique.has(key)) unique.set(key, hit);
  }

  const citations = rankCitations([...unique.values()], [...grams]).slice(0, limit);
  return { citations, queries };
}
