import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { CoverageInfo } from "@/lib/coverage";
import { CoverageStatus, coverageMarker } from "./coverage-status";

/**
 * Статус покрытия графом швов.
 *
 * Проверяется главное: человек видит честный статус до сборки, и форма без
 * швов между деталями не выглядит проверенной.
 */

/** Покрытие формы: собираем измерение для проверки. */
function coverage(overrides: Partial<CoverageInfo> = {}): CoverageInfo {
  return {
    key: "freesewing:bent",
    coverage: 0,
    pieces: 4,
    attached: 0,
    verdict: "unverified",
    note: "граф швов пуст: сборку изделия проверить нечем",
    ...overrides,
  };
}

describe("статус покрытия графом швов", () => {
  it("форму без швов называет «проверить нечем»", () => {
    render(<CoverageStatus coverage={coverage()} />);
    expect(screen.getByText("Проверка сборки: проверить нечем")).toBeInTheDocument();
    expect(screen.getByText(/гарантии, что изделие соберётся, нет/)).toBeInTheDocument();
  });

  it("показывает, сколько деталей связано швами", () => {
    render(<CoverageStatus coverage={coverage()} />);
    expect(screen.getByText(/Швами связано 0 из 4 деталей/)).toBeInTheDocument();
  });

  it("полностью покрытую форму называет проверенной", () => {
    render(
      <CoverageStatus
        coverage={coverage({
          coverage: 1,
          pieces: 3,
          attached: 3,
          verdict: "verified",
          note: "3 из 3 деталей связаны графом швов",
        })}
      />
    );
    expect(screen.getByText(/Проверка сборки: проверено/)).toBeInTheDocument();
    expect(screen.getByText(/сборку изделия проверить можно/)).toBeInTheDocument();
  });

  it("частично покрытую форму не зовёт проверенной", () => {
    render(
      <CoverageStatus
        coverage={coverage({
          coverage: 0.71,
          pieces: 7,
          attached: 5,
          verdict: "partial",
          note: "5 из 7 деталей связаны графом швов",
        })}
      />
    );
    expect(screen.getByText(/Проверка сборки: проверено частично/)).toBeInTheDocument();
  });

  it("неизмеренную форму называет «не измерено», а не «проверено»", () => {
    render(<CoverageStatus coverage={null} />);
    expect(screen.getByText(/Проверка сборки: не измерено/)).toBeInTheDocument();
  });

  it("пометка в списке основ короткая и честная", () => {
    expect(coverageMarker(coverage())).toBe("проверить нечем");
    expect(coverageMarker(null)).toBe("не измерено");
  });
});
