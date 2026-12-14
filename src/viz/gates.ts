// Логические схемы: вентили, сумматоры, защёлка, мультиплексор.
// Входы переключаются щелчком, провода с единицей подсвечиваются.
import { h } from "../ui/dom.ts";
import { button, canvas, svg, text } from "./kit.ts";

type GateType = "AND" | "OR" | "NOT" | "XOR" | "NAND" | "NOR";
type P = Record<string, unknown>;

interface InNode { id: string; kind: "in"; x: number; y: number; label: string }
interface GateNode { id: string; kind: "gate"; type: GateType; x: number; y: number; from: string[]; wires?: (number | [number, number][])[] }
interface OutNode { id: string; kind: "out"; x: number; y: number; label: string; from: [string]; wires?: (number | [number, number][])[] }
type Node = InNode | GateNode | OutNode;

interface Preset { height: number; nodes: Node[]; init?: Record<string, number>; table?: boolean; note?: (v: Record<string, number>) => string }

const FN: Record<GateType, (a: number[]) => number> = {
  AND: (a) => (a.every(Boolean) ? 1 : 0),
  OR: (a) => (a.some(Boolean) ? 1 : 0),
  NOT: (a) => (a[0] ? 0 : 1),
  XOR: (a) => a.reduce((x, y) => x ^ y, 0),
  NAND: (a) => (a.every(Boolean) ? 0 : 1),
  NOR: (a) => (a.some(Boolean) ? 0 : 1),
};

const DESCRIPTION: Record<GateType, string> = {
  AND: "И: единица, только если на обоих входах единицы.",
  OR: "ИЛИ: единица, если хотя бы на одном входе единица.",
  NOT: "НЕ: переворачивает сигнал.",
  XOR: "Исключающее ИЛИ: единица, если входы разные.",
  NAND: "И-НЕ: противоположность И. Из одних NAND можно собрать любую схему.",
  NOR: "ИЛИ-НЕ: противоположность ИЛИ.",
};

function presets(gate: GateType): Record<string, Preset> {
  return {
    gate: {
      height: 200,
      table: true,
      nodes:
        gate === "NOT"
          ? [
              { id: "A", kind: "in", x: 30, y: 100, label: "A" },
              { id: "g", kind: "gate", type: "NOT", x: 260, y: 100, from: ["A"] },
              { id: "Q", kind: "out", x: 480, y: 100, label: "Q", from: ["g"] },
            ]
          : [
              { id: "A", kind: "in", x: 30, y: 60, label: "A" },
              { id: "B", kind: "in", x: 30, y: 140, label: "B" },
              { id: "g", kind: "gate", type: gate, x: 260, y: 100, from: ["A", "B"] },
              { id: "Q", kind: "out", x: 480, y: 100, label: "Q", from: ["g"] },
            ],
    },
    "half-adder": {
      height: 260,
      table: true,
      nodes: [
        { id: "A", kind: "in", x: 30, y: 70, label: "A" },
        { id: "B", kind: "in", x: 30, y: 190, label: "B" },
        { id: "x", kind: "gate", type: "XOR", x: 280, y: 80, from: ["A", "B"], wires: [150, 190] },
        { id: "a", kind: "gate", type: "AND", x: 280, y: 200, from: ["A", "B"], wires: [130, 210] },
        { id: "S", kind: "out", x: 500, y: 80, label: "S (сумма)", from: ["x"] },
        { id: "C", kind: "out", x: 500, y: 200, label: "C (перенос)", from: ["a"] },
      ],
      note: (v) => `${v.A} + ${v.B} = ${v.C}${v.S} в двоичной (${v.A + v.B} в десятичной)`,
    },
    "full-adder": {
      height: 310,
      table: true,
      nodes: [
        { id: "A", kind: "in", x: 20, y: 60, label: "A" },
        { id: "B", kind: "in", x: 20, y: 140, label: "B" },
        { id: "Cin", kind: "in", x: 20, y: 270, label: "Cвх" },
        { id: "x1", kind: "gate", type: "XOR", x: 200, y: 70, from: ["A", "B"], wires: [140, 165] },
        { id: "a1", kind: "gate", type: "AND", x: 200, y: 180, from: ["A", "B"], wires: [115, 150] },
        { id: "x2", kind: "gate", type: "XOR", x: 380, y: 90, from: ["x1", "Cin"], wires: [320, 345] },
        { id: "a2", kind: "gate", type: "AND", x: 380, y: 235, from: ["x1", "Cin"], wires: [300, 355] },
        { id: "o", kind: "gate", type: "OR", x: 490, y: 215, from: ["a1", "a2"], wires: [472, 466] },
        { id: "S", kind: "out", x: 600, y: 90, label: "S", from: ["x2"] },
        { id: "Cout", kind: "out", x: 600, y: 215, label: "Cвых", from: ["o"] },
      ],
      note: (v) => `${v.A} + ${v.B} + ${v.Cin} = ${v.Cout}${v.S}₂ = ${v.A + v.B + v.Cin}`,
    },
    latch: {
      height: 300,
      init: { g1: 0, g2: 1 },
      nodes: [
        { id: "R", kind: "in", x: 30, y: 70, label: "R (сброс)" },
        { id: "S", kind: "in", x: 30, y: 230, label: "S (запись)" },
        {
          id: "g1", kind: "gate", type: "NOR", x: 300, y: 80, from: ["R", "g2"],
          wires: [200, [[420, 220], [420, 175], [250, 175], [250, 90]]],
        },
        {
          id: "g2", kind: "gate", type: "NOR", x: 300, y: 220, from: ["g1", "S"],
          wires: [[[400, 80], [400, 125], [270, 125], [270, 210]], 200],
        },
        { id: "Q", kind: "out", x: 520, y: 80, label: "Q", from: ["g1"] },
        { id: "nQ", kind: "out", x: 520, y: 220, label: "не Q", from: ["g2"] },
      ],
      note: (v) =>
        v.S && v.R
          ? "S и R одновременно: оба выхода 0. Это запрещённое состояние: после снятия сигналов неизвестно, что запомнится."
          : v.S
            ? "S = 1: защёлка записывает единицу. Отпустите S, и Q останется 1."
            : v.R
              ? "R = 1: защёлка сбрасывается в ноль."
              : `S = R = 0: защёлка хранит то, что было записано раньше: Q = ${v.g1}. Это один бит памяти.`,
    },
    mux: {
      height: 330,
      table: true,
      nodes: [
        { id: "A", kind: "in", x: 20, y: 60, label: "A" },
        { id: "B", kind: "in", x: 20, y: 190, label: "B" },
        { id: "Sel", kind: "in", x: 20, y: 290, label: "Выбор" },
        { id: "n", kind: "gate", type: "NOT", x: 160, y: 290, from: ["Sel"], wires: [130] },
        { id: "a1", kind: "gate", type: "AND", x: 300, y: 80, from: ["A", "n"], wires: [200, 240] },
        { id: "a2", kind: "gate", type: "AND", x: 300, y: 210, from: ["B", "Sel"], wires: [210, 115] },
        { id: "o", kind: "gate", type: "OR", x: 440, y: 145, from: ["a1", "a2"], wires: [400, 410] },
        { id: "Q", kind: "out", x: 570, y: 145, label: "Q", from: ["o"] },
      ],
      note: (v) => `Выбор = ${v.Sel}: на выход проходит ${v.Sel ? "B" : "A"} = ${v.Q}.`,
    },
  };
}

// Геометрия вентилей: ширина 60, высота 40, центр по y
function gateBody(type: GateType, x: number, y: number, on: boolean): { el: SVGElement; ins: [number, number][]; out: [number, number] } {
  const cls = `gate-body${on ? " on" : ""}`;
  const parts: SVGElement[] = [];
  const orPath = (dx: number) => `M ${x + dx} ${y - 20} Q ${x + dx + 12} ${y} ${x + dx} ${y + 20} Q ${x + dx + 38} ${y + 20} ${x + dx + 52} ${y} Q ${x + dx + 38} ${y - 20} ${x + dx} ${y - 20} Z`;
  let out: [number, number];
  let ins: [number, number][] = [
    [x, y - 10],
    [x, y + 10],
  ];
  let stubTo = x + 2;
  switch (type) {
    case "AND":
    case "NAND":
      parts.push(svg("path", { d: `M ${x} ${y - 20} H ${x + 30} A 20 20 0 0 1 ${x + 30} ${y + 20} H ${x} Z`, class: cls }));
      out = type === "AND" ? [x + 50, y] : [x + 58, y];
      if (type === "NAND") parts.push(svg("circle", { cx: x + 54, cy: y, r: 4, class: cls }));
      break;
    case "OR":
    case "NOR":
      parts.push(svg("path", { d: orPath(0), class: cls }));
      out = type === "OR" ? [x + 52, y] : [x + 60, y];
      if (type === "NOR") parts.push(svg("circle", { cx: x + 56, cy: y, r: 4, class: cls }));
      stubTo = x + 5;
      break;
    case "XOR":
      parts.push(svg("path", { d: `M ${x} ${y - 20} Q ${x + 12} ${y} ${x} ${y + 20}`, class: "gate-back" }));
      parts.push(svg("path", { d: orPath(6), class: cls }));
      out = [x + 58, y];
      stubTo = x + 5;
      break;
    case "NOT":
      parts.push(svg("path", { d: `M ${x + 4} ${y - 16} L ${x + 38} ${y} L ${x + 4} ${y + 16} Z`, class: cls }));
      parts.push(svg("circle", { cx: x + 42, cy: y, r: 4, class: cls }));
      out = [x + 46, y];
      ins = [[x, y]];
      stubTo = x + 4;
      break;
  }
  const labelX = type === "NOT" ? x + 17 : type === "XOR" ? x + 30 : x + 24;
  parts.push(text(labelX, y, type, { class: "gate-label" }));
  const stubs = ins.map(([ix, iy]) => svg("line", { x1: ix, y1: iy, x2: stubTo, y2: iy, class: "gate-stub" }));
  return { el: svg("g", {}, ...stubs, ...parts), ins, out };
}

export function gatesWidget(p: P): HTMLElement {
  const preset = String(p.preset);
  let gate = (String(p.gate ?? "AND").toUpperCase() as GateType) || "AND";
  if (preset === "adder4") return adder4();

  const root = h("div", { class: "viz-gates" });
  let inputs: Record<string, number> = {};
  let state: Record<string, number> = {};

  function current(): Preset {
    return presets(gate)[preset];
  }

  function evaluate(pr: Preset, ins: Record<string, number>, prev: Record<string, number>): Record<string, number> {
    const v: Record<string, number> = { ...(pr.init ?? {}), ...prev, ...ins };
    for (let iter = 0; iter < 20; iter++) {
      let changed = false;
      for (const n of pr.nodes) {
        if (n.kind === "in") continue;
        const val = n.kind === "gate" ? FN[n.type](n.from.map((f) => v[f] ?? 0)) : v[n.from[0]] ?? 0;
        if (v[n.id] !== val) {
          v[n.id] = val;
          changed = true;
        }
      }
      if (!changed) break;
    }
    return v;
  }

  function reset() {
    const pr = current();
    inputs = Object.fromEntries(pr.nodes.filter((n) => n.kind === "in").map((n) => [n.id, 0]));
    state = evaluate(pr, inputs, pr.init ?? {});
  }

  function draw() {
    const pr = current();
    state = evaluate(pr, inputs, state);
    const W = 680;
    const svgEl = canvas(W, pr.height, "gates");
    const geo: Record<string, { out: [number, number]; ins: [number, number][] }> = {};
    const bodies: SVGElement[] = [];
    for (const n of pr.nodes) {
      if (n.kind === "in") {
        const on = state[n.id] === 1;
        const g = svg(
          "g",
          {
            class: `gate-input${on ? " on" : ""}`,
            onclick: () => {
              inputs[n.id] = inputs[n.id] ? 0 : 1;
              draw();
            },
          },
          svg("rect", { x: n.x, y: n.y - 16, width: 58, height: 32, rx: 16 }),
          svg("circle", { cx: on ? n.x + 42 : n.x + 16, cy: n.y, r: 11, class: "knob" }),
          text(on ? n.x + 42 : n.x + 16, n.y, on ? "1" : "0", { class: "knob-text" }),
          text(n.x + 29, n.y - 26, n.label, { class: "gate-io-label" }),
        );
        bodies.push(g);
        geo[n.id] = { out: [n.x + 58, n.y], ins: [] };
      } else if (n.kind === "gate") {
        const b = gateBody(n.type, n.x, n.y, state[n.id] === 1);
        bodies.push(b.el);
        geo[n.id] = { out: b.out, ins: b.ins };
      } else {
        const on = state[n.id] === 1;
        bodies.push(
          svg(
            "g",
            { class: `gate-output${on ? " on" : ""}` },
            svg("circle", { cx: n.x + 14, cy: n.y, r: 14 }),
            text(n.x + 14, n.y, on ? "1" : "0", { class: "lamp-text" }),
            text(n.x + 34, n.y, n.label, { class: "gate-io-label", "text-anchor": "start" }),
          ),
        );
        geo[n.id] = { out: [n.x + 28, n.y], ins: [[n.x, n.y]] };
      }
    }
    // Провода
    const fanout: Record<string, number> = {};
    for (const n of pr.nodes) if (n.kind !== "in") for (const f of n.from) fanout[f] = (fanout[f] ?? 0) + 1;
    const wires: SVGElement[] = [];
    const dots: SVGElement[] = [];
    for (const n of pr.nodes) {
      if (n.kind === "in") continue;
      n.from.forEach((src, k) => {
        const [sx, sy] = geo[src].out;
        const [tx, ty] = geo[n.id].ins[k];
        const spec = n.wires?.[k];
        let pts: [number, number][];
        if (Array.isArray(spec)) pts = [[sx, sy], ...spec, [tx, ty]];
        else {
          const mid = typeof spec === "number" ? spec : (sx + tx) / 2;
          pts = [[sx, sy], [mid, sy], [mid, ty], [tx, ty]];
          if (fanout[src] > 1) dots.push(svg("circle", { cx: mid, cy: sy, r: 3.5, class: `wire-dot${state[src] ? " on" : ""}` }));
        }
        wires.push(svg("polyline", { points: pts.map((pt) => pt.join(",")).join(" "), class: `wire${state[src] ? " on" : ""}` }));
      });
    }
    svgEl.append(...wires, ...dots, ...bodies);

    const parts: HTMLElement[] = [];
    if (preset === "gate") {
      parts.push(
        h(
          "div",
          { class: "viz-controls" },
          (["AND", "OR", "NOT", "XOR", "NAND", "NOR"] as GateType[]).map((g) =>
            button(g, () => {
              gate = g;
              reset();
              draw();
            }, g === gate ? "primary small" : "secondary small"),
          ),
        ),
      );
    }
    parts.push(h("div", { class: "gates-stage" }, svgEl));
    const noteText = pr.note ? pr.note(state) : preset === "gate" ? DESCRIPTION[gate] : "";
    if (noteText) parts.push(h("div", { class: "viz-note" }, noteText));
    if (pr.table) parts.push(truthTable(pr));
    parts.push(h("div", { class: "note" }, "Щёлкайте по входам слева, чтобы переключать 0 и 1."));
    root.replaceChildren(...parts);
  }

  function truthTable(pr: Preset): HTMLElement {
    const ins = pr.nodes.filter((n) => n.kind === "in");
    const outs = pr.nodes.filter((n) => n.kind === "out");
    const rows: HTMLElement[] = [];
    for (let mask = 0; mask < 2 ** ins.length; mask++) {
      const combo: Record<string, number> = {};
      ins.forEach((n, i) => (combo[n.id] = (mask >> (ins.length - 1 - i)) & 1));
      const v = evaluate(pr, combo, {});
      const active = ins.every((n) => combo[n.id] === inputs[n.id]);
      const tr = h(
        "tr",
        { class: active ? "active" : "" },
        ins.map((n) => h("td", {}, String(combo[n.id]))),
        outs.map((n) => h("td", { class: `out${v[n.id] ? " one" : ""}` }, String(v[n.id]))),
      );
      tr.addEventListener("click", () => {
        inputs = combo;
        draw();
      });
      rows.push(tr);
    }
    return h(
      "table",
      { class: "truth" },
      h("thead", {}, h("tr", {}, ins.map((n) => h("th", {}, (n as InNode).label)), outs.map((n) => h("th", { class: "out" }, (n as OutNode).label)))),
      h("tbody", {}, rows),
    );
  }

  reset();
  draw();
  return root;
}

// 4-битный сумматор: четыре полных сумматора, перенос бежит справа налево
function adder4(): HTMLElement {
  const root = h("div", { class: "viz-gates" });
  let a = [0, 1, 1, 0]; // a[0] — младший бит
  let b = [0, 1, 0, 1];

  function draw() {
    const svgEl = canvas(680, 300, "gates");
    const carries = [0];
    const sums: number[] = [];
    for (let i = 0; i < 4; i++) {
      const s = a[i] + b[i] + carries[i];
      sums.push(s & 1);
      carries.push(s >> 1);
    }
    for (let i = 0; i < 4; i++) {
      const x = 500 - i * 150;
      const toggleBit = (arr: number[], label: string, bx: number) => {
        const on = arr[i] === 1;
        return svg(
          "g",
          {
            class: `gate-input${on ? " on" : ""}`,
            onclick: () => {
              arr[i] ^= 1;
              draw();
            },
          },
          svg("rect", { x: bx, y: 20, width: 40, height: 32, rx: 10 }),
          text(bx + 20, 36, on ? "1" : "0", { class: "knob-text big" }),
          text(bx + 20, 10, `${label}${i}`, { class: "gate-io-label" }),
        );
      };
      svgEl.append(
        svg("line", { x1: x + 25, y1: 52, x2: x + 25, y2: 110, class: `wire${a[i] ? " on" : ""}` }),
        svg("line", { x1: x + 75, y1: 52, x2: x + 75, y2: 110, class: `wire${b[i] ? " on" : ""}` }),
        toggleBit(a, "A", x + 5),
        toggleBit(b, "B", x + 55),
        svg("rect", { x, y: 110, width: 100, height: 70, rx: 8, class: "adder-box" }),
        text(x + 50, 132, "полный", { class: "gate-label" }),
        text(x + 50, 150, "сумматор", { class: "gate-label" }),
        text(x + 50, 168, `${a[i]}+${b[i]}+${carries[i]}`, { class: "gate-label strong" }),
        svg("line", { x1: x + 50, y1: 180, x2: x + 50, y2: 225, class: `wire${sums[i] ? " on" : ""}` }),
        svg("circle", { cx: x + 50, cy: 245, r: 18, class: `lamp${sums[i] ? " on" : ""}` }),
        text(x + 50, 245, String(sums[i]), { class: "lamp-text" }),
        text(x + 50, 282, `S${i}`, { class: "gate-io-label" }),
        // перенос в следующий разряд (влево)
        svg("polyline", { points: `${x},${150} ${x - 50},${150}`, class: `wire carry${carries[i + 1] ? " on" : ""}` }),
      );
      if (i === 0) svgEl.append(svg("polyline", { points: `${x + 140},150 ${x + 100},150`, class: "wire" }), text(x + 160, 150, "0", { class: "gate-io-label" }));
    }
    svgEl.append(
      svg("circle", { cx: 30, cy: 245, r: 18, class: `lamp${carries[4] ? " on warn" : ""}` }),
      text(30, 245, String(carries[4]), { class: "lamp-text" }),
      text(30, 282, "перенос", { class: "gate-io-label" }),
      svg("polyline", { points: `50,150 30,150 30,227`, class: `wire${carries[4] ? " on" : ""}` }),
    );
    const num = (arr: number[]) => arr.reduce((acc, bit, i) => acc + bit * 2 ** i, 0);
    const bin = (arr: number[]) => [...arr].reverse().join("");
    const total = num(a) + num(b);
    root.replaceChildren(
      h("div", { class: "gates-stage" }, svgEl),
      h(
        "div",
        { class: "viz-note" },
        `${bin(a)} + ${bin(b)} = ${carries[4]}${bin(sums)}  →  ${num(a)} + ${num(b)} = ${total}` +
          (carries[4] ? `. В 4 бита не влезло: остался перенос, а в разрядах ${num(sums)}. Это переполнение.` : ""),
      ),
      h("div", { class: "note" }, "Щёлкайте по битам A и B. Перенос (зелёный провод слева) бежит от младшего разряда к старшему, как при сложении столбиком."),
    );
  }
  draw();
  return root;
}
