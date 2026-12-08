import type { PatternPiece, QcReport, SeamInterface } from "@shveyka/core/pattern/contracts";
import type { Provenance } from "@shveyka/core/pattern/provenance";
import type {
  MockupCutPlan,
  MockupMaterial,
  MockupPiece,
  MockupPlan,
  MockupPrintPlan,
} from "@shveyka/core/mockup/contracts";
import { planAssembly, type AssemblyPlan } from "@shveyka/core/mockup/assembly";
import { MOCKUP_CHECKS } from "@shveyka/core/mockup/protocol";
import { pathBBox } from "../geometry/path";
import { layoutByMaterial } from "../export/layout";
import printFidelityJson from "../../../../registry/print-fidelity.json";

/**
 * Комплект макета: из собранной выкройки — то, с чем человек идёт к столу.
 *
 * Модуль собирает комплект из вещей, которые до сих пор жили по отдельности:
 * чертёж (наш PDF), раскрой (наша раскладка по материалам), порядок сборки
 * (граф швов, §Б.2) и протокол проверок (§8.5). Ничего из этого не меняет
 * форму поставщика: правится только наш смысловой слой.
 */

/** Ширина ткани по умолчанию, миллиметры. */
const DEFAULT_FABRIC_WIDTH_MM = 1400;

/** Вход сборки комплекта. */
export type MockupPlanInput = {
  /** Идентификатор дизайна: «freesewing:jaeger». */
  designId: string;
  /** Название для человека: «Жакет (Jaeger)». */
  designLabel: string;
  /** Откуда форма: «freesewing», «own-base». */
  source: string;
  /** Детали комплекта. */
  pieces: PatternPiece[];
  /** Граф швов: из него выводится порядок сборки. */
  seams: SeamInterface[];
  /**
   * Уже посчитанный порядок сборки.
   *
   * Нужен там, где порядок нужен дважды: в инструкции по пошиву и в протоколе.
   * Считать его два раза — значит получить в одном файле два разных порядка,
   * если граф изменится между расчётами.
   */
  assembly?: AssemblyPlan;
  /** Отчёт контролёра: ошибки блокируют макет. */
  qc: QcReport;
  /** Откуда взялась выкройка. */
  provenance?: Provenance;
  /** Предупреждения сборки: уменьшенный припуск и прочее. */
  warnings?: string[];
  /** Ширина ткани, из которой кроют, миллиметры. */
  fabricWidthMm?: number;
  /** Измеренный объём печати: страницы и размер полотна. */
  print?: {
    format: string;
    pages?: number;
    tilePages?: number;
    sheetWidthMm?: number;
    sheetHeightMm?: number;
  };
};

/** Материал детали: не задан — кроим из основной ткани. */
function materialOf(piece: PatternPiece): MockupMaterial {
  return (piece.material ?? "main") as MockupMaterial;
}

/** Деталь комплекта: только то, что нужно перед кроем. */
function mockupPiece(piece: PatternPiece): MockupPiece {
  const box = pathBBox(piece.outline);
  return {
    pieceNumber: piece.pieceNumber,
    name: piece.name,
    cutCount: piece.cutCount,
    onFold: piece.onFold,
    material: materialOf(piece),
    widthMm: Math.round(box.width),
    heightMm: Math.round(box.height),
    seamAllowanceMm: piece.seamAllowance.mm,
    notches: piece.notches.length,
    hasGrainline: Boolean(piece.grain),
  };
}

/** Раскрой по материалам: сколько ткани уходит на каждую. */
function cutPlanOf(pieces: PatternPiece[], fabricWidthMm: number): MockupCutPlan[] {
  return layoutByMaterial(pieces, { fabricWidthMm }).map((layout) => ({
    material: layout.material,
    label: layout.label,
    pieceNumbers: layout.placed.map((item) => item.piece.pieceNumber),
    fabricWidthMm: layout.fabricWidthMm,
    lengthMm: Math.round(layout.lengthMm),
  }));
}

/** План печати: формат, объём и калибровка. */
function printPlanOf(input: MockupPlanInput, fabricWidthMm: number): MockupPrintPlan {
  const fidelity = printFidelityJson.calibration;
  return {
    format: input.print?.format ?? "a4-butt",
    ...(input.print?.pages !== undefined ? { pages: input.print.pages } : {}),
    ...(input.print?.tilePages !== undefined ? { tilePages: input.print.tilePages } : {}),
    ...(input.print?.sheetWidthMm !== undefined ? { sheetWidthMm: input.print.sheetWidthMm } : {}),
    ...(input.print?.sheetHeightMm !== undefined
      ? { sheetHeightMm: input.print.sheetHeightMm }
      : {}),
    fabricWidthMm,
    calibrationSquareMm: fidelity.squareMm,
    calibrationToleranceMm: fidelity.toleranceMm,
  };
}

/**
 * Собирает комплект макета.
 *
 * Статус честный и трёхчастный: что мешает (ошибки контролёра), о чём
 * предупреждаем (уменьшенный припуск, долевая) и чего не смогли проверить
 * (парность шва без источника соответствия). Свести это к одному флагу
 * «готово» — значит спрятать ровно то, ради чего макет и делается.
 */
export function buildMockupPlan(input: MockupPlanInput): MockupPlan {
  const fabricWidthMm = input.fabricWidthMm ?? DEFAULT_FABRIC_WIDTH_MM;
  const assembly = input.assembly ?? planAssembly(input.pieces, input.seams);

  const blockers = input.qc.issues
    .filter((issue) => issue.level === "error")
    .map((issue) => issue.human);

  const warnings = [
    ...input.qc.issues.filter((issue) => issue.level === "warn").map((issue) => issue.human),
    ...(input.warnings ?? []),
  ];

  const unverifiable = new Set<string>();
  if (assembly.steps.length === 0) {
    unverifiable.add(
      "Порядок сборки не выведен: у этой формы нет машинно-читаемого графа швов. " +
        "Точный порядок — в инструкции дизайна, а мы его не выдумываем."
    );
  }
  for (const step of assembly.steps) {
    if (step.status === "unverifiable") {
      unverifiable.add(
        `Шов «${step.title}»: соответствие точек шва не объявлено, равенство длин не проверяется.`
      );
    }
  }
  for (const piece of assembly.unattached) {
    unverifiable.add(
      `Деталь «${piece.name}» не связана швами с остальными: порядок её пришивки определяет конструкция формы поставщика, а не мы.`
    );
  }

  return {
    designId: input.designId,
    designLabel: input.designLabel,
    source: input.source,
    attribution:
      input.provenance?.attribution ?? "происхождение формы не объявлено — макет не начинается",
    pieces: input.pieces.map(mockupPiece),
    cutPlan: cutPlanOf(input.pieces, fabricWidthMm),
    assembly: assembly.steps,
    checklist: MOCKUP_CHECKS,
    print: printPlanOf(input, fabricWidthMm),
    status: {
      blockers,
      warnings,
      unverifiable: [...unverifiable],
    },
  };
}
