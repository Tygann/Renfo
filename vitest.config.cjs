const { defineConfig } = require("vitest/config");

module.exports = defineConfig({
  test: {
    include: ["test/**/*.test.js"],
    exclude: ["test/e2e/**"],
  },
});
