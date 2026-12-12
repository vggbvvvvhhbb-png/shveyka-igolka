import { DesignSpecSchema, createRequestId, GARMENT_CATALOG, type Trace } from "@shveyka/core";
import type { DesignSpec, PatternPiece, QcReport } from "@shveyka/core/pattern/contracts";
import { parsePatternFormat } from "@shveyka/core/pattern/format";
import { runStudio } from "@shveyka/agents";
import { getDbSingleton, queries } from "@shveyka/db";
import { buildPatternPdf } from "@shveyka/pattern/export/pdf";
import { RECIPES } from "@shveyka/pattern";
import { piecesToSvg } from "@shveyka/pattern/export/svg-document";
import { errorResponse, logFailure } from "@/lib/apiResponse";
import { clientIp, limitRequest } from "@/lib/guard";
import { studioPdfs } from "@/lib/studioCache";
import { printParamsTo, type StudioPrintParams } from "@/lib/studioPrint";
import { rememberSubject, resolveSubject } from "@/lib/subject";

/** Валидация мерок брюк: минимальные/максимальные значения из архетипов. */
function validateTrouserMeasurements(m: Record<string, number>): string | null {
  const checks: Array<{ key: string; minMm: number; maxMm: number; label: string }> = [
    { key: "trouserFrontLength", minMm: 300, maxMm: 2000, label: "Длина переда" },
    { key: "trouserKneeLength", minMm: 200, maxMm: 1200, label: "Длина до колена" },
    { key: "trouserCrotchDepth", minMm: 100, maxMm: 600, label: "Глубина сидения" },
    { key: "trouserBottomWidth", minMm: 100, maxMm: 2000, label: "Ширина низа" },
  ];
  for (const { key, minMm, maxMm, label } of checks) {
    const val = m[key];
    if (typeof val !== "number" || !Number.isFinite(val)) {
      return `${label} не указана. Введите мерки или выберите размер из таблицы.`;
    }
    if (val < minMm) {
      return `${label}: ${Math.round(val / 10)} см — меньше минимума ${minMm / 10} см. Исправьте ввод.`;
    }
    if (val > maxMm) {
      return `${label}: ${Math.round(val / 10)} см — больше максимума ${maxMm / 10} см. Проверьте ввод.`;
    }
  }
  return null;
}

/**
 * Запуск студии с видимой трассой.
 *
 * Маршрут отдаёт поток событий (SSE): человек видит, как строится выкройка —
 * план, инструмент, артефакт, замечания контролёра, — и может кликнуть по
 * замечанию, чтобы подсветить нужные детали на канвасе.
 *
 * Поток, а не обычный ответ, потому что работа занимает секунды: с готовым
 * файлом человек ждал бы впустую.
 *
 * Собранная выкройка сохраняется: замысел, выкройка, версия с деталями и
 * запуск с трассой. По записи `agent_runs.pattern_id` файл потом собирается
 * заново, даже если процесс перезапустили.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GENERIC_ERROR = "Не удалось собрать выкройку, попробуйте позже";

/** Тело запроса. */
type RunRequest = {
  spec?: unknown;
  measurements?: unknown;
  format?: unknown;
  title?: unknown;
  /** Отразить детали: нужно проектору, который переворачивает изображение. */
  mirror?: unknown;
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
 * Сохраняет запуск агентов и собранную выкройку.
 *
 * Пишутся четыре вещи, и они отвечают на разные вопросы:
 *
 * - замысел (`design_specs`) — что человек придумал: спецификация и мерки;
 * - выкройка (`patterns`) — какая получилась: рецепт, его версия, отчёт
 *   контролёра;
 * - версия (`pattern_versions`) — сами детали и параметры печати: из них
 *   экспортёр собирает PDF заново;
 * - запуск (`agent_runs`) — трасса и ссылка на выкройку.
 *
 * Сохраняется **итоговая** спецификация: если контролёр поправил параметры,
 * именно исправленная версия и есть та выкройка, которую человек видел.
 *
 * База может быть недоступна (локальная сборка без DATABASE_URL) — тогда
 * выкройка всё равно собирается, а трасса просто не сохраняется.
 */
async function saveRun(input: {
  id: string;
  /** Кто заказал: анонимный идентификатор субъекта (A12, §10.10). */
  userKey: string;
  spec: DesignSpec;
  measurements: Record<string, number>;
  pieces: PatternPiece[];
  qc: QcReport;
  version: number;
  trace: Trace[];
  model: string | null;
  usage: { promptTokens: number; completionTokens: number; totalTokens: number } | null;
  printParams: StudioPrintParams;
}): Promise<void> {
  if (!process.env.DATABASE_URL) return;
  try {
    const db = getDbSingleton();
    const garment = input.spec.garment;
    const recipe = RECIPES[garment];

    await queries.saveDesignSpec(db, {
      id: input.id,
      userKey: input.userKey,
      garment,
      spec: input.spec as unknown as Record<string, unknown>,
      measurements: input.measurements,
    });
    await queries.savePattern(db, {
      id: input.id,
      specId: input.id,
      recipe: recipe?.id ?? garment,
      recipeVersion: recipe?.version ?? null,
      version: input.version,
      qc: input.qc as unknown as Record<string, unknown>,
    });
    await queries.savePatternVersion(db, {
      id: `${input.id}-v${input.version}`,
      patternId: input.id,
      version: input.version,
      pieces: input.pieces,
      svg: piecesToSvg(input.pieces),
      createdBy: "agent",
      specSnapshot: input.spec as unknown as Record<string, unknown>,
      printParams: printParamsTo(input.printParams),
    });
    await queries.saveAgentRun(db, {
      id: input.id,
      garment,
      // Ссылка на выкройку: по ней файл собирается заново после перезапуска.
      patternId: input.id,
      status: "done",
      trace: input.trace,
      model: input.model,
      usage: input.usage,
    });
  } catch (err) {
    logFailure("studio/run", input.id, err);
  }
}

/** POST /api/studio/run — собрать выкройку и показать трассу. */
export async function POST(request: Request): Promise<Response> {
  const requestId = createRequestId();

  // Кто заказал: анонимный субъект из cookie (A12, §10.10). Раньше все
  // посетители сайта писались под одним ключом `web:studio`.
  const subject = resolveSubject(request);
  void rememberSubject(subject);

  const limited = await limitRequest(request, {
    key: `studio:${clientIp(request)}`,
    requestId,
    message: "Слишком много сборок, подождите минуту",
  });
  if (limited) return limited;

  let payload: RunRequest;
  try {
    payload = (await request.json()) as RunRequest;
  } catch {
    return errorResponse("Некорректный запрос", 400, requestId);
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

  // Жёсткая валидация мерок брюк ДО построения.
  if (spec.data.garment === "trousers") {
    const validationError = validateTrouserMeasurements(measurements);
    if (validationError) {
      return errorResponse(validationError, 400, requestId);
    }
  }

  const format = parsePatternFormat(payload.format);
  const mirror = payload.mirror === true;
  const title = typeof payload.title === "string" ? payload.title.slice(0, 120) : undefined;
  const runId = crypto.randomUUID();
  const garmentLabel = GARMENT_CATALOG.find((item) => item.id === spec.data.garment)?.label;

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: Trace) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };

      try {
        const result = await runStudio(
          {
            spec: spec.data,
            measurements,
            patternId: runId,
            garmentLabel,
          },
          { onEvent: send }
        );

        // Итоговая спецификация: контролёр мог поправить параметры, и именно
        // по исправленной версии дальше строится и сохраняется выкройка.
        const finalSpec = result.pattern.spec;

        const pdf = await buildPatternPdf({
          pieces: result.pattern.pieces,
          format,
          mirror,
          title: title ?? "Выкройка",
          // Инструкция по пошиву печатается вместе с выкройкой: отдельный
          // файл человек потеряет, а шаги нужны сразу после раскроя.
          steps: RECIPES[finalSpec.garment]?.steps,
        });

        const filename = `vykroyka-${finalSpec.garment}.pdf`;
        studioPdfs.set(runId, { bytes: pdf.bytes, pages: pdf.pages, filename });

        const done: Trace = {
          t: "done",
          pdfUrl: `/api/studio/runs/${runId}/pdf`,
          pages: pdf.pages,
          spec: finalSpec,
        };

        // Сохраняем до того, как отдали ссылку: после перезапуска процесса файл
        // собирается заново из базы, и для этого нужна запись.
        await saveRun({
          id: runId,
          userKey: subject.subjectId,
          spec: finalSpec,
          measurements,
          pieces: result.pattern.pieces,
          qc: result.pattern.qc,
          version: result.pattern.version,
          trace: [...result.trace, done],
          model: result.controllerModel,
          usage: null,
          printParams: { format, mirror, ...(title ? { title } : {}) },
        });

        send(done);
      } catch (err) {
        logFailure("studio/run", requestId, err);
        send({
          t: "error",
          message:
            err instanceof Error && err.name === "MissingMeasurementsError"
              ? err.message
              : GENERIC_ERROR,
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store",
      Connection: "keep-alive",
      "X-Request-Id": requestId,
      "X-Run-Id": runId,
      // Идентификатор субъекта: без него все посетители — один человек.
      ...(subject.setCookie ? { "Set-Cookie": subject.setCookie } : {}),
    },
  });
}
