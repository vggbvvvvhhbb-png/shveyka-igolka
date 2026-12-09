/**
 * Мутационный стенд контролёра: сколько поломок он ловит на форме поставщика.
 *
 * Отчёт «ошибок нет» сам по себе ничего не значит: он не говорит, сколько
 * поломок контролёр способен поймать. Стенд ломает выкройку по одному
 * способу за раз и смотрит, что скажет контролёр. На выходе — числа:
 * сколько нарушений поймано, сколько случаев «проверять нечем» прошло
 * молча, и с какого миллиметра расхождения контролёр начинает ругаться.
 *
 * Прогон идёт через тот же контролёр, что и в бою: `runQc` в области
 * `corpus` с графом швов, как в `buildSupplierPattern`.
 *
 * Запуск:
 *   pnpm --filter @shveyka/pattern exec tsx scripts/mutation-probe.ts jaeger
 */

import type { DesignSpec } from "@shveyka/core/pattern/contracts";
import { edgeLength } from "@shveyka/core/supplier/seam-graph";
import {
  buildMutationCases,
  cloneState,
  findNotchPair,
  judgeMutation,
  measureThreshold,
  scalePieceInState,
  type MutationCase,
  type MutationIssue,
  type MutationKind,
  type MutationResult,
  type MutationState,
} from "@shveyka/core/supplier/mutation";
import { runQc } from "../src/qc";
import { buildSupplierPattern } from "../src/supplier/build";
import { seamTableFor } from "../src/supplier/seam-table";
import { REFERENCE_BODY } from "../src/supplier/fixtures/reference-body";

/** Спецификация формы поставщика по шаблону. */
function specFor(templateId: string): DesignSpec {
  return {
    garment: "custom",
    customLabel: templateId,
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

/** Словарь замечаний контролёра в виде стенда. */
function toIssues(issues: ReturnType<typeof runQc>["issues"]): MutationIssue[] {
  return issues.map((issue) => ({
    level: issue.level,
    code: issue.code,
    human: issue.human,
  }));
}

/** Ключ замечания: тем же кодом и тем же текстом — то же самое замечание. */
function issueKey(issue: MutationIssue): string {
  return `${issue.code}|${issue.level}|${issue.human}`;
}

/** Какой исход ожидался — по-русски. */
const EXPECT_LABEL: Record<string, string> = {
  error: "ошибка",
  flagged: "отметка",
  clean: "тишина",
};

/** Что вышло — по-русски. */
const VERDICT_LABEL: Record<string, string> = {
  detected: "поймано",
  "wrong-code": "поймано не тем кодом",
  flagged: "отмечено, но не ошибкой",
  silent: "ПРОПУЩЕНО",
  "false-positive": "ЛОЖНОЕ СРАБАТЫВАНИЕ",
  clean: "чисто",
};

/** Класс случая — по-русски. */
const KIND_LABEL: Record<MutationKind, string> = {
  violation: "нарушение",
  unverifiable: "проверять нечем",
  graph: "состав графа",
  control: "контроль",
};

/** Один прогон стенда по форме поставщика. */
async function run(templateId: string): Promise<number> {
  const spec = specFor(templateId);
  const pattern = await buildSupplierPattern({
    spec,
    measurements: REFERENCE_BODY,
  });
  const baseline: MutationState = { pieces: pattern.pieces, seams: pattern.seams };
  // Второй источник правды о составе швов: таблица соответствия. Без него
  // контролёр не видит шов, вычеркнутый из графа, — а стенд должен это
  // показать, а не скрыть.
  const declaredSeams = seamTableFor(templateId)?.seams.map((seam) => seam.id) ?? [];

  /** Контролёр — ровно тот, что работает в бою. */
  const controller = (state: MutationState): MutationIssue[] => {
    const report = runQc(state.pieces, spec, undefined, undefined, {
      measurements: REFERENCE_BODY,
      scope: "corpus",
      seams: state.seams,
      declaredSeams,
    });
    return toIssues(report.issues);
  };

  console.log(`\n################ мутационный стенд: ${templateId} ################`);
  console.log(`  деталей: ${pattern.pieces.length}, швов в графе: ${pattern.seams.length}`);

  const baseIssues = controller(baseline);
  const errors = baseIssues.filter((issue) => issue.level === "error");
  const warns = baseIssues.filter((issue) => issue.level === "warn");
  console.log(
    `\n  ИСХОДНОЕ СОСТОЯНИЕ: ошибок ${errors.length}, предупреждений ${warns.length}, ` +
      `сведений ${baseIssues.length - errors.length - warns.length}`
  );
  for (const issue of baseIssues) {
    console.log(`    — [${issue.level}] ${issue.code}: ${issue.human}`);
  }
  if (errors.length > 0) {
    console.log("\n  Исходное состояние уже с ошибками: пороги обнаружения измерять не на чем.");
    return 1;
  }

  /**
   * Что контролёр сказал *из-за мутации*.
   *
   * Для нарушения сравнение идёт с исходным состоянием, а не с пустым отчётом:
   * заметка, которая была и до мутации, не может считаться поимкой. Иначе
   * случай «шов вычеркнут из графа» выглядел бы пойманным по той причине, что
   * несвязанные детали были несвязанными и раньше.
   *
   * А для классов «проверять нечем» и «состав графа» ответ контролёра — это и
   * есть само замечание: сказать «проверять нечем» нужно и тогда, когда
   * контролёр сказал это до мутации. Поэтому здесь смотрим на отчёт целиком.
   */
  const baselineKeys = new Set(baseIssues.map(issueKey));
  const causedBy = (issues: MutationIssue[]): MutationIssue[] =>
    issues.filter((issue) => !baselineKeys.has(issueKey(issue)));

  const cases = buildMutationCases(baseline);
  const results: MutationResult[] = [];
  const skipped: MutationCase[] = [];
  for (const item of cases) {
    if (item.applicable === false) {
      skipped.push(item);
      console.log(
        `\n  [неприменимо] ${item.id}\n      что: ${item.what}\n      почему: ${item.notApplicableReason ?? "к этой форме не относится"}`
      );
      continue;
    }
    const state = cloneState(baseline);
    try {
      item.apply(state);
    } catch (cause) {
      console.log(
        `\n  [${KIND_LABEL[item.kind]}] ${item.id}\n      НЕ ПРИМЕНЕНА: ` +
          `${cause instanceof Error ? cause.message : "причина неизвестна"}`
      );
      results.push({ case: item, verdict: "silent", rightCode: false, observed: [] });
      continue;
    }
    const report = controller(state);
    const observed = item.kind === "violation" ? causedBy(report) : report;
    const { verdict, rightCode } = judgeMutation(item.expect, item.expectCode, observed);
    results.push({ case: item, verdict, rightCode, observed });
    console.log(`\n  [${KIND_LABEL[item.kind]}] ${item.id}`);
    console.log(`      что: ${item.what}`);
    console.log(
      `      ждём: ${EXPECT_LABEL[item.expect] ?? item.expect}` +
        (item.expectCode ? ` (${item.expectCode})` : "")
    );
    console.log(
      `      вышло: ${VERDICT_LABEL[verdict]}` +
        (observed.length > 0
          ? ` — ${observed.map((issue) => `${issue.code}/${issue.level}`).join(", ")}`
          : " — контролёр не сказал ничего нового")
    );
  }

  // ── Итоги по классам ──────────────────────────────────────────────────────
  const byKind = (kind: MutationKind): MutationResult[] =>
    results.filter((result) => result.case.kind === kind);

  const violations = byKind("violation");
  const caughtViolations = violations.filter((result) => result.verdict === "detected");
  const unverifiable = byKind("unverifiable");
  const flaggedUnverifiable = unverifiable.filter((result) => result.verdict === "detected");
  const graph = byKind("graph");
  const flaggedGraph = graph.filter((result) => result.verdict === "detected");
  const controls = byKind("control");
  const falsePositives = controls.filter((result) => result.verdict === "false-positive");

  console.log("\n  ── ИТОГ ─────────────────────────────────────────────────────");
  console.log(
    `  нарушений: ${violations.length}, поймано ${caughtViolations.length} ` +
      `(${
        violations.length > 0
          ? ((caughtViolations.length / violations.length) * 100).toFixed(1)
          : "—"
      } %), ` +
      `с чужим кодом ${violations.filter((r) => r.verdict === "wrong-code").length}, ` +
      `пропущено ${violations.filter((r) => r.verdict !== "detected").length}`
  );
  console.log(
    `  «проверять нечем»: ${unverifiable.length}, отмечено ${flaggedUnverifiable.length}, ` +
      `пропущено ${unverifiable.filter((r) => r.verdict !== "detected").length}`
  );
  console.log(
    `  состав графа: ${graph.length}, отмечено ${flaggedGraph.length}, ` +
      `пропущено ${graph.filter((r) => r.verdict !== "detected").length}`
  );
  console.log(
    `  контрольных случаев: ${controls.length}, ложных срабатываний ${falsePositives.length}`
  );

  // ── Пороги обнаружения ───────────────────────────────────────────────────
  console.log("\n  ── ПОРОГИ ОБНАРУЖЕНИЯ ──────────────────────────────────────");
  const thresholds = measureThresholds(baseline, controller);
  for (const threshold of thresholds) {
    console.log(`  ${threshold.what}: ${threshold.value}`);
  }

  // ── Вердикт прогона ──────────────────────────────────────────────────────
  const missed = violations.filter((result) => result.verdict !== "detected");
  const silentUnverifiable = unverifiable.filter((result) => result.verdict === "silent");
  const failed = missed.length > 0 || falsePositives.length > 0 || silentUnverifiable.length > 0;
  console.log(
    `\n  ВЕРДИКТ: ${failed ? "НЕ ПРОЙДЕН" : "ПРОЙДЕН"}` +
      (missed.length > 0 ? ` — пропущено нарушений: ${missed.length}` : "") +
      (falsePositives.length > 0 ? ` — ложных срабатываний: ${falsePositives.length}` : "") +
      (silentUnverifiable.length > 0
        ? ` — «проверять нечем» прошло молча: ${silentUnverifiable.length}`
        : "") +
      (graph.filter((r) => r.verdict !== "detected").length > 0
        ? ` — состав графа не проверяется контролёром: ${graph.filter((r) => r.verdict !== "detected").length}`
        : "")
  );
  return failed ? 1 : 0;
}

/** Порог обнаружения по каждому шву и по первой паре надсечек. */
function measureThresholds(
  baseline: MutationState,
  controller: (state: MutationState) => MutationIssue[]
): Array<{ what: string; value: string }> {
  const out: Array<{ what: string; value: string }> = [];
  const byId = new Map(baseline.pieces.map((piece) => [piece.id, piece]));

  for (const seam of baseline.seams) {
    if ((seam.mode ?? "arc-length") !== "arc-length") continue;
    if (seam.edgesA.length !== 1 || seam.edgesB.length !== 1) continue;
    const edge = seam.edgesA[0];
    const piece = byId.get(edge.piece);
    const length = piece ? edgeLength(piece, edge.edge) : 0;
    if (length <= 0) continue;
    const label = `«${seam.id ?? "—"}»`;
    const threshold = measureThreshold(
      (delta) => {
        const state = cloneState(baseline);
        scalePieceInState(state, edge.piece, 1 + delta / length);
        return controller(state).some(
          (issue) =>
            issue.level === "error" && issue.code === "SEAM_MISMATCH" && issue.human.includes(label)
        );
      },
      0,
      12
    );
    out.push({
      what: `расхождение сторон шва ${label} (ребро ${edge.edge}, ${length.toFixed(1)} мм)`,
      value:
        threshold === null
          ? "не поймано даже при расхождении 12 мм"
          : `ловится с ${threshold.toFixed(2)} мм`,
    });
  }

  const pair = findNotchPair(baseline);
  if (pair) {
    const piece = byId.get(pair.a.pieceId);
    const length = piece ? edgeLength(piece, pair.a.edge) : 0;
    if (length > 0) {
      const threshold = measureThreshold(
        (delta) => {
          const state = cloneState(baseline);
          const target = state.pieces.find((item) => item.id === pair.a.pieceId);
          const notch = target?.notches.find(
            (item) => item.pair === pair.pair && item.edge === pair.a.edge
          );
          if (!target || !notch) return false;
          notch.t = Math.min(1, notch.t + delta / length);
          return controller(state).some(
            (issue) =>
              issue.level === "error" &&
              issue.code === "NOTCH_PAIR" &&
              issue.human.includes(pair.pair)
          );
        },
        0,
        8
      );
      out.push({
        what: `смещение надсечки пары «${pair.pair}» (ребро ${pair.a.edge})`,
        value:
          threshold === null
            ? "не поймано даже при смещении 8 мм"
            : `ловится с ${threshold.toFixed(2)} мм по дуге`,
      });
    }
  }

  return out;
}

const templates = process.argv.slice(2).filter((arg) => !arg.startsWith("-"));
let failed = 0;
for (const templateId of templates.length > 0 ? templates : ["jaeger"]) {
  failed += await run(templateId);
}
process.exit(failed > 0 ? 1 : 0);
