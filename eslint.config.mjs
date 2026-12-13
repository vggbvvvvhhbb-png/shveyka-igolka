import js from "@eslint/js";
import tsParser from "@typescript-eslint/parser";
import tsPlugin from "@typescript-eslint/eslint-plugin";
import globals from "globals";

/**
 * Правило: запрет числовых литералов в контексте норм (допуски, припуски, пороги)
 * в файлах qc/** и scripts/**. Нормы должны импортироваться из registry/budgets.json.
 *
 * Ловится не «любое число рядом со словом», а **объявление нормы**: числовой
 * литерал, которому присвоено имя (константа) или который стоит в поле с
 * именем-нормой. Так правило отличает норму от:
 * - форматирования вывода (`.toFixed(2)`) — это разрядность, а не норма;
 * - тестовых данных (пропускаются целиком);
 * - индексов и счётчиков, у которых в имени нет слова-нормы.
 *
 * Прежняя проверка смотрела текст строки и поэтому ругалась на любое число
 * рядом со словом «мм». Она же молчала на Windows: путь приходил с обратными
 * слэшами, а искали прямые. Локально было зелёно, в CI — красное.
 */
const noNormLiteralsRule = {
  meta: {
    type: "problem",
    docs: {
      description: "Запрет числовых литералов для норм в qc/** и scripts/**",
      recommended: true,
    },
    schema: [],
    messages: {
      normLiteral:
        "Норма '{{name}}' задана числом в коде ({{value}}). " +
        "Возьмите значение из registry/budgets.json.",
    },
  },
  create(context) {
    // Путь приводим к прямому слэшу: на Windows путь приходит с обратными
    // слэшами, и правило молчало бы — а на Linux (CI) срабатывало. Из-за
    // этого локальная проверка была зелёной при красном CI.
    const filename = context.getFilename().replace(/\\/g, "/");
    const isQcOrScript = filename.includes("/qc/") || filename.includes("/scripts/");
    if (!isQcOrScript) return {};

    // Тестовые данные — не нормы: в них числа означают то, что проверяют.
    if (/\.test\.[cm]?[jt]sx?$/.test(filename)) return {};

    // Слова, по которым видно, что имя — это **выбранная норма**: допуск,
    // припуск, порог, запас. Размеры деталей (length, width, height) и
    // счётчики сюда не входят: это данные изделия, а не норма.
    const normName =
      /(tolerance|allowance|ease|threshold|overlap|clearance|buffer|margin|padding|multiplier|percent|diff)/i;

    /** Имя, под которым число попадает в код. */
    function nameOf(node) {
      if (!node) return null;
      if (node.type === "Identifier") return node.name;
      if (node.type === "Literal" && typeof node.value === "string") return node.value;
      if (node.type === "MemberExpression" && !node.computed) {
        return node.property.type === "Identifier" ? node.property.name : null;
      }
      if (node.type === "TemplateLiteral") return null;
      return null;
    }

    /** Есть ли в имени-норме слово-маркер. */
    function looksLikeNorm(name) {
      return typeof name === "string" && normName.test(name);
    }

    return {
      // `const TOLERANCE_MM = 0.05;` — объявленная норма.
      VariableDeclarator(node) {
        if (node.init?.type !== "Literal" || typeof node.init.value !== "number") return;
        const name = nameOf(node.id);
        if (!looksLikeNorm(name)) return;
        context.report({
          node: node.init,
          messageId: "normLiteral",
          data: { name, value: String(node.init.value) },
        });
      },
      // `{ seamAllowanceMm: 10 }` — норма в поле объекта.
      Property(node) {
        if (node.value?.type !== "Literal" || typeof node.value.value !== "number") return;
        const name = nameOf(node.key);
        if (!looksLikeNorm(name)) return;
        context.report({
          node: node.value,
          messageId: "normLiteral",
          data: { name, value: String(node.value.value) },
        });
      },
    };
  },
};

/**
 * Правило: запрет числового литерала припуска, привязанного к форме.
 *
 * Припуск — не число в коде: он либо приходит из реестра, либо вменяется по
 * геометрии детали. Литерал вида «у этой формы припуск 6 мм» — это зашитая
 * правка одной формы: она не лечит причину (припуск не влезает в деталь),
 * а подгоняет одну выкройку и молчит про остальные.
 *
 * Ловится не любое число рядом со словом, а именно объявление припуска:
 * числовой литерал в поле с именем «припуск» (`seamAllowanceMm`,
 * `allowanceMm`) или в поле `mm` внутри объекта `seamAllowance`.
 * Тестовые данные пропускаются: в них числа означают то, что проверяют.
 */
const noDesignAllowanceLiteralsRule = {
  meta: {
    type: "problem",
    docs: {
      description: "Запрет числового литерала припуска, привязанного к форме",
      recommended: true,
    },
    schema: [],
    messages: {
      allowanceLiteral:
        "Припуск '{{name}}' задан числом в коде ({{value}}). " +
        "Припуск берётся из реестра или вменяется по геометрии детали.",
    },
  },
  create(context) {
    const filename = context.getFilename().replace(/\\/g, "/");
    if (/\.test\.[cm]?[jt]sx?$/.test(filename)) return {};

    /** Имя, под которым число попадает в код. */
    function nameOf(node) {
      if (!node) return null;
      if (node.type === "Identifier") return node.name;
      if (node.type === "Literal" && typeof node.value === "string") return node.value;
      if (node.type === "MemberExpression" && !node.computed) {
        return node.property.type === "Identifier" ? node.property.name : null;
      }
      return null;
    }

    /** Припуск ли это по имени поля. */
    function isAllowanceName(name) {
      // Только припуск на швы: `allowance` без уточнения — это толщина линии
      // на печати, а не ширина полосы.
      return typeof name === "string" && /seamAllowance|allowanceMm/i.test(name);
    }

    return {
      Property(node) {
        if (node.value?.type !== "Literal" || typeof node.value.value !== "number") return;
        const name = nameOf(node.key);
        if (name === null) return;

        // `{ seamAllowanceMm: 10 }` и `{ allowanceMm: 6 }`.
        if (isAllowanceName(name)) {
          context.report({
            node: node.value,
            messageId: "allowanceLiteral",
            data: { name, value: String(node.value.value) },
          });
          return;
        }

        // `{ seamAllowance: { mm: 10 } }` — припуск внутри объекта припуска.
        if (name === "seamAllowance" && node.value.type === "ObjectExpression") {
          for (const inner of node.value.properties) {
            if (inner.type !== "Property") continue;
            if (inner.value?.type !== "Literal" || typeof inner.value.value !== "number") continue;
            if (nameOf(inner.key) !== "mm") continue;
            context.report({
              node: inner.value,
              messageId: "allowanceLiteral",
              data: { name: "seamAllowance.mm", value: String(inner.value.value) },
            });
          }
        }
      },
    };
  },
};

export default [
  js.configs.recommended,
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        project: true,
        tsconfigRootDir: import.meta.dirname,
      },
      globals: {
        ...globals.node,
        ...globals.browser,
      },
    },
    plugins: {
      "@typescript-eslint": tsPlugin,
      "custom-norms": {
        rules: {
          "no-norm-literals": noNormLiteralsRule,
          "no-design-allowance-literals": noDesignAllowanceLiteralsRule,
        },
      },
    },
    rules: {
      ...tsPlugin.configs.recommended.rules,
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/no-explicit-any": "warn",
      "custom-norms/no-norm-literals": "error",
      "custom-norms/no-design-allowance-literals": "error",
    },
  },
  {
    // Пакеты FreeSewing не публикуют типов: их описывает
    // `packages/pattern/src/supplier/freesewing-modules.d.ts`. Этот файл —
    // глобальный скрипт с ambient-объявлениями, импортировать его нельзя
    // (модулем он не является), поэтому единственный способ подключить его
    // к программе — ссылка triple-slash. Исключение точечное и только для
    // этого файла.
    files: ["packages/pattern/src/supplier/freesewing.ts"],
    rules: {
      "@typescript-eslint/triple-slash-reference": "off",
    },
  },
  {
    // Скрипты на Node без TypeScript (например, подставной opensloper-cli в
    // тестах): это обычный JavaScript, и в нём есть глобалы Node.
    files: ["**/*.mjs", "**/*.cjs"],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
  },
  {
    ignores: [
      "node_modules/**",
      "dist/**",
      ".next/**",
      "out/**",
      "migrations/**",
      "*.config.ts",
      "*.config.mjs",
      "*.config.js",
      "**/*.d.ts",
      // Статика из public отдаётся как есть: service worker и подобные файлы
      // пишутся под браузер и не собираются бандлером.
      "**/public/**",
    ],
  },
];
