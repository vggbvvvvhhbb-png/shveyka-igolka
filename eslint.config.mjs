import js from "@eslint/js";
import tsParser from "@typescript-eslint/parser";
import tsPlugin from "@typescript-eslint/eslint-plugin";
import globals from "globals";

/**
 * Правило: запрет числовых литералов в контексте норм (допуски, припуски, пороги)
 * в файлах qc/** и scripts/**. Нормы должны импортироваться из registry/budgets.json.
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
      normLiteral: "Числовой литерал '{{value}}' в контексте нормы ({{context}}). Используйте импорт из registry/budgets.json.",
    },
  },
  create(context) {
    const filename = context.getFilename();
    const isQcOrScript = filename.includes("/qc/") || filename.includes("/scripts/");
    if (!isQcOrScript) return {};

    // Паттерны контекста норм
    const normContexts = [
      "mm",
      "ease",
      "tolerance",
      "allowance",
      "threshold",
      "max",
      "min",
      "gap",
      "overlap",
      "clearance",
      "seamAllowance",
      "dart",
      "notch",
      "buffer",
      "margin",
      "padding",
    ];

    return {
      Literal(node) {
        if (typeof node.value !== "number") return;
        if (node.value === 0 || node.value === 1 || node.value === -1) return; // допустимые константы

        const sourceCode = context.getSourceCode();
        const line = sourceCode.getLines()[node.loc.start.line - 1] || "";
        const text = line.trim();

        // Пропускаем комментарии
        if (text.startsWith("//") || text.startsWith("/*")) return;
        // Пропускае строки с импортом из budgets.json
        if (text.includes("budgets.json") || text.includes("readRegistry")) return;
        // Пропускаем тестовые данные (expect, toBe, toEqual и т.д.)
        if (text.includes("expect(") || text.includes("toBe(") || text.includes("toEqual(")) return;

        // Проверяем контекст нормы
        const hasNormContext = normContexts.some((ctx) =>
          text.toLowerCase().includes(ctx.toLowerCase())
        );

        if (hasNormContext) {
          context.report({
            node,
            messageId: "normLiteral",
            data: {
              value: String(node.value),
              context: normContexts.find((ctx) => text.toLowerCase().includes(ctx.toLowerCase())) || "unknown",
            },
          });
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
      "custom-norms": { rules: { "no-norm-literals": noNormLiteralsRule } },
    },
    rules: {
      ...tsPlugin.configs.recommended.rules,
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/no-explicit-any": "warn",
      "custom-norms/no-norm-literals": "error",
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
