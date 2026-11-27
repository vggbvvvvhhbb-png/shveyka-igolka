import { NextResponse } from "next/server";
import { BodyShapeSchemaFull, createRequestId, type MeasurementProfile } from "@shveyka/core";
import { getDbSingleton, queries } from "@shveyka/db";
import { errorResponse, logFailure } from "@/lib/apiResponse";

/**
 * Профиль мерок студии.
 *
 * Отдельный маршрут, потому что профиль устроен иначе: в нём сколько угодно
 * мерок по названиям, а не четыре фиксированных поля. Старые колонки
 * обхватов при этом обновляются — иначе помощник и бот видели бы одно,
 * а студия другое.
 */

export const dynamic = "force-dynamic";

const GENERIC_ERROR = "Не удалось сохранить мерки, попробуйте позже";

/**
 * Профиль мерок из тела запроса.
 *
 * Значения приходят в единицах профиля и сохраняются как есть: переводить их
 * в миллиметры на границе базы нельзя — тогда потеряется единица, в которой
 * человек снимал мерку, и профиль перестанет совпадать с формой.
 * Перевод в миллиметры делает ядро, когда считает выкройку.
 */
function readProfile(value: unknown): MeasurementProfile | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;

  const values: Record<string, number> = {};
  const incoming = raw.values;
  if (incoming && typeof incoming === "object" && !Array.isArray(incoming)) {
    for (const [key, item] of Object.entries(incoming as Record<string, unknown>)) {
      if (typeof item === "number" && Number.isFinite(item)) values[key] = item;
    }
  }
  if (Object.keys(values).length === 0) return null;

  const units = raw.units === "mm" || raw.units === "cm" || raw.units === "inch" ? raw.units : "cm";
  const source =
    raw.source === "manual" ||
    raw.source === "bot" ||
    raw.source === "photo" ||
    raw.source === "derived"
      ? raw.source
      : "manual";
  const flags = Array.isArray(raw.flags)
    ? raw.flags.filter(
        (flag): flag is MeasurementProfile["flags"][number] =>
          flag === "estimated" || flag === "user_corrected" || flag === "anomaly"
      )
    : [];

  // Сведения о фигуре необязательны: если они пришли в незнакомом виде,
  // профиль сохраняется без них, а не отбрасывается целиком.
  const shape = BodyShapeSchemaFull.safeParse(raw.shape);

  return {
    units,
    values,
    source,
    flags,
    shape: shape.success ? shape.data : undefined,
  };
}

/** POST /api/measurements/profile — сохранить профиль мерок студии. */
export async function POST(req: Request): Promise<Response> {
  const requestId = createRequestId();

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse("Некорректный запрос", 400, requestId);
  }

  const profile = readProfile(body);
  if (!profile) {
    return errorResponse("Профиль должен содержать мерки — числа по названиям.", 400, requestId);
  }

  try {
    const db = getDbSingleton();
    await queries.saveMeasurementProfile(db, profile);
    const row = await queries.getMeasurements(db);

    return NextResponse.json({
      measurements: row
        ? {
            bust: row.bust ?? undefined,
            waist: row.waist ?? undefined,
            hip: row.hip ?? undefined,
            height: row.height ?? undefined,
            profile: row.profile ?? null,
          }
        : null,
    });
  } catch (err) {
    logFailure("measurements/profile", requestId, err);
    return errorResponse(GENERIC_ERROR, 500, requestId);
  }
}
