/**
 * Compare wa-spatialite (WASM) vs PGlite + PostGIS vs server PostGIS (`pg`) vs
 * node-spatialite (npm `spatialite`).
 *
 * Run from repo root (after `make wasm-spatialite-sync`):
 *   node --expose-gc ./node_modules/tsx/dist/cli.mjs benchmark/benchmark.ts
 * or: npm run benchmark
 *
 * Server PostGIS (`pg`): requires a reachable Postgres with PostGIS (`WA_BENCHMARK_PG_URL`,
 * `DATABASE_URL`, or libpq env). The Docker image sets `WA_BENCHMARK_PG_URL` and starts Postgres.
 *
 * Writes mitata results to benchmark/output/benchmark.json (layout, context, benchmarks).
 * Large fields stripped: stats/context samples arrays, mitata debug strings.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bench, group, run, summary } from "mitata";
import { POINT_COUNT } from "./constants.js";
import { randomPointCoords } from "./dataset.js";
import type { BenchmarkEngine, BenchmarkSuite } from "./engine-types.js";
import { createPglitePostgisEngine } from "./engines/pglite-postgis.js";
import { createNodePostgisEngine } from "./engines/node-postgis.js";
import { createNodeSpatialiteEngine } from "./engines/node-spatialite.js";
import { createWaSpatialiteEngine } from "./engines/wa-spatialite.js";
import { benchmarkJsonReplacer, slimMitataJsonTree } from "./json-output.js";
import { runWaVsPgSanity } from "./sanity.js";

const benchDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.join(benchDir, "..");
const BENCHMARK_OUTPUT_DIR = path.join(benchDir, "output");
const BENCHMARK_JSON_PATH = path.join(BENCHMARK_OUTPUT_DIR, "benchmark.json");

/** Mitata group title → {@link BenchmarkSuite} method (same workload across engines). */
const BENCHMARK_GROUPS: { title: string; suiteKey: keyof BenchmarkSuite }[] = [
  { title: "ST_Within", suiteKey: "within" },
  { title: "ST_GeomFromGeoJSON", suiteKey: "geomFromGeoJSON" },
  { title: "ST_AsGeoJSON", suiteKey: "asGeoJSON" },
  { title: "ST_Centroid", suiteKey: "centroid" },
  { title: "ST_Area", suiteKey: "areaBuffer" },
];

async function main() {
  const pointCoords = randomPointCoords(POINT_COUNT);

  const wa = await createWaSpatialiteEngine(repoRoot, pointCoords);
  const pglite = await createPglitePostgisEngine(pointCoords);
  const nodePostgis = await createNodePostgisEngine(pointCoords);

  const { liteWithin } = await runWaVsPgSanity(wa.sqlite3, wa.db, pglite.pg);

  const nodeSpatialite = await createNodeSpatialiteEngine(pointCoords, liteWithin);

  const engines: BenchmarkEngine[] = [wa.engine, pglite.engine, nodePostgis, nodeSpatialite];

  summary(() => {
    for (const { title, suiteKey } of BENCHMARK_GROUPS) {
      group(title, () => {
        for (const e of engines) {
          bench(e.label, e.suite[suiteKey]);
        }
      });
    }
  });

  const runResult = (await run()) as unknown as {
    layout: unknown;
    context: unknown;
    benchmarks: unknown;
  };
  const { layout, context, benchmarks } = runResult;

  fs.mkdirSync(BENCHMARK_OUTPUT_DIR, { recursive: true });
  const payload = slimMitataJsonTree({ layout, context, benchmarks });
  fs.writeFileSync(
    BENCHMARK_JSON_PATH,
    `${JSON.stringify(payload, benchmarkJsonReplacer, 2)}\n`,
    "utf8",
  );
  console.log(`Wrote ${BENCHMARK_JSON_PATH}`);

  await wa.engine.close();
  await pglite.engine.close();
  await nodePostgis.close();
  await nodeSpatialite.close();
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
