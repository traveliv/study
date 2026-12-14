// Общие визуализации: калькулятор, график, схема обмена сообщениями, стек вызовов, столбики
import { h } from "../ui/dom.ts";
import { mdInline } from "../ui/markdown.ts";
import { canvas, fmtNumber, SERIES, slider, stepper, svg, text, toggle } from "./kit.ts";
import { fmtDuration } from "./systems.ts";

type P = Record<string, unknown>;
type Obj = Record<string, unknown>;

// ───────────────────────── форматирование величин ─────────────────────────

export function formatValue(v: number, format: string, unit: string, digits = 2): string {
  if (!Number.isFinite(v)) return "—";
  const smart = (x: number) => {
    const a = Math.abs(x);
    return fmtNumber(x, a >= 100 ? 0 : a >= 10 ? Math.min(digits, 1) : digits);
  };
  const scaled = (steps: [number, string][]) => {
    const abs = Math.abs(v);
    for (const [size, name] of steps) if (abs >= size) return `${smart(v / size)} ${name}`;
    return `${smart(v)} ${steps[steps.length - 1][1]}`;
  };
  switch (format) {
    case "bytes":
      return scaled([
        [1e15, "ПБ"],
        [1e12, "ТБ"],
        [1e9, "ГБ"],
        [1e6, "МБ"],
        [1e3, "КБ"],
        [1, "Б"],
      ]);
    case "bits":
      return scaled([
        [1e12, "Тбит/с"],
        [1e9, "Гбит/с"],
        [1e6, "Мбит/с"],
        [1e3, "Кбит/с"],
        [1, "бит/с"],
      ]);
    case "count":
      return scaled([
        [1e9, "млрд"],
        [1e6, "млн"],
        [1e3, "тыс."],
        [1, ""],
      ]).trim() + (unit ? ` ${unit}` : "");
    case "time": // секунды
      if (Math.abs(v) < 1) return fmtDuration(v * 1e9);
      return scaled([
        [365 * 86400, "лет"],
        [86400, "дн."],
        [3600, "ч"],
        [60, "мин"],
        [1, "с"],
      ]);
    case "percent":
      return `${fmtNumber(v * 100, digits)}%`;
    default:
      return `${fmtNumber(v, digits)}${unit ? ` ${unit}` : ""}`;
  }
}

function compile(expr: string, names: string[]): (...args: number[]) => number {
  // eslint-disable-next-line no-new-func
  return new Function(...names, `with (Math) { return (${expr}); }`) as (...args: number[]) => number;
}

// ───────────────────────── calc ─────────────────────────

export function calcWidget(p: P): HTMLElement {
  const inputs = (p.inputs as Obj[]).map((x) => ({
    id: String(x.id),
    label: String(x.label ?? x.id),
    value: Number(x.value),
    min: Number(x.min ?? 0),
    max: Number(x.max ?? Number(x.value) * 10),
    step: Number(x.step ?? 1),
    unit: String(x.unit ?? ""),
    log: Boolean(x.log),
    format: String(x.format ?? ""),
  }));
  const outputs = (p.outputs as Obj[]).map((x) => ({
    id: x.id ? String(x.id) : "",
    label: String(x.label ?? ""),
    expr: String(x.expr),
    unit: String(x.unit ?? ""),
    format: String(x.format ?? ""),
    digits: Number(x.digits ?? 2),
    main: Boolean(x.main),
  }));
  const values: Record<string, number> = Object.fromEntries(inputs.map((i) => [i.id, i.value]));
  const outEl = h("div", { class: "calc-outputs" });
  const fns = outputs.map((o, k) => compile(o.expr, [...inputs.map((i) => i.id), ...outputs.slice(0, k).filter((x) => x.id).map((x) => x.id)]));

  function recompute() {
    const ctx: Record<string, number> = { ...values };
    outEl.replaceChildren(
      ...outputs.map((o, k) => {
        let v: number;
        try {
          const args = [...inputs.map((i) => ctx[i.id]), ...outputs.slice(0, k).filter((x) => x.id).map((x) => ctx[x.id])];
          v = Number(fns[k](...args));
        } catch {
          v = NaN;
        }
        if (o.id) ctx[o.id] = v;
        return h("div", { class: `calc-out${o.main ? " main" : ""}` }, h("div", { class: "calc-out-label" }, o.label), h("div", { class: "calc-out-value" }, formatValue(v, o.format, o.unit, o.digits)));
      }),
    );
  }

  const inEls = inputs.map((inp) => {
    const toPos = (v: number) => (inp.log ? Math.log10(Math.max(v, inp.min || 1e-9)) : v);
    const fromPos = (pos: number) => (inp.log ? Math.round(10 ** pos * 1000) / 1000 : pos);
    const fmt = (v: number) => (inp.format ? formatValue(v, inp.format, inp.unit) : `${fmtNumber(v)}${inp.unit ? " " + inp.unit : ""}`);
    const s = slider(
      inp.label,
      {
        min: toPos(inp.min || (inp.log ? 1 : 0)),
        max: toPos(inp.max),
        step: inp.log ? 0.01 : inp.step,
        value: toPos(inp.value),
        format: (pos) => fmt(fromPos(pos)),
      },
      (pos) => {
        values[inp.id] = fromPos(pos);
        recompute();
      },
    );
    return s.el;
  });
  recompute();
  return h(
    "div",
    { class: "viz-calc" },
    h("div", { class: "calc-inputs" }, inEls),
    outEl,
    p.note ? h("div", { class: "note md", html: mdInline(String(p.note)) }) : null,
  );
}

// ───────────────────────── plot ─────────────────────────

function niceTicks(min: number, max: number, count = 5): number[] {
  const span = max - min || 1;
  const step0 = span / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => span / s <= count) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(+v.toPrecision(10));
  return out;
}

export function plotWidget(p: P): HTMLElement {
  const fns = (p.functions as Obj[]).map((f, i) => ({ label: String(f.label ?? f.expr), fn: compile(String(f.expr), ["x"]), color: String(f.color ?? SERIES[i % SERIES.length]) }));
  const [x0, x1] = p.x as number[];
  let logY = Boolean(p.log);
  const points = ((p.points as Obj[] | undefined) ?? []).map((pt) => ({ x: Number(pt.x), y: Number(pt.y), label: pt.label ? String(pt.label) : "" }));
  let marker = p.marker !== undefined ? Number(p.marker) : null;
  const stage = h("div");
  const readout = h("div", { class: "plot-readout" });
  const W = 680;
  const H = 320;
  const L = 64;
  const R = 16;
  const T = 16;
  const B = 44;

  function render() {
    const N = 240;
    const series = fns.map((f) =>
      Array.from({ length: N + 1 }, (_, i) => {
        const x = x0 + ((x1 - x0) * i) / N;
        let y: number;
        try {
          y = Number(f.fn(x));
        } catch {
          y = NaN;
        }
        return { x, y };
      }),
    );
    let [y0, y1] = (p.y as number[] | undefined) ?? [0, 0];
    if (!p.y) {
      const all = series.flat().map((d) => d.y).concat(points.map((d) => d.y)).filter((y) => Number.isFinite(y) && (!logY || y > 0));
      y0 = logY ? Math.min(...all) : Math.min(0, ...all);
      y1 = Math.max(...all);
    }
    if (logY) {
      y0 = Math.max(y0, 1e-12);
      y0 = 10 ** Math.floor(Math.log10(y0));
      y1 = 10 ** Math.ceil(Math.log10(y1));
    }
    const sx = (x: number) => L + ((x - x0) / (x1 - x0)) * (W - L - R);
    const sy = (y: number) => {
      const t = logY ? (Math.log10(Math.max(y, 1e-300)) - Math.log10(y0)) / (Math.log10(y1) - Math.log10(y0)) : (y - y0) / (y1 - y0 || 1);
      return T + (1 - t) * (H - T - B);
    };
    const c = canvas(W, H, "plot");
    // сетка и оси
    const yt = logY ? Array.from({ length: Math.round(Math.log10(y1) - Math.log10(y0)) + 1 }, (_, i) => y0 * 10 ** i) : niceTicks(y0, y1);
    for (const v of yt) {
      c.append(svg("line", { x1: L, x2: W - R, y1: sy(v), y2: sy(v), class: "grid" }));
      c.append(text(L - 8, sy(v), fmtNumber(v, 2), { "text-anchor": "end", class: "axis-label" }));
    }
    for (const v of niceTicks(x0, x1, 6)) {
      c.append(svg("line", { x1: sx(v), x2: sx(v), y1: T, y2: H - B, class: "grid" }));
      c.append(text(sx(v), H - B + 16, fmtNumber(v, 2), { class: "axis-label" }));
    }
    c.append(svg("line", { x1: L, x2: W - R, y1: H - B, y2: H - B, class: "axis" }), svg("line", { x1: L, x2: L, y1: T, y2: H - B, class: "axis" }));
    if (p.xLabel) c.append(text((L + W - R) / 2, H - 8, String(p.xLabel), { class: "axis-title" }));
    if (p.yLabel) c.append(text(14, (T + H - B) / 2, String(p.yLabel), { class: "axis-title", transform: `rotate(-90 14 ${(T + H - B) / 2})` }));
    // кривые (обрезаем по области)
    c.append(svg("clipPath", { id: "plot-clip" }, svg("rect", { x: L, y: T, width: W - L - R, height: H - T - B })));
    const g = svg("g", { "clip-path": "url(#plot-clip)" });
    series.forEach((pts, i) => {
      let d = "";
      let pen = false;
      for (const pt of pts) {
        if (!Number.isFinite(pt.y) || (logY && pt.y <= 0)) {
          pen = false;
          continue;
        }
        const Y = Math.max(-1000, Math.min(H + 1000, sy(pt.y)));
        d += `${pen ? "L" : "M"} ${sx(pt.x).toFixed(1)} ${Y.toFixed(1)} `;
        pen = true;
      }
      g.append(svg("path", { d, class: "plot-line", stroke: fns[i].color }));
    });
    for (const pt of points) {
      g.append(svg("circle", { cx: sx(pt.x), cy: sy(pt.y), r: 4, class: "plot-point" }));
      if (pt.label) g.append(text(sx(pt.x) + 6, sy(pt.y) - 10, pt.label, { "text-anchor": "start", class: "axis-label" }));
    }
    if (marker !== null) g.append(svg("line", { x1: sx(marker), x2: sx(marker), y1: T, y2: H - B, class: "plot-marker" }));
    c.append(g);
    // легенда
    fns.forEach((f, i) => {
      c.append(svg("rect", { x: L + 12, y: T + 8 + i * 20, width: 14, height: 4, fill: f.color }));
      c.append(text(L + 32, T + 10 + i * 20, f.label, { "text-anchor": "start", class: "axis-label strong" }));
    });
    stage.replaceChildren(c);
    if (marker !== null) {
      const m = marker;
      readout.replaceChildren(
        h("span", { class: "note" }, `${p.xLabel ?? "x"} = ${fmtNumber(m)}:`),
        ...fns.map((f) => {
          let v = NaN;
          try {
            v = Number(f.fn(m));
          } catch {
            /* пусто */
          }
          return h("span", { class: "plot-read" }, h("span", { class: "dot", style: `background:${f.color}` }), ` ${f.label}: `, h("b", {}, fmtNumber(v)));
        }),
      );
    }
  }
  const controls: HTMLElement[] = [];
  if (marker !== null) {
    controls.push(
      slider(String(p.xLabel ?? "x"), { min: x0, max: x1, step: (x1 - x0) / 200, value: marker, format: (v) => fmtNumber(v) }, (v) => {
        marker = v;
        render();
      }).el,
    );
  }
  if (p.logToggle)
    controls.push(
      toggle("логарифмическая шкала", logY, (v) => {
        logY = v;
        render();
      }),
    );
  render();
  return h("div", { class: "viz-plot" }, stage, readout, controls.length ? h("div", { class: "viz-controls" }, controls) : null);
}

// ───────────────────────── sequence ─────────────────────────

export function sequenceWidget(p: P): HTMLElement {
  const actors = (p.actors as unknown[]).map(String);
  const steps = (p.steps as Obj[]).map((s) => ({
    from: s.from !== undefined ? String(s.from) : null,
    to: s.to !== undefined ? String(s.to) : null,
    over: s.over !== undefined ? String(s.over) : null,
    label: String(s.label ?? ""),
    note: String(s.note ?? ""),
    dashed: Boolean(s.dashed),
    lost: Boolean(s.lost),
  }));
  const W = 680;
  const colW = (W - 40) / actors.length;
  const ax = (name: string) => 20 + colW * (actors.indexOf(name) + 0.5);
  const rowH = 44;
  const H = 70 + steps.length * rowH + 20;
  const stage = h("div", { class: "seq-stage" });
  const note = h("div", { class: "viz-note md" });

  function render(k: number) {
    // k = сколько шагов показано
    const c = canvas(W, H, "seq");
    c.append(svg("defs", {}, svg("marker", { id: "seq-arrow", viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" }, svg("path", { d: "M 0 0 L 10 5 L 0 10 z", class: "seq-arrowhead" }))));
    actors.forEach((a, i) => {
      const x = ax(a);
      c.append(svg("line", { x1: x, y1: 46, x2: x, y2: H - 10, class: "seq-life" }));
      c.append(svg("rect", { x: x - colW / 2 + 8, y: 8, width: colW - 16, height: 36, rx: 8, class: "seq-actor", fill: SERIES[i % SERIES.length] }));
      c.append(text(x, 26, a, { class: "seq-actor-name" }));
    });
    steps.forEach((s, i) => {
      if (i >= k) return;
      const y = 74 + i * rowH;
      const current = i === k - 1;
      const cls = `seq-msg${current ? " current" : ""}${s.dashed ? " dashed" : ""}`;
      if (s.over) {
        const names = s.over.split(",").map((x) => x.trim());
        const xs = names.map(ax);
        const x1 = Math.min(...xs) - colW / 2 + 16;
        const x2 = Math.max(...xs) + colW / 2 - 16;
        c.append(svg("rect", { x: x1, y: y - 14, width: x2 - x1, height: 28, rx: 6, class: `seq-note${current ? " current" : ""}` }));
        c.append(text((x1 + x2) / 2, y, s.label || s.note.slice(0, 60), { class: "seq-note-text" }));
        return;
      }
      const x1 = ax(s.from!);
      const x2 = ax(s.to!);
      if (x1 === x2) {
        c.append(svg("path", { d: `M ${x1} ${y - 8} h 40 v 16 h -38`, class: cls, "marker-end": "url(#seq-arrow)" }));
        c.append(text(x1 + 48, y, s.label, { "text-anchor": "start", class: `seq-label${current ? " current" : ""}` }));
        return;
      }
      const end = s.lost ? x1 + (x2 - x1) * 0.6 : x2 - Math.sign(x2 - x1) * 3;
      c.append(svg("line", { x1, y1: y, x2: end, y2: y, class: cls, "marker-end": s.lost ? undefined : "url(#seq-arrow)" }));
      if (s.lost) c.append(text(end, y, "✕", { class: "seq-lost" }));
      c.append(text((x1 + x2) / 2, y - 12, s.label, { class: `seq-label${current ? " current" : ""}` }));
    });
    stage.replaceChildren(c);
    const cur = steps[k - 1];
    note.innerHTML = k === 0 ? "Нажимайте «Шаг ▶», чтобы пройти обмен по шагам." : mdInline(cur.note || cur.label);
  }
  const player = stepper({ count: steps.length + 1, render, speed: 1100 });
  return h("div", { class: "viz-seq" }, stage, note, player.el);
}

// ───────────────────────── stack ─────────────────────────

export function stackWidget(p: P): HTMLElement {
  const frames = (p.frames as Obj[]).map((f) => ({
    note: String(f.note ?? ""),
    stack: ((f.stack as Obj[] | undefined) ?? []).map((fr) => ({ fn: String(fr.fn), vars: (fr.vars as Obj | undefined) ?? {} })),
    out: f.out !== undefined ? String(f.out) : "",
  }));
  const stage = h("div", { class: "stack-stage" });
  const note = h("div", { class: "viz-note md" });
  function render(i: number) {
    const f = frames[i];
    const prev = frames[i - 1];
    stage.replaceChildren(
      h(
        "div",
        { class: "stack-col" },
        h("div", { class: "label" }, p.label ? `${String(p.label)} (вершина сверху)` : "Стек вызовов (вершина сверху)"),
        ...[...f.stack].reverse().map((fr, k) =>
          h(
            "div",
            { class: `stack-frame${k === 0 ? " top" : ""}${prev && f.stack.length > prev.stack.length && k === 0 ? " pushed" : ""}` },
            h("div", { class: "stack-fn" }, fr.fn),
            h("div", { class: "stack-vars" }, Object.entries(fr.vars).map(([k2, v]) => h("span", {}, h("code", {}, `${k2} = ${typeof v === "string" ? v : JSON.stringify(v)}`)))),
          ),
        ),
        f.stack.length ? null : h("div", { class: "note" }, "(стек пуст)"),
      ),
      f.out ? h("div", { class: "stack-out" }, h("div", { class: "label" }, "Вывод"), h("pre", { class: "out" }, f.out)) : "",
    );
    note.innerHTML = mdInline(f.note);
  }
  const player = stepper({ count: frames.length, render, speed: 1000 });
  return h("div", { class: "viz-stack" }, stage, note, player.el);
}

// ───────────────────────── bars ─────────────────────────

export function barsWidget(p: P): HTMLElement {
  const items = (p.items as Obj[]).map((x) => ({ label: String(x.label), value: Number(x.value), note: x.note ? String(x.note) : "", format: String(x.format ?? "") }));
  const log = Boolean(p.log);
  const unit = String(p.unit ?? "");
  const max = Number(p.max ?? Math.max(...items.map((i) => i.value)));
  const min = Math.min(...items.map((i) => i.value).filter((v) => v > 0));
  const scale = (v: number) => (log ? (Math.log10(v) - Math.log10(min) + 0.3) / (Math.log10(max) - Math.log10(min) + 0.3) : v / max);
  return h(
    "div",
    { class: "viz-latency" },
    h(
      "div",
      { class: "latency-list" },
      items.map((it, k) =>
        h(
          "div",
          { class: "latency-row" },
          h("div", { class: "latency-label" }, it.label, it.note ? h("div", { class: "note" }, it.note) : null),
          h("div", { class: "latency-track" }, h("div", { class: "latency-bar", style: `width:${Math.max(1.5, scale(it.value) * 100)}%; background:${SERIES[k % SERIES.length]}` })),
          h("div", { class: "latency-value" }, it.format ? formatValue(it.value, it.format, unit) : `${fmtNumber(it.value)} ${unit}`),
        ),
      ),
    ),
    log ? h("div", { class: "note" }, "Шкала логарифмическая.") : null,
  );
}
