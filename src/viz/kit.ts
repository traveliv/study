// Общие детали визуализаций: SVG, кнопки, ползунки, пошаговый проигрыватель.
import { h, type Child } from "../ui/dom.ts";
import { md, mdInline } from "../ui/markdown.ts";

const SVG_NS = "http://www.w3.org/2000/svg";

type SvgAttrs = Record<string, string | number | boolean | null | undefined | ((e: Event) => void)>;

/** SVG-элемент: svg("rect", { x: 0, y: 0, width: 10 }, ...дети). */
export function svg(tag: string, attrs: SvgAttrs = {}, ...children: (Node | string | null | undefined | false)[]): SVGElement {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2).toLowerCase(), value as EventListener);
    else if (key === "text") el.textContent = String(value);
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    el.append(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return el;
}

/** Холст SVG с viewBox, который тянется по ширине. */
export function canvas(width: number, height: number, cls = ""): SVGSVGElement {
  return svg("svg", {
    viewBox: `0 0 ${width} ${height}`,
    class: `viz-svg ${cls}`.trim(),
    preserveAspectRatio: "xMidYMid meet",
  }) as SVGSVGElement;
}

export function text(x: number, y: number, value: string | number, attrs: SvgAttrs = {}): SVGElement {
  return svg("text", { x, y, "text-anchor": "middle", "dominant-baseline": "central", ...attrs }, String(value));
}

export function button(label: string, onClick: () => void, cls = "secondary small"): HTMLButtonElement {
  const b = h("button", { class: cls, type: "button" }, label);
  b.addEventListener("click", onClick);
  return b;
}

export function slider(
  label: string,
  opts: { min: number; max: number; step?: number; value: number; format?: (v: number) => string },
  onInput: (v: number) => void,
): { el: HTMLElement; set: (v: number) => void; get: () => number } {
  const input = h("input", { type: "range", min: opts.min, max: opts.max, step: opts.step ?? 1, value: opts.value });
  const out = h("span", { class: "viz-slider-value" });
  const fmt = opts.format ?? ((v: number) => String(v));
  const update = () => {
    const v = Number(input.value);
    out.textContent = fmt(v);
    onInput(v);
  };
  input.addEventListener("input", update);
  out.textContent = fmt(opts.value);
  return {
    el: h("label", { class: "viz-slider" }, h("span", { class: "viz-slider-label" }, label), input, out),
    set: (v: number) => {
      input.value = String(v);
      out.textContent = fmt(v);
    },
    get: () => Number(input.value),
  };
}

export function select<T extends string>(
  label: string,
  options: { value: T; label: string }[],
  value: T,
  onChange: (v: T) => void,
): HTMLElement {
  const sel = h(
    "select",
    {},
    options.map((o) => {
      const opt = h("option", { value: o.value }, o.label);
      if (o.value === value) opt.selected = true;
      return opt;
    }),
  );
  sel.addEventListener("change", () => onChange(sel.value as T));
  return h("label", { class: "viz-select" }, label ? h("span", {}, label) : null, sel);
}

export function toggle(label: string, value: boolean, onChange: (v: boolean) => void): HTMLElement {
  const box = h("input", { type: "checkbox" });
  box.checked = value;
  box.addEventListener("change", () => onChange(box.checked));
  return h("label", { class: "viz-toggle" }, box, " ", label);
}

export function textInput(value: string, onInput: (v: string) => void, attrs: Record<string, unknown> = {}): HTMLInputElement {
  const input = h("input", { type: "text", value, spellcheck: "false", class: "viz-input", ...attrs });
  input.addEventListener("input", () => onInput(input.value));
  return input;
}

export function row(...children: Child[]): HTMLElement {
  return h("div", { class: "viz-row" }, ...children);
}

export function caption(markdown: string): HTMLElement {
  return h("div", { class: "viz-caption md", html: md(markdown) });
}

export function inline(markdown: string): HTMLElement {
  return h("span", { html: mdInline(markdown) });
}

/**
 * Пошаговый проигрыватель: кнопки «в начало», «назад», «вперёд», «играть» и счётчик.
 * render(i) рисует кадр i. Возвращает панель управления и метод для перезапуска с новыми кадрами.
 */
export function stepper(opts: {
  count: number;
  render: (i: number) => void;
  speed?: number; // мс на кадр
  start?: number;
}): { el: HTMLElement; reset: (count: number, start?: number) => void; go: (i: number) => void; current: () => number } {
  let count = opts.count;
  let i = Math.min(opts.start ?? 0, Math.max(0, count - 1));
  let timer: ReturnType<typeof setInterval> | null = null;
  let speed = opts.speed ?? 900;
  const counter = h("span", { class: "viz-counter" });
  const first = button("⏮", () => go(0));
  const prev = button("◀ Шаг", () => go(i - 1));
  const next = button("Шаг ▶", () => go(i + 1), "primary small");
  const play = button("▶ Играть", () => (timer ? stop() : start()));
  const last = button("⏭", () => go(count - 1));
  const speedSel = select(
    "",
    [
      { value: "1600", label: "медленно" },
      { value: "900", label: "обычно" },
      { value: "350", label: "быстро" },
    ],
    String(speed) === "1600" || String(speed) === "350" ? String(speed) : "900",
    (v) => {
      speed = Number(v);
      if (timer) {
        stop();
        start();
      }
    },
  );

  function go(n: number) {
    i = Math.max(0, Math.min(count - 1, n));
    counter.textContent = `${i + 1} / ${count}`;
    first.disabled = prev.disabled = i === 0;
    next.disabled = last.disabled = i >= count - 1;
    opts.render(i);
    if (i >= count - 1) stop();
  }
  function start() {
    if (i >= count - 1) go(0);
    play.textContent = "⏸ Пауза";
    timer = setInterval(() => go(i + 1), speed);
  }
  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
    play.textContent = "▶ Играть";
  }
  const el = h("div", { class: "viz-controls" }, first, prev, next, last, play, speedSel, counter);
  // Не даём таймеру жить после ухода со страницы
  const observer = new MutationObserver(() => {
    if (!el.isConnected && timer) stop();
  });
  queueMicrotask(() => observer.observe(document.body, { childList: true, subtree: true }));
  queueMicrotask(() => go(i));
  return {
    el,
    reset(n: number, startAt = 0) {
      stop();
      count = Math.max(1, n);
      go(startAt);
    },
    go,
    current: () => i,
  };
}

/** Детерминированный генератор случайных чисел: одинаковая картинка при каждом открытии. */
export function rng(seed = 42): () => number {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    return x / 2 ** 32;
  };
}

export const COLORS = {
  accent: "var(--accent)",
  accentSoft: "var(--accent-soft)",
  ink: "var(--ink)",
  muted: "var(--muted)",
  line: "var(--line)",
  paper: "var(--paper)",
  warn: "#d99a1e",
  warnSoft: "var(--warn-soft)",
  bad: "var(--bad)",
  badSoft: "var(--bad-soft)",
  blue: "#3a6fb0",
  blueSoft: "#e4eefb",
  violet: "#7a4fb0",
  violetSoft: "#efe7fa",
};

/** Палитра для серий и участников схем. */
export const SERIES = ["#2f6f5e", "#3a6fb0", "#c2702a", "#7a4fb0", "#b0413e", "#5a8f29", "#8a6a14", "#2a8a9a"];

export function fmtNumber(n: number, digits = 2): string {
  if (!Number.isFinite(n)) return n > 0 ? "∞" : n < 0 ? "−∞" : "—";
  const abs = Math.abs(n);
  if (abs !== 0 && (abs >= 1e15 || abs < 1e-4)) return n.toExponential(digits).replace("e+", "·10^").replace("e-", "·10^-");
  const rounded = Number(n.toFixed(digits));
  return rounded.toLocaleString("ru-RU", { maximumFractionDigits: digits });
}
