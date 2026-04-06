import { copyFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const repoRoot = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: path.join(repoRoot, "demo"),
  // Do not use publicDir for wa-sqlite artifacts: Vite forbids importing from public.
  // Load ../dist/*.mjs and *.wasm via `?url` in demo/main.ts instead.
  publicDir: false,
  resolve: {
    alias: {
      "@wa-sqlite-api": path.join(repoRoot, "vendor/wa-sqlite/src/sqlite-api.js"),
    },
  },
  plugins: [
    {
      name: "benchmark-json",
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url !== "/benchmark-output.json") {
            next();
            return;
          }
          const fp = path.join(repoRoot, "benchmark/output/benchmark.json");
          if (!existsSync(fp)) {
            res.statusCode = 404;
            res.end("");
            return;
          }
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.end(readFileSync(fp, "utf8"));
        });
      },
      closeBundle() {
        const src = path.join(repoRoot, "benchmark/output/benchmark.json");
        const destDir = path.join(repoRoot, "demo/dist");
        if (!existsSync(src) || !existsSync(destDir)) {
          return;
        }
        copyFileSync(src, path.join(destDir, "benchmark-output.json"));
      },
    },
  ],
  server: {
    port: 8080,
    open: true,
    fs: {
      allow: [repoRoot, path.join(repoRoot, "dist"), path.join(repoRoot, "benchmark")],
    },
  },
});
