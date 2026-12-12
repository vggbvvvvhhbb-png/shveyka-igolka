/**
 * Генератор registry/gate-efficacy.json — первый прогон gate-efficacy (§8.6).
 *
 * Запуск:
 *   pnpm --filter @shveyka/pattern exec tsx scripts/gate-efficacy.ts
 *
 * Файл реестра генерируется прогоном, а не пишется руками: числа DR и FPR
 * должны соответствовать тому, что гейты действительно ловят. Ручная правка
 * этих чисел — подмена измерения.
 */

import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { repoRoot } from "@shveyka/core/registry/paths";
import { runEfficacy } from "../src/qc/efficacy";
import manifestJson from "../../../registry/manifest.json";

const manifest = manifestJson;
const report = runEfficacy();

const gates: Record<string, unknown> = {};
for (const gate of report.gates) {
  if (gate.gate === null) continue;
  gates[String(gate.gate)] = {
    dr: gate.dr,
    fpr: gate.fpr,
    n: gate.n,
    level: gate.level,
    status: gate.status,
    demoted: gate.demoted,
    note: gate.note,
  };
}

// Гейты каталога, которых в прогоне не было, тоже получают запись: «не
// измеряется» — это факт о системе качества, а не отсутствие данных в файле.
for (const gate of manifest.gates) {
  const key = String(gate.id);
  if (gates[key]) continue;
  gates[key] = {
    dr: null,
    fpr: null,
    n: 0,
    level: gate.level,
    status: "not-measured",
    demoted: false,
    note:
      gate.status === "planned"
        ? "гейт не реализован в main — измерять нечего"
        : "мутационного класса для этого гейта в прогоне не было",
  };
}

const payload = {
  version: "1.2.0",
  measuredAt: report.measuredAt,
  method: {
    description:
      "Мутации из каталога §8.6 на заведомо хороших якорях нашей базы: DR — доля пойманных мутаций, FPR — доля срабатываний на чистых якорях. Якорь, на котором нужный гейт срабатывает и без мутации, в знаменатель DR не входит.",
    counting:
      "n считается по (якорь × применимая мутация): одна мутация на одном якоре — одна инъекция. " +
      "Классы дефектов: одна поломка с разной величиной отклонения (3/5/10/20/30 мм и т. п.) — это параметризация одного класса, а не новый класс; " +
      "мутации гейта 18 «припуск шире, чем помещается в деталь» подбирают величину под конкретную деталь (самое узкое её место), потому что у разных деталей разный запас.",
    anchors: report.anchors,
    mutations: report.mutations,
    blindSpots: report.blindSpots,
    limitations:
      "Выборка пока мала: норматив §8.6 требует n ≥ 139 инъекций на класс, столько ещё не набралось, поэтому все значения — provisional, и решение об уровне гейта по такой выборке не принимается. Слепые пятна (blindSpots) — мутации, которые никто не поймал. Якоря, на которых гейт срабатывает без мутации, попадают в FPR: это честный факт о шуме системы, а не ошибка прогона.",
  },
  gates,
};

const target = join(repoRoot(), "registry", "gate-efficacy.json");
writeFileSync(target, `${JSON.stringify(payload, null, 2)}\n`, "utf8");

console.log(`Записано: ${target}`);
console.log(`Якорей: ${report.anchors.length}, мутаций: ${report.mutations.length}`);
for (const gate of report.gates) {
  const dr = gate.dr === null ? "—" : gate.dr.toFixed(2);
  const fpr = gate.fpr === null ? "—" : gate.fpr.toFixed(2);
  const demotion = gate.demoted ? " → ПОНИЖЕН до metric" : "";
  console.log(
    `  гейт ${gate.gate ?? "—"} ${gate.name}: DR ${dr} (n=${gate.n}), FPR ${fpr} [${gate.status}]${demotion}`
  );
}
for (const mutation of report.mutations) {
  const status = mutation.measured
    ? mutation.detected
      ? "поймана"
      : "НЕ поймана"
    : "не измеряется";
  console.log(`  мутация ${mutation.id}: ${status}${mutation.note ? ` — ${mutation.note}` : ""}`);
}
console.log(`Слепые пятна: ${report.blindSpots.length ? report.blindSpots.join(", ") : "нет"}`);
