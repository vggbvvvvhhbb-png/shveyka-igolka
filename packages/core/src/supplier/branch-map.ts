import { z } from "zod";

import { readRegistry } from "../registry/paths";

/**
 * Карта ветвлений и констант Липшица (§5.8, §13).
 *
 * Конституция прямо говорит: абсолютного Липшица на обвязке не существует —
 * snap, min/max и переключение топологии делают геометрию разрывной по
 * построению. Поэтому проверяется не «есть ли скачки», а «есть ли
 * незадекларированные скачки»: сканирование мерки с шагом 1 мм даёт карту
 * ветвлений, и каждое ветвление должно быть заявлено.
 *
 * Два числа в карте:
 *
 * — `lipschitzL` — константа Липшица класса: насколько геометрия может
 *   сдвинуться на один шаг мерки внутри ветки (без скачка);
 * — `branches` — заявленные скачки: места, где построение разрывно, и их
 *   величина.
 *
 * Реестр заполняется измерением, а не объявлением: скрипт сканирования
 * меряет, а тест проверяет, что заявленное совпадает с измеренным.
 */

/** Скан одной мерки по одному шаблону. */
export const BranchScanSchema = z.object({
  /** Поставщик с версией: «freesewing@4.10.2». */
  supplier: z.string().min(1),
  /** Шаблон: «brian». */
  templateId: z.string().min(1),
  /** Мерка, по которой шёл скан. */
  measurement: z.string().min(1),
  /** Значение мерки в опорной точке, миллиметры. */
  referenceValueMm: z.number(),
  /** Шаг сканирования, миллиметры. */
  stepMm: z.number().positive(),
  /** Полуразмах сканирования, миллиметры. */
  rangeMm: z.number().positive(),
  /**
   * Константа Липшица класса: максимальный отклик геометрии на шаг мерки
   * внутри ветки, миллиметры.
   */
  lipschitzL: z.number().nonnegative(),
  /** Медианный отклик на шаг — масштаб, по которому выделяются скачки. */
  medianStepResponseMm: z.number().nonnegative(),
  /** Число деталей в комплекте на опорной точке. */
  piecesCount: z.number().int().nonnegative(),
  /** Где лежит опорное тело. */
  referenceBody: z.string().min(1),
  /** Скачки, найденные сканом: значение мерки и величина отклика. */
  jumps: z
    .array(
      z.object({
        /** Значение мерки, на котором шаг переходит в новую ветку. */
        atValueMm: z.number(),
        /**
         * Отклик геометрии на этот шаг, миллиметры.
         *
         * `null`, если сменилась топология построения: тогда величины скачка
         * нет, а сам скачок — разрыв, и величина не измеряется.
         */
        responseMm: z.number().nonnegative().nullable(),
        /** Сменилась ли топология: комплект деталей или набор сегментов. */
        topologyChanged: z.boolean().default(false),
      })
    )
    .default([]),
});

export type BranchScan = z.infer<typeof BranchScanSchema>;

/** Заявленное ветвление. */
export const DeclaredBranchSchema = z.object({
  /** Идентификатор ветвления. */
  id: z.string().min(1),
  /** Поставщик с версией. */
  supplier: z.string().min(1),
  /** Шаблон. */
  templateId: z.string().min(1),
  /** Мерка, на которой шаг переходит в новую ветку. */
  measurement: z.string().min(1),
  /** Значение мерки на переходе, миллиметры. */
  atValueMm: z.number(),
  /** Величина скачка, миллиметры. */
  jumpMm: z.number().nonnegative(),
  /** Почему здесь разрыв. */
  reason: z.string().min(1),
  /** Чем подтверждено. */
  source: z.string().min(1),
});

export type DeclaredBranch = z.infer<typeof DeclaredBranchSchema>;

/** Карта ветвлений целиком. */
export const BranchMapSchema = z.object({
  /** Версия формата карты. */
  version: z.string().min(1),
  /** Когда обновлена. */
  updatedAt: z.string().min(1),
  /** Пояснение для человека. */
  note: z.string().min(1),
  /** Заполнена ли карта измерением. */
  measurementStatus: z.enum(["not-measured", "measured"]),
  /** Сканы: измеренные карты отклика. */
  scans: z.array(BranchScanSchema).default([]),
  /** Заявленные ветвления. */
  branches: z.array(DeclaredBranchSchema).default([]),
});

export type BranchMap = z.infer<typeof BranchMapSchema>;

/**
 * Чтение карты ветвлений из реестра.
 */
export function readBranchMap(): BranchMap {
  const raw = readRegistry<unknown>("branches.json");
  const parsed = BranchMapSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `Карта ветвлений не прочитана: ${parsed.error.issues[0]?.message ?? "ошибка схемы"}`
    );
  }
  return parsed.data;
}

/**
 * Константа Липшица для шаблона и мерки.
 *
 * Нет скана — нет константы: возвращаем `null`, и проверка честно говорит,
 * что непрерывность не проверена.
 */
export function lipschitzFor(
  map: BranchMap,
  templateId: string,
  measurement: string
): number | null {
  const scan = map.scans.find(
    (item) => item.templateId === templateId && item.measurement === measurement
  );
  return scan ? scan.lipschitzL : null;
}

/**
 * Заявленное ветвление на значении мерки.
 *
 * Значение сверяется с допуском в полшага: скан и проверка считают шаг по
 * разные стороны от границы, и ветвление «на 900 мм» должно находиться и
 * при переходе 899→900, и при 900→901.
 */
export function declaredBranchAt(
  map: BranchMap,
  templateId: string,
  measurement: string,
  valueMm: number,
  stepMm: number
): DeclaredBranch | undefined {
  const tolerance = stepMm / 2 + 1e-9;
  return map.branches.find(
    (branch) =>
      branch.templateId === templateId &&
      branch.measurement === measurement &&
      Math.abs(branch.atValueMm - valueMm) <= tolerance
  );
}
