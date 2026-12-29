const http = require("http");
const fs = require("fs");
const path = require("path");

const host = process.env.TEST_STATIC_HOST || "127.0.0.1";
const port = Number(process.env.TEST_STATIC_PORT || "4173");
const configuredRootDir = process.env.TEST_STATIC_ROOT;
const rootDir = configuredRootDir
  ? path.resolve(configuredRootDir)
  : path.resolve(__dirname, "..");

const mimeTypes = new Map([
  [".css", "text/css; charset=utf-8"],
  [".html", "text/html; charset=utf-8"],
  [".ico", "image/x-icon"],
  [".jpeg", "image/jpeg"],
  [".jpg", "image/jpeg"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".png", "image/png"],
  [".svg", "image/svg+xml; charset=utf-8"],
  [".txt", "text/plain; charset=utf-8"],
  [".webmanifest", "application/manifest+json; charset=utf-8"],
  [".webp", "image/webp"],
  [".woff2", "font/woff2"],
]);

function writeError(response, statusCode, message) {
  response.writeHead(statusCode, { "Content-Type": "text/plain; charset=utf-8" });
  response.end(message);
}

function resolveRequestPath(urlPathname) {
  const decoded = decodeURIComponent(urlPathname.split("?")[0] || "/");
  const requestedPath = decoded === "/" ? "/index.html" : decoded;
  const absolutePath = path.resolve(rootDir, `.${requestedPath}`);
  if (!absolutePath.startsWith(rootDir)) {
    return null;
  }
  return {
    absolutePath,
    requestedPath,
  };
}

function shouldServeSpaShell(requestedPath) {
  return Boolean(
    requestedPath &&
    !requestedPath.startsWith("/api/") &&
    !path.extname(requestedPath) &&
    requestedPath !== "/index.html",
  );
}

const server = http.createServer((request, response) => {
  const resolved = resolveRequestPath(request.url || "/");
  if (!resolved) {
    writeError(response, 403, "Forbidden");
    return;
  }

  const serveFile = (absolutePath) => {
    const ext = path.extname(absolutePath).toLowerCase();
    response.writeHead(200, {
      "Cache-Control": "no-store",
      "Content-Type": mimeTypes.get(ext) || "application/octet-stream",
    });

    const stream = fs.createReadStream(absolutePath);
    stream.on("error", () => {
      if (!response.headersSent) {
        writeError(response, 500, "Unable to read file");
      } else {
        response.destroy();
      }
    });
    stream.pipe(response);
  };

  fs.stat(resolved.absolutePath, (statError, stat) => {
    if (statError || !stat.isFile()) {
      if (shouldServeSpaShell(resolved.requestedPath)) {
        serveFile(path.resolve(rootDir, "./index.html"));
        return;
      }
      writeError(response, 404, "Not found");
      return;
    }

    serveFile(resolved.absolutePath);
  });
});

server.listen(port, host, () => {
  console.log(`Static test server ready at http://${host}:${port} serving ${rootDir}`);
});
