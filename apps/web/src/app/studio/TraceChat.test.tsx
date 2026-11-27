import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Trace } from "@shveyka/core";
import { TraceChat } from "./TraceChat";

/**
 * Чат студии: журнал шагов, в котором замечание кликабельно.
 *
 * Проверяем главное: событие, которое говорит о деталях, вызывает выбор,
 * а событие без деталей остаётся простым текстом.
 */

const qcEvent: Trace = {
  t: "qc",
  level: "warn",
  code: "HEM_MIN",
  human: "Размах низа детали — 1142 мм, а нужно от 1202 мм.",
  pieces: ["circle-body"],
  explanation: "Низа не хватает: юбка будет задирать.",
};

const artifactEvent: Trace = {
  t: "artifact",
  patternId: "studio",
  version: 1,
  diff: {
    fromVersion: 0,
    toVersion: 1,
    changedPieces: ["circle-body", "waistband"],
    summary: "Собрана выкройка: 2 деталей",
  },
};

const planEvent: Trace = {
  t: "plan",
  agent: "Конструктор",
  steps: ["Собираю детали по меркам: 2 мерок"],
};

afterEach(cleanup);

describe("чат студии", () => {
  it("показывает шаги работы", () => {
    render(<TraceChat events={[planEvent]} selectedIndex={null} onSelect={() => {}} />);
    expect(screen.getByText(/План: Конструктор/)).toBeTruthy();
    expect(screen.getByText(/Собираю детали/)).toBeTruthy();
  });

  it("делает замечание кликабельным и сообщает о выборе", () => {
    const onSelect = vi.fn();
    render(<TraceChat events={[qcEvent]} selectedIndex={null} onSelect={onSelect} />);

    const button = screen.getByRole("button");
    fireEvent.click(button);

    expect(onSelect).toHaveBeenCalledWith(0);
    expect(screen.getByText(/Нажмите, чтобы подсветить деталь/)).toBeTruthy();
  });

  it("делает кликабельным событие с деталями чертежа", () => {
    const onSelect = vi.fn();
    render(<TraceChat events={[artifactEvent]} selectedIndex={null} onSelect={onSelect} />);

    fireEvent.click(screen.getByRole("button"));
    expect(onSelect).toHaveBeenCalledWith(0);
  });

  it("не делает кликабельным событие без деталей", () => {
    render(<TraceChat events={[planEvent]} selectedIndex={null} onSelect={() => {}} />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("показывает пометку о подсветке выбранного события", () => {
    render(<TraceChat events={[qcEvent]} selectedIndex={0} onSelect={() => {}} />);
    expect(screen.getByText(/подсвечены на чертеже/)).toBeTruthy();
  });

  it("показывает правку параметром, если она предложена", () => {
    const withFix: Trace = { ...qcEvent, fix: { easeProfile: "loose" } };
    render(<TraceChat events={[withFix]} selectedIndex={null} onSelect={() => {}} />);
    expect(screen.getByText(/easeProfile → loose/)).toBeTruthy();
  });

  it("показывает заметку о том, что объяснил не контролёр", () => {
    const notice: Trace = {
      t: "notice",
      agent: "Контролёр",
      message: "Контролёр не ответил — показаны замечания проверки без пояснений.",
    };
    render(<TraceChat events={[notice]} selectedIndex={null} onSelect={() => {}} />);
    expect(screen.getByText(/Контролёр не ответил/)).toBeTruthy();
  });

  it("объясняет, что делать, пока событий нет", () => {
    render(<TraceChat events={[]} selectedIndex={null} onSelect={() => {}} />);
    expect(screen.getByText(/Запустите студию/)).toBeTruthy();
  });
});
