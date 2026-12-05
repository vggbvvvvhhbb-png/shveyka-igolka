import { and, desc, eq } from "drizzle-orm";
import {
  FitObservationSchema,
  type FitObservation,
  type FitReport,
} from "@shveyka/core/mockup/contracts";
import { fitReport } from "@shveyka/core/mockup/report";
import type { DatabaseClient } from "../client";
import { mockupEvents } from "../schema";
import { withRetry } from "../utils/withRetry";

/**
 * Журнал примерки макета (§8.5 конституции V5.1).
 *
 * Макет — единственный судья «село/не село». Всё, что человек увидел на
 * макете и что после этого поменял, попадает сюда как есть: журнал
 * append-only, записи не перезаписываются, потому что из них потом
 * собирается профиль посадки.
 *
 * Свод по журналу не хранится, а считается (`fitReport` из ядра): хранить
 * оба — значит получить два расходящихся ответа на один вопрос.
 */

export type MockupEvent = typeof mockupEvents.$inferSelect;

/** Что можно записать в журнал макета. */
export type MockupEventInput = {
  /** Идентификатор записи. Если не задан — генерируется. */
  id?: string;
  /** Дизайн, к которому относится запись: «freesewing:jaeger». */
  designId: string;
  /**
   * Кому принадлежит запись: анонимный идентификатор субъекта.
   *
   * Журнал макета — запись о фигуре конкретного человека, поэтому он
   * привязан к субъекту: чужие записи не показываются, а по запросу человека
   * его записи удаляются (§10.10).
   */
  subjectId: string;
  /** Стадия работы: `print`, `cut`, `assemble`, `fit`. */
  stage: string;
  /** Вердикт человека: `ok`, `issue`, `blocked`. */
  verdict: string;
  /** Что не так — своими словами. */
  note?: string;
  /** Что померили на макете: имя мерки → миллиметры. */
  measured?: Record<string, number>;
  /** Структурированная дельта параметров: ручка → новое значение (§Б.1). */
  delta?: Record<string, number>;
  /** Ссылка на фото макета: фото остаётся у человека, мы храним только имя. */
  photoRef?: string | null;
  /** Кто записал: `user`, `fit` или `system`. */
  actor?: string;
  /** Когда записали. */
  createdAt?: Date;
};

/**
 * Приводит запись базы к контракту наблюдения.
 *
 * Стадия, вердикт и автор лежат в базе строками, а контракт ядра задаёт
 * закрытые списки. Запись с неизвестным значением в свод не попадает:
 * считать её нечем, а молча считать «проблемой» — значит соврать о журнале.
 */
function toObservation(row: MockupEvent): FitObservation | null {
  const parsed = FitObservationSchema.safeParse({
    id: row.id,
    designId: row.design_id,
    stage: row.stage,
    verdict: row.verdict,
    note: row.note,
    measured: row.measured,
    delta: row.delta,
    photoRef: row.photo_ref,
    actor: row.actor,
    createdAt: row.created_at.toISOString(),
  });
  return parsed.success ? parsed.data : null;
}

/**
 * Записывает событие журнала.
 *
 * Запись только добавляется: журнал — лог, и прежние записи о том, как
 * макет себя вёл, переписывать нельзя.
 */
export async function saveMockupEvent(
  db: DatabaseClient,
  input: MockupEventInput
): Promise<MockupEvent> {
  return withRetry(async () => {
    const rows = await db
      .insert(mockupEvents)
      .values({
        id: input.id ?? crypto.randomUUID(),
        design_id: input.designId,
        subject_id: input.subjectId,
        stage: input.stage,
        verdict: input.verdict,
        note: input.note ?? "",
        measured: input.measured ?? {},
        delta: input.delta ?? {},
        photo_ref: input.photoRef ?? null,
        actor: input.actor ?? "user",
        created_at: input.createdAt ?? new Date(),
      })
      .returning();
    return rows[0];
  });
}

/** Записи журнала по дизайну: от свежих к старым. */
export async function listMockupEvents(
  db: DatabaseClient,
  designId: string,
  subjectId: string,
  limit = 50
): Promise<MockupEvent[]> {
  return withRetry(() =>
    db
      .select()
      .from(mockupEvents)
      .where(and(eq(mockupEvents.design_id, designId), eq(mockupEvents.subject_id, subjectId)))
      .orderBy(desc(mockupEvents.created_at))
      .limit(limit)
  );
}

/** Записи журнала по всем дизайнам: от свежих к старым. */
export async function listAllMockupEvents(
  db: DatabaseClient,
  subjectId: string,
  limit = 100
): Promise<MockupEvent[]> {
  return withRetry(() =>
    db
      .select()
      .from(mockupEvents)
      .where(eq(mockupEvents.subject_id, subjectId))
      .orderBy(desc(mockupEvents.created_at))
      .limit(limit)
  );
}

/**
 * Свод по журналу макета: что показал макет.
 *
 * Считается по всем записям дизайна, а не по выборке: свод, посчитанный по
 * части журнала, отвечает не на тот вопрос. Записи других дизайнов и других
 * субъектов в счёт не идут — это делает сам `fitReport` и фильтр по субъекту.
 */
export async function getMockupReport(
  db: DatabaseClient,
  designId: string,
  subjectId: string
): Promise<FitReport> {
  const rows = await withRetry(() =>
    db
      .select()
      .from(mockupEvents)
      .where(and(eq(mockupEvents.design_id, designId), eq(mockupEvents.subject_id, subjectId)))
      .orderBy(desc(mockupEvents.created_at))
  );

  const observations: FitObservation[] = [];
  for (const row of rows) {
    const observation = toObservation(row);
    if (observation) observations.push(observation);
  }
  return fitReport(designId, observations);
}
