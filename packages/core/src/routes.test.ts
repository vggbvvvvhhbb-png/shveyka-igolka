import { describe, expect, it } from "vitest";
import { ROUTES, allRoutePaths, href } from "./routes";

/**
 * Тесты карты маршрутов.
 *
 * Главное здесь — что адрес нельзя собрать «неправильно»: параметры
 * проверяются схемой, и опечатка в slug падает на месте вызова.
 */
describe("карта маршрутов", () => {
  it("собирает адрес страницы без параметров", () => {
    expect(href("home")).toBe("/");
    expect(href("studio")).toBe("/studio");
    expect(href("assistantHistory")).toBe("/assistant/history");
  });

  it("подставляет параметры и кодирует их", () => {
    expect(href("fabric", { slug: "хлопок" })).toBe(
      "/fabrics/%D1%85%D0%BB%D0%BE%D0%BF%D0%BE%D0%BA"
    );
    expect(href("projectMatch", { slug: "юбка" })).toBe("/projects/%D1%8E%D0%B1%D0%BA%D0%B0/match");
  });

  it("не собирает адрес без обязательного параметра", () => {
    expect(() => href("fabric", { slug: "" })).toThrow();
  });

  it("не содержит одинаковых адресов", () => {
    const paths = allRoutePaths();
    expect(new Set(paths).size).toBe(paths.length);
  });

  it("описывает все страницы каталога", () => {
    expect(ROUTES.fabrics.path).toBe("/fabrics");
    expect(ROUTES.seams.path).toBe("/seams");
    expect(ROUTES.projects.path).toBe("/projects");
  });
});
