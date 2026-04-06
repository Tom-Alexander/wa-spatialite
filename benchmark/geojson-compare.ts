export function geoJsonPolygonCoordsEqual(a: string, b: string, eps = 1e-4): boolean {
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
        if (Math.abs(pa[k]! - pb[k]!) > eps) return false;
      }
    }
  }
  return true;
}
