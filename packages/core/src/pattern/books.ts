import { z } from "zod";

/**
 * Книжный слой: разбор OCR-книг на куски, пригодные для поиска и цитат.
 *
 * ## Зачем это нужно
 *
 * Семь исторических книг — это алгоритмы построения, а не текст для чтения.
 * Чтобы агент-«Учитель» мог ответить «а как в книге», нужен слой, который:
 * - нарезает OCR на куски по страницам и разделам;
 * - знает печатный номер страницы (в OCR он не всегда совпадает со сканом);
 * - переживает главную проблему этих файлов: **у трёх книг слова в OCR
 *   слиплены** (ICS, Blair, Zeisler — там нет пробелов между словами).
 *
 * ## Главное техническое решение
 *
 * Поиск по книгам сделан на **триграммах**, а не на словах. Причина
 * простая и важная: в слипленных файлах слова не выделяются, и обычный
 * полнотекстовый поиск по словам там просто не работает. Триграммы
 * («подстроки из трёх символов») устроены иначе: они не зависят от того,
 * есть пробел или нет. Слово «slip» в слипном тексте `theslipmaybecut`
 * даёт те же триграммы `sli`, `lip`, что и в нормальном тексте.
 *
 * Цена этого решения — неточность совпадений: триграммы находят и куски,
 * где слово не начинается. Поэтому найденное всегда показывается human'у
 * как **цитата с номером страницы**, а не как готовый ответ.
 *
 * ## Как определяется печатный номер страницы
 *
 * Три источника, от самого надёжного к самому слабому:
 *
 * 1. **Колонтитул.** Номер стоит в начале или в конце строки:
 *    `98 SKIRTS`, `54MARGARETBLAIRSYSTEM`, `PARISIANLADIES'TAILORINGSYSTEM13`.
 *    У слипленных книг он слит с текстом: `§6UNDERWEARANDLINGERIE17Forthebackplaits`.
 * 2. **Смещение «скан → печатная страница».** Для каждой книги оно своё
 *    (8, 8, 6, 4, 10, 20, 16) и выведено из самих колонтитулов.
 * 3. **Продолжение предыдущей страницы.** Аварийный вариант.
 *
 * Два источника проверяют друг друга: номер из колонтитула принимается,
 * если он совпадает со смещением; если не совпадает — значит, смещение
 * «уплыло» (в книгу вставлены листы с картинками), и тогда номер из
 * колонтитула принимается, только если он идёт сразу за предыдущей
 * страницей. Мусорные числа (номера статей, рисунков, глав) отсеиваются
 * обоими правилами сразу.
 */

/** Известные книги проекта: ключ, название и файл с OCR. */
export const BOOK_CATALOG = [
  {
    id: "pivnick1949",
    title: "How to Design Beautiful Clothes",
    author: "Esther K. Pivnick",
    year: 1949,
    file: "pivnickdesignclothes1949.txt",
    /**
     * Смещение «скан → печатная страница».
     *
     * Проверено по колонтитулам всех 307 сканов: `2 INTRODUCTION` на
     * десятом скане, `96 SKIRTS` на 104-м и так далее — везде скан минус 8.
     */
    pageOffset: 8,
    /** Разделы книги — по оглавлению, для подсказок при поиске. */
    chapters: [
      { id: "measurements", label: "Measurements", page: 9 },
      { id: "bodice", label: "Front and Back Bodices", page: 15 },
      { id: "skirt", label: "Skirts", page: 88 },
      { id: "self-design", label: "Self-Design", page: 44 },
      { id: "darts", label: "Darts", page: 63 },
      { id: "yokes", label: "Yokes", page: 83 },
      { id: "sleeves", label: "Sleeves", page: 106 },
    ],
  },
  {
    id: "zeisler1917",
    title: "The Parisian Ladies' Tailoring System",
    author: "A. Z. Zeisler",
    year: 1917,
    file: "parisianladiesta00zeis.txt",
    /**
     * Смещение 8 подтверждено сторонней оцифровкой: leaf 64 архива
     * соответствует печатной странице 56.
     */
    pageOffset: 8,
    chapters: [
      { id: "scales", label: "Preparing Our Scales", page: 8 },
      { id: "figure", label: "Adaptation of the Normal Pattern", page: 21 },
      { id: "sleeves", label: "Constructing the Upper and Undersleeve", page: 32 },
      { id: "circular-skirt", label: "The Cutting of a Circular Skirt Pattern", page: 52 },
      { id: "gored-skirt", label: "The Cutting of the Gored and Pleated Skirt", page: 56 },
      { id: "grading", label: "For Professional Designers: The Grading", page: 85 },
    ],
  },
  {
    id: "blair1897",
    title: "System of Cutting",
    author: "Margaret Blair",
    year: 1897,
    file: "margaretblairsys00blai.txt",
    pageOffset: 6,
    chapters: [
      { id: "grading", label: "System of Grading", page: 8 },
      { id: "measures", label: "Instructions for Taking Measures", page: 11 },
      { id: "childs-drawers", label: "Child's Drawers", page: 15 },
      { id: "drawers", label: "Drawers", page: 31 },
      { id: "nightgown", label: "Night Gown", page: 37 },
      { id: "plain-waist", label: "Plain Waist", page: 57 },
      { id: "sleeves", label: "Sleeves", page: 63 },
      { id: "jacket", label: "Jacket", page: 78 },
    ],
  },
  {
    id: "ics1926",
    title: "Underwear and Lingerie, Part 2",
    author: "International Educational Society",
    year: 1926,
    file: "CAT31314740.txt",
    pageOffset: 4,
    chapters: [
      { id: "slip", label: "Two-Piece Slip", page: 3 },
      { id: "lace-slip", label: "Lace-Trimmed Slip on Cross of Material", page: 7 },
      { id: "wrap-slip", label: "Wrap-Around Slip", page: 9 },
      { id: "petticoats", label: "Petticoats", page: 17 },
    ],
  },
  {
    id: "diamond1890",
    title: "Diamond Garment Cutting",
    author: "Anon.",
    year: 1890,
    file: "diamondgarmentcu00gold.txt",
    pageOffset: 10,
    chapters: [
      { id: "scales", label: "Scale Charts", page: 1 },
      { id: "drawers", label: "Ladies' Drawers", page: 319 },
    ],
  },
  {
    id: "fales1917",
    title: "Dressmaking",
    author: "Jane Fales",
    year: 1917,
    file: "dressmaking00fale.txt",
    /**
     * Смещение 20, а не 8: в книге много вставок с картинками, и
     * «скан минус 8» на середине книги даёт неверные номера.
     */
    pageOffset: 20,
    chapters: [
      { id: "textiles", label: "Textiles", page: 48 },
      { id: "drafting", label: "Drafting and Pattern-Making", page: 172 },
      { id: "waists", label: "Waists", page: 313 },
      { id: "skirts", label: "Skirts", page: 373 },
      { id: "finishings", label: "Finishings and Embroidery", page: 421 },
    ],
  },
  {
    id: "workwoman1838",
    title: "The Workwoman's Guide",
    author: "Anon.",
    year: 1838,
    file: "workwomansguide00hale.txt",
    /**
     * Смещение 16 — только в начале книги: дальше вставки с картинками
     * сдвигают его на 2 за каждую вставку. Поэтому у Workwoman колонтитул
     * авторитетнее смещения, а на страницах с вставками номер приходится
     * продолжать с предыдущей.
     */
    pageOffset: 16,
    chapters: [
      { id: "rules", label: "General Rules for Cutting Out", page: 20 },
      {
        id: "baby-linen",
        label: "Baby Linen, with Scales for the Clothes of Older Children",
        page: 40,
      },
      { id: "bodies", label: "Bodies of Gowns", page: 70 },
      { id: "house-linen", label: "House Linen", page: 160 },
      { id: "completing", label: "General Rules for Completing Work", page: 300 },
    ],
  },
] as const;

export type BookId = (typeof BOOK_CATALOG)[number]["id"];
export type BookMeta = (typeof BOOK_CATALOG)[number];

/** Книга по идентификатору. */
export function bookById(id: string): BookMeta | undefined {
  return BOOK_CATALOG.find((book) => book.id === id);
}

/**
 * Кусок текста книги: страница, раздел и сам текст.
 *
 * Разделы в этих книгах не размечены в самом OCR — их приходится угадывать
 * по оглавлению. Поэтому раздел хранится как «ближайший раздел, чей
 * печатный номер не больше страницы куска»: кусок, попавший между
 * «Darts» и «Yokes», приписывается к «Darts».
 */
export const BookChunkSchema = z.object({
  /** Идентификатор куска: книга + скан + номер внутри страницы. */
  id: z.string().min(1),
  /** Книга. */
  book: z.string().min(1),
  /** Печатный номер страницы (не номер скана). */
  page: z.number().int().positive(),
  /** Раздел книги, если кусок попал в него. */
  chapter: z.string().max(120).optional(),
  /** Текст куска. */
  text: z.string().min(1),
  /** Нормализованный текст: по нему ищется. */
  norm: z.string().min(1),
  /** Триграммы нормализованного текста: по ним ищется в БД. */
  tri: z.array(z.string()),
});

export type BookChunk = z.infer<typeof BookChunkSchema>;

/** Маркер страницы в OCR: `===PAGE 42===`. */
const PAGE_MARKER = /^===PAGE\s+(\d+)===\s*$/;

/** Страница OCR: номер скана, печатный номер и текст без колонтитула. */
export type RawPage = {
  /** Номер скана: как в файле. */
  scanPage: number;
  /** Печатный номер страницы: как в книге. */
  page: number;
  /** Текст страницы без колонтитула. */
  text: string;
};

/**
 * Разобранный колонтитул страницы.
 */
export type RunningHead = {
  /**
   * Кандидаты номера страницы из колонтитула.
   *
   * Их может быть несколько: в колонтитуле встречаются и номер статьи,
   * и номер рисунка. Выбор между кандидатами делает `printedPageFrom`.
   */
  candidates: number[];
  /** Остаток первой строки после колонтитула. */
  strippedRest: string;
  /** Номера страницы в колонтитуле нет. */
  noNumber: boolean;
};

/**
 * Разбирает OCR-файл на страницы.
 *
 * Печатный номер страницы берётся из колонтитула, когда он там есть, — это
 * единственный надёжный источник. У части книг (Workwoman, Fales) между
 * страницами вставлены листы с картинками, и там «скан минус смещение» со
 * временем уплывает; колонтитул не уплывает.
 */
export function splitPages(raw: string, pageOffset: number): RawPage[] {
  const lines = raw.split(/\r?\n/);
  const pages: RawPage[] = [];
  let current: { scanPage: number; lines: string[] } | null = null;
  let previousPrinted = 0;

  for (const line of lines) {
    const marker = PAGE_MARKER.exec(line.trim());
    if (marker) {
      if (current) {
        const page = finishPage(current, pageOffset, previousPrinted);
        pages.push(page);
        previousPrinted = page.page;
      }
      current = { scanPage: Number(marker[1]), lines: [] };
      continue;
    }
    if (current) current.lines.push(line);
  }
  if (current) pages.push(finishPage(current, pageOffset, previousPrinted));

  return pages.filter((page) => page.text.trim().length > 0);
}

/**
 * Закрывает страницу: забирает колонтитул и чистит текст.
 */
function finishPage(
  current: { scanPage: number; lines: string[] },
  pageOffset: number,
  previousPrinted: number
): RawPage {
  const lines = current.lines;
  const headIndex = lines.findIndex((line) => line.trim().length > 0);
  const firstLine = headIndex >= 0 ? lines[headIndex] : "";
  const head = parseRunningHead(firstLine);

  let candidates = head.candidates;
  let bodyStart = headIndex + 1;

  // У Workwoman номер страницы иногда стоят на второй строке:
  // `ON BABY-LINEN.` — колонтитул, `17` — номер, дальше текст.
  if (candidates.length === 0) {
    const secondIndex = lines.findIndex((line, i) => i > headIndex && line.trim().length > 0);
    const second = secondIndex >= 0 ? lines[secondIndex].trim() : "";
    if (/^\d{1,3}$/.test(second)) {
      candidates = [Number(second)];
      bodyStart = secondIndex + 1;
    }
  }

  const body = lines.slice(bodyStart);
  const pageText =
    head.strippedRest.length > 0 ? [head.strippedRest, ...body].join("\n") : body.join("\n");

  return {
    scanPage: current.scanPage,
    page: printedPageFrom(candidates, current.scanPage, pageOffset, previousPrinted),
    text: cleanPageText(pageText),
  };
}

/**
 * Разбирает первую строку страницы: колонтитул и остаток.
 *
 * Колонтитул — это прописными буквами название раздела и номер страницы.
 * У одних книг он стоит в начале строки (`54MARGARETBLAIRSYSTEM`,
 * `4 UNDERWEARANDLINGERIE§6`), у других — в конце (`98 SKIRTS`,
 * `PARISIANLADIES'TAILORINGSYSTEM13`), а у ICS ещё и слит с текстом
 * (`§6UNDERWEARANDLINGERIE17Forthebackplaits…`).
 *
 * Поэтому колонтитул ищется так: берётся начальная часть строки, состоящая
 * из прописных букв, цифр и знаков препинания, — а номер страницы ищется
 * внутри неё.
 */
export function parseRunningHead(line: string): RunningHead {
  const trimmed = line.trim();
  if (trimmed.length === 0) return { candidates: [], strippedRest: "", noNumber: true };

  // Строка без строчных букв — это целиком колонтитул.
  const hasLowerCase = /[a-z]/.test(trimmed);
  const prefix = hasLowerCase ? (/^[^a-z]*/.exec(trimmed)?.[0] ?? "") : trimmed;
  const candidates = headCandidates(prefix);

  if (!hasLowerCase) return { candidates, strippedRest: "", noNumber: candidates.length === 0 };
  if (prefix.length === 0) return { candidates, strippedRest: trimmed, noNumber: true };

  // Последняя буква префикса может принадлежать уже следующему слову:
  // `…LINGERIE17Forthebackplaits` — здесь `F` ещё не колонтитул.
  const giveBack = /[A-Za-z]$/.test(prefix) ? 1 : 0;

  return {
    candidates,
    strippedRest: trimmed.slice(prefix.length - giveBack),
    noNumber: candidates.length === 0,
  };
}

/**
 * Кандидаты номера страницы из колонтитула.
 *
 * Два особых случая:
 *
 * 1. **Число после «§» — это номер главы, а не страницы.** У ICS колонтитул
 *    устроен так: `§6UNDERWEARANDLINGERIE17` — глава 6, страница 17.
 *    Номер после «§» отбрасывается.
 * 2. **Длинная полоса цифр — это склейка номера страницы с номером статьи.**
 *    В ICS стр. 13 выглядит как `…LINGERIE1329.CuttingandFitting` — это
 *    страница 13 и статья 29. Поэтому из полосы берутся и начало, и конец.
 */
function headCandidates(prefix: string): number[] {
  const result: number[] = [];
  const re = /\d+/g;
  let match: RegExpExecArray | null;

  while ((match = re.exec(prefix)) !== null) {
    if (/§\s*$/.test(prefix.slice(0, match.index))) continue;
    const run = match[0];
    if (run.length <= 3) {
      result.push(Number(run));
      continue;
    }
    for (let length = 1; length <= 3; length += 1) {
      result.push(Number(run.slice(0, length)));
      result.push(Number(run.slice(run.length - length)));
    }
  }

  return result;
}

/**
 * Печатный номер страницы.
 *
 * Порядок источников:
 * 1. Номер из колонтитула, если он сходится со смещением «скан минус
 *    печатная страница»: колонтитул и смещение независимы, поэтому их
 *    согласие — сильный признак, что номер настоящий.
 * 2. Номер из колонтитула, если смещение «уплыло» (вставки с картинками):
 *    такой номер принимается, только если он идёт сразу за предыдущей
 *    страницей и не противоречит направлению смещения.
 * 3. Оценка по смещению — для страниц, где колонтитула нет.
 * 4. Продолжение предыдущей страницы — аварийный вариант.
 */
export function printedPageFrom(
  head: RunningHead | number[] | string,
  scanPage: number,
  pageOffset: number,
  previousPrinted = 0
): number {
  const candidates = Array.isArray(head)
    ? head
    : typeof head === "string"
      ? parseRunningHead(head).candidates
      : head.candidates;

  // 1. Номер, согласующийся со смещением.
  const exact = candidates.find((value) => scanPage - value === pageOffset && value > 0);
  if (exact !== undefined) return exact;

  // 2. Смещение уплыло: колонтитул прав, если он идёт сразу за предыдущей
  //    страницей. Мусорные числа (номера статей и рисунков) так отсеиваются.
  const local = candidates.filter(
    (value) =>
      value > previousPrinted &&
      value <= previousPrinted + 3 &&
      scanPage - value >= pageOffset &&
      value > 0
  );
  if (local.length > 0) {
    return local.reduce((best, value) =>
      Math.abs(value - (previousPrinted + 1)) < Math.abs(best - (previousPrinted + 1))
        ? value
        : best
    );
  }

  // 3. Колонтитула нет или он ненадёжен — оцениваем по смещению.
  //    Смещение годится, только пока оно совпадает с ожидаемым
  //    продолжением страницы: после вставок с картинками оно уезжает
  //    вперёд, и тогда правильнее просто продолжить предыдущую страницу.
  const estimate = Math.max(1, scanPage - pageOffset);
  if (previousPrinted === 0) return estimate;
  if (Math.abs(estimate - (previousPrinted + 1)) <= 1 && estimate >= previousPrinted) {
    return estimate;
  }
  return previousPrinted + 1;
}

/**
 * Чистит текст страницы.
 *
 * Главное, что тут происходит, — **расстановка пробелов в слипленных
 * файлах**. Три книги из семи (ICS, Blair, Zeisler) пришли из OCR без
 * пробелов между словами: `TOTHESTUDENT:Thereisacharmabouthngeriemak-`.
 * Для человека такой текст нечитаем, а для поиска по словам — бесполезен.
 *
 * Расстановка делается по словарю: частые слова английского языка
 * вырезаются из текста жадным алгоритмом. Ошибки будут (слова склеятся
 * или разделятся не там), но текст становится читаемым, а цитата с
 * номером страницы остаётся проверяемой человеком по скану.
 */
export function cleanPageText(text: string): string {
  const joined = text
    .replace(/\r\n/g, "\n")
    .replace(/-\n/g, "") // перенос слова: «mak-\ning» → «making»
    .replace(/\s*\n\s*/g, " ")
    .trim();
  if (joined.length === 0) return "";
  return deRun(joined);
}

/** Слова, по которым восстанавливаются пробелы. */
const STOP_WORDS = [
  "the",
  "of",
  "and",
  "to",
  "in",
  "a",
  "is",
  "it",
  "that",
  "for",
  "with",
  "as",
  "on",
  "be",
  "at",
  "by",
  "this",
  "from",
  "or",
  "an",
  "are",
  "not",
  "but",
  "have",
  "has",
  "was",
  "were",
  "will",
  "would",
  "can",
  "may",
  "one",
  "all",
  "which",
  "when",
  "so",
  "if",
  "no",
  "more",
  "than",
  "into",
  "up",
  "out",
  "you",
  "we",
  "she",
  "he",
  "his",
  "her",
  "their",
  "our",
  "its",
  "each",
  "any",
  "some",
  "such",
  "only",
  "also",
  "very",
  "made",
  "make",
  "making",
  "cut",
  "cutting",
  "seam",
  "seams",
  "line",
  "lines",
  "measure",
  "measures",
  "inch",
  "inches",
  "length",
  "width",
  "pattern",
  "skirt",
  "waist",
  "bust",
  "hip",
  "sleeve",
  "collar",
  "band",
  "gore",
  "gored",
  "panel",
  "panels",
  "dress",
  "bodice",
  "back",
  "front",
  "side",
  "shoulder",
  "neck",
  "arm",
  "figure",
  "shown",
  "show",
  "see",
  "use",
  "used",
  "must",
  "should",
  "same",
  "allow",
  "gives",
  "give",
  "placing",
  "place",
  "point",
  "points",
  "folded",
  "fold",
  "edge",
  "edges",
  "cloth",
  "material",
  "good",
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "half",
  "quarter",
  "slip",
  "pocket",
  "pockets",
  "pleat",
  "pleats",
  "yoke",
  "yokes",
  "dart",
  "darts",
  "gathers",
  "gather",
  "flounce",
  "hem",
  "hemming",
  "bias",
  "straight",
  "grain",
  "silk",
  "cotton",
  "linen",
  "wool",
  "lace",
  "ribbon",
  "lining",
  "under",
  "over",
  "after",
  "before",
  "between",
  "without",
  "about",
  "there",
  "their",
  "other",
  "another",
  "these",
  "those",
  "then",
  "them",
  "they",
  "what",
  "where",
  "while",
  "being",
  "does",
  "doing",
  "done",
  "down",
  "through",
  "toward",
  "towards",
  "until",
  "upon",
  "were",
  "your",
  "am",
  "nor",
  "too",
  "aid",
] as const;

/** Словарь для расстановки пробелов. */
const WORD_SET = new Set<string>(STOP_WORDS);

/** Самая длинная длина слова в словаре. */
const MAX_WORD_LENGTH = STOP_WORDS.reduce((max, word) => Math.max(max, word.length), 0);

/** Короче этого куска разбирать смысла нет: это просто длинное слово. */
const MIN_RUN_LENGTH = 10;

/**
 * Доля неразобранного текста, выше которой кусок считается длинным словом
 * и не трогается.
 *
 * Граница подобрана так, чтобы обычные слова (`cutting`, `measurement`)
 * оставались целыми: у них «хвост» от словаря короткий.
 */
const MAX_UNMATCHED_RATIO = 0.5;

/**
 * Расставляет пробелы в слипленном тексте.
 *
 * Разбор идёт по словарю: в каждой позиции берётся самое длинное словарное
 * слово, которое там начинается. Остаток, который не разобрался, остаётся
 * как есть — но следующая попытка разбора начинается с него, поэтому длинные
 * слова вроде `circumference` не съедаются.
 *
 * Куски, которые не разобрались хотя бы наполовину, считаются обычными
 * словами и не трогаются: иначе `cutting` превратилось бы в `cut ting`.
 */
export function deRun(text: string): string {
  return text
    .split(/(\s+)/)
    .map((token) => (token.trim().length === 0 ? token : deRunToken(token)))
    .join("");
}

/**
 * Разбирает один слипленный кусок.
 */
function deRunToken(token: string): string {
  if (token.length < MIN_RUN_LENGTH) return token;

  const parts: { word: boolean; text: string }[] = [];
  let index = 0;
  let words = 0;
  let covered = 0;

  while (index < token.length) {
    const length = matchWord(token, index);
    if (length > 0) {
      parts.push({ word: true, text: token.slice(index, index + length) });
      words += 1;
      covered += length;
      index += length;
      continue;
    }
    const start = index;
    while (index < token.length && matchWord(token, index) === 0) index += 1;
    parts.push({ word: false, text: token.slice(start, index) });
  }

  if (words < 2) return token;
  if (token.length - covered > token.length * MAX_UNMATCHED_RATIO) return token;

  const out: string[] = [];
  for (const part of parts) {
    // Перед словом нужен пробел, если перед ним уже что-то есть: без него
    // слова слипаются обратно («aidof» вместо «aid of»).
    if (part.word && out.length > 0 && !out[out.length - 1].endsWith(" ")) out.push(" ");
    out.push(part.text);
  }
  return out.join("");
}

/**
 * Ищет самое длинное словарное слово в позиции `index`.
 *
 * Возвращает длину слова или 0, если ничего не нашлось.
 */
function matchWord(token: string, index: number): number {
  const maxLength = Math.min(MAX_WORD_LENGTH, token.length - index);
  for (let length = maxLength; length >= 2; length -= 1) {
    const candidate = token.slice(index, index + length).toLowerCase();
    if (WORD_SET.has(candidate)) return length;
  }
  // Односложные слова («a», «i») допускаются, только если сразу за ними
  // начинается словарное слово: иначе «apron» рассыпался бы на «a pron».
  const letter = token[index]?.toLowerCase();
  if (letter === "a" || letter === "i") {
    const rest = token.slice(index + 1);
    if (rest.length > 0 && matchWord(rest, 0) > 0) return 1;
  }
  return 0;
}

/**
 * Нормализует текст для поиска: нижний регистр, без пунктуации.
 *
 * Пунктуация убирается, потому что в слипленных файлах она осталась, а
 * пробелы между словами — нет; приводим оба случая к одному виду.
 */
export function normalizeForSearch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Триграммы текста.
 *
 * Триграмма — три подряд идущих символа. Набор уникальный: иначе длинный
 * кусок раздувает и запись в БД, и время поиска.
 *
 * Пробелы сохраняются: они несут границы слов, и по ним «measure out»
 * отличается от «measurement».
 */
export function trigrams(text: string): string[] {
  const normalized = text.toLowerCase();
  const result = new Set<string>();
  for (let i = 0; i + 3 <= normalized.length; i += 1) {
    result.add(normalized.slice(i, i + 3));
  }
  return [...result];
}

/**
 * Триграммы поискового запроса.
 *
 * Запрос человека может быть на русском, а книги — на английском. Поэтому
 * запрос переводится в триграммы как есть: русский запрос не найдёт
 * английскую книгу, и это честно — зато агент-«Учитель» сформулирует
 * английский запрос отдельно, а человеку покажется найденное по-русски.
 */
export function queryTrigrams(query: string): string[] {
  const normalized = normalizeForSearch(query);
  if (normalized.length < 3) {
    return normalized.length > 0 ? [normalized] : [];
  }
  return trigrams(normalized);
}

/**
 * Разрезает страницу на куски.
 *
 * Страница книги — это примерно 300–600 слов, а для цитаты нужен кусок
 * помельче: страница целиком в промпте не помещается, а человек по ней
 * не может найти нужное место. Куски режутся по границам предложений,
 * чтобы не разрывать мысль.
 */
export function chunkPage(
  page: RawPage,
  options: { chunkChars?: number; overlapChars?: number } = {}
): string[] {
  const chunkChars = options.chunkChars ?? 900;
  const overlapChars = options.overlapChars ?? 120;
  const text = page.text.trim();
  if (text.length === 0) return [];
  if (text.length <= chunkChars) return [text];

  const sentences = splitSentences(text);
  const chunks: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    if (current.length > 0 && current.length + sentence.length + 1 > chunkChars) {
      chunks.push(current.trim());
      // Перекрытие: последние куски повторяются, чтобы фраза, попавшая на
      // границу, была видна целиком в одном из кусков.
      current = current.slice(Math.max(0, current.length - overlapChars));
    }
    current += (current.length > 0 ? " " : "") + sentence;
  }
  if (current.trim().length > 0) chunks.push(current.trim());
  return chunks;
}

/**
 * Делит текст на предложения.
 *
 * Работают оба вида разбивки: с пробелом после точки (`One. Two.`) — так
 * выглядит нормальный OCR; и без пробела (`border.36.Cutting.`) — так
 * выглядят слипленные файлы. Второй случай важнее: в слипленном тексте
 * точек без пробела гораздо больше, и по ним видно границы статей.
 */
export function splitSentences(text: string): string[] {
  const parts = text.split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])|(?<=[.!?])(?=[A-Z])/);
  const result: string[] = [];
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.length > 0) result.push(trimmed);
  }
  return result.length > 0 ? result : [text.trim()];
}

/**
 * Раздел книги, к которому относится страница.
 *
 * Раздел определяется по оглавлению: берётся последний раздел, чей
 * печатный номер не больше страницы. Страницы до первого раздела
 * (предисловие, оглавление) остаются без раздела.
 */
export function chapterForPage(
  chapters: readonly { id: string; label: string; page: number }[],
  page: number
): string | undefined {
  let result: string | undefined;
  for (const chapter of chapters) {
    if (chapter.page <= page) result = chapter.label;
    else break;
  }
  return result;
}

/**
 * Минимальная длина нормализованного куска.
 *
 * Кусок короче — это не текст, а мусор: номер рисунка, подпись под
 * картинкой, пустая строка. В базу such и не идёт: по нему нечего искать
 * и нечего цитировать.
 */
const MIN_CHUNK_LENGTH = 24;

/**
 * Нарезает OCR-файл на куски, готовые к загрузке в БД.
 *
 * Это главная функция модуля: из текста книги получаются записи с
 * печатным номером страницы, разделом, нормализованным текстом и
 * триграммами — всё, что нужно для поиска и для честной цитаты.
 */
export function chunkBook(raw: string, book: BookMeta): BookChunk[] {
  const pages = splitPages(raw, book.pageOffset);
  const chunks: BookChunk[] = [];

  for (const page of pages) {
    const chapter = chapterForPage(book.chapters, page.page);
    const parts = chunkPage(page);
    parts.forEach((text, index) => {
      const norm = normalizeForSearch(text);
      if (norm.length < MIN_CHUNK_LENGTH) return;
      chunks.push({
        // Идентификатор строится по номеру скана: печатные номера в
        // front matter повторяются, а скан у каждой страницы свой.
        id: `${book.id}-${page.scanPage}-${index}`,
        book: book.id,
        page: page.page,
        ...(chapter ? { chapter } : {}),
        text,
        norm,
        tri: trigrams(norm),
      });
    });
  }

  return chunks;
}

/**
 * Идентификатор книги по имени файла OCR.
 */
export function bookIdByFile(filename: string): string | undefined {
  const base = filename.replace(/\.txt$/i, "");
  return BOOK_CATALOG.find((book) => book.file === filename || book.id === base)?.id;
}
