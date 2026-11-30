import { z } from "zod";
import { BOOK_CATALOG, bookById, normalizeForSearch, splitSentences, trigrams } from "./books";

/**
 * Поиск по книгам: замысел человека → честные цитаты с номером страницы.
 *
 * ## Зачем это нужно
 *
 * Семь исторических книг — это алгоритмы построения, а не текст для чтения.
 * Человек спрашивает «а как в книге делают клиньевую юбку», и агент-«Учитель»
 * должен ответить **выдержкой с проверяемым номером печатной страницы**, а не
 * пересказом по памяти. Поэтому здесь всё устроено так:
 *
 * - ответ агента — это `BookCitation`: кусок текста, страница и раздел;
 * - страница печатная, а не номер скана: человек открывает книгу и проверяет;
 * - в промпт уходит не весь кусок, а лучшее предложение из него: иначе
 *   модель получит простыню и перескажет её своими словами.
 *
 * ## Где проходит граница
 *
 * Геометрию и числа считает код, а модель не пишет миллиметры. Книга даёт
 * **основание** (какой крой, какое правило), а размеры всё равно считаются по
 * меркам человека. Поэтому цитата — это не ответ, а ссылка, по которой
 * человек может проверить чертёж.
 */

/**
 * Цитата из книги: кусок текста с проверяемым номером печатной страницы.
 *
 * Схема закрытая: у цитаты обязаны быть книга, страница и сам текст.
 * Без номера страницы это был бы пересказ, а он в проекте не годится.
 */
export const BookCitationSchema = z.object({
  /** Идентификатор куска: по нему одна выдержка не попадает в список дважды. */
  id: z.string().min(1).optional(),
  /** Книга: идентификатор из `BOOK_CATALOG`. */
  book: z.string().min(1),
  /** Название книги для человека: «Pivnick 1949». */
  title: z.string().min(1),
  /** Раздел книги, если выдержка в него попала. */
  chapter: z.string().max(120).optional(),
  /** Печатный номер страницы: по нему человек открывает книгу и проверяет. */
  page: z.number().int().positive(),
  /** Выдержка: то, что уходит в промпт и показывается человеку. */
  text: z.string().min(1),
  /** Сколько поисковых триграмм совпало: чем больше, тем ближе выдержка к запросу. */
  score: z.number().int().nonnegative(),
});

export type BookCitation = z.infer<typeof BookCitationSchema>;

/**
 * Кусок книги, из которого получается цитата.
 *
 * Схема БД отдаёт куски с триграммами, а готовые цитаты — уже без них.
 * Оба типа годятся сюда: если триграмм нет, они считаются по тексту.
 */
export type BookHit = {
  /** Идентификатор куска. */
  id?: string;
  /** Книга: идентификатор из `BOOK_CATALOG`. */
  book: string;
  /** Название книги: если его нет, берётся из каталога. */
  title?: string;
  /** Раздел книги, если кусок в него попал. */
  chapter?: string;
  /** Печатный номер страницы. */
  page: number;
  /** Текст куска. */
  text: string;
  /** Триграммы куска: по ним считается совпадение с запросом. */
  tri?: string[];
  /** Оценка поиска: если её нет, считается по совпавшим триграммам. */
  score?: number;
};

/** Длина выдержки в промпте: длиннее — модель начинает пересказывать. */
export const MAX_CITATION_CHARS = 320;

/**
 * Короче этой длины выдержка сама по себе бесполезна.
 *
 * Короткая фраза («Cut it twice.») ничего не объясняет, поэтому к ней
 * добавляется следующее предложение — если оба умещаются в лимит.
 */
const MIN_FRAGMENT_CHARS = 100;

/**
 * Название книги для человека: «Pivnick 1949».
 *
 * Имя короткое и год — как в каталоге изделий («Pivnick 1949», «Blair 1897»),
 * потому что полное название книги в ссылке только мешает. Короткое имя
 * берётся из идентификатора: `pivnick1949` → `Pivnick 1949`, `ics1926` →
 * `ICS 1926`. Неизвестная книга показывается как есть.
 */
export function bookTitle(bookId: string): string {
  const book = bookById(bookId);
  if (!book) return bookId;
  const stem = book.id.replace(/\d+$/, "");
  const name = stem.length <= 3 ? stem.toUpperCase() : stem[0].toUpperCase() + stem.slice(1);
  return `${name} ${book.year}`;
}

/**
 * Ключ цитаты: по нему дубликаты отбрасываются.
 *
 * Идентификатор куска — самый точный ключ, но у готовой цитаты его может не
 * быть. Тогда ключом становится книга и страница: две выдержки с одной
 * страницы — это одна и та же выдержка.
 */
export function citationKey(citation: { id?: string; book: string; page: number }): string {
  return citation.id ?? `${citation.book}:${citation.page}`;
}

/**
 * Раздел книги в ссылке.
 *
 * Раздел приходит в трёх видах: номером главы («IX»), названием («Skirts»)
 * или обоими сразу («IX «Skirts»»). Номер и готовая ссылка остаются как есть,
 * а название берётся в кавычки — так его видно, что это название раздела.
 */
function chapterPart(chapter: string): string {
  const trimmed = chapter.trim();
  if (trimmed.includes("«")) return trimmed;
  if (/^(?:\d+|[IVXLCDM]+)$/i.test(trimmed)) return trimmed;
  return `«${trimmed}»`;
}

/**
 * Человекочитаемая ссылка на цитату: `Pivnick 1949, гл. IX «Skirts», с. 88`.
 *
 * Без раздела ссылка короче: `Pivnick 1949, с. 88`. Номер страницы есть
 * всегда — без него цитату не проверить.
 */
export function citationLine(citation: BookCitation): string {
  const title = citation.title.trim() || bookTitle(citation.book);
  const chapter = citation.chapter?.trim();
  const parts: string[] = [title];
  if (chapter) parts.push(`гл. ${chapterPart(chapter)}`);
  parts.push(`с. ${citation.page}`);
  return parts.join(", ");
}

/**
 * Сколько поисковых триграмм совпало в тексте.
 */
function matchCount(text: string, wanted: Set<string>): number {
  if (wanted.size === 0) return 0;
  let count = 0;
  for (const gram of new Set(trigrams(normalizeForSearch(text)))) {
    if (wanted.has(gram)) count += 1;
  }
  return count;
}

/**
 * Обрезает текст по лимиту, стараясь не разрывать слово.
 *
 * Обрезка помечается многоточием: человек должен видеть, что выдержка
 * показана не целиком, иначе она читается как точная цитата.
 */
function cutToLimit(text: string): string {
  if (text.length <= MAX_CITATION_CHARS) return text;
  const cut = text.slice(0, MAX_CITATION_CHARS);
  const space = cut.lastIndexOf(" ");
  const base = space > MAX_CITATION_CHARS / 2 ? cut.slice(0, space) : cut;
  return `${base.trimEnd()}…`;
}

/**
 * Выбирает из куска самое полезное предложение.
 *
 * Границы предложений — по точкам и знакам (см. `splitSentences`): в слипленных
 * файлах это единственный надёжный признак конца мысли. Побеждает то
 * предложение, в котором совпало больше всего поисковых триграмм.
 */
function bestFragment(text: string, wanted: Set<string>): string {
  const sentences = splitSentences(text)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0);
  if (sentences.length === 0) return cutToLimit(text.trim());

  let bestIndex = 0;
  let bestScore = -1;
  sentences.forEach((sentence, index) => {
    const score = matchCount(sentence, wanted);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  });

  let fragment = sentences[bestIndex];
  const next = sentences[bestIndex + 1];
  if (next && fragment.length < MIN_FRAGMENT_CHARS) {
    const joined = `${fragment} ${next}`;
    if (joined.length <= MAX_CITATION_CHARS) fragment = joined;
  }
  return cutToLimit(fragment);
}

/**
 * Ранжирует найденные куски и превращает их в цитаты.
 *
 * Порядок определяется числом совпавших триграмм: чем больше совпадений, тем
 * ближе выдержка к запросу. При равенстве побеждает меньший номер страницы,
 * а затем идентификатор — так список получается одинаковым от запуска к запуску.
 *
 * Победитель не уходит в промпт целиком: из него вырезается предложение с
 * наибольшим числом совпадений, чтобы модель получила выдержку, а не страницу.
 */
export function rankCitations(hits: BookHit[], grams: string[]): BookCitation[] {
  const wanted = new Set(grams);

  const scored = hits.map((hit) => {
    const score =
      hit.score ??
      (hit.tri
        ? [...wanted].filter((gram) => hit.tri?.includes(gram)).length
        : matchCount(hit.text, wanted));
    return { hit, score };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.hit.page !== b.hit.page) return a.hit.page - b.hit.page;
    return (a.hit.id ?? "").localeCompare(b.hit.id ?? "");
  });

  return scored.map(({ hit, score }) => ({
    ...(hit.id ? { id: hit.id } : {}),
    book: hit.book,
    title: hit.title?.trim() || bookTitle(hit.book),
    ...(hit.chapter ? { chapter: hit.chapter } : {}),
    page: hit.page,
    text: bestFragment(hit.text, wanted),
    score,
  }));
}

/**
 * Словарь подсказок: русский термин изделия → английские слова для поиска.
 *
 * Книги написаны по-английски, а человек спрашивает по-русски. Без перевода
 * поиск не находит ничего: триграммы русского запроса в английском тексте не
 * встречаются. Поэтому словарь — это маленький мост между двумя языками.
 *
 * Словарь расширяемый: новая тема добавляется одной строкой. Значение —
 * короткая английская фраза, которая должна встречаться в тексте книг.
 */
export const BOOK_TOPIC_HINTS: Record<string, string> = {
  // Крой юбок.
  клиньев: "gored skirt panels",
  клиньевая: "gored skirt",
  круглая: "circular skirt",
  солнце: "circular skirt",
  полукруг: "half circle skirt",
  четверть: "quarter circle skirt",
  юбка: "skirt",
  // Нижнее бельё и домашняя одежда.
  слип: "slip petticoat",
  комбинация: "slip petticoat",
  подъюбник: "petticoat",
  "ночная рубашка": "nightgown",
  рубашка: "shirt",
  фартук: "apron",
  детск: "childs drawers",
  панталоны: "drawers",
  // Конструкция: вытачки, сборки, кокетки.
  вытачка: "dart",
  оборка: "gathers ruffle",
  складка: "pleat",
  кокетка: "yoke",
  // Детали и отделка.
  подгибка: "hem",
  припуск: "seam allowance",
  пояс: "waistband belt",
  воротник: "collar",
  рукав: "sleeve",
  застёжка: "fastening",
  подкладка: "lining",
  лента: "ribbon",
  кружево: "lace",
  вышивка: "embroidery",
  // Построение: выкройки, мерки, ткань.
  выкройка: "pattern drafting",
  лекало: "pattern drafting",
  чертеж: "pattern drafting",
  мерка: "measurements",
  масштаб: "scale charts",
  раскрой: "cutting",
  ткань: "textiles",
  лиф: "bodice",
  жакет: "jacket",
};

/** Сколько запросов уходит в поиск по книгам за один замысел. */
const MAX_QUERIES = 3;

/** Запрос по умолчанию, когда в замысле не разобрали ни одного слова. */
const DEFAULT_QUERY = "pattern drafting";

/**
 * Окончания, которые отбрасываются при сравнении слов.
 *
 * Грубая, но достаточная обрезка: нужно, чтобы «клиньевую» нашлась по
 * «клин», а «юбку» — по «юбка». Слова короче трёх букв основы не теряют.
 */
const ENDINGS = [
  "ая",
  "ия",
  "ье",
  "ов",
  "ев",
  "ей",
  "ой",
  "ий",
  "ый",
  "ую",
  "ые",
  "ое",
  "ам",
  "ям",
  "ах",
  "ях",
  "ем",
  "ом",
  "ку",
  "ки",
  "ла",
  "ло",
  "ли",
  "а",
  "я",
  "о",
  "е",
  "у",
  "ю",
  "ы",
  "и",
  "ь",
];

/**
 * Основа слова: без окончания.
 */
function stemOf(word: string): string {
  for (const ending of ENDINGS) {
    const rest = word.length - ending.length;
    if (rest >= 3 && word.endsWith(ending)) return word.slice(0, rest);
  }
  return word;
}

/**
 * Совпадает ли слово с термином словаря.
 *
 * Сравнение идёт по основе: «клиньевую» и «клиньев» — одно и то же слово.
 * Сравнение основ строгое: короткие слова вроде «с» или «пол» не должны
 * совпадать с длинными терминами, иначе в запрос попадёт случайная тема.
 */
function wordMatchesTerm(word: string, term: string): boolean {
  if (word.startsWith(term)) return true;
  const stem = stemOf(word);
  const termStem = stemOf(term);
  if (stem === termStem) return true;
  return stem.startsWith(termStem);
}

/**
 * Слова замысла: строчными, без «ё» и без знаков.
 */
function intentWords(intent: string): string[] {
  return intent
    .toLowerCase()
    .replace(/ё/g, "е")
    .split(/[^a-zа-я0-9]+/i)
    .filter((word) => word.length > 0);
}

/**
 * Нашёлся ли термин словаря в замысле.
 *
 * Однословный термин ищется по словам замысла, многословный — по всей
 * строке: так находятся «ночная рубашка» и «часть юбки».
 */
function termFound(words: string[], joined: string, term: string): boolean {
  if (term.includes(" ")) return joined.includes(term);
  return words.some((word) => wordMatchesTerm(word, term));
}

/**
 * Слова названий книг: их не ищем как тему.
 *
 * «Хочу gored skirt как в Pivnick» — «pivnick» здесь имя книги, а не тема
 * для поиска. Без этого фильтра запрос получается «gored skirt pivnick» и
 * находит меньше совпадений.
 */
const BOOK_WORDS = new Set<string>(
  BOOK_CATALOG.flatMap((book) => [
    ...book.id
      .replace(/\d+$/, "")
      .toLowerCase()
      .split(/[^a-z]+/),
    ...book.author.toLowerCase().split(/[^a-z]+/),
  ]).filter((word) => word.length > 0)
);

/**
 * Собирает английские поисковые запросы по русскому замыслу.
 *
 * Запросов — от одного до трёх: больше поиск не успевает, а меньше одного
 * не найти ничего. В запрос попадают:
 *
 * - латинские слова из самого замысла: человек мог назвать крой по-английски;
 * - подсказки из `BOOK_TOPIC_HINTS` по найденным русским терминам.
 *
 * Сначала идут самые конкретные термины: «клиньевая» полезнее, чем «юбка».
 * Если в замысле не нашлось ничего, берётся общий запрос по построению.
 */
export function buildBookQueries(intent: string): string[] {
  const words = intentWords(intent);
  const joined = words.join(" ");
  const queries: string[] = [];

  // Латинские слова из замысла: «gored skirt» и так понятны.
  const latin = words
    .filter((word) => /^[a-z]{3,}$/.test(word) && !BOOK_WORDS.has(word))
    .slice(0, 4);
  if (latin.length > 0) queries.push(latin.join(" "));

  // Подсказки по русским терминам: длинный термин — конкретный термин.
  const hints: { term: string; query: string }[] = [];
  for (const [term, query] of Object.entries(BOOK_TOPIC_HINTS)) {
    if (termFound(words, joined, term)) hints.push({ term, query });
  }
  hints.sort((a, b) => b.term.length - a.term.length);
  for (const hint of hints) {
    if (queries.length >= MAX_QUERIES) break;
    if (!queries.includes(hint.query)) queries.push(hint.query);
  }

  if (queries.length === 0) queries.push(DEFAULT_QUERY);
  return queries.slice(0, MAX_QUERIES);
}
