import { describe, expect, it } from "vitest";

import {
  checkForbiddenPackages,
  checkInstalledLicenses,
  checkLicenses,
  checkSupplierLicenses,
  runtimeClosure,
  workspacePackages,
} from "./licenses";

/**
 * Скан лицензий (тест-сторож §8.2-12, инвариант 17).
 *
 * Проверяется не только «сейчас чисто», но и что скан вообще что-то находит:
 * пустой прогон по пустому каталогу не считается проверкой.
 */

describe("скан лицензий", () => {
  it("пакеты рабочего пространства находятся", () => {
    const packages = workspacePackages();
    expect(packages.length).toBeGreaterThan(3);
    expect(packages.some((dir) => dir.includes("apps"))).toBe(true);
    expect(packages.some((dir) => dir.includes("packages"))).toBe(true);
  });

  it("замыкание зависимостей времени выполнения непустое", () => {
    const closure = runtimeClosure();
    expect(closure.length).toBeGreaterThan(10);
    // У каждой зависимости лицензия прочитана: неизвестная лицензия — это
    // тоже результат, а не повод молчать.
    expect(closure.every((meta) => meta.license.length > 0)).toBe(true);
  });

  it("запрещённых лицензий в продуктовом бандле нет", () => {
    expect(checkInstalledLicenses()).toEqual([]);
  });

  it("GPL-код поставщика допустим только как внешний процесс", () => {
    expect(checkSupplierLicenses()).toEqual([]);
  });

  it("вендорить чужие лекала нельзя", () => {
    expect(checkForbiddenPackages()).toEqual([]);
  });

  it("все проверки лицензий зелёные разом", () => {
    expect(checkLicenses()).toEqual([]);
  });
});
