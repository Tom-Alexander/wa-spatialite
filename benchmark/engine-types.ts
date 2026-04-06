/**
 * One timed workload per mitata group. Names align with mitata group titles where possible.
 */
export type BenchmarkSuite = {
  /** ST_Within count over `pts` vs fixed polygon */
  within: () => Promise<void>;
  /** Parse GeoJSON polygon → geometry (SpatiaLite: GeomFromGeoJSON; PostGIS: ST_GeomFromGeoJSON) */
  geomFromGeoJSON: () => Promise<void>;
  /** Polygon → GeoJSON text */
  asGeoJSON: () => Promise<void>;
  /** Repeated centroid of fixed polygon */
  centroid: () => Promise<void>;
  /** ST_Area(ST_Buffer(point)) × BUFFER_ITERS per sample */
  areaBuffer: () => Promise<void>;
};

export interface BenchmarkEngine {
  /** Label shown in mitata output (e.g. `wa-spatialite`, `PGlite + PostGIS`). */
  readonly label: string;
  readonly suite: BenchmarkSuite;
  close(): Promise<void>;
}
