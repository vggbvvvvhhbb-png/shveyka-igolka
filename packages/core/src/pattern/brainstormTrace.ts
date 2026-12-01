import { z } from "zod";
import { DesignSpecSchema } from "./contracts";

/**
 * События подбора изделия.
 *
 * Подбор отдаётся тем же потоком, что и трасса студии: кадр — это строка
 * `data: {…}`, а что за событие — говорит поле `t`. Так клиенту не нужно
 * знать, откуда пришёл ответ: и трасса сборки, и подбор изделия читаются
 * одним и тем же разборщиком.
 *
 * Четыре события:
 *
 * - `status` — «думаю…»: работа идёт, ответа ещё нет;
 * - `delta` — кусок текста, если подбор его стримит;
 * - `done` — готовый результат: те же поля, что были в прежнем ответе;
 * - `error` — работа сорвалась, объяснение человеческим языком.
 */

/**
 * Идея подбора: спецификация, эскиз и объяснение.
 *
 * Форма повторяет тип `BrainstormIdea` из `brainstorm.ts`: ядро отдаёт идеи
 * такими же, какие рисует на странице.
 */
export const BrainstormIdeaSchema = z.object({
  /** Идентификатор идеи: на экране это ключ карточки. */
  id: z.string(),
  /** Заголовок для человека. */
  title: z.string(),
  /** Что это изделие и зачем оно. */
  summary: z.string(),
  /** Спецификация: её можно построить. */
  spec: DesignSpecSchema,
  /** Эскиз изделия, SVG. */
  sketch: z.string(),
  /** Почему предложен именно этот вариант. */
  reasons: z.array(z.string()),
});

/**
 * Событие подбора: что пришло в кадре.
 *
 * Схема закрытая: неизвестное событие — мусор, который лучше пропустить,
 * чем показать человеку.
 */
export const BrainstormTraceEventSchema = z.discriminatedUnion("t", [
  z.object({
    t: z.literal("status"),
    /** Этап работы: чем он занят сейчас. */
    phase: z.string().min(1),
    /** Что человек видит на экране: «Думаю…». */
    message: z.string().optional(),
  }),
  z.object({
    t: z.literal("delta"),
    /** Кусок текста: он появляется по мере готовности. */
    text: z.string(),
  }),
  z.object({
    t: z.literal("done"),
    /** Желание человека, как его поняли. */
    wish: z.string(),
    /**
     * Готовые варианты изделия.
     *
     * Ровно те же идеи, что прежний ответ отдавал в JSON: клиент, который
     * ждал `{ wish, ideas }`, получает то же самое — просто в кадре потока.
     */
    ideas: z.array(BrainstormIdeaSchema),
  }),
  z.object({
    t: z.literal("error"),
    /** Объяснение без стектрейсов и внутренних деталей. */
    message: z.string(),
  }),
]);

/** Событие подбора в виде typescript-типа. */
export type BrainstormTraceEvent = z.infer<typeof BrainstormTraceEventSchema>;

/**
 * Является ли кадр событием подбора.
 *
 * Клиент спрашивает это у каждого кадра: лишнее и испорченное отбрасывается,
 * а разборщик потока остаётся простым.
 */
export function isBrainstormTraceEvent(value: unknown): value is BrainstormTraceEvent {
  return BrainstormTraceEventSchema.safeParse(value).success;
}
