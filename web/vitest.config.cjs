const { defineConfig } = require("vitest/config");

module.exports = defineConfig({
  test: {
    include: ["test/**/*.test.{js,ts,tsx}"],
    exclude: ["test/e2e/**"],
  },
});
