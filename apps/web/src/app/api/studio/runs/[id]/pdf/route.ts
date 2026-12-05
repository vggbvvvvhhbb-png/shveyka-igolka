import { createRequestId } from "@shveyka/core";
import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import { ownBaseAttribution } from "@shveyka/core/pattern/provenance";
import { getDbSingleton, queries } from "@shveyka/db";
import { RECIPES } from "@shveyka/pattern";
import { buildPatternPdf } from "@shveyka/pattern/export/pdf";
import { errorResponse, logFailure } from "@/lib/apiResponse";
import { getStudioPdf, putStudioPdf, type StudioPdf } from "@/lib/studioCache";
import { printParamsFrom } from "@/lib/studioPrint";

/**
 * Готовый PDF по идентификатору запуска.
 *
 * Файл живёт в двух местах: в памяти процесса и на диске. Если процесса
 * перезапустили, дисковый файл всё равно отдаётся. Если файла нет ни там, ни
 * там, он собирается заново из базы: детали лежат в `pattern_versions`, а PDF
 * — производная от них.
 *
 * Чего маршрут не делает: не отдаёт файл, который не удалось восстановить.
 * Лучше честное «соберите заново», чем чужой или устаревший чертёж.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Файла больше нет и собрать его не из чего. */
const GONE_MESSAGE = "Файл выкройки больше недоступен: пересоберите выкройку в студии.";

/** GET /api/studio/runs/:id/pdf — файл выкройки. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const requestId = createRequestId();
  const { id } = await params;

  const cached = await getStudioPdf(id);
  if (cached) return pdfResponse(cached, requestId);

  const rebuilt = await rebuildFromDatabase(id);
  if (!rebuilt) return errorResponse(GONE_MESSAGE, 410, requestId);

  // Файл уже собран: диск может быть недоступен, но это не повод не отдать
  // выкройку. В память она попала уже сейчас.
  await putStudioPdf(id, rebuilt).catch((err) => {
    logFailure("studio/pdf/cache", id, err);
  });
  return pdfResponse(rebuilt, requestId);
}

/** Ответ с файлом. */
function pdfResponse(pdf: StudioPdf, requestId: string): Response {
  return new Response(Buffer.from(pdf.bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${pdf.filename}"`,
      "Cache-Control": "no-store",
      "X-Pattern-Pages": String(pdf.pages),
      "X-Request-Id": requestId,
    },
  });
}

/**
 * Собирает файл заново из базы.
 *
 * Тот же экспортёр, что и в студии и в выгрузке: детали и параметры печати
 * версии дают тот же PDF. Если чего-то не хватает (запуска нет, выкройка не
 * сохранена, версии нет) — файла нет, и это не ошибка сервера.
 */
async function rebuildFromDatabase(runId: string): Promise<StudioPdf | undefined> {
  if (!process.env.DATABASE_URL) return undefined;
  try {
    const db = getDbSingleton();
    const run = await queries.getAgentRun(db, runId);
    if (!run?.pattern_id) return undefined;

    const version = await queries.getLatestPatternVersion(db, run.pattern_id);
    if (!version) return undefined;

    const params = printParamsFrom(version.print_params);
    const garment = garmentOf(version.spec_snapshot);
    // Бейдж происхождения (гейт 26): в файле он должен быть, иначе выкройка
    // неизвестного происхождения выглядит как брак. У своей базы строка
    // известна заранее; у формы поставщика она лежит в параметрах печати, и
    // если её там нет — файл честно не собирается.
    const attribution = params.attribution ?? ownBaseAttribution();
    if (isSupplierSpec(version.spec_snapshot) && !params.attribution) return undefined;
    const pdf = await buildPatternPdf({
      pieces: version.pieces as unknown as PatternPiece[],
      format: params.format,
      mirror: params.mirror,
      title: params.title ?? "Выкройка",
      attribution,
      // Инструкция по пошиву — из рецепта того изделия, которое собрали.
      steps: garment ? RECIPES[garment]?.steps : undefined,
    });

    return {
      bytes: pdf.bytes,
      pages: pdf.pages,
      filename: `vykroyka-${garment ?? "pattern"}.pdf`,
    };
  } catch (err) {
    // База недоступна или отдала не то: файла нет. Клиенту — понятное
    // сообщение, в журнал — имя ошибки.
    logFailure("studio/pdf", runId, err);
    return undefined;
  }
}

/** Изделие из снимка спецификации: нужно, чтобы найти рецепт и имя файла. */
function garmentOf(specSnapshot: Record<string, unknown> | null): string | null {
  const garment = specSnapshot?.garment;
  return typeof garment === "string" && garment.length > 0 ? garment : null;
}

/** Выкройка на форме поставщика: у неё своя строка происхождения. */
function isSupplierSpec(specSnapshot: Record<string, unknown> | null): boolean {
  const supplier = specSnapshot?.supplier;
  return Boolean(supplier && typeof supplier === "object");
}
