import js from "@eslint/js";
import tsParser from "@typescript-eslint/parser";
import tsPlugin from "@typescript-eslint/eslint-plugin";
import globals from "globals";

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
    },
    rules: {
      ...tsPlugin.configs.recommended.rules,
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/no-explicit-any": "warn",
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
