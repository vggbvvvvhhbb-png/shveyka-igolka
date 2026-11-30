import { describe, expect, it, vi } from "vitest";
import type { Trace } from "@shveyka/core/pattern/contracts";
import {
  buildBookQueries,
  citationLine,
  rankCitations,
  type BookCitation,
  type BookHit,
} from "@shveyka/core/pattern/bookSearch";
import { normalizeForSearch, trigrams } from "@shveyka/core/pattern/books";
import { searchBooksInLibrary, TEACHER_AGENT } from "./teacher";
import { runRedThread } from "./red-thread";

/**
 * Проверки агента-«Учителя».
 *
 * Здесь нет ни сети, ни базы: поиск по книгам подставляется. Проверяется
 * главное — из русского замысла получаются английские запросы, найденное
 * ранжируется по совпадению триграмм, а ответ всегда остаётся цитатой с
 * номером печатной страницы.
 */

/** Выдержка из книги: страница, раздел и текст. */
function citation(overrides: Partial<BookCitation> = {}): BookCitation {
  return {
    id: "pivnick1949-96-0",
    book: "pivnick1949",
    title: "Pivnick 1949",
    chapter: "Skirts",
    page: 88,
    text: "The six-gored skirt is divided into panels.",
    score: 4,
    ...overrides,
  };
}

describe("«Учитель»: запросы по книгам", () => {
  it("переводит русский замысел в английские запросы", () => {
    const queries = buildBookQueries("Хочу клиньевую юбку");

    expect(queries.length).toBeGreaterThan(0);
    expect(queries.length).toBeLessThanOrEqual(3);
    expect(queries.some((query) => query.includes("gored skirt"))).toBe(true);
    // В книгах всё по-английски: кириллицы в запросе быть не должно.
    for (const query of queries) {
      expect(query).toMatch(/^[a-z ]+$/);
    }
  });

  it("убирает дубли и не оставляет запрос пустым", () => {
    const queries = buildBookQueries("Хочу юбку солнце");

    expect(new Set(queries).size).toBe(queries.length);
    for (const query of queries) expect(query.length).toBeGreaterThan(0);
  });

  it("даёт осмысленный запрос, даже если в замысле ничего не разобрали", () => {
    const queries = buildBookQueries("????");

    expect(queries).toEqual(["pattern drafting"]);
  });

  it("учитывает латинские слова из самого замысла", () => {
    const queries = buildBookQueries("Хочу gored skirt как в Pivnick");

    expect(queries[0]).toContain("gored skirt");
  });

  it("находит нужную тему, а не случайное слово", () => {
    // «в пол» не должно превращаться в «полукруг», а «с» — в «складку».
    const queries = buildBookQueries("Хочу юбку-солнце в пол");

    expect(queries).toContain("circular skirt");
    expect(queries).not.toContain("half circle skirt");
  });
});

describe("«Учитель»: ранжирование цитат", () => {
  it("ранжирует по числу совпавших триграмм и режет фрагмент", () => {
    const grams = trigrams(normalizeForSearch("gored skirt panels"));
    const hits: BookHit[] = [
      {
        id: "pivnick1949-96-1",
        book: "pivnick1949",
        page: 90,
        text: "A chapter about linens and cotton cloth.",
        tri: trigrams(normalizeForSearch("A chapter about linens and cotton cloth.")),
      },
      {
        id: "pivnick1949-96-0",
        book: "pivnick1949",
        chapter: "Skirts",
        page: 88,
        text: "The six-gored skirt is divided into panels. The panels are joined at the side.",
        tri: grams,
      },
    ];

    const ranked = rankCitations(hits, grams);

    expect(ranked[0].page).toBe(88);
    expect(ranked[0].title).toBe("Pivnick 1949");
    // В промпт уходит предложение с совпадением, а не вся страница.
    expect(ranked[0].text).toContain("gored skirt");
    expect(ranked[0].text.length).toBeLessThanOrEqual(320);
    expect(ranked[1].page).toBe(90);
  });

  it("при равенстве совпадений берёт меньшую страницу", () => {
    const grams = trigrams(normalizeForSearch("skirt"));
    const hits: BookHit[] = [
      { id: "b", book: "blair1897", page: 31, text: "The skirt.", tri: grams },
      { id: "a", book: "blair1897", page: 30, text: "The skirt.", tri: grams },
    ];

    const ranked = rankCitations(hits, grams);

    expect(ranked.map((item) => item.page)).toEqual([30, 31]);
  });
});

describe("«Учитель»: ссылка на цитату", () => {
  it("даёт строку с номером печатной страницы", () => {
    const line = citationLine(citation());

    expect(line).toContain("Pivnick 1949");
    expect(line).toContain("88");
    expect(line).toContain("Skirts");
  });

  it("без раздела ссылка короче", () => {
    const line = citationLine(citation({ chapter: undefined }));

    expect(line).toBe("Pivnick 1949, с. 88");
  });
});

describe("«Учитель»: поиск по библиотеке", () => {
  it("склеивает результаты запросов, убирает дубли и уважает лимит", async () => {
    const first = citation({ id: "a", page: 88, score: 5 });
    const second = citation({ id: "b", page: 90, score: 3 });
    const third = citation({ id: "c", page: 92, score: 1 });
    const searcher = vi.fn(async (query: string) =>
      query.includes("gored") ? [first, second] : [second, third]
    );

    const result = await searchBooksInLibrary("Хочу клиньевую юбку", searcher, { limit: 2 });

    expect(result.queries.length).toBeGreaterThan(0);
    expect(result.citations).toHaveLength(2);
    // Одна и та же страница из двух запросов не повторяется.
    expect(new Set(result.citations.map((item) => item.id)).size).toBe(2);
    // Порядок — по совпадению триграмм.
    expect(result.citations[0].id).toBe("a");
  });

  it("не ломает результат, когда поиск не ответил", async () => {
    const searcher = vi.fn(async () => {
      throw new Error("Книги не загружены");
    });

    const result = await searchBooksInLibrary("Хочу юбку", searcher);

    expect(result.citations).toEqual([]);
    expect(result.queries.length).toBeGreaterThan(0);
  });
});

describe("«красная нить»: шаг «Учитель»", () => {
  it("показывает в трассе поиск по книгам и отдаёт выдержки конструктору", async () => {
    const requests: string[] = [];
    const trace: Trace[] = [];
    const searchBooks = vi.fn(async () => [citation()]);

    await runRedThread(
      { intent: "Хочу клиньевую юбку", measurements: { waist: 800, hip: 980 } },
      {
        analyze: async (messages) => {
          requests.push(messages[messages.length - 1].content);
          // Мусорный ответ: проверяем только то, до чего дошёл конвейер.
          return "не получилось";
        },
        searchBooks,
        onEvent: (event) => trace.push(event),
      }
    );

    expect(searchBooks).toHaveBeenCalled();
    const teacherTools = trace.filter(
      (event) => event.t === "tool" && event.agent === TEACHER_AGENT
    );
    expect(teacherTools).toHaveLength(1);
    expect(teacherTools[0].t === "tool" ? teacherTools[0].name : "").toBe("books/search");
    // Выдержка с номером страницы попадает в промпт конструктора.
    expect(requests[0]).toContain("Выдержки из книг");
    expect(requests[0]).toContain("с. 88");
  });

  it("идёт дальше, если поиск по книгам не задан", async () => {
    const trace: Trace[] = [];

    await runRedThread(
      { intent: "Хочу юбку", measurements: { waist: 800, hip: 980 } },
      {
        analyze: async () => "не получилось",
        onEvent: (event) => trace.push(event),
      }
    );

    const notices = trace.filter((event) => event.t === "notice" && event.agent === TEACHER_AGENT);
    expect(notices).toHaveLength(1);
  });
});

/** Имя агента в трассе: так его видит человек. */
describe("имя агента", () => {
  it("читается по-русски", () => {
    expect(TEACHER_AGENT).toBe("Учитель");
  });
});
