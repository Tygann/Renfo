const js = require("@eslint/js");
const globals = require("globals");
const { commonRules } = require("../eslint.shared.cjs");

module.exports = [
  {
    ignores: ["node_modules/**", "dist/**", ".git/**", ".wrangler/**", "*.png", "*.ico"],
  },
  js.configs.recommended,
  {
    files: ["*.cjs", "scripts/**/*.cjs"],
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
    languageOptions: { sourceType: "module", globals: { ...globals.node } },
    rules: commonRules,
  },
  {
    files: ["src/**/*.js", "config.js"],
    languageOptions: {
      sourceType: "module",
      globals: {
        ...globals.browser,
        mapkit: "readonly",
        lucide: "readonly",
      },
    },
    rules: commonRules,
  },
  {
    files: ["service-worker.js"],
    languageOptions: {
      sourceType: "module",
      globals: {
        ...globals.serviceworker,
        ...globals.worker,
        ...globals.browser,
        atob: "readonly",
        btoa: "readonly",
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
    files: ["test/**/*.js", "**/*.test.js"],
    languageOptions: {
      sourceType: "module",
      globals: {
        ...globals.node,
      },
    },
    rules: commonRules,
  },
];
