/**
 * Compare wa-spatialite (SpatiaLite in wa-sqlite WASM) vs PGlite + PostGIS.
 *
 * Run from repo root (after `make wasm-spatialite-sync`):
 *   node --expose-gc ./node_modules/tsx/dist/cli.mjs benchmark/benchmark.ts
 * or: npm run benchmark
 *
 * Writes mitata results to benchmark/output/benchmark.json (layout, context, benchmarks).
 * Large fields stripped: stats/context samples arrays, mitata debug strings.
 */
import { randomFillSync } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { postgis } from "@electric-sql/pglite-postgis";
import { bench, group, run, summary } from "mitata";
import * as SQLite from "../vendor/wa-sqlite/src/sqlite-api.js";

const benchDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.join(benchDir, "..");
const BENCHMARK_OUTPUT_DIR = path.join(benchDir, "output");
const BENCHMARK_JSON_PATH = path.join(BENCHMARK_OUTPUT_DIR, "benchmark.json");
const WASM_PATH = path.join(repoRoot, "dist/wa-sqlite.wasm");
const MJS_PATH = path.join(repoRoot, "dist/wa-sqlite.mjs");

/** Number of point rows loaded into each DB before timing queries. */
const POINT_COUNT = 4_000;
/** Closed ring (degrees, EPSG:4326) for ST_Within: points strictly inside this rectangle. */
const WITHIN_POLYGON_WKT = "POLYGON((-2 -2, 2 -2, 2 2, -2 2, -2 -2))";
/** Iterations of buffer/area per benchmark sample (amortizes JS↔WASM overhead). */
const BUFFER_ITERS = 40;
/** Iterations per sample for GeoJSON parse / serialize (amortizes JS↔WASM overhead). */
const GEOJSON_ITERS = 40;
/** RFC 7946-style Polygon (degrees); SpatiaLite uses GeomFromGeoJSON, PostGIS uses ST_GeomFromGeoJSON. */
const GEOJSON_POLYGON = JSON.stringify({
  type: "Polygon",
  coordinates: [
    [
      [-2, -2],
      [2, -2],
      [2, 2],
      [-2, 2],
      [-2, -2],
    ],
  ],
});

function geoJsonPolygonCoordsEqual(a: string, b: string, eps = 1e-4): boolean {
  let ja: { type?: string; coordinates?: number[][][] };
  let jb: { type?: string; coordinates?: number[][][] };
  try {
    ja = JSON.parse(a) as { type?: string; coordinates?: number[][][] };
    jb = JSON.parse(b) as { type?: string; coordinates?: number[][][] };
  } catch {
    return false;
  }
  if (ja.type !== "Polygon" || jb.type !== "Polygon") return false;
  const ca = ja.coordinates;
  const cb = jb.coordinates;
  if (!ca || !cb || ca.length !== cb.length) return false;
  for (let r = 0; r < ca.length; r++) {
    const ra = ca[r];
    const rb = cb[r];
    if (!ra || !rb || ra.length !== rb.length) return false;
    for (let i = 0; i < ra.length; i++) {
      const pa = ra[i];
      const pb = rb[i];
      if (!pa || !pb || pa.length !== pb.length) return false;
      for (let k = 0; k < pa.length; k++) {
        if (Math.abs(pa[k] - pb[k]) > eps) return false;
      }
    }
  }
  return true;
}

/** Random points in [-10, 10]²; one shared array keeps SpatiaLite and PostGIS datasets identical. */
function randomPointCoords(count: number): { x: number; y: number }[] {
  const u32 = new Uint32Array(count * 2);
  randomFillSync(u32);
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < count; i++) {
    out.push({
      x: (u32[i * 2]! / 4294967296) * 20 - 10,
      y: (u32[i * 2 + 1]! / 4294967296) * 20 - 10,
    });
  }
  return out;
}

function buildBulkGeomInsertSQLite(coords: { x: number; y: number }[], chunk = 400): string[] {
  const n = coords.length;
  const stmts: string[] = [];
  for (let start = 1; start <= n; start += chunk) {
    const end = Math.min(start + chunk - 1, n);
    const parts: string[] = [];
    for (let id = start; id <= end; id++) {
      const { x, y } = coords[id - 1]!;
      parts.push(`(${id}, GeomFromText('POINT(${x.toFixed(6)} ${y.toFixed(6)})', 4326))`);
    }
    stmts.push(`INSERT INTO pts (id, geom) VALUES ${parts.join(",")};`);
  }
  return stmts;
}

function buildBulkGeomInsertPG(coords: { x: number; y: number }[], chunk = 400): string[] {
  const n = coords.length;
  const stmts: string[] = [];
  for (let start = 1; start <= n; start += chunk) {
    const end = Math.min(start + chunk - 1, n);
    const parts: string[] = [];
    for (let id = start; id <= end; id++) {
      const { x, y } = coords[id - 1]!;
      parts.push(
        `(${id}, ST_SetSRID(ST_MakePoint(${x.toFixed(6)}, ${y.toFixed(6)}), 4326))`,
      );
    }
    stmts.push(`INSERT INTO pts (id, geom) VALUES ${parts.join(",")};`);
  }
  return stmts;
}

async function openSpatiaLite() {
  if (!fs.existsSync(WASM_PATH)) {
    throw new Error(`Missing ${WASM_PATH}. Build with: make wasm-spatialite-sync`);
  }
  const { default: createModule } = await import(MJS_PATH);
  const mod = await createModule({ wasmBinary: fs.readFileSync(WASM_PATH) });
  const rc = mod.ccall("core_init", "number", ["string"], [""]);
  if (rc !== SQLite.SQLITE_OK) {
    throw new Error(`core_init failed (${rc})`);
  }
  return SQLite.Factory(mod);
}

function benchmarkJsonReplacer(_key: string, value: unknown): unknown {
  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack };
  }
  if (typeof value === "bigint") {
    return value.toString();
  }
  return value;
}

/**
 * Drop mitata's huge `samples` arrays and verbose `debug` source strings from
 * context + benchmarks so benchmark.json stays a small, diff-friendly summary.
 */
function slimMitataJsonTree(value: unknown): unknown {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(slimMitataJsonTree);
  }
  const o = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(o)) {
    if (k === "samples" || k === "debug") {
      continue;
    }
    out[k] = slimMitataJsonTree(o[k]);
  }
  return out;
}

async function main() {
  const pointCoords = randomPointCoords(POINT_COUNT);

  const sqlite3 = await openSpatiaLite();
  const db = await sqlite3.open_v2(":memory:");

  await sqlite3.exec(db, "SELECT InitSpatialMetaData(1);");
  await sqlite3.exec(
    db,
    `CREATE TABLE pts (id INTEGER PRIMARY KEY);
     SELECT AddGeometryColumn('pts', 'geom', 4326, 'POINT', 2);`,
  );
  for (const sql of buildBulkGeomInsertSQLite(pointCoords)) {
    await sqlite3.exec(db, sql);
  }

  const pg = new PGlite({ extensions: { postgis } });
  await pg.exec("CREATE EXTENSION IF NOT EXISTS postgis;");
  await pg.exec(`CREATE TABLE pts (id INTEGER PRIMARY KEY, geom geometry(Point, 4326));`);
  for (const sql of buildBulkGeomInsertPG(pointCoords)) {
    await pg.exec(sql);
  }

  const withinSqlLite = `SELECT COUNT(*) FROM pts WHERE ST_Within(geom, GeomFromText('${WITHIN_POLYGON_WKT}', 4326))`;
  let liteWithin = -1;
  await sqlite3.exec(db, withinSqlLite, (row) => {
    liteWithin = Number(row[0]);
  });
  const pgWithinSql = `SELECT COUNT(*)::int AS c FROM pts WHERE ST_Within(geom, ST_SetSRID(ST_GeomFromText('${WITHIN_POLYGON_WKT}'), 4326))`;
  const pgWithinRow = await pg.query<{ c: number }>(pgWithinSql);
  const pgWithin = pgWithinRow.rows[0]?.c ?? -2;

  if (liteWithin !== pgWithin) {
    console.warn(
      `Warning: ST_Within COUNT mismatch: wa-spatialite=${liteWithin} pglite=${pgWithin}`,
    );
  } else {
    console.log(`Sanity: ST_Within COUNT(*) = ${liteWithin} (polygon ${WITHIN_POLYGON_WKT}).`);
  }

  const geojsonSqlLite = `SELECT AsText(GeomFromGeoJSON('${GEOJSON_POLYGON.replace(/'/g, "''")}'))`;
  let liteGeojsonWkt = "";
  await sqlite3.exec(db, geojsonSqlLite, (row) => {
    liteGeojsonWkt = String(row[0] ?? "");
  });
  const geojsonSqlPg = `SELECT ST_AsText(ST_GeomFromGeoJSON('${GEOJSON_POLYGON.replace(/'/g, "''")}')) AS wkt`;
  const pgGeojsonRow = await pg.query<{ wkt: string }>(geojsonSqlPg);
  const pgGeojsonWkt = pgGeojsonRow.rows[0]?.wkt ?? "";
  const normWkt = (s: string) =>
    s.replace(/,/g, " ").replace(/\s+/g, " ").trim().toUpperCase();
  if (normWkt(liteGeojsonWkt) !== normWkt(pgGeojsonWkt)) {
    console.warn(
      `Warning: GeoJSON parse WKT differs:\n  wa-spatialite: ${liteGeojsonWkt}\n  pglite:        ${pgGeojsonWkt}`,
    );
  } else {
    console.log(`Sanity: GeoJSON → WKT matches (${liteGeojsonWkt.slice(0, 48)}…).`);
  }

  const asGeoJsonSqlLite = `SELECT AsGeoJSON(GeomFromText('${WITHIN_POLYGON_WKT}', 4326))`;
  let liteAsGeoJson = "";
  await sqlite3.exec(db, asGeoJsonSqlLite, (row) => {
    liteAsGeoJson = String(row[0] ?? "");
  });
  const asGeoJsonSqlPg = `SELECT ST_AsGeoJSON(ST_SetSRID(ST_GeomFromText('${WITHIN_POLYGON_WKT}'), 4326)) AS g`;
  const pgAsGeoJsonRow = await pg.query<{ g: string }>(asGeoJsonSqlPg);
  const pgAsGeoJson = pgAsGeoJsonRow.rows[0]?.g ?? "";
  if (!geoJsonPolygonCoordsEqual(liteAsGeoJson, pgAsGeoJson)) {
    console.warn(
      `Warning: AsGeoJSON output differs (polygon ${WITHIN_POLYGON_WKT}):\n  wa-spatialite: ${liteAsGeoJson.slice(0, 120)}…\n  pglite:        ${pgAsGeoJson.slice(0, 120)}…`,
    );
  } else {
    console.log(`Sanity: AsGeoJSON / ST_AsGeoJSON polygon coordinates match.`);
  }

  const centroidSanityLite = `SELECT AsText(ST_Centroid(GeomFromText('${WITHIN_POLYGON_WKT}', 4326)))`;
  let liteCentroidWkt = "";
  await sqlite3.exec(db, centroidSanityLite, (row) => {
    liteCentroidWkt = String(row[0] ?? "");
  });
  const centroidSanityPg = `SELECT ST_AsText(ST_Centroid(ST_SetSRID(ST_GeomFromText('${WITHIN_POLYGON_WKT}'), 4326))) AS w`;
  const pgCentroidRow = await pg.query<{ w: string }>(centroidSanityPg);
  const pgCentroidWkt = pgCentroidRow.rows[0]?.w ?? "";
  if (normWkt(liteCentroidWkt) !== normWkt(pgCentroidWkt)) {
    console.warn(
      `Warning: ST_Centroid WKT differs:\n  wa-spatialite: ${liteCentroidWkt}\n  pglite:        ${pgCentroidWkt}`,
    );
  } else {
    console.log(`Sanity: ST_Centroid WKT matches (${liteCentroidWkt}).\n`);
  }

  const centroidExecLite = `SELECT ST_Centroid(GeomFromText('${WITHIN_POLYGON_WKT}', 4326))`;
  const centroidExecPg = `SELECT ST_Centroid(ST_SetSRID(ST_GeomFromText('${WITHIN_POLYGON_WKT}'), 4326))`;

  const runWithinLite = async () => {
    await sqlite3.exec(db, withinSqlLite);
  };
  const runWithinPg = async () => {
    await pg.query(pgWithinSql);
  };

  const bufferSqlLite = "SELECT ST_Area(ST_Buffer(MakePoint(0, 0), 0.25));";
  const bufferSqlPg =
    "SELECT ST_Area(ST_Buffer(ST_SetSRID(ST_MakePoint(0, 0), 4326), 0.25))";

  const runBufferLite = async () => {
    for (let i = 0; i < BUFFER_ITERS; i++) {
      await sqlite3.exec(db, bufferSqlLite);
    }
  };
  const runBufferPg = async () => {
    for (let i = 0; i < BUFFER_ITERS; i++) {
      await pg.query(bufferSqlPg);
    }
  };

  const geojsonExecLite = `SELECT GeomFromGeoJSON('${GEOJSON_POLYGON.replace(/'/g, "''")}')`;
  const geojsonExecPg = `SELECT ST_GeomFromGeoJSON('${GEOJSON_POLYGON.replace(/'/g, "''")}')`;

  const runGeojsonLite = async () => {
    for (let i = 0; i < GEOJSON_ITERS; i++) {
      await sqlite3.exec(db, geojsonExecLite);
    }
  };
  const runGeojsonPg = async () => {
    for (let i = 0; i < GEOJSON_ITERS; i++) {
      await pg.query(geojsonExecPg);
    }
  };

  const runAsGeojsonLite = async () => {
    for (let i = 0; i < GEOJSON_ITERS; i++) {
      await sqlite3.exec(db, asGeoJsonSqlLite);
    }
  };
  const runAsGeojsonPg = async () => {
    for (let i = 0; i < GEOJSON_ITERS; i++) {
      await pg.query(asGeoJsonSqlPg);
    }
  };

  const runCentroidLite = async () => {
    for (let i = 0; i < BUFFER_ITERS; i++) {
      await sqlite3.exec(db, centroidExecLite);
    }
  };
  const runCentroidPg = async () => {
    for (let i = 0; i < BUFFER_ITERS; i++) {
      await pg.query(centroidExecPg);
    }
  };

  summary(() => {
    group(
      `ST_Within`,
      () => {
        bench("wa-spatialite", runWithinLite);
        bench("PGlite + PostGIS", runWithinPg);
      },
    );

    group(
      `ST_GeomFromGeoJSON`,
      () => {
        bench("wa-spatialite", runGeojsonLite);
        bench("PGlite + PostGIS", runGeojsonPg);
      },
    );

    group(
      `ST_AsGeoJSON`,
      () => {
        bench("wa-spatialite", runAsGeojsonLite);
        bench("PGlite + PostGIS", runAsGeojsonPg);
      },
    );

    group(
      `ST_Centroid`,
      () => {
        bench("wa-spatialite", runCentroidLite);
        bench("PGlite + PostGIS", runCentroidPg);
      },
    );

    group(
      `ST_Area`,
      () => {
        bench("wa-spatialite", runBufferLite);
        bench("PGlite + PostGIS", runBufferPg);
      },
    );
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

  await sqlite3.close(db);
  await pg.close();
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
