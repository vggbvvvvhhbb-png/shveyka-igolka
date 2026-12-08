import type { PatternFormat } from "@shveyka/core/pattern/format";
import type { MockupPlan } from "@shveyka/core/mockup/contracts";
import { planAssembly } from "@shveyka/core/mockup/assembly";
import { assemblyStepsToProjectSteps } from "@shveyka/core/mockup/steps";
import {
  A4,
  PAGE_MARGIN_MM,
  PT_PER_MM,
  buildPatternDocument,
  drawCalibrationPage,
} from "../export/pdf";
import { buildMockupPlan, type MockupPlanInput } from "./plan";
import { drawMockupPages } from "./pdf";

/**
 * Комплект макета целиком: план и файл.
 *
 * Файл собирается один раз: чертёж, протокол, журнал и калибровочный квадрат
 * живут в одном PDF, на одной бумаге, одним шрифтом. Порядок страниц важен:
 * квадрат остаётся последним листом, его проверяют первым.
 */

/** Вход сборки комплекта. */
export type MockupKitInput = MockupPlanInput & {
  /** Формат печати. */
  format?: PatternFormat;
  /** Заголовок документа. */
  title?: string;
};

/** Что получилось. */
export type MockupKit = {
  /** План комплекта: детали, раскрой, сборка, протокол, статус. */
  plan: MockupPlan;
  /** Байты PDF. */
  bytes: Uint8Array;
  /** Всего страниц в файле. */
  pages: number;
  /** Сколько страниц занял протокол с журналом. */
  kitPages: number;
};

/**
 * Собирает комплект макета.
 *
 * Порядок страниц: чертёж → протокол и журнал → калибровочный квадрат.
 */
export async function buildMockupKit(input: MockupKitInput): Promise<MockupKit> {
  const format = input.format ?? "a4-butt";
  const attribution = input.provenance?.attribution;
  const instructionsUrl = input.provenance?.instructionsUrl;
  // Порядок сборки — из графа швов, один раз: и для инструкции в файле, и для
  // протокола. Два расчёта дали бы два разных порядка в одном файле.
  const assembly = planAssembly(input.pieces, input.seams);
  const steps = assemblyStepsToProjectSteps(assembly.steps);

  const built = await buildPatternDocument({
    pieces: input.pieces,
    format,
    title: input.title ?? input.designLabel,
    fabricWidthMm: input.fabricWidthMm,
    calibration: false,
    ...(attribution ? { attribution } : {}),
    ...(instructionsUrl ? { instructionsUrl } : {}),
    // Инструкция по пошиву едет вместе с чертежом: отдельно она теряется, а
    // порядок сборки без неё пришлось бы выводить заново.
    ...(steps.length > 0 ? { steps } : {}),
  });

  const plan = buildMockupPlan({
    ...input,
    assembly,
    print: {
      format,
      pages: built.pdf.getPageCount(),
      tilePages: built.tilePages,
      sheetWidthMm: built.sheet.width,
      sheetHeightMm: built.sheet.height,
    },
  });

  const kitPages = drawMockupPages(built.pdf, built.fonts, plan, {
    pageWidthPt: A4.w * PT_PER_MM,
    pageHeightPt: A4.h * PT_PER_MM,
    marginPt: PAGE_MARGIN_MM * PT_PER_MM,
  });

  // Квадрат — последним листом: человек проверяет его первым, перед кроем.
  drawCalibrationPage(built.pdf, built.fonts);

  const bytes = await built.pdf.save();
  return { plan, bytes, pages: built.pdf.getPageCount(), kitPages };
}
