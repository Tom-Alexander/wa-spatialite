import { createRequire } from "node:module";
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
  WITHIN_COUNT_ALIAS_SQL_LITE,
  WITHIN_SQL_LITE,
} from "../sql.js";

/** sqlite3.Database after `spatialite` patches `spatialite()` onto the prototype. */
interface NodeSpatialiteDatabase {
  spatialite(cb: (err: Error | null) => void): void;
  exec(sql: string, cb: (err: Error | null) => void): void;
  run(sql: string, cb: (err: Error | null) => void): void;
  get(
    sql: string,
    cb: (err: Error | null, row?: Record<string, unknown>) => void,
  ): void;
  close(cb: (err: Error | null) => void): void;
}

function dbExec(db: NodeSpatialiteDatabase, sql: string): Promise<void> {
  return new Promise((resolve, reject) => {
    db.exec(sql, (err) => (err ? reject(err) : resolve()));
  });
}

function dbRun(db: NodeSpatialiteDatabase, sql: string): Promise<void> {
  return new Promise((resolve, reject) => {
    db.run(sql, (err) => (err ? reject(err) : resolve()));
  });
}

function dbGet(db: NodeSpatialiteDatabase, sql: string): Promise<Record<string, unknown> | undefined> {
  return new Promise((resolve, reject) => {
    db.get(sql, (err, row) => (err ? reject(err) : resolve(row)));
  });
}

function dbClose(db: NodeSpatialiteDatabase): Promise<void> {
  return new Promise((resolve, reject) => {
    db.close((err) => (err ? reject(err) : resolve()));
  });
}

function spatialiteExtensionReady(db: NodeSpatialiteDatabase): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      db.spatialite((err) => (err ? reject(err) : resolve()));
    } catch (e) {
      reject(e);
    }
  });
}

function buildSuite(db: NodeSpatialiteDatabase): BenchmarkSuite {
  return {
    within: () => dbRun(db, WITHIN_SQL_LITE),
    geomFromGeoJSON: async () => {
      for (let i = 0; i < GEOJSON_ITERS; i++) {
        await dbRun(db, GEOJSON_EXEC_LITE);
      }
    },
    asGeoJSON: async () => {
      for (let i = 0; i < GEOJSON_ITERS; i++) {
        await dbRun(db, AS_GEOJSON_SQL_LITE);
      }
    },
    centroid: async () => {
      for (let i = 0; i < BUFFER_ITERS; i++) {
        await dbRun(db, CENTROID_EXEC_LITE);
      }
    },
    areaBuffer: async () => {
      for (let i = 0; i < BUFFER_ITERS; i++) {
        await dbRun(db, BUFFER_SQL_LITE);
      }
    },
  };
}

const NODE_SPATIALITE_LABEL = "node-spatialite (native)";

function formatNodeSpatialiteError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  const muslVolumeHint = /musl/i.test(msg)
    ? "\n(If this is Docker: node_modules may come from an Alpine/musl image or host; remove the " +
      "named volume for /app/node_modules or run without bind-mounting over the image's node_modules.)"
    : "";
  return (
    `node-spatialite (npm \`spatialite\`): ${msg}\n` +
    `(Prebuilt mod_spatialite ships for darwin/x64 and linux/x64; other platforms need a local build.)` +
    muslVolumeHint
  );
}

/** Opens an in-memory DB with the npm `spatialite` package. Throws if the native stack cannot load. */
export async function createNodeSpatialiteEngine(
  pointCoords: PointCoord[],
  expectedWithinCount: number,
): Promise<BenchmarkEngine> {
  try {
    const require = createRequire(import.meta.url);
    const sqlite = require("spatialite") as { Database: new (path: string) => NodeSpatialiteDatabase };
    const db = new sqlite.Database(":memory:");
    await spatialiteExtensionReady(db);
    await dbExec(db, INIT_SPATIAL_METADATA_SQL);
    await dbExec(db, CREATE_PTS_SPATIALITE);
    for (const sql of buildBulkGeomInsertSQLite(pointCoords)) {
      await dbRun(db, sql);
    }

    const withinRow = await dbGet(db, WITHIN_COUNT_ALIAS_SQL_LITE);
    const nodeWithin = Number(withinRow?.c ?? -1);
    if (nodeWithin !== expectedWithinCount) {
      console.warn(
        `Warning: ST_Within COUNT mismatch: wa-spatialite=${expectedWithinCount} node-spatialite=${nodeWithin}`,
      );
    } else {
      console.log(`Sanity: node-spatialite ST_Within COUNT(*) = ${nodeWithin} (matches wa-spatialite).`);
    }

    const suite = buildSuite(db);
    return {
      label: NODE_SPATIALITE_LABEL,
      suite,
      close: () => dbClose(db),
    };
  } catch (e) {
    throw new Error(formatNodeSpatialiteError(e), { cause: e });
  }
}
