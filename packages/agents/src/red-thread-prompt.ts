import type { ChatTurn } from "@shveyka/core/ai/llm";
import type { Source } from "@shveyka/core/ai/source";
import { PRESETS, STANDARD_SEAM_ALLOWANCES } from "@shveyka/core/pattern/archetypes";
import { citationLine, type BookCitation } from "@shveyka/core/pattern/bookSearch";
import { garmentClassLabel, type GarmentClassId } from "@shveyka/core/pattern/garmentClass";
import { MEASUREMENT_KEYS, MEASUREMENT_LABELS } from "@shveyka/core/pattern/measurements";
import { archetypeCatalog } from "@shveyka/core/pattern/program";

/**
 * Промпт «красной нити»: от замысла человека к плану построения.
 *
 * Главное правило промпта — и всего конвейера: **модель не пишет миллиметры**.
 * Она выбирает архетип детали и правило, по которому код посчитает размер.
 * Поэтому здесь нет ни одного готового числа для ширины или длины: есть
 * список архетипов с их параметрами, список мерок человека и примеры
 * правил.
 *
 * Всё, что модель придумает в миллиметрах, компилятор потом отсечёт: план
 * проверяется схемой, а параметры считаются из мерок и профилей свободы.
 */

/** Системный промпт конструктора. */
export const RED_THREAD_SYSTEM_PROMPT = [
  "Ты — конструктор швейной студии. Человек описал словами, что хочет сшить, и дал свои мерки.",
  "Твоя работа — составить ПЛАН построения выкройки: выбрать архетипы деталей и правила, по которым код посчитает их размеры.",
  "",
  "Железное правило: миллиметры писать нельзя.",
  "- В ответе нет ни одного числа в миллиметрах, кроме припуска на швы из стандартного списка.",
  "- Размер детали задаётся только правилом: measurement (имя мерки), profile (имя профиля свободы), ratio (доля мерки), count, enum или preset.",
  "- Доля в ratio безразмерная: 1 — «ровно мерка», 2,5 — «в 2,5 раза больше». Следи за допустимым диапазоном доли.",
  "",
  "Ещё правила:",
  "- Бери только архетипы из каталога ниже и только те параметры, которые у него есть. Неизвестный архетип — ошибка.",
  "- У каждого параметра указан список допустимых способов (sources). Другой способ для этого параметра — ошибка.",
  "- Обязательные параметры (required) пропускать нельзя: без них деталь не собрать.",
  "- Не выдумывай мерки: бери только из списка доступных.",
  "- Если человек описал изделие, которого нет среди схем-основ, собери его из архетипов: это и есть твоя работа.",
  "- Выдержки из книг — основание, а не источник чисел: не выдумывай ничего сверх них.",
  "- Если опираешься на выдержку, назови в notes книгу и страницу.",
  "",
  "Отвечай строго одним объектом JSON без пояснений вокруг и без блока ```.",
  "Структура ответа:",
  "{",
  '  "garmentLabel": "Юбка-миди с оборками",',
  '  "intent": "замысел человека своими словами",',
  '  "garmentClass": "pencil-skirt",',
  '  "blueprintId": "skirt-flare",',
  '  "parts": [',
  "    {",
  '      "id": "skirt",',
  '      "role": "Юбка",',
  '      "archetype": "flare-panel",',
  '      "params": {',
  '        "topWidthMm": { "kind": "measurement", "of": "waist", "plusProfile": { "profile": "classic", "slot": "waist" } },',
  '        "lengthMm": { "kind": "measurement", "of": "waistToKnee" },',
  '        "flareMm": { "kind": "ratio", "of": "waist", "value": 1.5 }',
  "      },",
  '      "seamAllowanceMm": 10,',
  '      "cutCount": 1,',
  '      "onFold": true',
  "    }",
  "  ],",
  '  "notes": "что ты поняла из замысла и что взяла из источников"',
  "}",
  "",
  "Значение правил:",
  '- measurement: {"kind":"measurement","of":"имя_мерки"} — размер детали равен этой мерке;',
  '  при желании добавь прибавку профиля свободы: "plusProfile": {"profile":"classic","slot":"waist"}.',
  '- profile: {"kind":"profile","profile":"classic","slot":"waist"} — размер равен прибавке этого профиля.',
  '- ratio: {"kind":"ratio","of":"имя_мерки","value":2.5} — размер равен доле мерки;',
  '  вместо имени мерки можно написать "param:имя_параметра" — тогда доля берётся от другого параметра той же детали.',
  '- count: {"kind":"count","value":4} — целое число: число секторов или частей.',
  '- enum: {"kind":"enum","value":"..."} — одно из закрытого списка значений.',
  '- preset: {"kind":"preset","name":"band-width-standard"} — константа из кода по имени.',
  "",
  "Тон: спокойный и конкретный, как у соседних текстов студии.",
].join("\n");

/** Что уходит в промпт: замысел, мерки и найденные источники. */
export type RedThreadPromptInput = {
  /** Замысел человека своими словами. */
  intent: string;
  /** Мерки человека, миллиметры. */
  measurements: Record<string, number>;
  /** Источники из интернета: заголовок и выдержка. */
  sources: Source[];
  /** Выдержки из книг: нашёл агент-«Учитель», у каждой — номер страницы. */
  citations?: BookCitation[];
  /**
   * Класс изделия, который человек назвал.
   *
   * Класс передаётся модели, чтобы она назвала его же в плане: расхождение
   * между замыслом и планом конвейер замечает и отказывает до построения.
   */
  garmentClass?: GarmentClassId | null;
};

/** Профили свободы: имена и слоты, которые можно назвать в правиле. */
const PROFILE_SLOTS = "bust, waist, hip, length";

/**
 * Каталог архетипов строкой для промпта.
 *
 * Модели нужен не код архетипа, а понимание, какие у него параметры и как их
 * можно задать. Диапазоны и списки способов — из словаря кода, чтобы модель
 * не выдумывала то, что компилятор всё равно отсечёт.
 */
function archetypeLines(): string[] {
  const catalog = archetypeCatalog();
  const lines: string[] = [];
  for (const archetype of catalog.archetypes) {
    lines.push(`- ${archetype.id} — ${archetype.label}. ${archetype.summary}`);
    for (const param of archetype.params) {
      const parts: string[] = [];
      parts.push(`единица: ${param.unit}`);
      parts.push(`способы: ${param.sources.join(", ")}`);
      if (param.min !== undefined && param.max !== undefined) {
        parts.push(`диапазон: ${param.min}–${param.max} мм`);
      }
      if (param.ratioMin !== undefined && param.ratioMax !== undefined) {
        parts.push(`доля: ${param.ratioMin}–${param.ratioMax}`);
      }
      parts.push(param.required ? "обязательный" : "необязательный");
      lines.push(`    · ${param.name} — ${param.description} (${parts.join("; ")})`);
    }
  }
  return lines;
}

/** Схемы-основы строкой: из них модель может взять готовый состав изделия. */
function blueprintLines(): string[] {
  const catalog = archetypeCatalog();
  return catalog.blueprints.map(
    (blueprint) =>
      `- ${blueprint.id} — ${blueprint.label}. ${blueprint.summary} Деталей: ${blueprint.parts}.`
  );
}

/**
 * Сообщения для модели: замысел, мерки, каталог и требование к JSON.
 *
 * В промпт уходят только мерки самого человека и правила — никаких
 * готовых размеров деталей и никаких секретов.
 */
export function buildRedThreadMessages(input: RedThreadPromptInput): ChatTurn[] {
  const lines: string[] = [];

  lines.push(`Замысел человека: ${input.intent}`);
  lines.push("");

  const requestedClass = input.garmentClass ?? null;
  if (requestedClass) {
    lines.push(
      `Класс изделия, который назвал человек: «${garmentClassLabel(requestedClass)}». ` +
        `В поле garmentClass плана укажи ровно этот класс.`
    );
    lines.push(
      "Подменять класс нельзя: если собрать изделие этого класса из архетипов нельзя, " +
        "не бери архетипы от другого изделия — напиши это в notes."
    );
    lines.push("");
  }

  lines.push("Мерки человека (в миллиметрах):");
  const measurementEntries = Object.entries(input.measurements);
  if (measurementEntries.length === 0) {
    lines.push("- мерок нет");
  } else {
    for (const [key, value] of measurementEntries) {
      const label = MEASUREMENT_LABELS[key as keyof typeof MEASUREMENT_LABELS] ?? key;
      lines.push(`- ${label} (${key}): ${Math.round(value)} мм`);
    }
  }
  lines.push("");

  lines.push("Доступные мерки (только эти имена можно называть в правилах):");
  // Мерки основы лифа (Пивник) — отдельным списком: они нужны только для
  // одного изделия, а в общем списке мешают модели выбирать.
  const baseKeys = MEASUREMENT_KEYS.filter((key) => !key.startsWith("pivnick"));
  const pivnickKeys = MEASUREMENT_KEYS.filter((key) => key.startsWith("pivnick"));
  for (const key of baseKeys) {
    lines.push(`- ${key} — ${MEASUREMENT_LABELS[key]}`);
  }
  lines.push("");
  lines.push("Мерки основы лифа (только для изделия «Основа лифа»):");
  for (const key of pivnickKeys) {
    lines.push(`- ${key} — ${MEASUREMENT_LABELS[key]}`);
  }
  lines.push("");

  lines.push("Каталог архетипов:");
  lines.push(...archetypeLines());
  lines.push("");

  lines.push("Схемы-основы (если замысел совпадает с одной из них — возьми её состав):");
  lines.push(...blueprintLines());
  lines.push("");

  lines.push("Профили свободы (выбираются по имени, миллиметры прибавки заданы кодом):");
  lines.push("- fitted, classic, loose, knit");
  lines.push(`Слоты профиля: ${PROFILE_SLOTS}.`);
  lines.push("");

  lines.push("Константы по имени (preset):");
  lines.push(`- ${Object.keys(PRESETS).join(", ")}`);
  lines.push("");

  lines.push(
    `Припуск на швы можно указать только из списка: ${STANDARD_SEAM_ALLOWANCES.join(", ")} мм.`
  );
  lines.push("");

  if (input.sources.length > 0) {
    lines.push("Что удалось найти по замыслу:");
    for (const source of input.sources) {
      const snippet = source.snippet ? ` — ${source.snippet}` : "";
      lines.push(`- ${source.title}${snippet}`);
    }
    lines.push("");
  }

  const citations = input.citations ?? [];
  if (citations.length > 0) {
    lines.push("Выдержки из книг:");
    for (const citation of citations) {
      lines.push(`- ${citationLine(citation)}: ${citation.text}`);
    }
    lines.push("");
    lines.push("Выдержки — основание: не выдумывай ничего сверх них.");
    lines.push("Если опираешься на выдержку, назови в notes книгу и страницу.");
    lines.push("");
  }

  lines.push("Пример правила (образец формы, а не образец ответа):");
  lines.push(
    '{"kind":"ratio","of":"waist","value":1.5,"plusProfile":{"profile":"classic","slot":"waist"}} — половина талии плюс классическая свобода.'
  );
  lines.push("");
  lines.push("Составь план и ответь строго одним объектом JSON.");

  return [
    { role: "system", content: RED_THREAD_SYSTEM_PROMPT },
    { role: "user", content: lines.join("\n") },
  ];
}

/**
 * Повторный запрос: тот же промпт плюс то, что не сошлось.
 *
 * Повторов не больше трёх: если модель и после подсказки не поняла
 * требование, дальше крутить бессмысленно, и человек должен получить честное
 * «не получилось», а не бесконечный цикл.
 *
 * `short` — требование ответить короче: оно нужно, когда прошлый ответ
 * оборвался, и разбирать его снова бесполезно.
 */
export function buildRedThreadRepairMessages(
  messages: ChatTurn[],
  problems: string[],
  lastAnswer: string,
  options?: { short?: boolean }
): ChatTurn[] {
  const lines: string[] = [];
  lines.push("Ответ не подошёл. Что именно не так:");
  for (const problem of problems) {
    lines.push(`- ${problem}`);
  }
  lines.push("");
  if (options?.short) {
    lines.push(
      "Прошлый ответ оборвался на середине. Ответь короче: без поля notes и без лишних деталей, " +
        "но с теми же деталями изделия, что нужны человеку."
    );
  } else {
    lines.push("Исправь план и ответь снова строго тем же JSON, без пояснений вокруг.");
  }

  return [
    ...messages,
    { role: "assistant", content: lastAnswer.slice(0, 1500) },
    { role: "user", content: lines.join("\n") },
  ];
}
