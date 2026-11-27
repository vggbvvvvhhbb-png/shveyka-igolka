import { desc, eq } from "drizzle-orm";
import type { DatabaseClient } from "../client";
import { agentRuns } from "../schema";
import { withRetry } from "../utils/withRetry";

export type AgentRun = typeof agentRuns.$inferSelect;

/** Что можно записать в запуск агентов. */
export type AgentRunInput = {
  id: string;
  garment: string;
  patternId?: string | null;
  status: "done" | "failed";
  /** События трассы: план, инструмент, артефакт, замечания, готово. */
  trace: unknown[];
  model?: string | null;
  usage?: { promptTokens: number; completionTokens: number; totalTokens: number } | null;
};

/**
 * Сохраняет запуск агентов вместе с трассой.
 *
 * Трасса — главная ценность записи: по ней видно, как получилась выкройка,
 * и её можно перечитать позже. Ошибка записи не должна ронять сборку
 * выкройки — поэтому запись идёт через `withRetry`, а вызывающий код
 * решает, что делать при неудаче.
 */
export async function saveAgentRun(db: DatabaseClient, run: AgentRunInput): Promise<AgentRun> {
  return withRetry(async () => {
    const rows = await db
      .insert(agentRuns)
      .values({
        id: run.id,
        garment: run.garment,
        pattern_id: run.patternId ?? null,
        status: run.status,
        trace: run.trace,
        model: run.model ?? null,
        usage: run.usage ?? null,
      })
      .returning();
    return rows[0];
  });
}

/** Запуск по идентификатору или undefined. */
export async function getAgentRun(db: DatabaseClient, id: string): Promise<AgentRun | undefined> {
  const rows = await withRetry(() =>
    db.select().from(agentRuns).where(eq(agentRuns.id, id)).limit(1)
  );
  return rows[0];
}

/** Последние запуски: их показывает история студии. */
export async function listAgentRuns(db: DatabaseClient, limit = 20): Promise<AgentRun[]> {
  return withRetry(() =>
    db.select().from(agentRuns).orderBy(desc(agentRuns.created_at)).limit(limit)
  );
}
