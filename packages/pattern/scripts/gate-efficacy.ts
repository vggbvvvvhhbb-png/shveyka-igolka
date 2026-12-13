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

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { repoRoot } from "@shveyka/core/registry/paths";
import type { PatternPiece } from "@shveyka/core/pattern/contracts";
import { ANCHORS, prepareAnchors, runEfficacy, type Anchor } from "../src/qc/efficacy";
import manifestJson from "../../../registry/manifest.json";

const manifest = manifestJson;

/**
 * Кэш собранных якорей — content-addressed, по `generationHash`.
 *
 * Якорь — это спецификация и мерки; хэш их содержимого однозначно называет
 * выкройку. Собранные детали кладутся в кэш под этим хэшем, и повторный
 * прогон (ночной стенд, перезамер после правки) берёт их оттуда, а не
 * собирает заново.
 *
 * Кэш не часть репозитория: он ускоряет прогон, но ничего не решает. Упал
 * или испортился — якорь соберётся заново.
 */
const cacheDir = join(repoRoot(), ".cache", "anchors");

/** Прочитать собранный якорь из кэша. */
function loadCached(hash: string): unknown | null {
  const file = join(cacheDir, `${hash}.json`);
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    // Кэш битый — это не беда: якорь соберётся заново.
    return null;
  }
}

/** Положить собранный якорь в кэш. */
function saveCached(hash: string, pieces: unknown): void {
  try {
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(join(cacheDir, `${hash}.json`), JSON.stringify(pieces), "utf8");
  } catch {
    // Кэш — ускорение, а не условие прогона: его недоступность не должна
    // ронять замер.
  }
}

const { prepared, skipped } = prepareAnchors(ANCHORS, (_anchor: Anchor, hash: string) => {
  const cached = loadCached(hash);
  return cached ? (cached as PatternPiece[]) : null;
});

// Собранные якоря кладём в кэш: повторный прогон берёт их оттуда, а не тратит
// время на сборку.
for (const item of prepared) {
  saveCached(item.hash, item.pieces);
}
if (skipped.length > 0) {
  console.log(`Якорей, которые не собрались: ${skipped.join(", ")}`);
}

const report = runEfficacy(undefined, prepared);

const gates: Record<string, unknown> = {};
for (const gate of report.gates) {
  if (gate.gate === null) continue;
  gates[String(gate.gate)] = {
    dr: gate.dr,
    fpr: gate.fpr,
    fprN: gate.fprN,
    n: gate.n,
    level: gate.level,
    status: gate.status,
    demoted: gate.demoted,
    notApplied: gate.notApplied,
    excluded: gate.excluded,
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
  version: "1.3.0",
  measuredAt: report.measuredAt,
  method: {
    description:
      "Мутации из каталога §8.6 на заведомо хороших якорях нашей базы: DR — доля пойманных мутаций, FPR — доля срабатываний на чистых якорях. Якорь, на котором нужный гейт срабатывает и без мутации, в знаменатель DR не входит.",
    counting:
      "n считается по (якорь × применимая мутация): одна мутация на одном якоре — одна инъекция. " +
      "Мутация, которая ничего не изменила (дефект к этому изделию неприменим), инъекцией не считается: " +
      "поймать то, чего не подложили, ничего не значит — иначе DR измерял бы применимость мутации, а не гейт. " +
      "Мутация, оказавшаяся на этом изделии законной (посадка оката в норме), в знаменатель DR не входит: " +
      "изделие осталось годным, и гейт, сработавший бы на нём, ошибался бы. " +
      "Дефект, невидимый заявленным свойством гейта (переворот детали при парности по длине), — это пробел " +
      "покрытия, а не вина гейта: он тоже не входит в DR, но публикуется отдельным списком. " +
      "Классы дефектов: одна поломка с разной величиной отклонения (3/5/10/20/30 мм и т. п.) — это параметризация одного класса, а не новый класс; " +
      "мутации гейта 18 «припуск шире, чем помещается в деталь» подбирают величину под конкретную деталь (самое узкое её место), потому что у разных деталей разный запас.",
    subject:
      "Замер идёт по той же ветке, что и выдача: контролёр зовётся с графом швов (как в build.ts). " +
      "Мутация гейта 1 ломает объявленную пару швов — ту самую, которую гейт сравнивает; раньше она била " +
      "по первому ребру с совпадающим именем, то есть часто мимо предмета гейта.",
    anchors: report.anchors,
    mutations: report.mutations,
    blindSpots: report.blindSpots,
    legalVariants: report.legalVariants ?? [],
    coverageGaps: report.coverageGaps ?? [],
    coverage: report.coverage ?? { anchors: 0, anchorsWithDeclaredPairs: 0, declaredPairs: 0 },
    limitations:
      "Слепые пятна (blindSpots) — мутации, которые никто не поймал. " +
      "Якоря, на которых гейт срабатывает без мутации, попадают в FPR: это честный факт о шуме системы, а не ошибка прогона. " +
      "Пары, где мутация не изменила изделие, в замер не входят и считаются отдельно (notApplied). " +
      "Покрытие (coverage) — сколько изделий гейту есть что проверять: высокий DR при узком предмете означает не «много дефектов ловим», а «мало изделий проверяем», и эти два числа читаются вместе. " +
      "Уровень в этом файле — учётная запись: понижение до metric означает, что гейт не держит норматив DoD (DR < 0.90 или FPR > 0.02) при достаточной выборке и потому не может оставаться error-гейтом. " +
      "Рантайм-уровень гейта задаётся каталогом registry/manifest.json и этим прогоном не меняется: понижение здесь не отключает проверку, а переносит её из обязательных в измерительные.",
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
  if (gate.note) console.log(`      ${gate.note}`);
}
for (const mutation of report.mutations) {
  const status = mutation.measured
    ? mutation.detected
      ? "поймана"
      : "НЕ поймана"
    : "не измеряется";
  const extras = [
    mutation.legal > 0 ? `законных ${mutation.legal}` : "",
    mutation.notObservable > 0 ? `невидимых ${mutation.notObservable}` : "",
  ]
    .filter(Boolean)
    .join(", ");
  console.log(
    `  мутация ${mutation.id}: ${status}${extras ? ` — ${extras}` : ""}${
      mutation.note ? ` — ${mutation.note}` : ""
    }`
  );
}
console.log(`Слепые пятна: ${report.blindSpots.length ? report.blindSpots.join(", ") : "нет"}`);
console.log(
  `Законные варианты (в DR не входят): ${
    report.legalVariants?.length
      ? report.legalVariants.map((item) => `${item.id} (${item.count})`).join(", ")
      : "нет"
  }`
);
console.log(
  `Пробелы покрытия (дефект невидим заявленным свойством): ${
    report.coverageGaps?.length
      ? report.coverageGaps.map((item) => `${item.id} (${item.count})`).join(", ")
      : "нет"
  }`
);
console.log(
  `Покрытие предметом: ${report.coverage?.anchorsWithDeclaredPairs ?? 0} из ${
    report.coverage?.anchors ?? 0
  } якорей с объявленными парами швов, пар всего ${report.coverage?.declaredPairs ?? 0}`
);
