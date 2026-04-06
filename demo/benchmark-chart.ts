import {
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  Legend,
  LinearScale,
  Title,
  Tooltip,
  type ChartOptions,
} from "chart.js";

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Legend, Title, Tooltip);

export type BenchmarkJson = {
  layout: { name: string | null; types: string[] }[];
  context: {
    arch?: string;
    runtime?: string;
    version?: string;
    cpu?: { name?: string; freq?: number };
    now?: number;
  };
  benchmarks: {
    runs: { stats?: { avg: number } }[];
    alias?: string;
  }[];
};

function layoutGroupTitles(layout: BenchmarkJson["layout"]): string[] {
  return layout
    .filter(
      (c) =>
        typeof c.name === "string" &&
        c.name.length > 0 &&
        Array.isArray(c.types) &&
        c.types.includes("g"),
    )
    .map((c) => c.name as string);
}

export type BenchmarkComparisonRow = {
  title: string;
  waMs: number;
  pgMs: number;
  /** Server PostGIS via `pg` (when benchmark included four engines). */
  serverPostgisMs?: number;
  /** Present when benchmark included node-spatialite (native mod_spatialite). */
  nodeMs?: number;
};

export function parseBenchmarkComparisonRows(data: BenchmarkJson): BenchmarkComparisonRow[] {
  const titles = layoutGroupTitles(data.layout);
  const { benchmarks } = data;
  const benchesPerGroup = titles.length > 0 ? benchmarks.length / titles.length : 0;
  if (!Number.isInteger(benchesPerGroup) || benchesPerGroup < 2) {
    return [];
  }
  const rows: BenchmarkComparisonRow[] = [];
  for (let i = 0; i < titles.length; i++) {
    const base = i * benchesPerGroup;
    const wa = benchmarks[base]?.runs[0]?.stats?.avg;
    const pg = benchmarks[base + 1]?.runs[0]?.stats?.avg;
    const serverPg =
      benchesPerGroup >= 4 ? benchmarks[base + 2]?.runs[0]?.stats?.avg : undefined;
    const nodeIdx = benchesPerGroup >= 4 ? base + 3 : base + 2;
    const node =
      benchesPerGroup >= 3 ? benchmarks[nodeIdx]?.runs[0]?.stats?.avg : undefined;
    if (typeof wa !== "number" || typeof pg !== "number") {
      continue;
    }
    const row: BenchmarkComparisonRow = {
      title: titles[i]!,
      waMs: wa / 1e6,
      pgMs: pg / 1e6,
    };
    if (typeof serverPg === "number") {
      row.serverPostgisMs = serverPg / 1e6;
    }
    if (typeof node === "number") {
      row.nodeMs = node / 1e6;
    }
    rows.push(row);
  }
  return rows;
}

function axisLabel(title: string): string {
  return title.length > 40 ? `${title.slice(0, 38)}…` : title;
}

export function renderBenchmarkComparisonChart(
  canvas: HTMLCanvasElement,
  rows: BenchmarkComparisonRow[],
  context: BenchmarkJson["context"],
): Chart {
  const hasServerPostgis = rows.some((r) => r.serverPostgisMs !== undefined);
  const hasNode = rows.some((r) => r.nodeMs !== undefined);
  const titleLines = ["Benchmark (mean / iter, ms)"];

  const fontMono =
    'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

  const fg = "#abb2bf";
  const fgMuted = "#818896";
  const gridColor = "rgba(62, 68, 81, 0.95)";
  const borderSubtle = "#3e4451";

  const options: ChartOptions<"bar"> = {
    indexAxis: "y",
    responsive: true,
    maintainAspectRatio: false,
    color: fg,
    plugins: {
      title: {
        display: true,
        text: titleLines,
        color: fg,
        font: { family: fontMono, size: 12, weight: 600 },
        padding: { bottom: 6 },
      },
      legend: {
        position: "top",
        labels: {
          boxWidth: 14,
          font: { family: fontMono, size: 10 },
          color: fgMuted,
        },
      },
      tooltip: {
        backgroundColor: "#21252b",
        titleColor: fg,
        bodyColor: fgMuted,
        titleFont: { family: fontMono, size: 11 },
        bodyFont: { family: fontMono, size: 11 },
        borderColor: borderSubtle,
        borderWidth: 1,
        callbacks: {
          title: (items) => {
            const i = items[0]?.dataIndex;
            return i !== undefined ? rows[i]!.title : "";
          },
          label: (item) => {
            const v = item.parsed.x;
            return typeof v === "number" ? `${item.dataset.label}: ${v.toFixed(3)} ms` : "";
          },
        },
      },
    },
    scales: {
      x: {
        title: {
          display: true,
          text: "ms",
          font: { family: fontMono, size: 10 },
          color: fgMuted,
        },
        ticks: { font: { family: fontMono, size: 9 }, color: fgMuted },
        grid: { color: gridColor },
      },
      y: {
        ticks: {
          font: { family: fontMono, size: 9 },
          color: fgMuted,
          autoSkip: false,
        },
        grid: { display: false },
      },
    },
  };

  const datasets = [
    {
      label: "wa-spatialite",
      data: rows.map((r) => r.waMs),
      backgroundColor: "#61aeee",
      borderColor: "#528bff",
      borderWidth: 1,
      borderRadius: 4,
    },
    {
      label: "PGlite + PostGIS",
      data: rows.map((r) => r.pgMs),
      backgroundColor: "#c678dd",
      borderColor: "#a855f7",
      borderWidth: 1,
      borderRadius: 4,
    },
  ];
  if (hasServerPostgis) {
    datasets.push({
      label: "PostGIS (node-pg)",
      data: rows.map((r) => r.serverPostgisMs ?? NaN),
      backgroundColor: "#e5c07b",
      borderColor: "#d19a66",
      borderWidth: 1,
      borderRadius: 4,
    });
  }
  if (hasNode) {
    datasets.push({
      label: "node-spatialite (native)",
      data: rows.map((r) => r.nodeMs ?? NaN),
      backgroundColor: "#98c379",
      borderColor: "#7cb342",
      borderWidth: 1,
      borderRadius: 4,
    });
  }

  return new Chart(canvas, {
    type: "bar",
    data: {
      labels: rows.map((r) => axisLabel(r.title)),
      datasets,
    },
    options,
  });
}

export async function loadBenchmarkChart(container: HTMLElement): Promise<void> {
  const res = await fetch("/benchmark-output.json", { cache: "no-store" });
  if (!res.ok) {
    container.replaceChildren();
    const p = document.createElement("p");
    p.className = "benchmark-chart-missing";
    p.textContent =
      "No benchmark data yet. From the repo root run `npm run benchmark`, then refresh (or rebuild the demo so benchmark-output.json is copied into dist).";
    container.append(p);
    return;
  }
  const data = (await res.json()) as BenchmarkJson;
  const rows = parseBenchmarkComparisonRows(data);
  if (!rows.length) {
    container.textContent = "Benchmark JSON contained no comparable rows.";
    return;
  }

  container.replaceChildren();
  const wrap = document.createElement("div");
  wrap.className = "benchmark-chart-canvas-wrap";
  const canvas = document.createElement("canvas");
  wrap.append(canvas);
  container.append(wrap);

  const rowPx = 44;
  const base = 120;
  wrap.style.height = `${Math.min(720, base + rows.length * rowPx)}px`;

  renderBenchmarkComparisonChart(canvas, rows, data.context);
}
