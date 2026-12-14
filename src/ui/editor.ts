// Редактор кода (CodeMirror 6) с подсветкой Python, отступом 4 пробела и Ctrl+Enter
import { indentWithTab } from "@codemirror/commands";
import { python } from "@codemirror/lang-python";
import { indentUnit } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { keymap } from "@codemirror/view";
import { basicSetup, EditorView } from "codemirror";

export interface Editor {
  view: EditorView;
  get(): string;
  set(code: string): void;
}

export function createEditor(
  parent: HTMLElement,
  doc: string,
  opts: { onChange?: (code: string) => void; onRun?: () => void } = {},
): Editor {
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [
        keymap.of([
          { key: "Mod-Enter", run: () => (opts.onRun?.(), true) },
          indentWithTab,
        ]),
        basicSetup,
        python(),
        indentUnit.of("    "),
        EditorState.tabSize.of(4),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) opts.onChange?.(u.state.doc.toString());
        }),
        EditorView.theme({
          "&": { fontSize: "14px", border: "1px solid var(--line)", borderRadius: "6px" },
          ".cm-content": { fontFamily: "var(--mono)" },
          ".cm-gutters": { borderRadius: "6px 0 0 6px" },
        }),
      ],
    }),
  });
  return {
    view,
    get: () => view.state.doc.toString(),
    set: (code: string) => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: code } }),
  };
}
