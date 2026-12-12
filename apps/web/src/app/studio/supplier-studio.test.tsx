import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SupplierStudio } from "./supplier-studio";

/**
 * Форма поставщика в студии.
 *
 * Проверяется главное: человек видит честный статус проверки до сборки, и
 * форма, у которой нет швов между деталями, не выглядит проверенной. Режим
 * при этом не выключается молча — кнопка сборки остаётся на месте.
 */

const fetchMock = vi.fn();

/** Ответ сервера: одна основа без швов между деталями. */
function basesResponse() {
  return {
    ok: true,
    json: async () => ({
      bases: [
        {
          supplierId: "freesewing",
          templateId: "bent",
          templateLabel: "Корпусной блок (Bent)",
          garmentLabel: "Корпусной блок (Bent)",
          garmentClass: "block",
          attribution: "Основа: FreeSewing Корпусной блок (Bent), MIT, мерки ваши",
          fields: [],
          derived: [],
          source: "supplier",
          coverage: {
            key: "freesewing:bent",
            coverage: 0,
            pieces: 4,
            attached: 0,
            verdict: "unverified",
            note: "граф швов пуст: сборку изделия проверить нечем",
          },
          spec: { garment: "custom" },
        },
      ],
    }),
  };
}

describe("форма поставщика в студии", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("показывает честный статус проверки до сборки", async () => {
    fetchMock.mockResolvedValue(basesResponse());
    render(<SupplierStudio />);

    await waitFor(() =>
      expect(screen.getByText("Проверка сборки: проверить нечем")).toBeInTheDocument()
    );
    expect(screen.getByText(/Швами связано 0 из 4/)).toBeInTheDocument();
  });

  it("помечает статус прямо в списке основ", async () => {
    fetchMock.mockResolvedValue(basesResponse());
    render(<SupplierStudio />);

    await waitFor(() =>
      expect(screen.getByRole("option", { name: /проверить нечем/ })).toBeInTheDocument()
    );
  });

  it("режим не выключается молча: собрать можно", async () => {
    fetchMock.mockResolvedValue(basesResponse());
    render(<SupplierStudio />);

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Собрать на этой основе/ })).toBeEnabled()
    );
  });
});
