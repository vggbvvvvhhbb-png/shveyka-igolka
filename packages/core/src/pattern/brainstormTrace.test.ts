import { describe, expect, it } from "vitest";
import { brainstorm } from "./brainstorm";
import {
  BrainstormIdeaSchema,
  BrainstormTraceEventSchema,
  isBrainstormTraceEvent,
  type BrainstormTraceEvent,
} from "./brainstormTrace";

/**
 * События подбора изделия.
 *
 * Проверяем то, на что смотрит клиент: кадр должен узнаваться по полю `t`,
 * а посторонний мусор — отбрасываться.
 */

/** Настоящая идея из подбора: выдуманные данные тут не нужны. */
function ideaFromWish(wish: string) {
  const idea = brainstorm({ wish })[0];
  if (!idea) throw new Error("Подбор не дал ни одной идеи");
  return idea;
}

describe("события подбора изделия", () => {
  it("каждое событие узнаётся по полю t", () => {
    const events: BrainstormTraceEvent[] = [
      { t: "status", phase: "thinking", message: "Думаю…" },
      { t: "delta", text: "Юбка-солнце" },
      { t: "done", wish: "юбка в пол", ideas: [ideaFromWish("юбка в пол")] },
      { t: "error", message: "Не удалось подобрать изделие." },
    ];

    for (const event of events) {
      expect(isBrainstormTraceEvent(event)).toBe(true);
    }
  });

  it("незнакомое событие — мусор", () => {
    expect(isBrainstormTraceEvent({ t: "что-то" })).toBe(false);
    expect(isBrainstormTraceEvent("привет")).toBe(false);
    expect(isBrainstormTraceEvent(null)).toBe(false);
    expect(isBrainstormTraceEvent({ t: "status" })).toBe(false);
    expect(isBrainstormTraceEvent({ t: "done", wish: "юбка" })).toBe(false);
  });

  it("готовый результат проходит проверку и несёт прежние поля", () => {
    const wish = "юбка в пол";
    const ideas = brainstorm({ wish });

    const parsed = BrainstormTraceEventSchema.safeParse({ t: "done", wish, ideas });

    expect(parsed.success).toBe(true);
    if (!parsed.success || parsed.data.t !== "done") return;
    // Ровно те же поля, что прежний ответ отдавал в JSON.
    expect(parsed.data.wish).toBe(wish);
    expect(parsed.data.ideas).toHaveLength(ideas.length);
  });

  it("идея без эскиза — не идея", () => {
    const idea = ideaFromWish("юбка");

    expect(BrainstormIdeaSchema.safeParse({ ...idea, sketch: undefined }).success).toBe(false);
    expect(BrainstormIdeaSchema.safeParse(idea).success).toBe(true);
  });

  it("идеи подбора всегда проверяемы: клиент их покажет", () => {
    for (const wish of ["юбка в пол", "панталоны", "ночная рубашка", "жакет"]) {
      for (const idea of brainstorm({ wish })) {
        expect(BrainstormIdeaSchema.safeParse(idea).success).toBe(true);
      }
    }
  });
});
