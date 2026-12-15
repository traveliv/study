// Блоки урока: текст, код с запуском, Python рядом с JS, разбор по шагам, врезки, задачи
import type { Block } from "../course/parse.ts";
import { saveCode } from "../game/progress.ts";
import { python } from "../python/client.ts";
import { clear, h } from "./dom.ts";
import { renderExercise, renderResult } from "./exercises.ts";
import { highlight } from "./highlight.ts";
import { md } from "./markdown.ts";
import { renderViz } from "../viz/index.ts";

const CALLOUT_TITLE = { trap: "Ловушка", note: "Заметка", tip: "Совет", mission: "В нашем проекте", lab: "На вашем компьютере", think: "Подумайте" } as const;

export function renderBlocks(blocks: Block[]): HTMLElement[] {
  return blocks.map(renderBlock);
}

function renderBlock(block: Block): HTMLElement {
  switch (block.kind) {
    case "md":
      return h("div", { class: "md", html: md(block.text) });
    case "code":
      return codeBlock(block.lang, block.code, block.flags);
    case "vs":
      return h(
        "div",
        { class: "vs" },
        h(
          "div",
          { class: "vs-panes" },
          h("div", { class: "vs-pane" }, h("div", { class: "label" }, "Python"), highlight(stripStatic(block.python), "python")),
          h("div", { class: "vs-pane" }, h("div", { class: "label" }, "JavaScript"), highlight(block.js, "js")),
        ),
        block.note ? h("div", { class: "md vs-note", html: md(block.note) }) : null,
      );
    case "walk":
      return h(
        "div",
        { class: "walk" },
        h("div", { class: "label" }, "Что здесь происходит"),
        h(
          "table",
          {},
          block.steps.map((step) =>
            h("tr", {}, h("td", { class: "walk-code" }, highlight(step.code, "python")), h("td", { class: "md", html: md(step.note) })),
          ),
        ),
      );
    case "callout":
      // «Подумайте»: вопрос виден сразу, ответ раскрывается по щелчку — сначала ответить себе самой
      if (block.type === "think")
        return h(
          "details",
          { class: "callout callout-think" },
          h("summary", {}, h("span", { class: "callout-title" }, "Подумайте"), h("span", { class: "md think-q", html: md(block.title) })),
          h("div", { class: "think-answer" }, renderBlocks(block.blocks)),
        );
      return h(
        "aside",
        { class: `callout callout-${block.type}` },
        h("div", { class: "callout-title" }, block.title || CALLOUT_TITLE[block.type]),
        renderBlocks(block.blocks),
      );
    case "viz":
      return renderViz(block.widget, block.title, block.caption, block.params);
    case "exercise":
      return renderExercise(block.exercise);
  }
}

/** Первая строка «# static» в Python-части сравнения — служебная, ученице её не показываем. */
function stripStatic(code: string) {
  return code.replace(/^\s*#\s*static[^\n]*\n/, "");
}

function codeBlock(lang: string, code: string, flags: string[]): HTMLElement {
  const isPython = lang === "python" || lang === "py";
  const pre = highlight(code, isPython ? "python" : lang);
  if (!isPython || flags.includes("static")) {
    const shell = ["bash", "sh", "shell", "console", "powershell", "ps", "cmd"].includes(lang);
    const label = shell ? (lang === "powershell" || lang === "ps" ? "PowerShell" : lang === "cmd" ? "Командная строка Windows" : "терминал") : lang;
    return h("div", { class: `codeblock${shell ? " terminal" : ""}` }, lang && !isPython ? h("div", { class: "lang" }, label) : null, pre);
  }
  const output = h("div", { class: "ex-result" });
  const runBtn = h("button", { class: "secondary small" }, "▶ Запустить");
  runBtn.addEventListener("click", async () => {
    runBtn.disabled = true;
    clear(output);
    output.append(h("p", { class: "note" }, "Запускаем…"));
    const result = await python.run(code, "", { django: flags.includes("django") });
    runBtn.disabled = false;
    renderResult(output, result, { checked: false });
  });
  const sandbox = h("button", { class: "link small" }, "Открыть в песочнице");
  sandbox.addEventListener("click", () => {
    saveCode("sandbox", code);
    saveCode("sandbox:django", flags.includes("django") ? "1" : "");
    location.hash = "#/sandbox";
  });
  return h("div", { class: "codeblock runnable" }, pre, h("div", { class: "toolbar" }, runBtn, sandbox), output);
}
