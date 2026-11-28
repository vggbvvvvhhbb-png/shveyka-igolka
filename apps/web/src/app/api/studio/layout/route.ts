import { NextResponse } from "next/server";
import { DesignSpecSchema, GARMENT_CUTTING_TYPE } from "@shveyka/core/pattern/contracts";
import { compareLayoutWithCutting } from "@shveyka/core/calculator/cutting";
import { buildPatternSet, MissingMeasurementsError, nestPieces } from "@shveyka/pattern";

/**
 * Раскладка деталей на полотне.
 *
 * Отвечает на вопрос «сколько ткани взять»: раскладывает детали по рулону с
 * учётом долевой, считает метраж и сверяет его с калькулятором раскроя.
 *
 * Ключи и секреты здесь не участвуют — весь маршрут считает геометрию.
 */

export const runtime = "nodejs";

/** Тело запроса: спецификация, мерки и параметры полотна. */
type LayoutRequest = {
  spec?: unknown;
  measurements?: unknown;
  fabricWidthMm?: unknown;
  gapMm?: unknown;
  allowCrosswise?: unknown;
};

/** Мерки: только числа. */
function readMeasurements(value: unknown): Record<string, number> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const result: Record<string, number> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (typeof item !== "number" || !Number.isFinite(item)) return null;
    result[key] = item;
  }
  return result;
}

/** Одно число из тела запроса. */
function readNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export async function POST(request: Request) {
  let payload: LayoutRequest;
  try {
    payload = (await request.json()) as LayoutRequest;
  } catch {
    return NextResponse.json({ error: "Не удалось прочитать запрос." }, { status: 400 });
  }

  const spec = DesignSpecSchema.safeParse(payload.spec);
  if (!spec.success) {
    return NextResponse.json(
      { error: "Проверьте мерки и параметры изделия: запрос не проходит проверку." },
      { status: 400 }
    );
  }

  const measurements = readMeasurements(payload.measurements);
  if (!measurements) {
    return NextResponse.json({ error: "Мерки должны быть числами." }, { status: 400 });
  }

  const fabricWidthMm = readNumber(payload.fabricWidthMm, 1400, 300, 3000);
  const gapMm = readNumber(payload.gapMm, 20, 0, 100);
  const allowCrosswise = payload.allowCrosswise === true;

  try {
    const pattern = buildPatternSet({ spec: spec.data, measurements, id: "studio" });
    const layout = nestPieces(pattern.pieces, { fabricWidthMm, gapMm, allowCrosswise });

    const comparison = compareLayoutWithCutting({
      layoutMeters: layout.meters,
      garment: GARMENT_CUTTING_TYPE[spec.data.garment],
      widths: [{ widthCm: Math.round(fabricWidthMm / 10) }],
      netAreaM2: layout.netAreaM2,
    });

    return NextResponse.json({
      layout,
      comparison,
      pieceCount: pattern.pieces.length,
      qc: pattern.qc,
    });
  } catch (cause) {
    if (cause instanceof MissingMeasurementsError) {
      return NextResponse.json({ error: cause.message }, { status: 400 });
    }
    // Клиенту — обобщённое сообщение, в журнал — подробности.
    console.error("[studio/layout] не удалось разложить детали:", cause);
    return NextResponse.json(
      { error: "Не удалось разложить детали. Проверьте мерки." },
      { status: 500 }
    );
  }
}
