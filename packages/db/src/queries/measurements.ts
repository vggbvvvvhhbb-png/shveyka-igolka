import { eq } from "drizzle-orm";
import type { DatabaseClient } from "../client";
import { measurements, type MeasurementProfileRow } from "../schema";
import { withRetry } from "../utils/withRetry";

export type Measurements = typeof measurements.$inferSelect;

/** Идентификатор единственной записи с мерками. */
export const MEASUREMENTS_ID = "default";

/** Значения мерок, которые можно сохранить. */
export type MeasurementsValues = {
  bust?: number | null;
  waist?: number | null;
  hip?: number | null;
  height?: number | null;
};

/** Мерки пользователя или undefined, если их ещё нет. */
export async function getMeasurements(db: DatabaseClient): Promise<Measurements | undefined> {
  const rows = await withRetry(() =>
    db.select().from(measurements).where(eq(measurements.id, MEASUREMENTS_ID)).limit(1)
  );
  return rows[0];
}

/**
 * Профиль мерок студии: полный набор, а не четыре обхвата.
 *
 * Отдельная функция, а не поле в `getMeasurements`: профилем интересуется
 * только студия выкроек, и старые записи без него должны оставаться валидными.
 */
export async function getMeasurementProfile(
  db: DatabaseClient
): Promise<MeasurementProfileRow | null> {
  const row = await getMeasurements(db);
  return row?.profile ?? null;
}

/**
 * Переводит значения профиля в сантиметры для старых колонок.
 *
 * Колонки `bust`, `waist`, `hip`, `height` остались в приложении с самого
 * начала и читаются помощником и ботом. Профиль их не заменяет, а дополняет,
 * поэтому при записи профиля старые колонки приводятся к тем же числам.
 */
function legacyFromProfile(profile: MeasurementProfileRow): MeasurementsValues {
  const toCm = (value: number | undefined): number | null => {
    if (typeof value !== "number" || !Number.isFinite(value)) return null;
    const cm =
      profile.units === "mm" ? value / 10 : profile.units === "inch" ? value * 2.54 : value;
    return Math.round(cm);
  };

  return {
    bust: toCm(profile.values.bustFull),
    waist: toCm(profile.values.waistFull),
    hip: toCm(profile.values.hipFull),
    height: toCm(profile.values.height),
  };
}

/**
 * Сохраняет профиль мерок.
 *
 * Запись создаётся, если её ещё нет, иначе обновляется. Вместе с профилем
 * обновляются и старые колонки обхватов: иначе помощник и бот видели бы одно,
 * а студия — другое.
 */
export async function saveMeasurementProfile(
  db: DatabaseClient,
  profile: MeasurementProfileRow
): Promise<MeasurementProfileRow> {
  const legacy = legacyFromProfile(profile);

  return withRetry(async () => {
    const existing = await db
      .select()
      .from(measurements)
      .where(eq(measurements.id, MEASUREMENTS_ID))
      .limit(1);

    if (existing.length > 0) {
      const rows = await db
        .update(measurements)
        .set({ profile, ...legacy, updated_at: new Date() })
        .where(eq(measurements.id, MEASUREMENTS_ID))
        .returning();
      return rows[0].profile as MeasurementProfileRow;
    }

    const rows = await db
      .insert(measurements)
      .values({ id: MEASUREMENTS_ID, profile, ...legacy })
      .returning();
    return rows[0].profile as MeasurementProfileRow;
  });
}

/**
 * Сохраняет мерки: запись создаётся, если её ещё нет, иначе обновляется.
 * Пустое значение (null) означает «мерка не заполнена».
 */
export async function saveMeasurements(
  db: DatabaseClient,
  values: MeasurementsValues
): Promise<Measurements> {
  const normalized: MeasurementsValues = {
    bust: values.bust ?? null,
    waist: values.waist ?? null,
    hip: values.hip ?? null,
    height: values.height ?? null,
  };

  return withRetry(async () => {
    const existing = await db
      .select()
      .from(measurements)
      .where(eq(measurements.id, MEASUREMENTS_ID))
      .limit(1);

    if (existing.length > 0) {
      const rows = await db
        .update(measurements)
        .set({ ...normalized, updated_at: new Date() })
        .where(eq(measurements.id, MEASUREMENTS_ID))
        .returning();
      return rows[0];
    }

    const rows = await db
      .insert(measurements)
      .values({ id: MEASUREMENTS_ID, ...normalized })
      .returning();
    return rows[0];
  });
}
