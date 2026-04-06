/**
 * Drop mitata's huge `samples` arrays and verbose `debug` source strings from
 * context + benchmarks so benchmark.json stays a small, diff-friendly summary.
 */
export function benchmarkJsonReplacer(_key: string, value: unknown): unknown {
  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack };
  }
  if (typeof value === "bigint") {
    return value.toString();
  }
  return value;
}

export function slimMitataJsonTree(value: unknown): unknown {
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
