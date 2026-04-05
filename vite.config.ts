import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: path.join(root, "demo"),
  // Do not use publicDir for wa-sqlite artifacts: Vite forbids importing from public.
  // Load ../dist/*.mjs and *.wasm via `?url` in demo/main.ts instead.
  publicDir: false,
  resolve: {
    alias: {
      "@wa-sqlite-api": path.join(root, "vendor/wa-sqlite/src/sqlite-api.js"),
    },
  },
  server: {
    port: 8080,
    open: true,
    fs: {
      allow: [root, path.join(root, "dist")],
    },
  },
});
