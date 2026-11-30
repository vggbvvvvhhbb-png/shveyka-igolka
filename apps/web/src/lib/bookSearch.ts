import { bookTitle } from "@shveyka/core/pattern/bookSearch";
import { queryTrigrams } from "@shveyka/core/pattern/books";
import { getDbSingleton, queries } from "@shveyka/db";
import type { BookSearcher } from "@shveyka/agents";

/**
 * Поиск по книгам для агента-«Учителя».
 *
 * ## Зачем этот файл
 *
 * Пакет агентов о базе не знает: границы пакетов в проекте строгие. Поэтому
 * поиск по книгам — это зависимость, которую собирает тот, кто знает и про базу,
 * и про агентов. Здесь это веб-приложение.
 *
 * ## Как устроен поиск
 *
 * Запрос человека переводится в триграммы, а база отдаёт куски, у которых
 * есть общие триграммы. Триграммы, а не слова, потому что в трёх книгах из
 * семи слова в OCR слиплись, и поиск по словам там не работает вовсе.
 *
 * Человеку показывают не кусок целиком, а выдержку с номером печатной
 * страницы: страницу можно открыть и проверить.
 *
 * ## Когда поиска нет
 *
 * Если база не настроена (`DATABASE_URL` не задан) или в ней ещё нет кусков
 * книг, поиск просто ничего не возвращает. Конвейер «красная нить» от этого
 * не останавливается: книга — дополнение, а не условие сборки выкройки.
 */

/** Сколько кусков берём из одного запроса. */
const DEFAULT_LIMIT = 5;

/**
 * Ищет выдержки по запросу.
 *
 * Пустой результат — честный ответ «в книгах по этому запросу ничего нет».
 * Ошибка базы не поднимается наружу: её ловит сам агент-«Учитель», и конвейер
 * продолжает работу без цитат.
 */
export const searchBooks: BookSearcher = async (query, options) => {
  const grams = queryTrigrams(query);
  if (grams.length === 0) return [];

  // Без адреса базы поднимать пул соединений незачем: запрос всё равно не
  // пройдёт, а пул останется висеть до конца процесса.
  if (!process.env.DATABASE_URL) return [];

  const hits = await queries.searchBookChunks(
    getDbSingleton(),
    grams,
    options.limit ?? DEFAULT_LIMIT
  );

  return hits.map((hit) => ({
    id: hit.id,
    book: hit.book,
    title: bookTitle(hit.book),
    ...(hit.chapter ? { chapter: hit.chapter } : {}),
    page: hit.page,
    text: hit.text,
    score: hit.score,
  }));
};
