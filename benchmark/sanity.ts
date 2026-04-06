import type { PGlite } from "@electric-sql/pglite";
import * as SQLite from "../vendor/wa-sqlite/src/sqlite-api.js";
import { geoJsonPolygonCoordsEqual } from "./geojson-compare.js";
import {
  AS_GEOJSON_SQL_LITE,
  CENTROID_AS_TEXT_SQL_LITE,
  GEOJSON_AS_TEXT_SQL_LITE,
  PG_AS_GEOJSON_SQL,
  PG_CENTROID_AS_TEXT_SQL,
  PG_GEOJSON_AS_TEXT_SQL,
  PG_WITHIN_COUNT_SQL,
  WITHIN_POLYGON_WKT,
  WITHIN_SQL_LITE,
} from "./sql.js";

function normWkt(s: string): string {
  return s.replace(/,/g, " ").replace(/\s+/g, " ").trim().toUpperCase();
}

export type WaSqliteApi = ReturnType<typeof SQLite.Factory>;

/** Compare wa-spatialite vs PGlite on shared SQL semantics before timing. */
export async function runWaVsPgSanity(
  sqlite3: WaSqliteApi,
  db: number,
  pg: PGlite,
): Promise<{ liteWithin: number }> {
  let liteWithin = -1;
  await sqlite3.exec(db, WITHIN_SQL_LITE, (row) => {
    liteWithin = Number(row[0]);
  });
  const pgWithinRow = await pg.query<{ c: number }>(PG_WITHIN_COUNT_SQL);
  const pgWithin = pgWithinRow.rows[0]?.c ?? -2;

  if (liteWithin !== pgWithin) {
    console.warn(
      `Warning: ST_Within COUNT mismatch: wa-spatialite=${liteWithin} pglite=${pgWithin}`,
    );
  } else {
    console.log(`Sanity: ST_Within COUNT(*) = ${liteWithin} (polygon ${WITHIN_POLYGON_WKT}).`);
  }

  let liteGeojsonWkt = "";
  await sqlite3.exec(db, GEOJSON_AS_TEXT_SQL_LITE, (row) => {
    liteGeojsonWkt = String(row[0] ?? "");
  });
  const pgGeojsonRow = await pg.query<{ wkt: string }>(PG_GEOJSON_AS_TEXT_SQL);
  const pgGeojsonWkt = pgGeojsonRow.rows[0]?.wkt ?? "";
  if (normWkt(liteGeojsonWkt) !== normWkt(pgGeojsonWkt)) {
    console.warn(
      `Warning: GeoJSON parse WKT differs:\n  wa-spatialite: ${liteGeojsonWkt}\n  pglite:        ${pgGeojsonWkt}`,
    );
  } else {
    console.log(`Sanity: GeoJSON → WKT matches (${liteGeojsonWkt.slice(0, 48)}…).`);
  }

  let liteAsGeoJson = "";
  await sqlite3.exec(db, AS_GEOJSON_SQL_LITE, (row) => {
    liteAsGeoJson = String(row[0] ?? "");
  });
  const pgAsGeoJsonRow = await pg.query<{ g: string }>(PG_AS_GEOJSON_SQL);
  const pgAsGeoJson = pgAsGeoJsonRow.rows[0]?.g ?? "";
  if (!geoJsonPolygonCoordsEqual(liteAsGeoJson, pgAsGeoJson)) {
    console.warn(
      `Warning: AsGeoJSON output differs (polygon ${WITHIN_POLYGON_WKT}):\n  wa-spatialite: ${liteAsGeoJson.slice(0, 120)}…\n  pglite:        ${pgAsGeoJson.slice(0, 120)}…`,
    );
  } else {
    console.log(`Sanity: AsGeoJSON / ST_AsGeoJSON polygon coordinates match.`);
  }

  let liteCentroidWkt = "";
  await sqlite3.exec(db, CENTROID_AS_TEXT_SQL_LITE, (row) => {
    liteCentroidWkt = String(row[0] ?? "");
  });
  const pgCentroidRow = await pg.query<{ w: string }>(PG_CENTROID_AS_TEXT_SQL);
  const pgCentroidWkt = pgCentroidRow.rows[0]?.w ?? "";
  if (normWkt(liteCentroidWkt) !== normWkt(pgCentroidWkt)) {
    console.warn(
      `Warning: ST_Centroid WKT differs:\n  wa-spatialite: ${liteCentroidWkt}\n  pglite:        ${pgCentroidWkt}`,
    );
  } else {
    console.log(`Sanity: ST_Centroid WKT matches (${liteCentroidWkt}).\n`);
  }

  return { liteWithin };
}
