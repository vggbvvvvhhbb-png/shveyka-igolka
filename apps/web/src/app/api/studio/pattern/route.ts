import { NextResponse } from "next/server";
import { createRequestId } from "@shveyka/core";
import {
  DesignSpecSchema,
  type PatternPiece,
  type QcReport,
} from "@shveyka/core/pattern/contracts";
import { getDbSingleton, queries } from "@shveyka/db";
import { RECIPES, buildHandles, buildPatternSet, MissingMeasurementsError } from "@shveyka/pattern";
import { piecesToSvg } from "@shveyka/pattern/export/svg-document";
import { errorResponse, logFailure } from "@/lib/apiResponse";
import { recipeVersionFor } from "@/lib/recipeVersion";
import { DEFAULT_PRINT_PARAMS, printParamsTo } from "@/lib/studioPrint";
import { rememberSubject, resolveSubject } from "@/lib/subject";

/**
 * Сборка выкройки по спецификации и меркам.
 *
 * Маршрут отвечает на вопрос «что получится из этих мерок и этих параметров».
 * Ответ — комплект деталей и отчёт контролёра; всё, что можно посчитать,
 * считается кодом, модель здесь не участвует.
 *
 * Собранная выкройка сохраняется: по ней потом приходит правка параметров
 * (`/api/studio/pattern/:id/fix`), поэтому нужны замысел, мерки и номер
 * версии. Если базы нет (локальная сборка без `DATABASE_URL`), маршрут всё
 * равно отвечает — просто без сохранения.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Тело запроса. */
type PatternRequest = {
  spec?: unknown;
  measurements?: unknown;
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

/**
 * GET /api/studio/pattern — названия швов каталога.
 *
 * Панель «Пошив» показывает, каким швом сшивать ребро, и для этого нужны
 * настоящие названия из каталога: выдуманное название человек не найдёт на
 * странице шва. Каталог лежит в базе, поэтому названия приходят с сервера.
 *
 * Без параметра отдаются все швы каталога — их немного, а человек может
 * открыть панель до того, как собрал выкройку.
 */
export async function GET(request: Request) {
  const requestId = createRequestId();
  const wanted = (new URL(request.url).searchParams.get("seams") ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);

  try {
    const db = getDbSingleton();
    const names =
      wanted.length > 0
        ? await queries.getSeamNames(db, wanted)
        : new Map(
            (await queries.listSeams(db)).map((row) => [row.id, row.name] as [string, string])
          );
    const seams = [...names.entries()].map(([id, name]) => ({ id, name }));
    return NextResponse.json({ seams });
  } catch (cause) {
    logFailure("studio/pattern", requestId, cause);
    return errorResponse("Не удалось получить каталог швов.", 500, requestId);
  }
}

/** POST /api/studio/pattern — собрать выкройку и сохранить её. */
export async function POST(request: Request) {
  const requestId = createRequestId();

  // Кто заказал: анонимный субъект из cookie (A12, §10.10). Ключ приходит
  // не от клиента: иначе любой мог бы назваться чужим.
  const subject = resolveSubject(request);
  void rememberSubject(subject);

  let payload: PatternRequest;
  try {
    payload = (await request.json()) as PatternRequest;
  } catch {
    return errorResponse("Не удалось прочитать запрос.", 400, requestId);
  }

  const spec = DesignSpecSchema.safeParse(payload.spec);
  if (!spec.success) {
    return errorResponse(
      "Проверьте мерки и параметры изделия: запрос не проходит проверку.",
      400,
      requestId
    );
  }

  const measurements = readMeasurements(payload.measurements);
  if (!measurements) {
    return errorResponse("Мерки должны быть числами.", 400, requestId);
  }

  const patternId = crypto.randomUUID();

  try {
    const pattern = await buildPatternSet({
      spec: spec.data,
      measurements,
      id: patternId,
      version: 1,
    });

    await savePattern({
      patternId,
      userKey: subject.subjectId,
      spec: spec.data,
      measurements,
      pieces: pattern.pieces,
      qc: pattern.qc,
      version: 1,
      ...(pattern.provenance ? { attribution: pattern.provenance.attribution } : {}),
    });

    const recipe = RECIPES[spec.data.garment];

    const response = NextResponse.json({
      patternId,
      version: pattern.version,
      spec: pattern.spec,
      pieces: pattern.pieces,
      qc: pattern.qc,
      seams: pattern.seams,
      /**
       * Шаги пошива и источник методики — вместе с выкройкой.
       *
       * Без них интерфейс не может показать ни порядок сборки, ни то, по чему
       * построена выкройка: детали хранят ссылку на книгу, а порядок сборки
       * живёт в рецепте.
       */
      steps: recipe?.steps ?? [],
      source: recipe?.source ?? null,
      handles: buildHandles({
        spec: spec.data,
        measurements,
        pieces: pattern.pieces,
      }),
    });
    // Идентификатор субъекта: без него все посетители — один человек.
    if (subject.setCookie) response.headers.set("Set-Cookie", subject.setCookie);
    return response;
  } catch (cause) {
    if (cause instanceof MissingMeasurementsError) {
      return errorResponse(cause.message, 400, requestId);
    }
    logFailure("studio/pattern", requestId, cause);
    return errorResponse("Не удалось построить выкройку. Проверьте мерки.", 500, requestId);
  }
}

/**
 * Сохраняет выкройку и её первую версию.
 *
 * База может быть недоступна — тогда выкройка всё равно возвращается, просто
 * без сохранения: потерять запись лучше, чем не показать чертёж.
 */
async function savePattern(input: {
  patternId: string;
  userKey: string;
  spec: Record<string, unknown>;
  measurements: Record<string, number>;
  pieces: PatternPiece[];
  qc: QcReport;
  version: number;
  /** Строка происхождения: она же уходит в PDF. */
  attribution?: string;
}): Promise<void> {
  if (!process.env.DATABASE_URL) return;
  try {
    const db = getDbSingleton();
    const garment = String(input.spec.garment ?? "custom");
    await queries.saveDesignSpec(db, {
      id: input.patternId,
      userKey: input.userKey,
      garment,
      spec: input.spec,
      measurements: input.measurements,
    });
    await queries.savePattern(db, {
      id: input.patternId,
      specId: input.patternId,
      recipe: garment,
      // Какой версией рецепта собрана выкройка: после правки рецепта старая
      // выкройка остаётся такой, какой была сделана.
      recipeVersion: recipeVersionFor(garment),
      version: input.version,
      qc: input.qc as unknown as Record<string, unknown>,
    });
    await queries.savePatternVersion(db, {
      id: `${input.patternId}-v${input.version}`,
      patternId: input.patternId,
      version: input.version,
      pieces: input.pieces,
      svg: piecesToSvg(input.pieces),
      // Снимок спецификации: версия должна оставаться воспроизводимой, даже
      // если спецификация потом изменится.
      specSnapshot: input.spec,
      // Параметры печати: по ним PDF собирается заново даже после перезапуска
      // процесса. Вместе с ними — строка происхождения: без неё файл вышел бы
      // без бейджа (гейт 26).
      printParams: printParamsTo({
        format: DEFAULT_PRINT_PARAMS.format,
        mirror: false,
        ...(input.attribution ? { attribution: input.attribution } : {}),
      }),
      createdBy: "user",
    });
  } catch (err) {
    logFailure("studio/pattern", input.patternId, err);
  }
}
