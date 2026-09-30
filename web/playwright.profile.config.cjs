const config = require("./playwright.config.cjs");
module.exports = {
  ...config,
  testMatch: "**/*.profile.spec.js",
  testIgnore: [],
  timeout: 120_000,
  workers: 1,
  projects: [
    {
      ...config.projects[0],
      use: {
        ...config.projects[0].use,
        launchOptions: { args: ["--enable-precise-memory-info"] },
      },
    },
  ],
};
