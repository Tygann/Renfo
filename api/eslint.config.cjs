const js = require("@eslint/js");
const globals = require("globals");
const { commonRules } = require("../eslint.shared.cjs");

module.exports = [
  {
    ignores: ["node_modules/**", ".git/**", ".wrangler/**"],
  },
  js.configs.recommended,
  {
    files: ["worker.js", "lib/**/*.js", "routes/**/*.js", "domain/**/*.js"],
    languageOptions: {
      sourceType: "module",
      globals: {
        ...globals.worker,
        ...globals.serviceworker,
        ...globals.browser,
        caches: "readonly",
        crypto: "readonly",
      },
    },
    rules: commonRules,
  },
  {
    files: ["scripts/**/*.js"],
    languageOptions: {
      sourceType: "commonjs",
      globals: {
        ...globals.node,
      },
    },
    rules: commonRules,
  },
  {
    files: ["scripts/**/*.mjs"],
    languageOptions: { globals: globals.node },
    rules: commonRules,
  },
  {
    files: ["test/**/*.js"],
    languageOptions: {
      sourceType: "module",
      globals: {
        ...globals.node,
      },
    },
    rules: commonRules,
  },
];
