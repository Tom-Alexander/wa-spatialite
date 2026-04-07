import { Client, type ClientConfig } from "pg";
import { BUFFER_ITERS, GEOJSON_ITERS } from "../constants.js";
import { buildBulkGeomInsertPG, type PointCoord } from "../dataset.js";
import type { BenchmarkEngine, BenchmarkSuite } from "../engine-types.js";
import {
  PG_AS_GEOJSON_SQL,
  PG_BUFFER_SQL,
  PG_CENTROID_EXEC_SQL,
  PG_CREATE_TEMP_PTS,
  PG_GEOJSON_EXEC_SQL,
  PG_WITHIN_COUNT_SQL,
} from "../sql.js";

function resolveClientConfig(): ClientConfig {
  const url = process.env.WA_BENCHMARK_PG_URL ?? process.env.DATABASE_URL;
  if (url) {
    return { connectionString: url };
  }
  return {};
}

function formatPgError(e: unknown): string {
  if (e instanceof AggregateError && e.errors.length > 0) {
    return e.errors
      .map((x) => (x instanceof Error ? x.message : String(x)))
      .filter(Boolean)
      .join("; ");
  }
  if (e instanceof Error && e.message) {
    const code = "code" in e && typeof (e as NodeJS.ErrnoException).code === "string"
      ? ` [${(e as NodeJS.ErrnoException).code}]`
      : "";
    return `${e.message}${code}`;
  }
  return String(e);
}

function buildSuite(client: Client): BenchmarkSuite {
  const q = (sql: string) => client.query(sql).then(() => {});
  return {
    within: () => q(PG_WITHIN_COUNT_SQL),
    geomFromGeoJSON: async () => {
      for (let i = 0; i < GEOJSON_ITERS; i++) {
        await q(PG_GEOJSON_EXEC_SQL);
      }
    },
    asGeoJSON: async () => {
      for (let i = 0; i < GEOJSON_ITERS; i++) {
        await q(PG_AS_GEOJSON_SQL);
      }
    },
    centroid: async () => {
      for (let i = 0; i < BUFFER_ITERS; i++) {
        await q(PG_CENTROID_EXEC_SQL);
      }
    },
    areaBuffer: async () => {
      for (let i = 0; i < BUFFER_ITERS; i++) {
        await q(PG_BUFFER_SQL);
      }
    },
  };
}

const NODE_POSTGIS_LABEL = "PostGIS (node-pg)";

/**
 * Server PostGIS via `pg`. Uses a session `TEMP TABLE pts` so the benchmark does not
 * overwrite application tables. Throws if the server is unreachable or PostGIS is unavailable.
 *
 * Connection: `WA_BENCHMARK_PG_URL` or `DATABASE_URL`, otherwise libpq env
 * (`PGHOST`, `PGPORT`, `PGUSER`, `PGDATABASE`, …).
 */
export async function createNodePostgisEngine(pointCoords: PointCoord[]): Promise<BenchmarkEngine> {
  const client = new Client(resolveClientConfig());
  try {
    await client.connect();
  } catch (e) {
    const hint =
      "Check WA_BENCHMARK_PG_URL / DATABASE_URL or PGHOST, PGPORT, PGUSER, PGDATABASE for a reachable PostGIS server.";
    throw new Error(`node-postgres: could not connect (${formatPgError(e)}).\n${hint}`, {
      cause: e,
    });
  }

  try {
    await client.query("CREATE EXTENSION IF NOT EXISTS postgis;");
    await client.query(PG_CREATE_TEMP_PTS);
    for (const sql of buildBulkGeomInsertPG(pointCoords)) {
      await client.query(sql);
    }
  } catch (e) {
    client.end().catch(() => {});
    throw new Error(`node-postgres: setup failed (${formatPgError(e)}).`, { cause: e });
  }

  const suite = buildSuite(client);
  return {
    label: NODE_POSTGIS_LABEL,
    suite,
    close: () => client.end(),
  };
}
