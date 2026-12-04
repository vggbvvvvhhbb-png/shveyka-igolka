/**
 * Сверка текста конституции с эталонным вложением.
 *
 * Конституция V5.1 — «камень предкновения»: её текст не переписывается.
 * Файл в репозитории проходит через prettier на pre-commit: тот выравнивает
 * таблицы, переписывает маркеры списков внутри цитат (`> +` → `> -`) и
 * переверстывает блоки кода. Поэтому побайтовое сравнение невозможно —
 * инструмент форматирования меняет и пробелы, и символы, не трогая ни слова.
 *
 * Проверка идёт в три уровня:
 *   1. нормализованный текст (совпадает, если не менялось оформление);
 *   2. последовательность слов и чисел (совпадает, если не менялся текст);
 *   3. построчный отчёт о расхождениях, если что-то не сошлось.
 *
 * Запуск:
 *   node scripts/compare-constitution.cjs "<путь к эталону>" docs/architecture/ARCHITECTURE_PROMPT.md
 */
const fs = require("node:fs");
const crypto = require("node:crypto");

const src = process.argv[2];
const dst = process.argv[3];

if (!src || !dst) {
  console.error("нужны два аргумента: <эталон> <файл в репозитории>");
  process.exit(2);
}

/** Нормализация: только смысловая часть строки. */
function normalize(text) {
  return text
    .split(/\r?\n/)
    .map((line) =>
      line
        // маркер цитаты в начале строки: «>», «> текст»
        .replace(/^\s*>\s?/, "")
        // маркер списка в оставшемся начале строки: «- », «+ », «* », «• »
        .replace(/^[-+*•]\s+/, "")
        // знаки акцента и коды: `x`, **x**, _x_, *x*
        .replace(/[`*_]/g, "")
        // все пробелы: форматирование их не трогает по смыслу
        .replace(/\s+/g, "")
        .trim()
    )
    .filter((line) => line.length > 0)
    .join("\n");
}

/** Последовательность слов и чисел — самая строгая проверка текста. */
function words(text) {
  return text.match(/[\p{L}\p{N}]+/gu) || [];
}

const rawSrc = fs.readFileSync(src, "utf8");
const rawDst = fs.readFileSync(dst, "utf8");
const normSrc = normalize(rawSrc);
const normDst = normalize(rawDst);
const wordsSrc = words(rawSrc);
const wordsDst = words(rawDst);
const wordsEqual = wordsSrc.length === wordsDst.length && wordsSrc.every((w, i) => w === wordsDst[i]);

console.log("эталон:       байт", Buffer.byteLength(rawSrc), "строк", rawSrc.split(/\r?\n/).length);
console.log("в репозитории: байт", Buffer.byteLength(rawDst), "строк", rawDst.split(/\r?\n/).length);
console.log("sha256 эталона:     ", crypto.createHash("sha256").update(rawSrc).digest("hex").toUpperCase());
console.log("sha256 в репозитории:", crypto.createHash("sha256").update(rawDst).digest("hex").toUpperCase());
console.log("нормализованный текст совпадает:", normSrc === normDst);
console.log("последовательность слов/чисел совпадает:", wordsEqual);
console.log("слов/чисел:", wordsSrc.length, "против", wordsDst.length);

if (normSrc !== normDst) {
  const a = normSrc.split("\n");
  const b = normDst.split("\n");
  let shown = 0;
  for (let i = 0; i < Math.max(a.length, b.length) && shown < 12; i += 1) {
    if (a[i] !== b[i]) {
      console.log(`  строка ${i + 1}:\n    эталон: ${String(a[i]).slice(0, 160)}\n    репозиторий: ${String(b[i]).slice(0, 160)}`);
      shown += 1;
    }
  }
}

// Текст считается неизменным, если совпала последовательность слов и чисел:
// любое правческое слово или число сдвинуло бы её.
if (!wordsEqual) {
  process.exitCode = 1;
}
