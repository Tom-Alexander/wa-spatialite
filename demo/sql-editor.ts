import { SQLite, sql } from "@codemirror/lang-sql";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";
import { EditorView, basicSetup } from "codemirror";

/** Higher-contrast dark theme: Atom One Dark–inspired, tuned for legibility on #282c34. */
const sqlHighlightStyle = HighlightStyle.define(
  [
    { tag: tags.keyword, color: "#e0a8f8", fontWeight: "bold" },
    { tag: [tags.lineComment, tags.blockComment], color: "#8b94a8", fontStyle: "italic" },
    { tag: tags.string, color: "#b4d98c" },
    { tag: tags.number, color: "#e6b673" },
    { tag: [tags.bool, tags.null], color: "#5eeef4" },
    { tag: tags.typeName, color: "#f0d88c" },
    { tag: tags.name, color: "#d8dce6" },
    { tag: tags.standard(tags.name), color: "#f0d88c" },
    { tag: tags.operator, color: "#6bd9e8" },
    { tag: tags.punctuation, color: "#9aa3b8" },
    { tag: [tags.paren, tags.brace, tags.squareBracket], color: "#c4c9d4" },
    { tag: tags.special(tags.string), color: "#b4d98c" },
    { tag: tags.special(tags.name), color: "#7ec4ff" },
  ],
  { themeType: "dark" },
);

const editorTheme = EditorView.theme({
  "&": {
    fontSize: "0.85rem",
    lineHeight: "1.5",
    border: "none",
    borderRadius: "6px",
    backgroundColor: "#282c34",
    color: "#d8dce6",
    boxShadow: "4px 6px 0px 0px #bfa9ff",
    marginBottom: "calc(0.65rem + 6px)",
    marginRight: "4px",
  },
  ".cm-scroller": {
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
    minHeight: "7rem",
    overflow: "auto",
  },
  ".cm-content": {
    caretColor: "#7ec4ff",
    color: "#d8dce6",
  },
  ".cm-cursor, .cm-dropCursor": {
    borderLeftColor: "#7ec4ff",
  },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground": {
    backgroundColor: "#3e4451",
  },
  ".cm-activeLine": {
    backgroundColor: "#2c313a",
  },
  ".cm-gutters": {
    backgroundColor: "#21252b",
    color: "#8b94a8",
    border: "none",
    borderTopLeftRadius: "6px",
    borderBottomLeftRadius: "6px",
  },
  ".cm-activeLineGutter": {
    backgroundColor: "#2c313a",
  },
  ".cm-lineNumbers .cm-gutterElement": {
    padding: "0 0.35rem 0 0.5rem",
    minWidth: "1.75rem",
  },
  ".cm-foldGutter .cm-gutterElement": {
    padding: "0 0.15rem",
    color: "#8b94a8",
  },
  ".cm-tooltip": {
    backgroundColor: "#21252b",
    color: "#d8dce6",
    border: "1px solid #3e4451",
  },
  ".cm-tooltip.cm-tooltip-autocomplete ul li[aria-selected]": {
    backgroundColor: "#2c313a",
    color: "#d8dce6",
  },
  ".cm-panels": {
    backgroundColor: "#21252b",
    color: "#d8dce6",
  },
  ".cm-panels-bottom": {
    borderTop: "1px solid #3e4451",
  },
  ".cm-search input": {
    backgroundColor: "#282c34",
    color: "#d8dce6",
    border: "1px solid #3e4451",
  },
  ".cm-button": {
    backgroundColor: "#3e4451",
    color: "#d8dce6",
  },
});

export function createSqlEditor(
  parent: HTMLElement,
  doc: string,
): { getSql: () => string } {
  const view = new EditorView({
    doc,
    extensions: [
      basicSetup,
      sql({ dialect: SQLite }),
      syntaxHighlighting(sqlHighlightStyle),
      editorTheme,
      EditorView.contentAttributes.of({ spellcheck: "false" }),
      EditorView.lineWrapping,
    ],
    parent,
  });
  return {
    getSql: () => view.state.doc.toString(),
  };
}
