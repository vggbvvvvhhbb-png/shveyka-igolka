/**
 * Сборка шрифта для PDF.
 *
 * В PDF нужны русские подписи («Деталь 1», «Резать 2 по сгибу», «Проверьте
 * линейкой»), а стандартные шрифты PDF умеют только латиницу. Поэтому в
 * репозиторий кладётся подмножество DejaVu Sans: только кириллица, латиница,
 * цифры и знаки, которые используются в подписях.
 *
 * Запуск: `pnpm --filter @shveyka/pattern build:font`.
 * Результат коммитится: в сборочном образе сети нет, а файл должен быть.
 */

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import subsetFont from "subset-font";

const here = dirname(fileURLToPath(import.meta.url));
const packageRoot = resolve(here, "..");
const fontDir = resolve(packageRoot, "assets/fonts");

/**
 * Символы, которые встречаются в подписях выкройки.
 *
 * Список закрытый: добавление символа в подпись требует добавить его сюда и
 * пересобрать шрифт, иначе в PDF будет пустое место вместо буквы.
 */
const CHARSET = [
  ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  ..."abcdefghijklmnopqrstuvwxyz",
  ..."0123456789",
  ..."АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ",
  ..."абвгдеёжзийклмнопрстуфхцчшщъыьэюя",
  ..." .,:;!?()[]{}<>/\\|-_+=*%&#@'\"`~^$",
  ..."«»„“”„–—…«»°·×÷±≈≥≤№§",
  ..."АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдежзийклмнопрстуфхцчшщъыьэюя",
].join("");

const FONTS = [
  { source: "DejaVuSans.ttf", target: "shveyka-sans.ttf" },
  { source: "DejaVuSans-Bold.ttf", target: "shveyka-sans-bold.ttf" },
];

async function main() {
  await mkdir(fontDir, { recursive: true });

  const generated = [];

  for (const font of FONTS) {
    const sourcePath = resolve(
      packageRoot,
      "node_modules/dejavu-fonts-ttf/ttf",
      font.source
    );
    const source = await readFile(sourcePath);
    const subset = await subsetFont(source, CHARSET, { targetFormat: "truetype" });
    const targetPath = resolve(fontDir, font.target);
    await writeFile(targetPath, subset);
    const percent = Math.round((subset.length / source.length) * 100);
    console.log(
      `${font.target}: ${(subset.length / 1024).toFixed(1)} КБ ` +
        `(${percent}% от исходного ${(source.length / 1024).toFixed(1)} КБ)`
    );
    generated.push({ name: font.target, base64: subset.toString("base64") });
  }

  // Модуль с base64: файл шрифта не должен искаться по пути во время работы
  // сервера — бандлер подменяет такие пути по-своему, и в Docker сборка
  // раскладывается иначе. Данные в модуле работают везде одинаково.
  const module = [
    "/**",
    " * Шрифт для PDF в виде base64.",
    " *",
    " * Файл собран скриптом `scripts/build-font.mjs`: из DejaVu Sans взят",
    " * подмножество с кириллицей, латиницей, цифрами и знаками подписей.",
    " * Не редактировать руками: изменения перезапишутся при сборке шрифта.",
    " */",
    "",
    ...generated.map(
      (font) =>
        `/** ${font.name} */\nexport const ${font.name.replace(/[^a-zA-Z0-9]/g, "_").toUpperCase()} = "${font.base64}";`
    ),
    "",
  ].join("\n");

  await writeFile(resolve(packageRoot, "src/export/font-data.ts"), module, "utf8");
  console.log("src/export/font-data.ts: готов");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
