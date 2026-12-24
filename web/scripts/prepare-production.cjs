const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

function generatedWorker(
  template,
  builtAssets,
  revision,
  navigationAssets = builtAssets,
  navigationBuild = null,
) {
  const pattern = /const APP_SHELL_URLS = \[[\s\S]*?\];/;
  const match = template.match(pattern);
  if (!match) throw new Error("Service worker app-shell manifest missing.");
  const sourcePaths = [...match[0].matchAll(/"([^"]+)"/g)].map((entry) => entry[1]);
  const paths = [
    ...new Set([
      ...sourcePaths.filter(
        (entry) =>
          !entry.startsWith("/src/") &&
          entry !== "/styles.css" &&
          !entry.startsWith("/styles/"),
      ),
      ...builtAssets,
    ]),
  ];
  if (
    !builtAssets.length ||
    builtAssets.some((entry) => !entry.startsWith("/build-assets/"))
  ) {
    throw new Error("Missing or invalid Vite app-shell output.");
  }
  const required = ["/", "/index.html", "/config.js", ...builtAssets];
  const requiredPattern = /const REQUIRED_APP_SHELL_URLS = \[\];/;
  if (!requiredPattern.test(template))
    throw new Error("Required app-shell manifest placeholder missing.");
  const navigationPattern = /const REQUIRED_NAVIGATION_ASSETS = \[\];/;
  if (
    !navigationPattern.test(template) ||
    !navigationAssets.length ||
    navigationAssets.some((asset) => !builtAssets.includes(asset))
  )
    throw new Error("Invalid navigation asset manifest.");
  const buildPattern = /const REQUIRED_NAVIGATION_BUILD = null;/;
  if (!buildPattern.test(template))
    throw new Error("Required navigation build placeholder missing.");
  return template
    .replace(
      buildPattern,
      `const REQUIRED_NAVIGATION_BUILD = ${JSON.stringify(navigationBuild)};`,
    )
    .replace(
      navigationPattern,
      `const REQUIRED_NAVIGATION_ASSETS = ${JSON.stringify(navigationAssets, null, 2)};`,
    )
    .replace(
      requiredPattern,
      `const REQUIRED_APP_SHELL_URLS = ${JSON.stringify(required, null, 2)};`,
    )
    .replace(pattern, `const APP_SHELL_URLS = ${JSON.stringify(paths, null, 2)};`)
    .replace(
      /const APP_SHELL_CACHE_NAME = "[^"]+";/,
      `const APP_SHELL_CACHE_NAME = "renfo-app-shell-${revision}";`,
    );
}

const validBuildNumber = /^(?:[1-9]\d{0,11})(?:\.[1-9]\d{0,5})?$/;
function productionBuildNumber(environment = process.env) {
  if (
    environment.GITHUB_ACTIONS !== "true" ||
    environment.GITHUB_WORKFLOW !== "Quality" ||
    environment.GITHUB_EVENT_NAME !== "push" ||
    environment.GITHUB_REF !== "refs/heads/main"
  )
    return null;
  const number = environment.GITHUB_RUN_NUMBER;
  const attempt = environment.GITHUB_RUN_ATTEMPT;
  if (
    typeof number !== "string" ||
    !/^[1-9]\d{0,11}$/.test(number) ||
    typeof attempt !== "string" ||
    !/^[1-9]\d{0,5}$/.test(attempt)
  )
    return null;
  return attempt === "1" ? number : `${number}.${attempt}`;
}
function releaseIdentity(graphRevision, number) {
  return typeof number === "string" && validBuildNumber.test(number)
    ? crypto
        .createHash("sha256")
        .update(graphRevision)
        .update("\0")
        .update(number)
        .digest("hex")
        .slice(0, 20)
    : graphRevision;
}
// The identifier is embedded in the same compiled HTML cached by the service
// worker. An older installed shell therefore never claims a newer live build.
function withBuildIdentifier(html, revision, number = null) {
  if (
    !/^[0-9a-f]{20}$/.test(revision) ||
    !html.includes("</head>") ||
    html.includes('name="renfo-build"') ||
    html.includes('name="renfo-build-number"')
  ) {
    throw new Error("Invalid or duplicate Renfo build identifier.");
  }
  const numberMeta =
    typeof number === "string" && validBuildNumber.test(number)
      ? `\n    <meta name="renfo-build-number" content="${number}" />`
      : "";
  return html.replace(
    "</head>",
    `<meta name="renfo-build" content="${revision}" />${numberMeta}\n  </head>`,
  );
}

function prepare(root = path.resolve(__dirname, "..")) {
  const dist = path.join(root, "dist");
  const index = path.join(dist, "index.html");
  if (!fs.existsSync(index)) throw new Error("Build Vite output before preparing Pages.");
  // Existing public assets, manifest, universal-link association and Pages
  // redirects/security headers stay at exactly the same URLs.
  for (const entry of [
    "assets",
    "styles",
    ".well-known",
    "config.js",
    "styles.css",
    "site.webmanifest",
    "_headers",
    "_redirects",
  ]) {
    fs.cpSync(path.join(root, entry), path.join(dist, entry), { recursive: true });
  }
  const builtAssetRoot = path.join(dist, "build-assets");
  const builtAssets = fs
    .readdirSync(builtAssetRoot, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map(
      (entry) =>
        "/" +
        path
          .relative(dist, path.join(entry.parentPath ?? entry.path, entry.name))
          .split(path.sep)
          .join("/"),
    )
    .sort();
  const css = builtAssets.filter((asset) => asset.endsWith(".css"));
  if (
    !css.length ||
    css.some((asset) =>
      /@import\s+[^;]*\/styles\//.test(fs.readFileSync(path.join(dist, asset), "utf8")),
    )
  ) {
    throw new Error("Unbundled CSS import could break the production style cascade.");
  }
  const workerSource = fs.readFileSync(path.join(root, "service-worker.js"), "utf8");
  const hash = crypto
    .createHash("sha256")
    .update(workerSource)
    .update(fs.readFileSync(index));
  // Every runtime chunk plus versioned static shell files participates in the
  // release cache key. A worker update never points at the prior chunk graph.
  for (const name of [
    ...builtAssets,
    "/config.js",
    "/styles.css",
    "/site.webmanifest",
    ...fs.readdirSync(path.join(root, "styles")).map((entry) => "/styles/" + entry),
  ]) {
    hash.update(name).update(fs.readFileSync(path.join(dist, name)));
  }
  const graphRevision = hash.digest("hex").slice(0, 20);
  const number = productionBuildNumber();
  const revision = releaseIdentity(graphRevision, number);
  fs.writeFileSync(
    index,
    withBuildIdentifier(fs.readFileSync(index, "utf8"), graphRevision, number),
  );
  const navigationAssets = [
    ...new Set(
      [
        ...fs
          .readFileSync(index, "utf8")
          .matchAll(/(?:src|href)=["'](\/build-assets\/[^"']+)["']/g),
      ].map((match) => match[1]),
    ),
  ];
  const worker = generatedWorker(workerSource, builtAssets, revision, navigationAssets, {
    revision: graphRevision,
    number,
  });
  fs.writeFileSync(path.join(dist, "service-worker.js"), worker);
  const cachedPaths = [
    ...worker.match(/const APP_SHELL_URLS = \[[\s\S]*?\];/)[0].matchAll(/"([^"]+)"/g),
  ].map((entry) => entry[1]);
  for (const entry of cachedPaths) {
    if (!fs.statSync(path.join(dist, entry === "/" ? "index.html" : entry)).isFile()) {
      throw new Error(`Offline app-shell dependency missing: ${entry}`);
    }
  }
  console.log(
    `Prepared Renfo Pages build (${builtAssets.length} bundled assets, offline revision ${revision}).`,
  );
}

if (require.main === module) prepare();
module.exports = {
  generatedWorker,
  prepare,
  withBuildIdentifier,
  productionBuildNumber,
  releaseIdentity,
};
