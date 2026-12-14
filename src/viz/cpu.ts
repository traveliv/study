// Учебный процессор: память, регистры, цикл «выборка → декодирование → исполнение»
import { h } from "../ui/dom.ts";
import { AsmError, assemble, disasm, MEM_SIZE, OUT_ADDR, trace, type Assembled, type CpuState } from "./cpu-core.ts";
import { button, stepper } from "./kit.ts";

type P = Record<string, unknown>;

export function cpuWidget(p: P): HTMLElement {
  let source = String(p.program).replace(/\n$/, "");
  let asm: Assembled;
  let frames: CpuState[] = [];
  let stopped = "";

  const memGrid = h("div", { class: "cpu-mem" });
  const regs = h("div", { class: "cpu-regs" });
  const phases = h("div", { class: "cpu-phases" });
  const note = h("div", { class: "viz-note" });
  const outEl = h("div", { class: "cpu-out" });
  const editor = h("textarea", { class: "cpu-src", rows: Math.min(16, source.split("\n").length + 1), spellcheck: "false" });
  editor.value = source;
  const editorErr = h("div", { class: "check-fail", hidden: true });

  function load(): boolean {
    try {
      asm = assemble(source);
    } catch (e) {
      editorErr.hidden = false;
      editorErr.textContent = e instanceof AsmError ? e.message : String(e);
      return false;
    }
    editorErr.hidden = true;
    const t = trace(asm, Number(p.speed ?? 400));
    frames = t.frames;
    stopped = t.stopped;
    return true;
  }

  function render(i: number) {
    const s = frames[i];
    memGrid.replaceChildren();
    for (let addr = 0; addr < MEM_SIZE; addr++) {
      const v = s.mem[addr];
      const kind = addr === OUT_ADDR ? "port" : asm.kinds[addr];
      const cls = ["cpu-cell", kind];
      if (addr === s.pc && !s.halted) cls.push("pc");
      if (s.read === addr) cls.push("read");
      if (s.write === addr) cls.push("write");
      memGrid.append(
        h(
          "div",
          { class: cls.join(" "), title: asm.lines[addr] ?? "" },
          h("span", { class: "cpu-addr" }, String(addr)),
          h("span", { class: "cpu-val" }, addr === OUT_ADDR ? "вывод" : String(v)),
          h("span", { class: "cpu-bin" }, v.toString(2).padStart(8, "0")),
          h("span", { class: "cpu-asm" }, addr === OUT_ADDR ? "" : kind === "data" ? `данные` : kind === "code" ? disasm(v) : ""),
        ),
      );
    }
    const op = s.ir >> 5;
    regs.replaceChildren(
      reg("PC", String(s.pc), "адрес следующей команды", s.phase === "fetch" || (s.phase === "execute" && /JMP|JZ|JN/.test(s.note) && /переход/.test(s.note))),
      h(
        "div",
        { class: `cpu-reg${s.phase === "fetch" || s.phase === "decode" ? " hot" : ""}` },
        h("span", { class: "cpu-reg-name" }, "IR"),
        h("span", { class: "cpu-reg-val" }, h("span", { class: "ir-op" }, (op >>> 0).toString(2).padStart(3, "0")), h("span", { class: "ir-arg" }, (s.ir & 31).toString(2).padStart(5, "0"))),
        h("span", { class: "note" }, `команда: ${disasm(s.ir)}`),
      ),
      reg("A", `${s.a}`, `${s.a.toString(2).padStart(8, "0")}${s.a >= 128 ? ` · со знаком ${s.a - 256}` : ""}`, s.phase === "execute" && /A =|A \(/.test(s.note)),
      reg("Флаги", `Z=${s.a === 0 ? 1 : 0} N=${s.a >= 128 ? 1 : 0}`, "ноль · отрицательное", false),
    );
    phases.replaceChildren(
      ...(["fetch", "decode", "execute"] as const).map((ph, k) =>
        h("span", { class: `cpu-phase${s.phase === ph && i > 0 ? " on" : ""}` }, ["1. Выборка", "2. Декодирование", "3. Исполнение"][k]),
      ),
    );
    let text = s.note;
    if (i === frames.length - 1 && stopped === "limit") text += " Программа не остановилась за отведённое число шагов: похоже на бесконечный цикл.";
    note.textContent = text;
    outEl.replaceChildren(h("span", { class: "label" }, "Экран"), s.out.length ? h("code", {}, s.out.join("  ")) : h("span", { class: "note" }, "пока пусто"));
  }

  function reg(name: string, value: string, hint: string, hot: boolean) {
    return h("div", { class: `cpu-reg${hot ? " hot" : ""}` }, h("span", { class: "cpu-reg-name" }, name), h("span", { class: "cpu-reg-val" }, value), h("span", { class: "note" }, hint));
  }

  load();
  const player = stepper({ count: frames.length, render, speed: 700 });
  const reload = button("Собрать и загрузить", () => {
    source = editor.value;
    if (load()) player.reset(frames.length);
  }, "primary small");
  const details = h(
    "details",
    { class: "cpu-editor" },
    h("summary", {}, "Программа на ассемблере (можно менять)"),
    editor,
    h("div", { class: "toolbar" }, reload, h("span", { class: "note" }, "Команды: HLT, LDA, STA, ADD, SUB, JMP, JZ, JN, DATA. Метки — слово с двоеточием. OUT = ячейка 31.")),
    editorErr,
  );
  return h(
    "div",
    { class: "viz-cpu" },
    h("div", { class: "cpu-layout" }, h("div", {}, h("div", { class: "label" }, "Память: 32 ячейки"), memGrid), h("div", {}, h("div", { class: "label" }, "Процессор"), phases, regs, outEl)),
    note,
    player.el,
    details,
  );
}
