import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { DesignSpec } from "@shveyka/core/pattern/contracts";
import { repoRoot } from "@shveyka/core/registry/registry";
import { buildSupplierPattern } from "../src/supplier/build";
import { freesewingMeasurementForms } from "../src/supplier/form";
import { REFERENCE_BODY } from "../src/supplier/fixtures/reference-body";
import { withProvenanceGate } from "../src/qc/provenance";

/**
 * Прогон сборки на форме поставщика (часть 3 итерации 2).
 *
 * Скрипт отвечает на вопрос, который нельзя ответить чтением кода: проходит
 * ли чужая форма наш контролёр. Проверки контролёра описывают нашу базу, а
 * форма пришла из чужого корпуса — и заранее неизвестно, какие из них сработают
 * по деталям FreeSewing.
 *
 * Поэтому прогон измеряет, а не проверяет: он собирает каждый измеренный
 * шаблон на эталонном теле и записывает результат в реестр. Режим `--check`
 * пересобирает и сравнивает с записанным: если сборка или отчёт контролёра
 * изменились — CI красный, и это видно по цифрам, а не по ощущениям.
 */

const REGISTRY_PATH = join(repoRoot(), "registry", "supplier-builds.json");

/** Спецификация изделия на форме поставщика. */
function specFor(templateId: string, label: string): DesignSpec {
  return {
    garment: "custom",
    customLabel: label,
    silhouette: "straight",
    waistFinish: "none",
    dartPlacement: "none",
    sleeve: "set-in-1",
    collar: "none",
    closure: "none",
    lengthMm: 600,
    easeProfile: "classic",
    supplier: { supplierId: "freesewing", templateId },
  };
}

/** Что записано о сборке. */
type BuildRecord = {
  /** Сколько деталей в комплекте. */
  pieces: number;
  /** Названия деталей: по ним видно, что именно собралось. */
  pieceNames: string[];
  /** Коды ошибок контролёра: пустой список — выгружать можно. */
  qcErrors: string[];
  /** Тексты ошибок контролёра: по ним видно, что именно не так. */
  qcErrorTexts: string[];
  /** Коды предупреждений. */
  qcWarnings: string[];
  /** Строка бейджа. */
  attribution: string;
  /** Дайджест входа: мерки и опции целиком. */
  settingsDigest: string;
  /** Предупреждения поставщика: срезанные опции, невыведенные интерфейсы. */
  warnings: string[];
};

async function measure(): Promise<Record<string, BuildRecord>> {
  const builds: Record<string, BuildRecord> = {};
  for (const entry of freesewingMeasurementForms()) {
    const spec = specFor(entry.template.id, entry.template.label);
    const result = await buildSupplierPattern({
      spec,
      measurements: REFERENCE_BODY,
    });
    const qc = withProvenanceGate(result.qc, result.provenance);
    builds[entry.template.id] = {
      pieces: result.pieces.length,
      pieceNames: result.pieces.map((piece) => piece.name),
      qcErrors: qc.issues.filter((issue) => issue.level === "error").map((issue) => issue.code),
      qcErrorTexts: qc.issues
        .filter((issue) => issue.level === "error")
        .map((issue) => `[${issue.code}] ${issue.human}`),
      qcWarnings: qc.issues
        .filter((issue) => issue.level === "warn")
        .map((issue) => issue.code)
        .filter((code, index, list) => list.indexOf(code) === index),
      attribution: result.provenance?.attribution ?? "происхождение не объявлено",
      settingsDigest: result.provenance?.settingsDigest ?? "",
      warnings: result.warnings,
    };
  }
  return builds;
}

/** Печать результата прогона. */
function report(builds: Record<string, BuildRecord>): void {
  for (const [templateId, record] of Object.entries(builds)) {
    console.log(`\n=== ${templateId} ===`);
    console.log(`деталей: ${record.pieces} — ${record.pieceNames.join(", ")}`);
    console.log(
      `ошибок контролёра: ${record.qcErrors.length ? record.qcErrors.join(", ") : "нет"}`
    );
    for (const text of record.qcErrorTexts) console.log(`  — ${text}`);
    console.log(
      `предупреждений: ${record.qcWarnings.length ? record.qcWarnings.join(", ") : "нет"}`
    );
    console.log(`бейдж: ${record.attribution}`);
    console.log(`дайджест входа: ${record.settingsDigest}`);
    if (record.warnings.length > 0) {
      console.log("предупреждения поставщика:");
      for (const warning of record.warnings) console.log(`  — ${warning}`);
    }
  }
}

async function main(): Promise<void> {
  const check = process.argv.includes("--check");
  const builds = await measure();
  report(builds);

  const payload = {
    generator: "packages/pattern/scripts/supplier-probe.ts",
    generatorStatus: "measured",
    probedAt: "2026-12-05",
    status: "measured",
    version: "1.0.0",
    supplier: "freesewing@4.10.2",
    note:
      "Генерируется кодом, руками не редактируется. Сборка каждого измеренного шаблона " +
      "на эталонном теле и ответ нашего контролёра на чужую форму.",
    builds,
  };

  if (check) {
    const current = JSON.stringify(payload.builds, null, 2);
    let stored = "";
    try {
      stored = JSON.stringify(JSON.parse(readFileSync(REGISTRY_PATH, "utf8")).builds, null, 2);
    } catch {
      console.error(`[supplier-probe] нет реестра сборок: ${REGISTRY_PATH}`);
      process.exitCode = 1;
      return;
    }
    if (current !== stored) {
      console.error(
        "[supplier-probe] сборка поставщика изменилась — обновите реестр прогона " +
          "и посмотрите, что именно поменялось"
      );
      process.exitCode = 1;
      return;
    }
    // Известные замечания контролёра — запись измерения, а не повод ронять
    // CI: они лежат в реестре и в отчёте решения. Гейт следит за тем, чтобы
    // измерение воспроизводилось, а не за тем, чтобы оно было безупречным.
    for (const [templateId, record] of Object.entries(builds)) {
      if (record.qcErrors.length === 0) continue;
      console.log(
        `[supplier-probe] ${templateId}: контролёр нашёл ${record.qcErrors.join(", ")} — ` +
          "это зафиксировано в реестре"
      );
    }
    console.log("[supplier-probe] реестр совпал: сборка воспроизводится");
    return;
  }

  writeFileSync(REGISTRY_PATH, await formatRegistry(payload), "utf8");
  console.log(`\n[supplier-probe] записано: ${REGISTRY_PATH}`);
}

/**
 * Записать реестр в том же виде, в каком его записывает prettier.
 *
 * Иначе каждый прогон переписывал бы файл целиком: JSON.stringify держит
 * каждый элемент массива на отдельной строке, prettier — собирает короткие
 * списки в одну. Смысл реестра — воспроизводимость, поэтому формат записи
 * должен быть тем же, что и в репозитории.
 */
async function formatRegistry(payload: unknown): Promise<string> {
  const json = `${JSON.stringify(payload, null, 2)}\n`;
  try {
    const prettier = await import("prettier");
    return await prettier.format(json, { parser: "json" });
  } catch {
    // Без prettier файл всё равно записывается — в формате JSON.stringify.
    return json;
  }
}

await main();
