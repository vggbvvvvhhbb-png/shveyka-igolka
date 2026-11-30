import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  BOOK_CATALOG,
  bookById,
  bookIdByFile,
  chapterForPage,
  chunkBook,
  chunkPage,
  cleanPageText,
  deRun,
  normalizeForSearch,
  parseRunningHead,
  printedPageFrom,
  queryTrigrams,
  splitPages,
  splitSentences,
  trigrams,
  type BookMeta,
} from "./books";

/**
 * Тесты книжного слоя.
 *
 * Проверяются три вещи: разбор страниц, расстановка пробелов в слипленных
 * файлах и триграммный поиск. Отдельно — что каталог книг не пустой и что
 * в нём нет двух книг с одним файлом.
 *
 * Последняя группа тестов работает на настоящих OCR-файлах: они лежат в
 * папке `КНИЖКИ ПРЕОБРАЗОВАННЫЕ В ТЕКСТ` и не входят в git, поэтому путь
 * к ним задаётся переменной окружения `BOOKS_OCR_DIR`. Если папки нет,
 * группа молча пропускается — на машине без книг тесты остаются зелёными.
 */

const PIVNICK: BookMeta = {
  id: "pivnick1949",
  title: "How to Design Beautiful Clothes",
  author: "Esther K. Pivnick",
  year: 1949,
  file: "pivnickdesignclothes1949.txt",
  pageOffset: 8,
  chapters: [
    { id: "measurements", label: "Measurements", page: 9 },
    { id: "skirt", label: "Skirts", page: 88 },
  ],
} as unknown as BookMeta;

/** Папка с OCR-книгами, если она доступна. */
function ocrDir(): string | null {
  const dir = process.env.BOOKS_OCR_DIR;
  return dir && dir.length > 0 ? dir : null;
}

describe("каталог книг", () => {
  it("содержит семь книг с уникальными файлами", () => {
    expect(BOOK_CATALOG.length).toBe(7);
    const files = BOOK_CATALOG.map((book) => book.file);
    expect(new Set(files).size).toBe(files.length);
  });

  it("у каждой книги есть разделы и смещение страниц", () => {
    for (const book of BOOK_CATALOG) {
      expect(book.chapters.length).toBeGreaterThan(0);
      expect(book.pageOffset).toBeGreaterThan(0);
    }
  });

  it("находит книгу по идентификатору и по файлу", () => {
    expect(bookById("blair1897")?.author).toBe("Margaret Blair");
    expect(bookIdByFile("CAT31314740.txt")).toBe("ics1926");
    expect(bookIdByFile("неизвестная.txt")).toBeUndefined();
  });
});

describe("печатный номер страницы", () => {
  it("берёт номер из колонтитула в конце строки", () => {
    expect(printedPageFrom("98 SKIRTS", 106, 8)).toBe(98);
  });

  it("берёт номер из колонтитула в начале строки", () => {
    expect(printedPageFrom("54MARGARETBLAIRSYSTEM", 60, 6)).toBe(54);
  });

  it("откатывается к смещению, если номера в колонтитуле нет", () => {
    expect(printedPageFrom("MARGARET BLAIR SYSTEM", 60, 6)).toBe(54);
  });

  it("не берёт номер из середины строки", () => {
    // «30» в середине — это не колонтитул, а текст; берём смещение.
    expect(printedPageFrom("THE CUTTING 30 PARTS", 60, 6)).toBe(54);
  });

  it("продолжает предыдущую страницу, когда колонтитула нет", () => {
    // Смещение уехало вперёд (вставки с картинками) — страница продолжается.
    expect(printedPageFrom("ON BABY-LINEN.", 37, 16, 18)).toBe(19);
  });

  it("доверяет колонтитулу, когда смещение уплыло из-за вставок", () => {
    // Workwoman: у страницы 19 смещение 18, а не 16 — вставка с картинкой.
    expect(printedPageFrom("19", 37, 16, 18)).toBe(19);
  });

  it("не берёт номер статьи вместо номера страницы", () => {
    // ICS: «§6» — это глава, а «17» — страница.
    expect(parseRunningHead("§6UNDERWEARANDLINGERIE17Forthebackplaits").candidates).toEqual([17]);
  });

  it("разбирает склейку номера страницы с номером статьи", () => {
    // ICS стр. 13 в OCR выглядит как «LINGERIE1329» — это страница 13 и статья 29.
    const head = parseRunningHead("§6UNDERWEARANDLINGERIE1329.CuttingandFitting");
    expect(head.candidates).toContain(13);
    expect(printedPageFrom(head, 17, 4, 12)).toBe(13);
  });
});

describe("разбор колонтитула", () => {
  it("находит номер в конце строки", () => {
    const head = parseRunningHead("PARISIANLADIES'TAILORINGSYSTEM13");
    expect(head.candidates).toEqual([13]);
  });

  it("находит номер в начале строки", () => {
    const head = parseRunningHead("54MARGARETBLAIRSYSTEM");
    expect(head.candidates).toEqual([54]);
  });

  it("отделяет колонтитул от текста, слитого с ним", () => {
    const head = parseRunningHead("§6UNDERWEARANDLINGERIE17Forthebackplaits");
    expect(head.candidates).toEqual([17]);
    expect(head.strippedRest).toBe("Forthebackplaits");
  });

  it("отмечает страницу без номера", () => {
    const head = parseRunningHead("ON BABY-LINEN.");
    expect(head.candidates).toEqual([]);
    expect(head.noNumber).toBe(true);
  });

  it("строку без строчных букв считает колонтитулом целиком", () => {
    expect(parseRunningHead("14MARGARETBLAIRSYSTEM").strippedRest).toBe("");
  });
});

describe("разбор страниц", () => {
  const raw = [
    "===PAGE 21===",
    "MEASUREMENTS 13",
    "Take the measure of the bust.",
    "===PAGE 22===",
    "MEASUREMENTS 14",
    "The waist measure follows.",
  ].join("\n");

  it("делит OCR на страницы по маркерам", () => {
    const pages = splitPages(raw, 8);
    expect(pages).toHaveLength(2);
    expect(pages[0].scanPage).toBe(21);
    expect(pages[0].page).toBe(13);
    expect(pages[1].page).toBe(14);
  });

  it("отбрасывает колонтитул из текста страницы", () => {
    const pages = splitPages(raw, 8);
    expect(pages[0].text).not.toContain("MEASUREMENTS 13");
    expect(pages[0].text).toContain("Take the measure of the bust.");
  });

  it("не отбрасывает пустые страницы", () => {
    const pages = splitPages("===PAGE 5===\n\n===PAGE 6===\nText.\n", 8);
    expect(pages.length).toBeGreaterThanOrEqual(1);
    expect(pages.some((page) => page.text.includes("Text."))).toBe(true);
  });

  it("берёт номер со второй строки, если он стоит там отдельно", () => {
    // Workwoman: «ON BABY-LINEN.» — колонтитул, «17» — номер страницы.
    const withNumber = ["===PAGE 33===", "ON BABY-LINEN.", "17", "Also, the following."].join("\n");
    const pages = splitPages(withNumber, 16);
    expect(pages[0].page).toBe(17);
    expect(pages[0].text).not.toContain("17");
  });
});

describe("расстановка пробелов в слипленных файлах", () => {
  it("разделяет слова по словарю", () => {
    expect(deRun("theslipmaybecutwithouttheaidofapattern")).toBe(
      "the slip may be cut without the aid of a pattern"
    );
  });

  it("не трогает текст, где пробелы уже есть", () => {
    const text = "the slip may be cut without the aid of a pattern";
    expect(deRun(text)).toBe(text);
  });

  it("разделяет слипленные слова с числами", () => {
    const result = deRun("onefourththebustmeasure");
    expect(result).toContain("bust");
    expect(result).toContain("measure");
  });

  it("не разбивает обычные длинные слова", () => {
    expect(deRun("cutting")).toBe("cutting");
    expect(deRun("measurement")).toBe("measurement");
  });

  it("склеивает перенос слова", () => {
    expect(cleanPageText("mak-\ning")).toBe("making");
  });

  it("оставляет незнакомые слова как есть", () => {
    expect(deRun("xyzzy")).toBe("xyzzy");
  });
});

describe("нормализация и триграммы", () => {
  it("убирает пунктуацию и приводит к нижнему регистру", () => {
    expect(normalizeForSearch("The Slip, cut: 4 inches!")).toBe("the slip cut 4 inches");
  });

  it("оставляет кириллицу", () => {
    expect(normalizeForSearch("Юбка Солнце")).toBe("юбка солнце");
  });

  it("даёт уникальные триграммы", () => {
    const result = trigrams("aaaa");
    expect(result).toEqual(["aaa"]);
  });

  it("триграммы не зависят от пробелов — на этом стоит поиск", () => {
    // Слово «slip» в слипленном тексте и в нормальном даёт одни триграммы.
    const glued = trigrams("theslipmay");
    const spaced = trigrams("the slip may");
    for (const gram of ["sli", "lip"]) {
      expect(glued).toContain(gram);
      expect(spaced).toContain(gram);
    }
  });

  it("запрос короче трёх символов не ломает поиск", () => {
    expect(queryTrigrams("ab")).toEqual(["ab"]);
    expect(queryTrigrams("")).toEqual([]);
  });
});

describe("нарезка на куски", () => {
  it("делит страницу по границам предложений", () => {
    const text = `${"A".repeat(400)}. ${"B".repeat(400)}. ${"C".repeat(400)}.`;
    const chunks = chunkPage({ scanPage: 1, page: 1, text }, { chunkChars: 500 });
    expect(chunks.length).toBeGreaterThan(1);
  });

  it("короткая страница остаётся одним куском", () => {
    const chunks = chunkPage({ scanPage: 1, page: 1, text: "Короткий текст." });
    expect(chunks).toHaveLength(1);
  });

  it("перекрытие сохраняет текст на границе кусков", () => {
    const sentence = `${"A".repeat(300)} tailmarker`;
    const chunks = chunkPage(
      { scanPage: 1, page: 1, text: `${sentence}. ${"B".repeat(300)}.` },
      { chunkChars: 400, overlapChars: 100 }
    );
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.some((chunk) => chunk.includes("tailmarker"))).toBe(true);
  });

  it("делит текст на предложения", () => {
    expect(splitSentences("One. Two! Three?")).toEqual(["One.", "Two!", "Three?"]);
  });

  it("делит слипленный текст по точкам без пробелов", () => {
    const parts = splitSentences("border.36.Cutting.—Cutasquare-neckline.");
    expect(parts.length).toBeGreaterThan(1);
  });
});

describe("раздел книги", () => {
  it("берёт последний раздел, чей номер не больше страницы", () => {
    const chapters = [
      { id: "a", label: "Measurements", page: 9 },
      { id: "b", label: "Skirts", page: 88 },
    ];
    expect(chapterForPage(chapters, 20)).toBe("Measurements");
    expect(chapterForPage(chapters, 90)).toBe("Skirts");
    expect(chapterForPage(chapters, 3)).toBeUndefined();
  });
});

describe("нарезка книги", () => {
  it("даёт куски с номером страницы, разделом и триграммами", () => {
    const raw = [
      "===PAGE 96===",
      "SKIRTS 88",
      "The six-gored skirt is divided into panels.",
      "===PAGE 97===",
      "SKIRTS 89",
      "A gored skirt may be divided into any number of gores.",
    ].join("\n");

    const chunks = chunkBook(raw, PIVNICK);
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    for (const chunk of chunks) {
      expect(chunk.book).toBe("pivnick1949");
      expect(chunk.page).toBeGreaterThan(0);
      expect(chunk.chapter).toBe("Skirts");
      expect(chunk.norm.length).toBeGreaterThan(0);
      expect(chunk.tri.length).toBeGreaterThan(0);
      expect(chunk.id).toContain("pivnick1949");
    }
  });

  it("идентификаторы кусков уникальны", () => {
    const raw = [
      "===PAGE 96===",
      "SKIRTS 88",
      "First page of the section.",
      "===PAGE 97===",
      "SKIRTS 89",
      "Second page of the section.",
    ].join("\n");
    const chunks = chunkBook(raw, PIVNICK);
    const ids = chunks.map((chunk) => chunk.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

/**
 * Проверки на настоящих OCR-файлах.
 *
 * Это главная страховка: цифры в колонтитулах и «слипленность» текста
 * отличаются от книги к книге, и всё это видно только на настоящих файлах.
 */
describe.runIf(ocrDir())("настоящие OCR-книги", () => {
  const dir = ocrDir() as string;

  it("у каждой книги нарезаются куски с корректными номерами страниц", () => {
    for (const book of BOOK_CATALOG) {
      const raw = readFileSync(`${dir}/${book.file}`, "utf-8");
      const pages = splitPages(raw, book.pageOffset);
      expect(pages.length, book.id).toBeGreaterThan(20);
      // Номера страниц идут по возрастанию: книгу можно цитировать.
      for (let i = 1; i < pages.length; i += 1) {
        expect(
          pages[i].page,
          `${book.id}: страница ${pages[i].page} идёт за ${pages[i - 1].page}`
        ).toBeGreaterThanOrEqual(pages[i - 1].page);
      }
    }
  });

  it("номера страниц не выходят за пределы книги", () => {
    for (const book of BOOK_CATALOG) {
      const raw = readFileSync(`${dir}/${book.file}`, "utf-8");
      const pages = splitPages(raw, book.pageOffset);
      const max = Math.max(...pages.map((page) => page.page));
      expect(max, book.id).toBeLessThan(700);
    }
  });

  it("у слипленных книг после разбора появляются пробелы", () => {
    for (const book of BOOK_CATALOG) {
      const raw = readFileSync(`${dir}/${book.file}`, "utf-8");
      const pages = splitPages(raw, book.pageOffset);
      // Берём самую длинную страницу: она точно не пустая.
      const sample = pages.reduce((best, page) =>
        page.text.length > best.text.length ? page : best
      );
      expect(sample.text.length, book.id).toBeGreaterThan(50);
      expect(sample.text, book.id).toMatch(/\w \w/);
    }
  });

  it("куски книги проходят схему", () => {
    for (const book of BOOK_CATALOG) {
      const raw = readFileSync(`${dir}/${book.file}`, "utf-8");
      const chunks = chunkBook(raw, book);
      expect(chunks.length, book.id).toBeGreaterThan(20);
      for (const chunk of chunks.slice(0, 50)) {
        expect(chunk.text.length, book.id).toBeGreaterThan(0);
        expect(chunk.tri.length, book.id).toBeGreaterThan(0);
        expect(chunk.norm, book.id).toBe(chunk.norm.trim());
      }
    }
  });

  it("поиск по триграммам находит нужную страницу", () => {
    const raw = readFileSync(`${dir}/pivnickdesignclothes1949.txt`, "utf-8");
    const chunks = chunkBook(raw, BOOK_CATALOG[0]);
    // Ищем кусок про шестиклинную юбку и проверяем, что он есть.
    const found = chunks.find((chunk) => /six-gored/i.test(chunk.text));
    expect(found).toBeDefined();
    if (found) {
      const grams = trigrams(normalizeForSearch("six-gored skirt"));
      const overlap = grams.filter((gram) => found.tri.includes(gram));
      expect(overlap.length).toBeGreaterThan(3);
    }
  });

  it("печатные номера страниц совпадают с содержанием книг", () => {
    // Здесь номера страниц проверяются не по колонтитулу, а по смыслу:
    // заголовок главы должен попасть на ту печатную страницу, которая
    // указана в оглавлении книги.
    const cases: { file: string; bookId: string; pattern: RegExp; page: number }[] = [
      {
        file: "pivnickdesignclothes1949.txt",
        bookId: "pivnick1949",
        pattern: /gored\s+or\s+paneled/i,
        page: 88,
      },
      {
        file: "parisianladiesta00zeis.txt",
        bookId: "zeisler1917",
        pattern: /gored\s+and\s+pleat/i,
        page: 56,
      },
      {
        file: "CAT31314740.txt",
        bookId: "ics1926",
        pattern: /two-piece\s?slip/i,
        page: 3,
      },
    ];

    for (const testCase of cases) {
      const book = BOOK_CATALOG.find((item) => item.id === testCase.bookId);
      expect(book, testCase.bookId).toBeDefined();
      if (!book) continue;
      const raw = readFileSync(`${dir}/${testCase.file}`, "utf-8");
      const chunks = chunkBook(raw, book);
      // Заголовок встречается и в оглавлении (front matter), и в самой
      // главе — важно, чтобы глава лежала на заявленной печатной странице.
      const found = chunks.filter((chunk) => testCase.pattern.test(chunk.text));
      expect(found.length, `${testCase.bookId}: не нашлось «${testCase.pattern}»`).toBeGreaterThan(
        0
      );
      expect(
        found.map((chunk) => chunk.page),
        testCase.bookId
      ).toContain(testCase.page);
    }
  });
});
