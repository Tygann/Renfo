import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [
    react(),
    {
      name: "renfo-local-api-boundary",
      configureServer(server) {
        // No implicit proxy to production. Local development and browser
        // regression tests supply explicit API fixtures.
        server.middlewares.use((request, response, next) => {
          if (!request.url?.startsWith("/api/")) return next();
          response.statusCode = 404;
          response.setHeader("Content-Type", "application/json");
          response.end(JSON.stringify({ error: "local_api_fixture_required" }));
        });
      },
    },
  ],
  publicDir: false,
  server: {
    host: "127.0.0.1",
    port: Number(process.env.TEST_STATIC_PORT ?? 4173),
    strictPort: true,
  },
  build: {
    outDir: "dist",
    assetsDir: "build-assets",
    emptyOutDir: true,
    target: "safari15",
    sourcemap: false,
  },
});
