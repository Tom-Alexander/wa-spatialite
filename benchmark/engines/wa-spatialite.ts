import fs from "node:fs";
import path from "node:path";
import * as SQLite from "../../vendor/wa-sqlite/src/sqlite-api.js";
import { BUFFER_ITERS, GEOJSON_ITERS } from "../constants.js";
import { buildBulkGeomInsertSQLite, type PointCoord } from "../dataset.js";
import type { BenchmarkEngine, BenchmarkSuite } from "../engine-types.js";
import {
  AS_GEOJSON_SQL_LITE,
  BUFFER_SQL_LITE,
  CENTROID_EXEC_LITE,
  CREATE_PTS_SPATIALITE,
  GEOJSON_EXEC_LITE,
  INIT_SPATIAL_METADATA_SQL,
  WITHIN_SQL_LITE,
} from "../sql.js";

type WaSqliteApi = ReturnType<typeof SQLite.Factory>;

async function openSpatiaLite(repoRoot: string): Promise<WaSqliteApi> {
  const wasmPath = path.join(repoRoot, "dist/wa-sqlite.wasm");
  const mjsPath = path.join(repoRoot, "dist/wa-sqlite.mjs");
  if (!fs.existsSync(wasmPath)) {
    throw new Error(`Missing ${wasmPath}. Build with: make wasm-spatialite-sync`);
  }
  const { default: createModule } = await import(/* webpackIgnore: true */ mjsPath);
  const mod = await createModule({ wasmBinary: fs.readFileSync(wasmPath) });
  const rc = mod.ccall("core_init", "number", ["string"], [""]);
  if (rc !== SQLite.SQLITE_OK) {
    throw new Error(`core_init failed (${rc})`);
  }
  return SQLite.Factory(mod);
}

function buildSuite(sqlite3: WaSqliteApi, db: number): BenchmarkSuite {
  return {
    within: () => sqlite3.exec(db, WITHIN_SQL_LITE),
    geomFromGeoJSON: async () => {
      for (let i = 0; i < GEOJSON_ITERS; i++) {
        await sqlite3.exec(db, GEOJSON_EXEC_LITE);
      }
    },
    asGeoJSON: async () => {
      for (let i = 0; i < GEOJSON_ITERS; i++) {
        await sqlite3.exec(db, AS_GEOJSON_SQL_LITE);
      }
    },
    centroid: async () => {
      for (let i = 0; i < BUFFER_ITERS; i++) {
        await sqlite3.exec(db, CENTROID_EXEC_LITE);
      }
    },
    areaBuffer: async () => {
      for (let i = 0; i < BUFFER_ITERS; i++) {
        await sqlite3.exec(db, BUFFER_SQL_LITE);
      }
    },
  };
}

export type WaSpatialiteEngineContext = {
  engine: BenchmarkEngine;
  sqlite3: WaSqliteApi;
  db: number;
};

export async function createWaSpatialiteEngine(
  repoRoot: string,
  pointCoords: PointCoord[],
): Promise<WaSpatialiteEngineContext> {
  const sqlite3 = await openSpatiaLite(repoRoot);
  const db = await sqlite3.open_v2(":memory:");

  await sqlite3.exec(db, INIT_SPATIAL_METADATA_SQL);
  await sqlite3.exec(db, CREATE_PTS_SPATIALITE);
  for (const sql of buildBulkGeomInsertSQLite(pointCoords)) {
    await sqlite3.exec(db, sql);
  }

  const suite = buildSuite(sqlite3, db);
  const engine: BenchmarkEngine = {
    label: "wa-spatialite",
    suite,
    close: () => sqlite3.close(db),
  };

  return { engine, sqlite3, db };
}
