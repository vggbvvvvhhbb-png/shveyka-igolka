import { existsSync } from "node:fs";
import { join } from "node:path";

import { z } from "zod";

import { repoRoot, readRegistry } from "../registry/paths";

/**
 * Карта ловушек поставщика (§4.1, §16.3).
 *
 * У каждого поставщика есть грабли: места, где тихо ломается геометрия или
 * смысл. Проконституция требует, чтобы каждая ловушка была закрыта сторожем —
 * не «мы знаем про неё», а «есть код или проверка, которая падает, когда
 * ловушка сработала».
 *
 * Карта — машинно-читаемая: без неё утверждение «все ловушки закрыты» нечем
 * проверить, а проверяемость здесь и есть смысл.
 *
 * Статусы честные и различают три случая:
 *
 * — `guarded` — сторож закрывает ловушку полностью;
 * — `partial` — сторож есть, но он покрывает не всю формулировку; в поле
 *   `guard` сказано, что именно не покрыто;
 * — `deferred` — сторожа нет, причина отложки названа.
 *
 * «Частично закрытая» ловушка не выдаётся за закрытую: иначе карта станет
 * тем же набором заявлений, от которого мы уходили.
 */

/**
 * Ловушки FreeSewing: §4.1, сквозная нумерация FS-1…FS-20.
 *
 * FS-19 найдена измерением в итерации 2, часть 3: путь шва поставщика может
 * закрываться отрезком нулевой длины, и вырожденное ребро ломает построение
 * припуска.
 *
 * FS-20 найдена измерением в итерации 2, часть 4: не у каждого шаблона
 * контур детали лежит в одном пути — у части шаблонов нет ни `seam`, ни
 * `outline`, и деталь теряется по дороге.
 */
export const FREESEWING_TRAP_IDS = [
  "FS-1",
  "FS-2",
  "FS-3",
  "FS-4",
  "FS-5",
  "FS-6",
  "FS-7",
  "FS-8",
  "FS-9",
  "FS-10",
  "FS-11",
  "FS-12",
  "FS-13",
  "FS-14",
  "FS-15",
  "FS-16",
  "FS-17",
  "FS-18",
  "FS-19",
  "FS-20",
] as const;

export type FreesewingTrapId = (typeof FREESEWING_TRAP_IDS)[number];

/** Чем реализован сторож. */
export const TrapGuardKindSchema = z.enum([
  /** Измерение скриптом: матрица возможностей или сканирование. */
  "probe",
  /** Проверка набора или тест пакета. */
  "test",
  /** Правило в коде адаптера. */
  "code",
  /** Запись в реестре. */
  "registry",
]);

export type TrapGuardKind = z.infer<typeof TrapGuardKindSchema>;

/** Статус закрытия ловушки. */
export const TrapStatusSchema = z.enum(["guarded", "partial", "deferred"]);

export type TrapStatus = z.infer<typeof TrapStatusSchema>;

/** Одна ловушка поставщика. */
export const TrapSchema = z.object({
  /** Номер ловушки в прозе: «FS-4». */
  id: z.string().min(1),
  /** Название ловушки. */
  title: z.string().min(1),
  /** Почему больно. */
  danger: z.string().min(1),
  /** Что делает сторож. */
  guard: z.string().min(1),
  /** Чем сторож реализован. */
  guardKind: TrapGuardKindSchema,
  /**
   * Где живёт сторож.
   *
   * Путь от корня репозитория: файл с кодом, проверкой или записью реестра.
   * Проверяется на существование — сторож, которого нет, сторожем не является.
   */
  guardLocation: z.string().min(1),
  /** Статус закрытия. */
  status: TrapStatusSchema,
  /** Чем подтверждено: прогон, измерение, исходник поставщика. */
  evidence: z.string().min(1),
  /** Проверки набора, закрывающие ловушку. */
  ctRefs: z.array(z.string()).default([]),
  /** Почему отложена — для статуса `deferred`. */
  deferredReason: z.string().optional(),
});

export type Trap = z.infer<typeof TrapSchema>;

/** Карта ловушек целиком. */
export const TrapMapSchema = z.object({
  /** Версия формата карты. */
  version: z.string().min(1),
  /** Когда обновлена. */
  updatedAt: z.string().min(1),
  /** Пояснение для человека. */
  note: z.string().min(1),
  /** Ловушки. */
  traps: z.array(TrapSchema),
});

export type TrapMap = z.infer<typeof TrapMapSchema>;

/**
 * Чтение карты ловушек из реестра.
 *
 * Карта — реестр, а не константа в коде: её правка идёт через протокол
 * решений, и по ней видно, что именно закрыто.
 */
export function readTrapMap(): TrapMap {
  const raw = readRegistry<unknown>("traps.json");
  const parsed = TrapMapSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `Карта ловушек не прочитана: ${parsed.error.issues[0]?.message ?? "ошибка схемы"}`
    );
  }
  return parsed.data;
}

/** Итог покрытия: что закрыто, что частично, что отложено. */
export type TrapCoverage = {
  /** Все ловушки карты. */
  total: number;
  /** Закрыты полностью. */
  guarded: string[];
  /** Закрыты частично. */
  partial: string[];
  /** Отложены. */
  deferred: string[];
  /** Ловушки из прозы, которых нет в карте. */
  missing: string[];
  /** Сторожи, файла которых нет в репозитории. */
  missingGuards: string[];
};

/**
 * Покрытие карты: полнота и честность статусов.
 *
 * Считается по коду, а не по заявлению: отсутствующий файл сторожа и
 * отсутствующая в карте ловушка — это и есть незакрытая ловушка.
 */
export function trapCoverage(map: TrapMap, expectedIds: readonly string[]): TrapCoverage {
  const guarded: string[] = [];
  const partial: string[] = [];
  const deferred: string[] = [];
  const missingGuards: string[] = [];

  for (const trap of map.traps) {
    if (trap.status === "guarded") guarded.push(trap.id);
    else if (trap.status === "partial") partial.push(trap.id);
    else deferred.push(trap.id);

    const location = join(repoRoot(), trap.guardLocation);
    if (!existsSync(location)) missingGuards.push(`${trap.id}: ${trap.guardLocation}`);
  }

  const present = new Set(map.traps.map((trap) => trap.id));
  const missing = expectedIds.filter((id) => !present.has(id));

  return {
    total: map.traps.length,
    guarded,
    partial,
    deferred,
    missing,
    missingGuards,
  };
}
