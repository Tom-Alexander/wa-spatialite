import { randomFillSync } from "node:crypto";

export type PointCoord = { x: number; y: number };

/** Random points in [-10, 10]²; one shared array keeps engines' datasets identical. */
export function randomPointCoords(count: number): PointCoord[] {
  const u32 = new Uint32Array(count * 2);
  randomFillSync(u32);
  const out: PointCoord[] = [];
  for (let i = 0; i < count; i++) {
    out.push({
      x: (u32[i * 2]! / 4294967296) * 20 - 10,
      y: (u32[i * 2 + 1]! / 4294967296) * 20 - 10,
    });
  }
  return out;
}

export function buildBulkGeomInsertSQLite(coords: PointCoord[], chunk = 400): string[] {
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

export function buildBulkGeomInsertPG(coords: PointCoord[], chunk = 400): string[] {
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
