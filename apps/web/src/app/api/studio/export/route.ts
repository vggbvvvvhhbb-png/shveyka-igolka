import { NextResponse } from "next/server";
import { DesignSpecSchema } from "@shveyka/core/pattern/contracts";
import type { PatternPiece, ProjectStep, SeamInterface } from "@shveyka/core/pattern/contracts";
import { parsePatternFormat } from "@shveyka/core/pattern/format";
import { planAssembly } from "@shveyka/core/mockup/assembly";
import { assemblyStepsToProjectSteps } from "@shveyka/core/mockup/steps";
import {
  buildPatternSet,
  exportBlockers,
  exportBlockMessage,
  MissingMeasurementsError,
  RECIPES,
  withProvenanceGate,
} from "@shveyka/pattern";
import { buildSupplierPattern } from "@shveyka/pattern/supplier/build";
import { buildDxf } from "@shveyka/pattern/export/dxf";
import { buildPatternPdf } from "@shveyka/pattern/export/pdf";
import { piecesToSvg } from "@shveyka/pattern/export/svg-document";
import { passportSnapshot } from "@/lib/truth";

/**
 * Выгрузка выкройки.
 *
 * Серверная часть нужна из-за шрифта: в PDF должны быть русские подписи, а
 * файл шрифта лежит на сервере. Ключи и секреты здесь не участвуют — весь
 * маршрут считает геометрию.
 *
 * Три формата — из одного и того же вектора:
 *
 * - `pdf` (по умолчанию) — листы A4, A0 или проекторный режим;
 * - `svg` — вектор для плоттера и для правки в графическом редакторе;
 * - `dxf` — DXF-AAMA для режущих плоттеров.
 *
 * Растр не выдаётся никогда: выкройка — это данные, а не картинка.
 */

export const runtime = "nodejs";

/** Что можно выгрузить. */
export type ExportTarget = "pdf" | "svg" | "dxf";

/**
 * Шаги пошива для выкройки.
 *
 * У нашей базы шаги берутся из рецепта изделия — так было, и рецепт остаётся
 * источником правды. У формы поставщика рецепта нет: зато есть граф швов, и
 * порядок сборки выводится из него топологически (§Б.2). Подставлять туда
 * шаги чужого рецепта нельзя, а молча оставлять выкройку без инструкции —
 * тоже нельзя: человек шьёт, а порядка у него нет.
 */
function sewingSteps(
  pieces: PatternPiece[],
  seams: SeamInterface[],
  garment: string
): ProjectStep[] | undefined {
  if (seams.length > 0) {
    return assemblyStepsToProjectSteps(planAssembly(pieces, seams).steps);
  }
  return RECIPES[garment]?.steps;
}

/** Тело запроса: спецификация, мерки и формат печати. */
type ExportRequest = {
  spec?: unknown;
  measurements?: unknown;
  format?: unknown;
  /** Что выгружаем: `pdf`, `svg` или `dxf`. */
  target?: unknown;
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

/** Целевой формат выгрузки. */
function readTarget(value: unknown): ExportTarget {
  return value === "svg" || value === "dxf" ? value : "pdf";
}

export async function POST(request: Request) {
  let payload: ExportRequest;
  try {
    payload = (await request.json()) as ExportRequest;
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

  const format = parsePatternFormat(payload.format);
  const target = readTarget(payload.target);
  const mirror = payload.mirror === true;
  const title = typeof payload.title === "string" ? payload.title.slice(0, 120) : undefined;

  try {
    // Основа выкройки: своя база или форма поставщика. Путь выбирает
    // спецификация, а не клиент отдельной кнопкой: иначе чертёж на экране и
    // файл на диске могут оказаться разными.
    const supplier = spec.data.supplier
      ? await buildSupplierPattern({ spec: spec.data, measurements, id: "studio" })
      : null;
    const pattern =
      supplier ?? (await buildPatternSet({ spec: spec.data, measurements, id: "studio" }));

    // Гейт provenance (гейт 26): у каждой выгрузки есть provenance-бейдж.
    // Без него файл не отдаём — выкройка неизвестного происхождения выглядит
    // как брак.
    const qc = withProvenanceGate(pattern.qc, pattern.provenance);

    // Ошибка контролёра — это не «предупреждение»: крой по поперечной долевой
    // убивает изделие, а несовпадающие швы не сойдутся. Файл с такой выкройкой
    // отдавать нельзя.
    const blockers = exportBlockers(qc);
    if (blockers.length > 0) {
      return NextResponse.json(
        {
          error: `Выкройку нельзя выгрузить: ${exportBlockMessage(qc)}`,
          blockers: blockers.map((issue) => ({
            code: issue.code,
            human: issue.human,
            pieces: issue.pieces,
          })),
        },
        { status: 409 }
      );
    }

    // Строка атрибуции — в PDF и в свойства файла: по ней человек понимает,
    // чья это форма (FS-18).
    const attribution = pattern.provenance?.attribution;
    // Ссылка на инструкцию дизайна: порядок сборки мы выводим из графа швов,
    // а форму написал автор, и человек должен иметь возможность дочитать его
    // инструкцию.
    const instructionsUrl = pattern.provenance?.instructionsUrl;
    const steps = sewingSteps(pattern.pieces, supplier?.seams ?? [], spec.data.garment);

    if (target === "svg") {
      const svg = piecesToSvg(pattern.pieces, { title: title ?? "Выкройка" });
      return new NextResponse(svg, {
        status: 200,
        headers: {
          "Content-Type": "image/svg+xml; charset=utf-8",
          "Content-Disposition": `attachment; filename="vykroyka-${spec.data.garment}.svg"`,
          "Cache-Control": "no-store",
        },
      });
    }

    if (target === "dxf") {
      const dxf = buildDxf(pattern.pieces, { title: title ?? "Выкройка" });
      return new NextResponse(dxf, {
        status: 200,
        headers: {
          "Content-Type": "application/dxf; charset=utf-8",
          "Content-Disposition": `attachment; filename="vykroyka-${spec.data.garment}.dxf"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const pdf = await buildPatternPdf({
      pieces: pattern.pieces,
      format,
      mirror,
      title: title ?? "Выкройка",
      ...(attribution ? { attribution } : {}),
      ...(instructionsUrl ? { instructionsUrl } : {}),
      ...(steps ? { steps } : {}),
      // Паспорт проверок: что в этой выкройке измерено, а что нет. Без него
      // файл выглядит проверенным — а это неправда.
      passport: passportSnapshot(),
    });

    return new NextResponse(Buffer.from(pdf.bytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="vykroyka-${spec.data.garment}.pdf"`,
        "Cache-Control": "no-store",
        "X-Pattern-Pages": String(pdf.pages),
      },
    });
  } catch (cause) {
    if (cause instanceof MissingMeasurementsError) {
      return NextResponse.json({ error: cause.message }, { status: 400 });
    }
    // Клиенту — обобщённое сообщение, в журнал — подробности.
    console.error("[studio/export] не удалось собрать выкройку:", cause);
    return NextResponse.json(
      { error: "Не удалось построить выкройку. Проверьте мерки." },
      { status: 500 }
    );
  }
}
