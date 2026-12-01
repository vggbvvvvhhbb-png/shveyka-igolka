/**
 * Шрифтовые ресурсы сайта: скачивание файлов и сборка fonts.css.
 *
 * Зачем: next/font/google тянет шрифты с Google Fonts во время сборки.
 * На раннерах GitHub Actions ответ от Google приходит битым, и сборка падает
 * с «Cannot read properties of null (reading '1')» внутри загрузчика шрифтов.
 * Файлы шрифтов лежат в репозитории, а сборка их не качает: она офлайновая.
 *
 * Как пользоваться:
 *   node scripts/fonts/generate-font-assets.mjs
 *
 * Скрипт скачивает те же файлы, что отдаёт Google Fonts, раскладывает их в
 * apps/web/public/fonts и пересобирает apps/web/src/app/fonts.css.
 * Шрифты распространяются по лицензии SIL Open Font License 1.1.
 */
import { createWriteStream } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { get } from "node:https";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const FONT_DIR = join(ROOT, "apps", "web", "public", "fonts");
const CSS_FILE = join(ROOT, "apps", "web", "src", "app", "fonts.css");

/** Тот же User-Agent, что использует загрузчик next/font: Google отдаёт woff2. */
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/104.0.0.0 Safari/537.36";

/**
 * Шрифты сайта. Начертания и подмножества — те же, что были в next/font/google:
 * кириллица с латиницей, чтобы курсивные «латинские» строки и римские цифры
 * не подменялись системными.
 */
const FONTS = [
  {
    family: "Playfair Display",
    slug: "playfair-display",
    // Имя переменной — как в globals.css: --font-title опирается на --font-playfair.
    variable: "playfair",
    url: "https://fonts.googleapis.com/css2?family=Playfair+Display:wght@800;900&display=swap",
  },
  {
    family: "Cormorant Garamond",
    slug: "cormorant-garamond",
    variable: "cormorant",
    url:
      "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@" +
      "0,400;0,500;0,600;1,400;1,500;1,600&display=swap",
  },
  {
    family: "Golos Text",
    slug: "golos-text",
    variable: "golos",
    url: "https://fonts.googleapis.com/css2?family=Golos+Text:wght@400;500;600;700&display=swap",
  },
  {
    family: "Caveat",
    slug: "caveat",
    variable: "caveat",
    url: "https://fonts.googleapis.com/css2?family=Caveat:wght@400;600&display=swap",
  },
];

/**
 * Запасные начертания: пока основной шрифт не скачался, браузер рисует текст
 * системным шрифтом, но с теми же пропорциями — страница не «прыгает».
 * Значения взяты из метрик next/font для этих же гарнитур.
 */
const FALLBACKS = [
  {
    family: "Playfair Display",
    local: "Times New Roman",
    ascent: "97.25%",
    descent: "22.56%",
    gap: "0.00%",
    adjust: "111.26%",
  },
  {
    family: "Cormorant Garamond",
    local: "Times New Roman",
    ascent: "95.27%",
    descent: "29.59%",
    gap: "0.00%",
    adjust: "96.98%",
  },
  {
    family: "Golos Text",
    local: "Arial",
    ascent: "90.27%",
    descent: "20.26%",
    gap: "0.00%",
    adjust: "108.57%",
  },
  {
    family: "Caveat",
    local: "Arial",
    ascent: "124.77%",
    descent: "38.99%",
    gap: "0.00%",
    adjust: "76.94%",
  },
];

/** Скачивает текст по адресу. */
function fetchText(url) {
  return new Promise((resolvePromise, rejectPromise) => {
    get(url, { headers: { "User-Agent": USER_AGENT } }, (res) => {
      if (res.statusCode !== 200) {
        rejectPromise(new Error(`${url} → статус ${res.statusCode}`));
        res.resume();
        return;
      }
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => resolvePromise(Buffer.concat(chunks).toString("utf8")));
    }).on("error", rejectPromise);
  });
}

/** Скачивает файл шрифта. */
function fetchBinary(url) {
  return new Promise((resolvePromise, rejectPromise) => {
    get(url, { headers: { "User-Agent": USER_AGENT } }, (res) => {
      if (res.statusCode !== 200) {
        rejectPromise(new Error(`${url} → статус ${res.statusCode}`));
        res.resume();
        return;
      }
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => resolvePromise(Buffer.concat(chunks)));
    }).on("error", rejectPromise);
  });
}

/**
 * Разбирает CSS от Google: подмножество хранится в комментарии над
 * @font-face, начертание и вес — внутри блока.
 */
function parseGoogleCss(css) {
  const rules = [];
  let subset = "";
  let block = null;

  for (const rawLine of css.split("\n")) {
    const line = rawLine.trim();

    if (block === null) {
      const comment = /^\/\*\s*(.+?)\s*\*\/$/.exec(line);
      if (comment) {
        subset = comment[1];
        continue;
      }
      if (line.startsWith("@font-face")) {
        block = [];
      }
      continue;
    }

    if (line.startsWith("}")) {
      const text = block.join(" ");
      const family = /font-family:\s*['"](.+?)['"];/.exec(text)?.[1];
      const style = /font-style:\s*(\w+);/.exec(text)?.[1] ?? "normal";
      const weight = /font-weight:\s*([\d\s]+);/.exec(text)?.[1]?.trim();
      const url = /src:\s*url\((.+?)\)/.exec(text)?.[1];
      const range = /unicode-range:\s*(.+?);/.exec(text)?.[1];

      if (!family || !weight || !url || !range) {
        throw new Error(`Не разобран @font-face: ${text}`);
      }
      rules.push({ family, style, weight, url, range, subset });
      block = null;
      continue;
    }

    block.push(line);
  }

  return rules;
}

/** Имя файла шрифта в public/fonts. */
function fileName(family, subset, weight, style, shared) {
  const parts = [family.slug, subset];
  if (!shared) {
    parts.push(weight);
    if (style !== "normal") parts.push(style);
  }
  return `${parts.join("-")}.woff2`;
}

async function main() {
  await mkdir(FONT_DIR, { recursive: true });

  /** url → сведения о файле: имя, какие начертания на него ссылаются. */
  const files = new Map();
  const allRules = [];

  for (const font of FONTS) {
    const css = await fetchText(font.url);
    const rules = parseGoogleCss(css).map((rule) => ({ ...rule, slug: font.slug }));

    // Файл на каждое подмножество: сначала собираем, какие начертания
    // ссылаются на один и тот же url.
    const perSubset = new Map();
    for (const rule of rules) {
      const list = perSubset.get(rule.subset) ?? [];
      list.push(rule);
      perSubset.set(rule.subset, list);
    }

    for (const [subset, subsetRules] of perSubset) {
      const byUrl = new Map();
      for (const rule of subsetRules) {
        const list = byUrl.get(rule.url) ?? [];
        list.push(rule);
        byUrl.set(rule.url, list);
      }
      // Один файл на подмножество — переменный шрифт: веса внутри файла.
      const shared = byUrl.size === 1;

      for (const [url, urlRules] of byUrl) {
        const name = fileName(font, subset, urlRules[0].weight, urlRules[0].style, shared);
        files.set(url, { name, family: font.family, subset, shared });
        for (const rule of urlRules) {
          allRules.push({ ...rule, file: name });
        }
      }
    }
  }

  // Файлы шрифтов.
  for (const [url, info] of files) {
    const target = join(FONT_DIR, info.name);
    const buffer = await fetchBinary(url);
    await writeFile(target, buffer);
    console.log(`шрифт ${info.name} — ${buffer.length} байт`);
  }

  // CSS: @font-face по каждому начертанию, запасные начертания и переменные.
  const lines = [];
  lines.push("/* ==========================================================================");
  lines.push("   Шрифты сайта — файлы лежат в репозитории, сборка их не качает.");
  lines.push("");
  lines.push("   Раньше шрифты подключались через next/font/google: загрузчик Next");
  lines.push("   скачивал их с Google Fonts во время сборки. На раннерах GitHub Actions");
  lines.push("   Google отдавал битый ответ, и сборка падала с «Cannot read properties");
  lines.push("   of null (reading '1')» внутри next/font. Теперь файлы лежат в");
  lines.push("   public/fonts, а сборка офлайновая: ни CI, ни деплой не зависят от");
  lines.push("   чужого CDN.");
  lines.push("");
  lines.push("   Начертания, веса, подмножества и запасные метрики — те же, что были");
  lines.push("   при next/font/google: страница выглядит как раньше.");
  lines.push("");
  lines.push("   Файлы обновляются скриптом scripts/fonts/generate-font-assets.mjs.");
  lines.push("   Лицензия шрифтов — SIL Open Font License 1.1.");
  lines.push("   ========================================================================== */");
  lines.push("");

  for (const font of FONTS) {
    const rules = allRules.filter((rule) => rule.family === font.family);
    lines.push(`/* --- ${font.family} --- */`);
    lines.push("");
    let currentSubset = null;
    for (const rule of rules) {
      if (rule.subset !== currentSubset) {
        currentSubset = rule.subset;
        lines.push(`/* ${currentSubset} */`);
      }
      lines.push("@font-face {");
      lines.push(`  font-family: "${rule.family}";`);
      lines.push(`  font-style: ${rule.style};`);
      lines.push(`  font-weight: ${rule.weight};`);
      lines.push("  font-display: swap;");
      lines.push(`  src: url("/fonts/${rule.file}") format("woff2");`);
      lines.push(`  unicode-range: ${rule.range};`);
      lines.push("}");
      lines.push("");
    }
  }

  lines.push("/* --- Запасные начертания ---------------------------------------------- */");
  lines.push("");
  lines.push("/* Пока основной шрифт не скачался, текст рисуется системным шрифтом —");
  lines.push("   но с теми же пропорциями, поэтому страница не «прыгает». */");
  lines.push("");
  for (const fallback of FALLBACKS) {
    lines.push("@font-face {");
    lines.push(`  font-family: "${fallback.family} Fallback";`);
    lines.push(`  src: local("${fallback.local}");`);
    lines.push(`  ascent-override: ${fallback.ascent};`);
    lines.push(`  descent-override: ${fallback.descent};`);
    lines.push(`  line-gap-override: ${fallback.gap};`);
    lines.push(`  size-adjust: ${fallback.adjust};`);
    lines.push("}");
    lines.push("");
  }

  lines.push("/* --- Переменные шрифтов ----------------------------------------------- */");
  lines.push("");
  lines.push("/* Раньше эти переменные навешивал next/font на <html> через класс.");
  lines.push("   Теперь они объявлены здесь: класс на <html> больше не нужен. */");
  lines.push("");
  lines.push(":root {");
  for (const font of FONTS) {
    lines.push(`  --font-${font.variable}: "${font.family}", "${font.family} Fallback";`);
  }
  lines.push("}");
  lines.push("");

  await writeFile(CSS_FILE, lines.join("\n"), "utf8");

  const total = files.size;
  const faces = allRules.length + FALLBACKS.length;
  console.log(`\nГотово: файлов ${total}, правил @font-face ${faces}.`);
  console.log(`CSS: ${CSS_FILE}`);
}

/** Проверка: файл шрифтов должен существовать до запуска генератора. */
async function checkLicense() {
  const license = join(FONT_DIR, "LICENSE.txt");
  try {
    await readFile(license, "utf8");
  } catch {
    console.warn(`Нет файла ${license}: лицензия шрифтов должна лежать рядом с ними.`);
  }
}

await checkLicense();
await main();
