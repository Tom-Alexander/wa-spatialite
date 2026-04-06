function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function highlightDataCells(line: string): string {
  const esc = escapeHtml(line);
  return esc
    .split(" | ")
    .map((cell) => highlightCell(cell))
    .join('<span class="output-sep"> | </span>');
}

function highlightCell(cell: string): string {
  if (cell === "NULL") {
    return '<span class="output-null">NULL</span>';
  }
  if (/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(cell)) {
    return `<span class="output-number">${cell}</span>`;
  }
  if (
    (cell.startsWith("'") && cell.endsWith("'") && cell.length >= 2) ||
    (cell.startsWith('"') && cell.endsWith('"') && cell.length >= 2)
  ) {
    return `<span class="output-string">${cell}</span>`;
  }
  return cell;
}

function formatResultBlocks(text: string): string {
  const blocks = text.split(/\n\n+/);
  const html: string[] = [];
  for (const block of blocks) {
    const lines = block.split("\n");
    if (lines.length === 0 || (lines.length === 1 && lines[0] === "")) {
      continue;
    }
    html.push('<div class="output-block">');
    const header = lines[0] ?? "";
    html.push(
      `<div class="output-line output-header">${escapeHtml(header)}</div>`,
    );
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (line === undefined || line === "") {
        continue;
      }
      html.push(
        `<div class="output-line output-data">${highlightDataCells(line)}</div>`,
      );
    }
    html.push("</div>");
  }
  return html.join("");
}

export function setOutputResult(el: HTMLElement, text: string): void {
  const trimmed = text.trimEnd();
  if (!trimmed) {
    el.innerHTML =
      '<div class="output-body"><span class="output-empty">No rows.</span></div>';
    return;
  }
  el.innerHTML = `<div class="output-body">${formatResultBlocks(trimmed)}</div>`;
}

export function setOutputError(el: HTMLElement, message: string): void {
  el.innerHTML = `<div class="output-body output-error-msg">${escapeHtml(message)}</div>`;
}

export function clearOutput(el: HTMLElement): void {
  el.textContent = "";
}
