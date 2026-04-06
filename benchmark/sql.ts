/** Closed ring (degrees, EPSG:4326) for ST_Within: points strictly inside this rectangle. */
export const WITHIN_POLYGON_WKT = "POLYGON((-2 -2, 2 -2, 2 2, -2 2, -2 -2))";

/** RFC 7946-style Polygon (degrees); SpatiaLite uses GeomFromGeoJSON, PostGIS uses ST_GeomFromGeoJSON. */
export const GEOJSON_POLYGON = JSON.stringify({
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

export const GEOJSON_POLYGON_SQL_ESC = GEOJSON_POLYGON.replace(/'/g, "''");

/** Text mode so SpatiaLite 5+ accepts the call; a lone integer is legacy "transaction" only and breaks newer mod_spatialite. */
export const INIT_SPATIAL_METADATA_SQL = "SELECT InitSpatialMetaData('WGS84');";

export const WITHIN_SQL_LITE = `SELECT COUNT(*) FROM pts WHERE ST_Within(geom, GeomFromText('${WITHIN_POLYGON_WKT}', 4326))`;
export const WITHIN_COUNT_ALIAS_SQL_LITE = `SELECT COUNT(*) AS c FROM pts WHERE ST_Within(geom, GeomFromText('${WITHIN_POLYGON_WKT}', 4326))`;
export const BUFFER_SQL_LITE = "SELECT ST_Area(ST_Buffer(MakePoint(0, 0), 0.25));";
export const GEOJSON_EXEC_LITE = `SELECT GeomFromGeoJSON('${GEOJSON_POLYGON_SQL_ESC}')`;
export const GEOJSON_AS_TEXT_SQL_LITE = `SELECT AsText(GeomFromGeoJSON('${GEOJSON_POLYGON_SQL_ESC}'))`;
export const AS_GEOJSON_SQL_LITE = `SELECT AsGeoJSON(GeomFromText('${WITHIN_POLYGON_WKT}', 4326))`;
export const CENTROID_AS_TEXT_SQL_LITE = `SELECT AsText(ST_Centroid(GeomFromText('${WITHIN_POLYGON_WKT}', 4326)))`;
export const CENTROID_EXEC_LITE = `SELECT ST_Centroid(GeomFromText('${WITHIN_POLYGON_WKT}', 4326))`;

export const PG_WITHIN_COUNT_SQL = `SELECT COUNT(*)::int AS c FROM pts WHERE ST_Within(geom, ST_SetSRID(ST_GeomFromText('${WITHIN_POLYGON_WKT}'), 4326))`;
export const PG_GEOJSON_AS_TEXT_SQL = `SELECT ST_AsText(ST_GeomFromGeoJSON('${GEOJSON_POLYGON_SQL_ESC}')) AS wkt`;
export const PG_AS_GEOJSON_SQL = `SELECT ST_AsGeoJSON(ST_SetSRID(ST_GeomFromText('${WITHIN_POLYGON_WKT}'), 4326)) AS g`;
export const PG_CENTROID_AS_TEXT_SQL = `SELECT ST_AsText(ST_Centroid(ST_SetSRID(ST_GeomFromText('${WITHIN_POLYGON_WKT}'), 4326))) AS w`;
export const PG_BUFFER_SQL =
  "SELECT ST_Area(ST_Buffer(ST_SetSRID(ST_MakePoint(0, 0), 4326), 0.25))";
export const PG_GEOJSON_EXEC_SQL = `SELECT ST_GeomFromGeoJSON('${GEOJSON_POLYGON_SQL_ESC}')`;
export const PG_CENTROID_EXEC_SQL = `SELECT ST_Centroid(ST_SetSRID(ST_GeomFromText('${WITHIN_POLYGON_WKT}'), 4326))`;

/** Session-local `pts` for node-postgres benchmarks (avoids clobbering real tables). */
export const PG_CREATE_TEMP_PTS = `CREATE TEMP TABLE pts (id INTEGER PRIMARY KEY, geom geometry(Point, 4326));`;

export const CREATE_PTS_SPATIALITE = `CREATE TABLE pts (id INTEGER PRIMARY KEY);
SELECT AddGeometryColumn('pts', 'geom', 4326, 'POINT', 2);`;
