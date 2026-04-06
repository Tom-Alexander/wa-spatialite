import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import javascript from "highlight.js/lib/languages/javascript";
import "highlight.js/styles/atom-one-dark.css";
import readmeMarkdown from "../README.md?raw";
import { marked } from "marked";

hljs.registerLanguage("bash", bash);
hljs.registerLanguage("javascript", javascript);

function highlightReadmeCode(host: HTMLElement): void {
  host.querySelectorAll<HTMLElement>("pre code").forEach((el) => {
    hljs.highlightElement(el);
  });
}

export function renderReadme(): void {
  const host = document.getElementById("readme-content");
  if (!host) return;
  const body = readmeMarkdown.replace(/^#\s+[^\n]+\n+/, "");
  host.innerHTML = marked.parse(body) as string;
  highlightReadmeCode(host);
}
