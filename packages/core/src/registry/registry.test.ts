import { describe, expect, it } from "vitest";

import { checkDocCodeDivergence } from "./doc-code";
import { checkLicenses } from "./licenses";
import {
  checkAll,
  checkBudgetSources,
  checkCapabilitiesHonesty,
  checkCodeVersions,
  checkDocTokensBudget,
  checkGateBudgetRefs,
  checkGateEfficacy,
  checkPackageBoundaries,
  checkRegistryPaths,
  checkShimRegistry,
  checkSupplierCards,
  lintNormsInQc,
} from "./registry";

/**
 * Реестры в CI (§16.1).
 *
 * Каждая проверка — утверждение о том, что реестр, код и проза не разошлись.
 * Проверка, которая не может провалиться, ничего не проверяет, поэтому
 * отдельно проверяется, что сам линтер норм ловит нарушение на
 * искусственном примере.
 */
describe("реестры", () => {
  it("пути манифеста совпадают с репозиторием", () => {
    expect(checkRegistryPaths()).toEqual([]);
  });

  it("у каждой нормы есть таблица, версия и строка-источник", () => {
    expect(checkBudgetSources()).toEqual([]);
  });

  it("ссылки гейтов на нормы разрешаются", () => {
    expect(checkGateBudgetRefs()).toEqual([]);
  });

  it("версии кода и реестра совпадают", () => {
    expect(checkCodeVersions()).toEqual([]);
  });

  it("у каждого источника есть карточка с лицензией на код и данные", () => {
    expect(checkSupplierCards()).toEqual([]);
  });

  it("у каждого костыля есть сторож, срок и риск", () => {
    expect(checkShimRegistry()).toEqual([]);
  });

  it("capability matrix честна: без прогона — unprobed и пустая", () => {
    expect(checkCapabilitiesHonesty()).toEqual([]);
  });

  it("бюджет прозы измерен и не меньше baseline", () => {
    expect(checkDocTokensBudget()).toEqual([]);
  });

  it("замеры гейтов соответствуют нормативу", () => {
    expect(checkGateEfficacy()).toEqual([]);
  });

  it("в контролёре нет числовых допусков — всё в реестре", () => {
    expect(lintNormsInQc()).toEqual([]);
  });

  it("границы пакетов не нарушены", () => {
    expect(checkPackageBoundaries()).toEqual([]);
  });

  it("проза и код не разошлись: гейты, инварианты и числа совпадают", () => {
    expect(checkDocCodeDivergence()).toEqual([]);
  });

  it("запрещённых лицензий в продуктовом бандле нет", () => {
    expect(checkLicenses()).toEqual([]);
  });

  it("все проверки реестров зелёные разом", () => {
    expect(checkAll()).toEqual([]);
  });
});
