#!/usr/bin/env node

const { execFileSync } = require("node:child_process");
const { existsSync } = require("node:fs");
const path = require("node:path");

const repoRoot = path.resolve(__dirname, "..");
const gitMetadataPath = path.join(repoRoot, ".git");
const sharedHooksPath = ".githooks";

if (process.env.CI) {
  process.exit(0);
}

if (!existsSync(gitMetadataPath)) {
  process.exit(0);
}

function runGit(args) {
  return execFileSync("git", args, {
    cwd: repoRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

try {
  const currentHooksPath = runGit(["config", "--local", "--get", "core.hooksPath"]);

  if (currentHooksPath === sharedHooksPath) {
    process.exit(0);
  }

  if (currentHooksPath) {
    console.warn(
      `Skipping Git hook setup: core.hooksPath is already set to ${currentHooksPath}.`
    );
    process.exit(0);
  }
} catch (error) {
  if (error.status !== 1) {
    console.warn("Skipping Git hook setup:", error.message);
    process.exit(0);
  }
}

try {
  runGit(["config", "--local", "core.hooksPath", sharedHooksPath]);
  console.log(`Configured local Git hooks path to ${sharedHooksPath}.`);
} catch (error) {
  console.warn("Skipping Git hook setup:", error.message);
}
