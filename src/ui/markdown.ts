// Markdown уроков → HTML. Тексты курса наши, поэтому HTML внутри разрешён.
import { marked } from "marked";

marked.setOptions({ gfm: true, breaks: false });

export function md(text: string): string {
  return marked.parse(text, { async: false });
}

export function mdInline(text: string): string {
  return marked.parseInline(text, { async: false });
}
