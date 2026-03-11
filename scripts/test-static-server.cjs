const http = require("http");
const fs = require("fs");
const path = require("path");

const host = process.env.TEST_STATIC_HOST || "127.0.0.1";
const port = Number(process.env.TEST_STATIC_PORT || "4173");
const rootDir = process.cwd();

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
    return "";
  }
  return absolutePath;
}

const server = http.createServer((request, response) => {
  const absolutePath = resolveRequestPath(request.url || "/");
  if (!absolutePath) {
    writeError(response, 403, "Forbidden");
    return;
  }

  fs.stat(absolutePath, (statError, stat) => {
    if (statError || !stat.isFile()) {
      writeError(response, 404, "Not found");
      return;
    }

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
  });
});

server.listen(port, host, () => {
  console.log(`Static test server ready at http://${host}:${port}`);
});
