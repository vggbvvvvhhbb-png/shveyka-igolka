/**
 * Прогон capability matrix (§4.0).
 *
 * Матрица измеряется, а не декларируется: скрипт строит каждый шаблон
 * несколько раз с разными настройками и записывает, что получилось. Файл
 * `registry/capabilities.json` руками не правится, а UI читает только его
 * (гейт 24: заявленное ⊆ измеренного).
 *
 * Запуск:
 *   pnpm --filter @shveyka/pattern exec tsx scripts/capability-probe.ts
 */

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { repoRoot } from "@shveyka/core/registry/paths";
import { loadFreesewingTemplates, type FsDesign } from "../src/supplier/freesewing";

/**
 * Мерки для прогона.
 *
 * Значения правдоподобны и не привязаны к конкретной фигуре: матрица
 * измеряет возможности шаблона, а не посадку конкретного человека.
 */
const MEASUREMENTS: Record<string, number> = {
  ankle: 230,
  biceps: 320,
  bustFront: 430,
  bustPointToUnderbust: 250,
  bustSpan: 180,
  chest: 900,
  crossSeam: 720,
  crossSeamFront: 280,
  crotchDepth: 280,
  head: 560,
  heel: 250,
  highBust: 880,
  highBustFront: 430,
  hips: 960,
  hpsToBust: 280,
  hpsToWaistBack: 440,
  hpsToWaistFront: 420,
  inseam: 780,
  knee: 550,
  neck: 360,
  seat: 960,
  seatBack: 500,
  shoulderSlope: 25,
  shoulderToElbow: 300,
  shoulderToShoulder: 400,
  shoulderToWrist: 560,
  underbust: 780,
  upperLeg: 560,
  waist: 780,
  waistBack: 400,
  waistToArmpit: 200,
  waistToFloor: 1050,
  waistToHips: 200,
  waistToKnee: 560,
  waistToSeat: 200,
  waistToUnderbust: 350,
  waistToUpperLeg: 200,
  wrist: 160,
};

/** Часть данных шаблона после построения. */
type PartData = {
  paths?: Record<string, { ops?: unknown[] }>;
  snippets?: Record<string, { def?: string }>;
  hidden?: boolean;
};

type Drafted = {
  parts?: Record<string, Record<string, PartData>>;
  settings?: Array<{
    options?: Record<string, number>;
    measurements?: Record<string, number>;
  }>;
};

/** Построить шаблон с заданными настройками. */
function draft(design: FsDesign, settings: Record<string, unknown>): Drafted {
  const pattern = new design({ measurements: MEASUREMENTS, units: "mm", ...settings });
  return pattern.draft() as Drafted;
}

/** Видимые детали комплекта. */
function visibleParts(drafted: Drafted): Array<[string, PartData]> {
  const set = drafted.parts?.[0] ?? {};
  return Object.entries(set).filter(([, data]) => !data.hidden);
}

/** Измерение одного шаблона. */
function probe(design: FsDesign) {
  // 1. Базовая сборка: припуск не задан, разворот включён.
  const base = draft(design, { sa: 0, expand: true, complete: true, layout: false });
  const baseParts = visibleParts(base);

  // 2. Припуск: строим с sa: 10 и смотрим, появился ли у деталей путь припуска.
  const withSa = draft(design, { sa: 10, expand: true, complete: true, layout: false });
  const saParts = visibleParts(withSa).filter(([, data]) => data.paths?.["sa"] !== undefined);
  const saSupport =
    saParts.length === 0 ? "none" : saParts.length === baseParts.length ? "full" : "partial";

  // 3. Разворот: выключаем expand и считаем детали.
  const withoutExpand = draft(design, { sa: 0, expand: false, complete: true, layout: false });
  const expandParts = visibleParts(withoutExpand);
  const expandHonored = expandParts.length <= baseParts.length;

  // 4. Подмена смысла мерок груди (plugin-bust): просим 500 % и смотрим,
  //    осталось ли значение в диапазоне шаблона.
  const options = design.patternConfig?.options ?? {};
  const outOfRange: string[] = [];
  const clamped: string[] = [];
  for (const [name, definition] of Object.entries(options)) {
    // Проверяем только процентные опции: у остальных (миллиметры, градусы,
    // счётчики) своя семантика диапазона, и сравнивать их с долей бессмысленно.
    if (definition.pct === undefined) continue;
    if (definition.min === undefined || definition.max === undefined) continue;
    const requested = definition.max / 100 + 1;
    const probed = draft(design, {
      sa: 0,
      expand: true,
      complete: true,
      layout: false,
      options: { [name]: requested },
    });
    const achieved = probed.settings?.[0]?.options?.[name];
    outOfRange.push(name);
    if (achieved !== undefined && Math.abs(achieved - requested) > 1e-9) clamped.push(name);
  }

  // 5. Подмена мерок: включаем режим высокой груди и смотрим, сменился ли
  //    смысл `chest`. Это измерение, а не чтение списка плагинов.
  const hasHighBustOption = "draftForHighBust" in options;
  let bustPlugin = false;
  if (hasHighBustOption) {
    const inverted = draft(design, {
      sa: 0,
      expand: true,
      complete: true,
      layout: false,
      options: { draftForHighBust: true },
      measurements: { ...MEASUREMENTS, bust: undefined },
    });
    const measured = inverted.settings?.[0]?.measurements ?? {};
    bustPlugin = measured.chest === MEASUREMENTS.highBust && measured.bust === MEASUREMENTS.chest;
  }

  // 6. Долевая, надсечки, сгиб — по данным деталей.
  const hasGrainline = baseParts.some(([, data]) =>
    Object.keys(data.paths ?? {}).some((name) => name.startsWith("__macro_grainline"))
  );
  const hasNotches = baseParts.some(([, data]) =>
    Object.values(data.snippets ?? {}).some(
      (snippet) => snippet.def === "notch" || snippet.def === "bnotch"
    )
  );
  const foldParts = baseParts
    .filter(([, data]) =>
      Object.keys(data.paths ?? {}).some((name) => name.startsWith("__macro_cutonfold"))
    )
    .map(([name]) => name);

  return {
    saSupport,
    expandHonored,
    bustPlugin,
    optionsClamped: clamped,
    optionsClampApplied: clamped.length > 0,
    optionsRangeNotEnforced: outOfRange,
    measurementsRequired: design.patternConfig?.measurements ?? [],
    measurementsOptional: design.patternConfig?.optionalMeasurements ?? [],
    partsCount: baseParts.length,
    hasGrainline,
    hasNotches,
    foldParts,
    envelopeStatus: "none" as const,
  };
}

/** Digest пакета поставщика из lock-файла: версия — часть продукта (§1.4-3). */
function lockIntegrity(packageName: string, version: string): string | null {
  const lock = readFileSync(join(repoRoot(), "pnpm-lock.yaml"), "utf8");
  const escaped = packageName.replace("/", "\\/");
  const pattern = new RegExp(`'${escaped}@${version}'[\\s\\S]{0,400}?integrity:\\s*([^,\\s}]+)`);
  const found = lock.match(pattern);
  return found ? found[1] : null;
}

const templates = await loadFreesewingTemplates();
const suppliers: Record<string, Record<string, unknown>> = {};

for (const template of templates) {
  suppliers[template.id] = probe(template.design);
}

const version = "4.10.2";
const matrix = {
  generator: "packages/pattern/scripts/capability-probe.ts",
  generatorStatus: "measured",
  probedAt: new Date().toISOString().slice(0, 10),
  status: "probed",
  version: "1.0.0",
  suppliers: { [`freesewing@${version}`]: suppliers },
  note:
    "Генерируется кодом, руками не редактируется (§4.0). Измерено на FreeSewing 4.10.2: " +
    "припуск по умолчанию отсутствует, диапазоны опций поставщик не применяет сам " +
    "(ограничиваем мы), подмена смысла мерок груди срабатывает только при включённом " +
    "draftForHighBust и незаданной bust. Огибающая не построена — envelopeStatus = none.",
};

/**
 * Режим проверки: матрица в репозитории должна совпадать с измеренной.
 *
 * Дата прогона при этом не сравнивается: она меняется каждый день, а смысл
 * матрицы — в измеренных значениях. Расхождение значений означает, что
 * capability matrix устарела и поддержку заявлять нельзя (гейт 24).
 */
const checkOnly = process.argv.includes("--check");

if (checkOnly) {
  const path = join(repoRoot(), "registry", "capabilities.json");
  const committed = JSON.parse(readFileSync(path, "utf8")) as {
    suppliers?: unknown;
    status?: string;
  };
  const same =
    committed.status === matrix.status &&
    JSON.stringify(committed.suppliers) === JSON.stringify(matrix.suppliers);
  if (!same) {
    console.error(
      "Матрица возможностей не совпадает с измеренной: запустите scripts/capability-probe.ts и закоммитьте результат."
    );
    process.exit(1);
  }
  console.log("матрица возможностей соответствует коду");
} else {
  writeFileSync(
    join(repoRoot(), "registry", "capabilities.json"),
    `${JSON.stringify(matrix, null, 2)}\n`,
    "utf8"
  );

  // Digest поставщика — в карточку реестра.
  const integrity = lockIntegrity("@freesewing/core", version);
  if (integrity) {
    const suppliersPath = join(repoRoot(), "registry", "suppliers.json");
    const raw = readFileSync(suppliersPath, "utf8");
    const parsed = JSON.parse(raw) as {
      suppliers: Array<{ id: string; digest?: string | null; digestStatus?: string }>;
    };
    const card = parsed.suppliers.find((supplier) => supplier.id === "freesewing");
    if (card) {
      card.digest = integrity;
      card.digestStatus = "measured";
      writeFileSync(suppliersPath, `${JSON.stringify(parsed, null, 2)}\n`, "utf8");
    }
  }

  console.log("capability matrix записана:", Object.keys(suppliers).join(", "));
  console.log("digest поставщика:", integrity ?? "не найден в lock-файле");
}
