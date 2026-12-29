// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import js from "@eslint/js";
import esX from "eslint-plugin-es-x";
import globals from "globals";

const SHIPPED = ["src/**/*.js", "sw.js"];

/**
 * Flat ESLint config. The app source in `src/` is native ES modules loaded
 * straight by the browser, so it gets browser globals only. `theme-boot.js`
 * is the one classic script (it runs in <head> before first paint). Tests and
 * tooling are ESM running under Node + Vitest.
 */
export default [
  {
    ignores: ["node_modules/**", "coverage/**", "**/*.min.js", "src/vendor/**"],
  },
  js.configs.recommended,
  {
    files: ["src/**/*.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: globals.browser,
    },
    rules: {
      "no-unused-vars": ["warn", { args: "none" }],
      "no-undef": "error",
      "no-var": "error",
      "prefer-const": "warn",
      eqeqeq: ["warn", "smart"],
    },
  },
  // The syllabus tables hold data only, so that they can be checked against the specification line
  // by line. Whatever can be worked out from them belongs in core/curriculum-manifest.js.
  {
    files: ["src/syllabus/**/*.js"],
    rules: {
      "no-restricted-syntax": ["error", ...["ImportDeclaration", "ImportExpression", "ExportNamedDeclaration[source]", "ExportAllDeclaration", ":function", "CallExpression", "NewExpression", "MemberExpression",
        "TemplateLiteral", "BinaryExpression", "LogicalExpression", "ConditionalExpression", "AssignmentExpression", "VariableDeclaration[kind!='const']"]
        .map((selector) => ({ selector, message: "Syllabus files hold data only." }))],
    },
  },
  {
    files: ["src/theme-boot.js"],
    languageOptions: { sourceType: "script" },
  },
  {
    files: ["src/audio-capture-worklet.js"],
    languageOptions: { globals: globals.audioWorklet },
  },
  {
    files: ["sw.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "script",
      globals: globals.serviceworker,
    },
  },
  // Shipped code runs untranspiled on Safari/iPadOS 15: ES2021 minus regex
  // lookbehind (Safari 16.4+).
  {
    ...esX.configs["flat/restrict-to-es2021"],
    files: SHIPPED,
    rules: {
      ...esX.configs["flat/restrict-to-es2021"].rules,
      "es-x/no-regexp-lookbehind-assertions": "error",
      // An error's cause is ES2022.
      "preserve-caught-error": "off",
    },
  },
  {
    files: ["test/**/*.js", "e2e/**/*.js", "scripts/**/*.mjs", "*.config.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: {
        ...globals.node,
        ...globals.vitest,
        ...globals.browser,
      },
    },
    rules: {
      "no-unused-vars": ["warn", { args: "none" }],
    },
  },
];
