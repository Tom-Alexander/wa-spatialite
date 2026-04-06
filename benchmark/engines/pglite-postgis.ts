import { PGlite } from "@electric-sql/pglite";
import { postgis } from "@electric-sql/pglite-postgis";
import { BUFFER_ITERS, GEOJSON_ITERS } from "../constants.js";
import { buildBulkGeomInsertPG, type PointCoord } from "../dataset.js";
import type { BenchmarkEngine, BenchmarkSuite } from "../engine-types.js";
import {
  PG_AS_GEOJSON_SQL,
  PG_BUFFER_SQL,
  PG_CENTROID_EXEC_SQL,
  PG_GEOJSON_EXEC_SQL,
  PG_WITHIN_COUNT_SQL,
} from "../sql.js";

function buildSuite(pg: PGlite): BenchmarkSuite {
  return {
    within: () => pg.query(PG_WITHIN_COUNT_SQL).then(() => {}),
    geomFromGeoJSON: async () => {
      for (let i = 0; i < GEOJSON_ITERS; i++) {
        await pg.query(PG_GEOJSON_EXEC_SQL);
      }
    },
    asGeoJSON: async () => {
      for (let i = 0; i < GEOJSON_ITERS; i++) {
        await pg.query(PG_AS_GEOJSON_SQL);
      }
    },
    centroid: async () => {
      for (let i = 0; i < BUFFER_ITERS; i++) {
        await pg.query(PG_CENTROID_EXEC_SQL);
      }
    },
    areaBuffer: async () => {
      for (let i = 0; i < BUFFER_ITERS; i++) {
        await pg.query(PG_BUFFER_SQL);
      }
    },
  };
}

export type PgliteEngineContext = {
  engine: BenchmarkEngine;
  pg: PGlite;
};

export async function createPglitePostgisEngine(pointCoords: PointCoord[]): Promise<PgliteEngineContext> {
  const pg = new PGlite({ extensions: { postgis } });
  await pg.exec("CREATE EXTENSION IF NOT EXISTS postgis;");
  await pg.exec(`CREATE TABLE pts (id INTEGER PRIMARY KEY, geom geometry(Point, 4326));`);
  for (const sql of buildBulkGeomInsertPG(pointCoords)) {
    await pg.exec(sql);
  }

  const suite = buildSuite(pg);
  const engine: BenchmarkEngine = {
    label: "PGlite + PostGIS",
    suite,
    close: () => pg.close(),
  };

  return { engine, pg };
}
