// Подсветка кода без редактора (для примеров и сравнений с JS)
import { classHighlighter, highlightTree } from "@lezer/highlight";
import { parser as jsParser } from "@lezer/javascript";
import { parser as pyParser } from "@lezer/python";
import { h } from "./dom.ts";

const JS = ["js", "javascript", "jsx", "mjs"];
const TS = ["ts", "typescript", "tsx"];

function parserFor(lang: string) {
  if (lang === "python" || lang === "py") return pyParser;
  if (JS.includes(lang)) return jsParser.configure({ dialect: "jsx" });
  if (TS.includes(lang)) return jsParser.configure({ dialect: "ts jsx" });
  return null;
}

export function highlight(code: string, lang: string): HTMLElement {
  const codeEl = h("code");
  const parser = parserFor(lang);
  if (!parser) {
    codeEl.textContent = code;
  } else {
    const tree = parser.parse(code);
    let pos = 0;
    highlightTree(tree, classHighlighter, (from, to, classes) => {
      if (from > pos) codeEl.append(code.slice(pos, from));
      codeEl.append(h("span", { class: classes }, code.slice(from, to)));
      pos = to;
    });
    if (pos < code.length) codeEl.append(code.slice(pos));
  }
  return h("pre", { class: `code lang-${lang || "text"}` }, codeEl);
}
