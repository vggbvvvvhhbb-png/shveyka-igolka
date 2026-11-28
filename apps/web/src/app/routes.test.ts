import { describe, expect, it } from "vitest";
import { readdirSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { ROUTES } from "@shveyka/core";

/**
 * Контракт-тест маршрутов.
 *
 * Страница и адрес должны совпадать в обе стороны: адрес из карты обязан
 * существовать, а существующая страница обязана быть в карте. Иначе ссылка
 * ведёт в пустоту или, наоборот, страница прячется от индексации и от карты
 * сайта.
 *
 * Группы маршрутов — `(list)` — в адрес не попадают, поэтому при сверке они
 * убираются.
 */

// Папка страниц ищется от самого файла теста: рабочая директория vitest
// зависит от того, откуда запустили.
const appDir = dirname(fileURLToPath(import.meta.url));

/** Адреса всех страниц приложения. */
function pageRoutes(): string[] {
  const result: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory)) {
      const full = join(directory, entry);
      if (statSync(full).isDirectory()) {
        walk(full);
        continue;
      }
      if (entry !== "page.tsx") continue;
      const segments = relative(appDir, full)
        .split(sep)
        .slice(0, -1)
        .filter((segment) => !(segment.startsWith("(") && segment.endsWith(")")));
      result.push(`/${segments.join("/")}`);
    }
  };
  walk(appDir);
  return result;
}

describe("карта маршрутов и страницы приложения", () => {
  const pages = pageRoutes();

  it("для каждого адреса из карты есть страница", () => {
    for (const definition of Object.values(ROUTES)) {
      expect(pages, `нет страницы для ${definition.path}`).toContain(definition.path);
    }
  });

  it("каждая страница описана в карте", () => {
    const known = Object.values(ROUTES).map((definition) => definition.path);
    for (const page of pages) {
      expect(known, `страница ${page} не описана в карте маршрутов`).toContain(page);
    }
  });

  it("в приложении есть страницы, которые тест действительно нашёл", () => {
    // Если обход сломается, тесты выше станут бессмысленными: пустой список
    // проходит любую проверку.
    expect(pages.length).toBeGreaterThan(10);
    expect(pages).toContain("/studio");
  });
});
