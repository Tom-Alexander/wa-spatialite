/** Number of point rows loaded into each DB before timing queries. */
export const POINT_COUNT = 4_000;

/** Iterations of buffer/area per benchmark sample (amortizes JS↔WASM overhead). */
export const BUFFER_ITERS = 40;

/** Iterations per sample for GeoJSON parse / serialize (amortizes JS↔WASM overhead). */
export const GEOJSON_ITERS = 40;
