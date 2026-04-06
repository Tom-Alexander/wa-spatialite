/// <reference path="./vite-env.d.ts" />
import { loadBenchmarkChart } from "./benchmark-chart";
import { renderReadme } from "./render-readme";
import { clearOutput, setOutputError, setOutputResult } from "./output-view";
import { createSqlEditor } from "./sql-editor";
import * as SQLite from "@wa-sqlite-api";
import waSqliteMjsUrl from "../dist/wa-sqlite.mjs?url";
import waSqliteWasmUrl from "../dist/wa-sqlite.wasm?url";

type WasmModule = {
  ccall(
    ident: string,
    returnType: string | null,
    argTypes: string[],
    args: unknown[],
  ): number;
};

type WasmFactory = (config?: object) => Promise<WasmModule>;

const defaultSql = `SELECT sqlite_version() AS sqlite, spatialite_version() AS spatialite;
SELECT AsText(MakePoint(12.34, 56.78)) AS point_wkt;`;

function setStatus(el: HTMLElement, text: string, kind: "load" | "ready" | "error") {
  el.textContent = text;
  el.classList.remove("ready", "error");
  if (kind === "ready") el.classList.add("ready");
  if (kind === "error") el.classList.add("error");
}

renderReadme();

async function main() {
  const status = document.getElementById("status")!;
  const output = document.getElementById("output")!;
  const sqlHost = document.getElementById("sql-editor");
  const runBtn = document.getElementById("run") as HTMLButtonElement;
  const benchmarkHost = document.getElementById("benchmark-chart-host");
  if (benchmarkHost) {
    void loadBenchmarkChart(benchmarkHost).catch((e) => {
      benchmarkHost.textContent =
        e instanceof Error ? e.message : "Benchmark chart failed to load.";
    });
  }

  if (!sqlHost) {
    setStatus(status, "Missing #sql-editor container.", "error");
    return;
  }
  const { getSql } = createSqlEditor(sqlHost, defaultSql);

  try {
    const head = await fetch(waSqliteMjsUrl, { method: "HEAD" });
    if (!head.ok) {
      setStatus(
        status,
        "Missing dist/wa-sqlite.mjs — run `make wasm-spatialite-sync` from the repo root, then refresh.",
        "error",
      );
      return;
    }
  } catch {
    setStatus(status, "Could not reach dev server.", "error");
    return;
  }

  setStatus(status, "Instantiating WebAssembly…", "load");

  const { default: SQLiteESMFactory } = (await import(
    /* @vite-ignore */
    waSqliteMjsUrl,
  )) as { default: WasmFactory };

  const module = await SQLiteESMFactory({
    locateFile: (path: string) =>
      path.endsWith(".wasm") ? waSqliteWasmUrl : path,
  });
  const rc = module.ccall("core_init", "number", ["string"], [""]);
  if (rc !== SQLite.SQLITE_OK) {
    setStatus(status, `core_init failed (code ${rc})`, "error");
    return;
  }

  const sqlite3 = SQLite.Factory(module);
  const db = await sqlite3.open_v2(":memory:");

  async function runSql(sql: string) {
    const lines: string[] = [];
    await sqlite3.exec(db, sql, (row, columns) => {
      lines.push(columns.join(" | "));
      lines.push(
        row.map((c) => (c === null ? "NULL" : String(c))).join(" | "),
      );
      lines.push("");
    });
    return lines.join("\n").trimEnd();
  }

  setStatus(status, "Ready (in-memory DB, SpatiaLite registered).", "ready");
  runBtn.disabled = false;

  runBtn.addEventListener("click", async () => {
    runBtn.disabled = true;
    clearOutput(output);
    try {
      setOutputResult(output, await runSql(getSql()));
    } catch (e) {
      setOutputError(output, e instanceof Error ? e.message : String(e));
    } finally {
      runBtn.disabled = false;
    }
  });

  setOutputResult(output, await runSql(getSql()));
}

main().catch((e) => {
  const st = document.getElementById("status");
  const out = document.getElementById("output");
  if (st) setStatus(st, "Failed to start", "error");
  if (out) setOutputError(out, e instanceof Error ? e.message : String(e));
});
