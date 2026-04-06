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

export function parseBenchmarkComparisonRows(
  data: BenchmarkJson,
): { title: string; waMs: number; pgMs: number }[] {
  const titles = layoutGroupTitles(data.layout);
  const { benchmarks } = data;
  const rows: { title: string; waMs: number; pgMs: number }[] = [];
  for (let i = 0; i < titles.length; i++) {
    const wa = benchmarks[i * 2]?.runs[0]?.stats?.avg;
    const pg = benchmarks[i * 2 + 1]?.runs[0]?.stats?.avg;
    if (typeof wa !== "number" || typeof pg !== "number") {
      continue;
    }
    rows.push({
      title: titles[i]!,
      waMs: wa / 1e6,
      pgMs: pg / 1e6,
    });
  }
  return rows;
}

function axisLabel(title: string): string {
  return title.length > 40 ? `${title.slice(0, 38)}…` : title;
}

export function renderBenchmarkComparisonChart(
  canvas: HTMLCanvasElement,
  rows: { title: string; waMs: number; pgMs: number }[],
  context: BenchmarkJson["context"],
): Chart {
  const titleLines = ["Benchmark (mean / iter, ms)"];

  const options: ChartOptions<"bar"> = {
    indexAxis: "y",
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      title: {
        display: true,
        text: titleLines,
        color: "#111",
        font: { size: 13, weight: "bold" },
        padding: { bottom: 6 },
      },
      legend: {
        position: "top",
        labels: { boxWidth: 14, font: { size: 11 } },
      },
      tooltip: {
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
        title: { display: true, text: "ms", font: { size: 11 } },
        ticks: { font: { size: 10 } },
        grid: { color: "#e8eaef" },
      },
      y: {
        ticks: { font: { size: 10 }, autoSkip: false },
        grid: { display: false },
      },
    },
  };

  return new Chart(canvas, {
    type: "bar",
    data: {
      labels: rows.map((r) => axisLabel(r.title)),
      datasets: [
        {
          label: "wa-spatialite",
          data: rows.map((r) => r.waMs),
          backgroundColor: "#1e3a5f",
          borderColor: "#152a45",
          borderWidth: 1,
          borderRadius: 4,
        },
        {
          label: "PGlite + PostGIS",
          data: rows.map((r) => r.pgMs),
          backgroundColor: "#9a3412",
          borderColor: "#7c2d12",
          borderWidth: 1,
          borderRadius: 4,
        },
      ],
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
