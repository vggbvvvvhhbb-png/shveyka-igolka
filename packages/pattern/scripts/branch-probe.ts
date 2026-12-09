/**
 * Сканирование ветвлений и константа Липшица (§5.8, §13, гейт 11).
 *
 * Конституция прямо говорит: абсолютного Липшица на обвязке не существует —
 * snap, min/max и переключение топологии делают геометрию разрывной по
 * построению. Проверяется поэтому не «есть ли скачки», а «есть ли
 * незадекларированные скачки».
 *
 * Что делает прогон:
 *
 * 1. берёт эталонное тело и двигает одну мерку с шагом 1 мм в обе стороны;
 * 2. на каждом шаге меряет, насколько сдвинулась наша геометрия;
 * 3. отклик, заметно превышающий медиану, объявляет скачком;
 * 4. пишет карту: константу Липшица класса и список заявленных скачков.
 *
 * Файл `registry/branches.json` руками не правится: он заполняется
 * измерением, а режим `--check` в CI роняет сборку, если измеренное разошлось
 * с лежащим в репозитории. Поэтому новый разрыв в построении не пройдёт
 * молча: карта устареет, и гейт это увидит.
 *
 * Запуск:
 *   pnpm --filter @shveyka/pattern exec tsx scripts/branch-probe.ts
 *   pnpm --filter @shveyka/pattern exec tsx scripts/branch-probe.ts --check
 */

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { repoRoot, readRegistry } from "@shveyka/core/registry/paths";
import { maxGeometryShift } from "@shveyka/core/supplier/contract-kit";
import type { SupplierProgram } from "@shveyka/core/supplier/contract";
import { createFreesewingAdapter, FREESEWING_TEMPLATES } from "../src/supplier/freesewing";
import { DEFAULT_SEAM_ALLOWANCE_MM } from "../src/norms";
import { REFERENCE_BODY, SCAN_CANDIDATES } from "../src/supplier/fixtures/reference-body";

/**
 * Параметры сканирования.
 *
 * Числа норм живут в `registry/budgets.json` (строка `branchScan`), а не в
 * коде (§17.4): шаг и полуразмах скана — это метод измерения, и его правка
 * должна быть видна в реестре.
 */
type ScanNorms = {
  stepMm: number;
  rangeMm: number;
  jumpFactor: number;
};

function scanNorms(): ScanNorms {
  const budgets = readRegistry<{ norms: Record<string, { value?: unknown }> }>("budgets.json");
  const value = budgets.norms?.branchScan?.value as Partial<ScanNorms> | undefined;
  if (!value || typeof value.stepMm !== "number" || typeof value.rangeMm !== "number") {
    throw new Error("В реестре бюджетов нет строки branchScan со значениями скана");
  }
  return {
    stepMm: value.stepMm,
    rangeMm: value.rangeMm,
    jumpFactor: typeof value.jumpFactor === "number" ? value.jumpFactor : 5,
  };
}

/** Медиана откликов: масштаб, по которому выделяются скачки. */
function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

/** Значения с округлением до микрона: числа измерения должны быть сравнимы. */
function round(value: number): number {
  return Number(value.toFixed(6));
}

const norms = scanNorms();
const adapter = await createFreesewingAdapter();

type ScanResult = {
  supplier: string;
  templateId: string;
  measurement: string;
  referenceValueMm: number;
  stepMm: number;
  rangeMm: number;
  lipschitzL: number;
  medianStepResponseMm: number;
  piecesCount: number;
  referenceBody: string;
  jumps: Array<{ atValueMm: number; responseMm: number | null; topologyChanged: boolean }>;
};

type BranchResult = {
  id: string;
  supplier: string;
  templateId: string;
  measurement: string;
  atValueMm: number;
  jumpMm: number;
  reason: string;
  source: string;
};

const scans: ScanResult[] = [];
const branches: BranchResult[] = [];

for (const template of FREESEWING_TEMPLATES) {
  const program: SupplierProgram = {
    supplierId: "freesewing",
    templateId: template.id,
    options: {},
    seamAllowanceMm: DEFAULT_SEAM_ALLOWANCE_MM,
  };
  const mapped = adapter.mapMeasurements(REFERENCE_BODY, program);
  if (mapped.unmapped.length > 0) {
    console.warn(
      `Шаблон ${template.id}: не хватает мерок (${mapped.unmapped.join(", ")}) — скан пропущен`
    );
    continue;
  }

  for (const measurement of SCAN_CANDIDATES) {
    const base = REFERENCE_BODY[measurement];
    if (base === undefined) continue;

    const values: number[] = [];
    const steps = Math.round((norms.rangeMm * 2) / norms.stepMm);
    for (let i = 0; i <= steps; i++) {
      values.push(round(base - norms.rangeMm + i * norms.stepMm));
    }

    const build = (valueMm: number) => {
      const shifted = { ...REFERENCE_BODY, [measurement]: valueMm };
      return adapter.compile(program, adapter.mapMeasurements(shifted, program));
    };

    const responses: Array<{ atValueMm: number; shift: number }> = [];
    let previous = build(values[0]);
    for (let i = 1; i < values.length; i++) {
      const current = build(values[i]);
      responses.push({ atValueMm: values[i], shift: maxGeometryShift(previous, current) });
      previous = current;
    }

    const finite = responses
      .filter((item) => Number.isFinite(item.shift))
      .map((item) => item.shift);
    const medianResponse = median(finite);
    const threshold = norms.jumpFactor * medianResponse;

    const jumps = responses
      .filter((item) => !Number.isFinite(item.shift) || item.shift > threshold)
      .map((item) => ({
        atValueMm: item.atValueMm,
        responseMm: Number.isFinite(item.shift) ? round(item.shift) : null,
        topologyChanged: !Number.isFinite(item.shift),
      }));

    // Константа Липшица класса: максимальный отклик внутри ветки. Шаги со
    // скачками из неё исключены — их величина объявляется отдельно.
    //
    // Округление идёт вверх: константа — это верхняя граница отклика внутри
    // ветки, и обрезать её вниз нельзя, иначе проверка споткнётся о
    // граничное значение и объявит скачком обычный шаг.
    const withinBranch = responses
      .filter((item) => Number.isFinite(item.shift) && item.shift <= threshold)
      .map((item) => item.shift);
    const lipschitzL =
      withinBranch.length > 0 ? Math.ceil(Math.max(...withinBranch) * 1e6) / 1e6 : 0;

    scans.push({
      supplier: "freesewing@4.10.2",
      templateId: template.id,
      measurement,
      referenceValueMm: base,
      stepMm: norms.stepMm,
      rangeMm: norms.rangeMm,
      lipschitzL,
      medianStepResponseMm: round(medianResponse),
      piecesCount: previous.pieces.length,
      referenceBody: "packages/pattern/src/supplier/fixtures/reference-body.ts",
      jumps,
    });

    for (const jump of jumps) {
      branches.push({
        id: `${template.id}:${measurement}@${jump.atValueMm}`,
        supplier: "freesewing@4.10.2",
        templateId: template.id,
        measurement,
        atValueMm: jump.atValueMm,
        jumpMm: jump.responseMm ?? 0,
        reason: jump.topologyChanged
          ? "Топология построения сменилась: комплект деталей или набор сегментов при сдвиге мерки на шаг изменился."
          : `Отклик геометрии на шаг ${norms.stepMm} мм превысил ${norms.jumpFactor} × медиану (${round(medianResponse)} мм).`,
        source: "packages/pattern/scripts/branch-probe.ts, измерение 05.12.2026",
      });
    }

    console.log(
      `${template.id} / ${measurement}: L = ${lipschitzL} мм, медиана ${round(medianResponse)} мм, скачков ${jumps.length}`
    );
  }
}

const map = {
  version: "1.1.0",
  updatedAt: "2026-12-05",
  note:
    "Карта ветвлений и констант Липшица (§5.8). Заполняется измерением: скан мерки с шагом 1 мм " +
    "даёт отклик геометрии на каждом шаге; отклик, превышающий jumpFactor × медиану, объявляется " +
    "скачком и должен быть заявлен здесь — иначе гейт 11 считает его незадекларированным. " +
    "Константа Липшица класса — это максимальный отклик внутри ветки: за её пределами построение " +
    "разрывно по построению, и разрыв должен быть назван.",
  measurementStatus: "measured" as const,
  scans,
  branches,
};

/**
 * Режим проверки: карта в репозитории должна совпадать с измеренной.
 *
 * Дата прогона не сравнивается — она меняется каждый день, а смысл карты в
 * измеренных величинах и в списке заявленных скачков.
 */
const checkOnly = process.argv.includes("--check");

if (checkOnly) {
  const path = join(repoRoot(), "registry", "branches.json");
  const committed = JSON.parse(readFileSync(path, "utf8")) as {
    scans?: unknown;
    branches?: unknown;
    measurementStatus?: string;
  };
  const same =
    committed.measurementStatus === map.measurementStatus &&
    JSON.stringify(committed.scans) === JSON.stringify(map.scans) &&
    JSON.stringify(committed.branches) === JSON.stringify(map.branches);
  if (!same) {
    console.error(
      "Карта ветвлений не совпадает с измеренной: запустите scripts/branch-probe.ts и закоммитьте результат."
    );
    process.exit(1);
  }
  console.log("карта ветвлений соответствует коду");
} else {
  writeFileSync(
    join(repoRoot(), "registry", "branches.json"),
    `${JSON.stringify(map, null, 2)}\n`,
    "utf8"
  );
  console.log(
    `карта ветвлений записана: сканов ${scans.length}, заявленных скачков ${branches.length}`
  );
}
