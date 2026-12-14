// Визуализации алгоритмов: сортировки, бинарный поиск, хеш-таблица, куча, дерево поиска,
// графы, таблица динамического программирования, дерево рекурсивных вызовов.
// Расчёты кадров — в algo-core.ts.
import { h } from "../ui/dom.ts";
import { mdInline } from "../ui/markdown.ts";
import { button, canvas, rng, select, stepper, svg, text, textInput, toggle } from "./kit.ts";
import {
  binarySearchFrames,
  bstFrames,
  bstInsert,
  dpFrames,
  GRAPH_ALGOS,
  graphFrames,
  hashFrames,
  heapFrames,
  plural,
  recursionFrames,
  SORTS,
  sortFrames,
  strHash,
  type BstNode,
  type GEdge,
} from "./algo-core.ts";

type P = Record<string, unknown>;
type Obj = Record<string, unknown>;

function noteEl(): HTMLElement {
  return h("div", { class: "viz-note" });
}
function setNote(el: HTMLElement, s: string) {
  el.innerHTML = mdInline(s);
}

// ───────────────────────── sort ─────────────────────────

function makeData(kind: string, n: number, seed: number): number[] {
  const r = rng(seed);
  const base = Array.from({ length: n }, (_, i) => i + 1);
  if (kind === "reversed") return base.reverse();
  if (kind === "nearly") {
    const a = base.slice();
    for (let k = 0; k < Math.max(1, n >> 3); k++) {
      const i = Math.floor(r() * (n - 1));
      [a[i], a[i + 1]] = [a[i + 1], a[i]];
    }
    return a;
  }
  if (kind === "few") return Array.from({ length: n }, () => 1 + Math.floor(r() * 3) * 4);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [base[i], base[j]] = [base[j], base[i]];
  }
  return base;
}

export function sortWidget(p: P): HTMLElement {
  const allowed = ((p.algorithms as string[] | undefined) ?? Object.keys(SORTS)).filter((a) => a in SORTS);
  let algo = String(p.algorithm ?? allowed[0]);
  const n = Number(p.n ?? (p.values as number[] | undefined)?.length ?? 12);
  let seed = 7;
  let kind = String(p.data ?? "random");
  let data = (p.values as number[] | undefined)?.slice() ?? makeData(kind, n, seed);
  const stage = h("div");
  const stats = h("div", { class: "sort-stats" });
  const note = noteEl();
  let frames = sortFrames(algo, data);
  const W = 680;
  const H = 230;

  function draw(i: number) {
    const f = frames[i];
    const max = Math.max(...f.arr, 1);
    const bw = (W - 20) / f.arr.length;
    const c = canvas(W, H, "sort-svg");
    if (f.range) c.append(svg("rect", { x: 10 + f.range[0] * bw, y: 4, width: (f.range[1] - f.range[0] + 1) * bw, height: H - 30, class: "sort-range" }));
    const done = new Set(f.done);
    f.arr.forEach((v, k) => {
      const bh = ((H - 50) * v) / max;
      let cls = "sort-bar";
      if (done.has(k)) cls += " done";
      if (f.cmp?.includes(k)) cls += " cmp";
      if (f.swap?.includes(k) || f.write === k) cls += " swap";
      if (f.pivot === k) cls += " pivot";
      c.append(svg("rect", { x: 10 + k * bw + 2, y: H - 26 - bh, width: bw - 4, height: bh, rx: 3, class: cls }));
      c.append(text(10 + k * bw + bw / 2, H - 12, v, { class: "sort-val" }));
    });
    stage.replaceChildren(c);
    stats.textContent = `Сравнений: ${f.comparisons} · записей в массив: ${f.writes}`;
    setNote(note, f.note);
  }
  const player = stepper({ count: frames.length, render: draw, speed: 350 });
  function rebuild() {
    frames = sortFrames(algo, data);
    player.reset(frames.length);
  }
  const controls = h(
    "div",
    { class: "viz-controls" },
    allowed.length > 1
      ? select("Алгоритм", allowed.map((a) => ({ value: a, label: SORTS[a] })), algo, (v) => {
          algo = v;
          rebuild();
        })
      : null,
    p.values
      ? null
      : select(
          "Данные",
          [
            { value: "random", label: "случайные" },
            { value: "nearly", label: "почти отсортированные" },
            { value: "reversed", label: "по убыванию" },
            { value: "few", label: "много повторов" },
          ],
          kind,
          (v) => {
            kind = v;
            data = makeData(kind, n, seed);
            rebuild();
          },
        ),
    p.values
      ? null
      : button("Перемешать", () => {
          seed++;
          data = makeData(kind, n, seed);
          rebuild();
        }),
  );
  return h("div", { class: "viz-sort" }, controls, stage, stats, note, player.el);
}

// ───────────────────────── bsearch ─────────────────────────

export function bsearchWidget(p: P): HTMLElement {
  const arr = ((p.values as number[] | undefined) ?? [2, 5, 8, 12, 16, 23, 38, 41, 56, 64, 72, 80, 91, 95, 99, 104]).slice().sort((a, b) => a - b);
  let target = Number(p.target ?? arr[Math.floor(arr.length * 0.7)]);
  const stage = h("div", { class: "bs-row" });
  const stats = h("div", { class: "sort-stats" });
  const note = noteEl();
  let frames = binarySearchFrames(arr, target);
  function draw(i: number) {
    const f = frames[i];
    stage.replaceChildren(
      ...arr.map((v, k) => {
        let cls = "bs-cell";
        if (k < f.lo || k > f.hi) cls += " out";
        if (f.mid === k) cls += " mid";
        if (f.found === k) cls += " found";
        const marks = [k === f.lo && f.lo <= f.hi ? "lo" : "", k === f.mid ? "mid" : "", k === f.hi && f.lo <= f.hi ? "hi" : ""].filter(Boolean).join(" ");
        return h("div", { class: cls }, h("div", { class: "bs-val" }, String(v)), h("div", { class: "bs-idx" }, String(k)), h("div", { class: "bs-mark" }, marks));
      }),
    );
    const linear = arr.findIndex((v) => v >= target);
    const linSteps = linear === -1 ? arr.length : arr[linear] === target ? linear + 1 : linear + 1;
    stats.textContent = `Бинарный поиск: ${f.steps} ${plural(f.steps, "сравнение", "сравнения", "сравнений")}${i === frames.length - 1 ? ` · перебор подряд: ${linSteps}` : ""}`;
    setNote(note, f.note);
  }
  const player = stepper({ count: frames.length, render: draw, speed: 900 });
  const input = textInput(String(target), (v) => {
    const t = Number(v);
    if (v.trim() === "" || !Number.isFinite(t)) return;
    target = t;
    frames = binarySearchFrames(arr, target);
    player.reset(frames.length);
  }, { class: "viz-input short", inputmode: "numeric" });
  const presets = ((p.targets as number[] | undefined) ?? []).map((t) =>
    button(String(t), () => {
      input.value = String(t);
      input.dispatchEvent(new Event("input"));
    }),
  );
  return h("div", { class: "viz-bsearch" }, h("div", { class: "viz-controls" }, h("label", { class: "viz-select" }, h("span", {}, "Ищем"), input), ...presets), stage, stats, note, player.el);
}

// ───────────────────────── hash ─────────────────────────

export function hashWidget(p: P): HTMLElement {
  const keys = ((p.keys as unknown[] | undefined) ?? ["кот", "пёс", "ёж", "лис", "сова", "бобр", "утка", "конь", "волк"]).map(String);
  const size = Number(p.size ?? 8);
  let mode: "chain" | "linear" = p.mode === "linear" ? "linear" : "chain";
  let resize = Boolean(p.resize ?? false);
  const stage = h("div", { class: "hash-table" });
  const stats = h("div", { class: "sort-stats" });
  const note = noteEl();
  let frames = hashFrames(keys, size, mode, resize);
  function draw(i: number) {
    const f = frames[i];
    stage.replaceChildren(
      ...f.slots.map((slot, k) => {
        let cls = "hash-slot";
        if (f.index === k) cls += " target";
        else if (f.probes.includes(k)) cls += " probe";
        return h(
          "div",
          { class: cls },
          h("span", { class: "hash-idx" }, String(k)),
          h(
            "span",
            { class: "hash-chain" },
            ...(slot.length
              ? slot.flatMap((key, j) => [
                  j ? h("span", { class: "hash-arrow" }, "→") : null,
                  h("span", { class: `hash-key${key === f.key && f.index === k ? " new" : ""}` }, key),
                ]).filter((x): x is HTMLElement => x !== null)
              : [h("span", { class: "hash-empty" }, "пусто")]),
          ),
        );
      }),
    );
    stats.textContent = `Ключей: ${f.count} · ячеек: ${f.size} · заполненность: ${(f.count / f.size).toFixed(2)} · коллизий: ${f.collisions}`;
    setNote(note, f.note);
  }
  const player = stepper({ count: frames.length, render: draw, speed: 900 });
  const rebuild = () => {
    frames = hashFrames(keys, size, mode, resize);
    player.reset(frames.length);
  };
  const controls = h(
    "div",
    { class: "viz-controls" },
    select("Коллизии", [{ value: "chain", label: "цепочки" }, { value: "linear", label: "открытая адресация" }], mode, (v) => {
      mode = v as "chain" | "linear";
      rebuild();
    }),
    toggle("расширять при заполненности > 0,75", resize, (v) => {
      resize = v;
      rebuild();
    }),
  );
  const formula = h("div", { class: "viz-caption" }, `Хеш строки: h = h·31 + код символа (как String.hashCode в Java). Ячейка = h mod число ячеек. Например, hash(«${keys[0]}») = ${strHash(keys[0])}.`);
  return h("div", { class: "viz-hash" }, controls, stage, stats, note, player.el, formula);
}

// ───────────────────────── heap ─────────────────────────

function treePos(i: number, W: number): [number, number] {
  const level = Math.floor(Math.log2(i + 1));
  const first = 2 ** level - 1;
  const pos = i - first;
  const count = 2 ** level;
  return [((pos + 0.5) * W) / count, 34 + level * 62];
}

export function heapWidget(p: P): HTMLElement {
  const ops = (p.ops as (number | string)[] | undefined) ?? [5, 3, 8, 1, 9, 2, 7, "pop", "pop"];
  const frames = heapFrames(ops);
  const stage = h("div");
  const arrRow = h("div", { class: "bs-row heap-arr" });
  const outRow = h("div", { class: "sort-stats" });
  const note = noteEl();
  const W = 680;
  function draw(i: number) {
    const f = frames[i];
    const levels = f.arr.length ? Math.floor(Math.log2(f.arr.length)) + 1 : 1;
    const c = canvas(W, 30 + levels * 62, "heap-svg");
    f.arr.forEach((_, k) => {
      if (k === 0) return;
      const [x1, y1] = treePos((k - 1) >> 1, W);
      const [x2, y2] = treePos(k, W);
      c.append(svg("line", { x1, y1, x2, y2, class: "tree-edge" }));
    });
    f.arr.forEach((v, k) => {
      const [x, y] = treePos(k, W);
      c.append(svg("circle", { cx: x, cy: y, r: 20, class: `tree-node${f.hl.includes(k) ? " hl" : ""}${k === 0 ? " root" : ""}` }));
      c.append(text(x, y, v, { class: "tree-label" }));
    });
    if (!f.arr.length) c.append(text(W / 2, 40, "куча пуста", { class: "axis-label" }));
    stage.replaceChildren(c);
    arrRow.replaceChildren(...f.arr.map((v, k) => h("div", { class: `bs-cell${f.hl.includes(k) ? " mid" : ""}` }, h("div", { class: "bs-val" }, String(v)), h("div", { class: "bs-idx" }, String(k)))));
    outRow.textContent = f.out.length ? `Достали: ${f.out.join(", ")}` : "Дети элемента i — в ячейках 2i+1 и 2i+2, родитель — в (i−1)//2.";
    setNote(note, f.note);
  }
  const player = stepper({ count: frames.length, render: draw, speed: 900 });
  return h("div", { class: "viz-heap" }, stage, arrRow, outRow, note, player.el);
}

// ───────────────────────── bst ─────────────────────────

function layoutBst(root: BstNode | null): Map<number, { x: number; depth: number; parent: number | null }> {
  const pos = new Map<number, { x: number; depth: number; parent: number | null }>();
  let idx = 0;
  const walk = (n: BstNode | null, depth: number, parent: number | null) => {
    if (!n) return;
    walk(n.left, depth + 1, n.key);
    pos.set(n.key, { x: idx++, depth, parent });
    walk(n.right, depth + 1, n.key);
  };
  walk(root, 0, null);
  return pos;
}

export function bstWidget(p: P): HTMLElement {
  const base = ((p.values as number[] | undefined) ?? [50, 30, 70, 20, 40, 60, 80, 35, 65]).slice();
  let mode = String(p.mode ?? "insert");
  let sorted = false;
  const stage = h("div");
  const stats = h("div", { class: "sort-stats" });
  const note = noteEl();
  const values = () => (sorted ? base.slice().sort((a, b) => a - b) : base);
  let frames = bstFrames(values(), mode).frames;
  function draw(i: number) {
    const f = frames[i];
    let root: BstNode | null = null;
    for (const k of f.keys) root = bstInsert(root, k);
    const pos = layoutBst(root);
    const depthMax = Math.max(0, ...[...pos.values()].map((v) => v.depth));
    const n = Math.max(pos.size, 1);
    const W = Math.max(680, n * 52);
    const c = canvas(W, 50 + (depthMax + 1) * 58, "bst-svg");
    const X = (x: number) => ((x + 0.5) * W) / n;
    const Y = (d: number) => 30 + d * 58;
    for (const [, v] of pos) {
      if (v.parent === null) continue;
      const pp = pos.get(v.parent)!;
      c.append(svg("line", { x1: X(pp.x), y1: Y(pp.depth), x2: X(v.x), y2: Y(v.depth), class: "tree-edge" }));
    }
    const last = f.path[f.path.length - 1];
    for (const [key, v] of pos) {
      const onPath = f.path.includes(key);
      const ord = f.order.indexOf(key);
      c.append(svg("circle", { cx: X(v.x), cy: Y(v.depth), r: 20, class: `tree-node${onPath ? " hl" : ""}${key === last && mode === "insert" ? " new" : ""}${ord >= 0 ? " visited" : ""}` }));
      c.append(text(X(v.x), Y(v.depth), key, { class: "tree-label" }));
      if (ord >= 0) {
        c.append(svg("circle", { cx: X(v.x) + 18, cy: Y(v.depth) - 18, r: 10, class: "tree-badge" }));
        c.append(text(X(v.x) + 18, Y(v.depth) - 18, ord + 1, { class: "tree-badge-label" }));
      }
    }
    stage.replaceChildren(c);
    stats.textContent = `Ключей: ${pos.size} · высота: ${depthMax + (pos.size ? 1 : 0)}`;
    setNote(note, f.note);
  }
  const player = stepper({ count: frames.length, render: draw, speed: 900 });
  const rebuild = () => {
    frames = bstFrames(values(), mode).frames;
    player.reset(frames.length);
  };
  const controls = h(
    "div",
    { class: "viz-controls" },
    select(
      "Показать",
      [
        { value: "insert", label: "вставку" },
        { value: "inorder", label: "обход in-order" },
        { value: "preorder", label: "обход pre-order" },
        { value: "postorder", label: "обход post-order" },
        { value: "bfs", label: "обход в ширину" },
      ],
      mode,
      (v) => {
        mode = v;
        rebuild();
      },
    ),
    toggle("вставлять по возрастанию", sorted, (v) => {
      sorted = v;
      rebuild();
    }),
  );
  return h("div", { class: "viz-bst" }, controls, stage, stats, note, player.el);
}

// ───────────────────────── graph ─────────────────────────

export function graphWidget(p: P): HTMLElement {
  const nodes = (p.nodes as Obj[]).map((n) => ({ id: String(n.id), x: Number(n.x), y: Number(n.y) }));
  const edges: GEdge[] = (p.edges as Obj[]).map((e) => ({ from: String(e.from), to: String(e.to), w: Number(e.w ?? 1) }));
  const directed = Boolean(p.directed);
  const allowed = ((p.algorithms as string[] | undefined) ?? [String(p.algorithm ?? "bfs")]).filter((a) => a in GRAPH_ALGOS);
  let algo = String(p.algorithm ?? allowed[0]);
  let start = String(p.start ?? nodes[0].id);
  const weighted = p.weights !== undefined ? Boolean(p.weights) : edges.some((e) => e.w !== 1);
  const W = Number(p.width ?? 680);
  const H = Number(p.height ?? 320);
  const stage = h("div");
  const frontier = h("div", { class: "graph-frontier" });
  const note = noteEl();
  const ids = nodes.map((n) => n.id);
  let frames = graphFrames(algo, ids, edges, directed, start);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const label: Record<string, string> = { bfs: "Очередь", dfs: "Стек", dijkstra: "Очередь с приоритетом", topo: "Готовы к выполнению" };
  // Радиус узла растёт с длиной подписи, чтобы длинные имена (program, users) помещались
  const rOf = (id: string) => Math.max(22, Math.round(id.length * 4.6 + 8));

  function draw(i: number) {
    const f = frames[i];
    const c = canvas(W, H, "graph-svg");
    c.append(svg("defs", {}, svg("marker", { id: "g-arrow", viewBox: "0 0 10 10", refX: 10, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" }, svg("path", { d: "M0,0 L10,5 L0,10 z", class: "graph-arrowhead" }))));
    const treeEdge = (a: string, b: string) => f.parent[b] === a || (!directed && f.parent[a] === b);
    for (const e of edges) {
      const a = byId.get(e.from)!;
      const b = byId.get(e.to)!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const ra = rOf(a.id);
      const rb = rOf(b.id);
      const x1 = a.x + (dx / len) * ra;
      const y1 = a.y + (dy / len) * ra;
      const x2 = b.x - (dx / len) * (rb + (directed ? 2 : 0));
      const y2 = b.y - (dy / len) * (rb + (directed ? 2 : 0));
      const active = f.edge && ((f.edge[0] === e.from && f.edge[1] === e.to) || (!directed && f.edge[0] === e.to && f.edge[1] === e.from));
      const cls = `graph-edge${active ? " active" : treeEdge(e.from, e.to) && algo !== "topo" ? " tree" : ""}`;
      c.append(svg("line", { x1, y1, x2, y2, class: cls, "marker-end": directed ? "url(#g-arrow)" : undefined }));
      if (weighted) {
        const mx = (a.x + b.x) / 2 - (dy / len) * 12;
        const my = (a.y + b.y) / 2 + (dx / len) * 12;
        c.append(text(mx, my, e.w, { class: "graph-weight" }));
      }
    }
    const inFrontier = new Set(f.frontier.map((s) => s.split(":")[0]));
    for (const n of nodes) {
      let cls = "graph-node";
      if (f.visited.includes(n.id) || f.order.includes(n.id)) cls += " visited";
      if (inFrontier.has(n.id)) cls += " frontier";
      if (f.current === n.id) cls += " current";
      if (n.id === start && algo !== "topo") cls += " start";
      const r = rOf(n.id);
      c.append(svg("circle", { cx: n.x, cy: n.y, r, class: cls }));
      c.append(text(n.x, n.y, n.id, { class: "graph-label" }));
      if (n.id in f.dist && algo !== "dfs") {
        const d = f.dist[n.id];
        c.append(text(n.x, n.y - r - 11, d === Infinity ? "∞" : d, { class: "graph-dist" }));
      }
    }
    stage.replaceChildren(c);
    frontier.replaceChildren(
      h("span", { class: "graph-frontier-label" }, `${label[algo]}: `),
      h("span", { class: "graph-frontier-items" }, f.frontier.length ? f.frontier.join(", ") : "пусто"),
      h("span", { class: "graph-order" }, f.order.length ? ` · порядок: ${f.order.join(" → ")}` : ""),
    );
    setNote(note, f.note);
  }
  const player = stepper({ count: frames.length, render: draw, speed: 900 });
  const rebuild = () => {
    frames = graphFrames(algo, ids, edges, directed, start);
    player.reset(frames.length);
  };
  const controls = h(
    "div",
    { class: "viz-controls" },
    allowed.length > 1
      ? select("Алгоритм", allowed.map((a) => ({ value: a, label: GRAPH_ALGOS[a] })), algo, (v) => {
          algo = v;
          rebuild();
        })
      : null,
    algo !== "topo" || allowed.length > 1
      ? select("Старт", ids.map((id) => ({ value: id, label: id })), start, (v) => {
          start = v;
          rebuild();
        })
      : null,
  );
  return h("div", { class: "viz-graph" }, controls, stage, frontier, note, player.el);
}

// ───────────────────────── dp ─────────────────────────

export function dpWidget(p: P): HTMLElement {
  const preset = String(p.preset ?? "lcs");
  const res = dpFrames(preset, p);
  const stage = h("div", { class: "dp-wrap" });
  const note = noteEl();
  function draw(i: number) {
    const f = res.frames[i];
    const key = (r: number, c: number) => `${r},${c}`;
    const deps = new Set(f.deps.map(([r, c]) => key(r, c)));
    const path = new Set(f.path.map(([r, c]) => key(r, c)));
    const table = h(
      "table",
      { class: "dp-table" },
      h("tr", {}, h("th", {}, ""), ...res.cols.map((c) => h("th", {}, c === "" ? "∅" : c))),
      ...f.table.map((row, r) =>
        h(
          "tr",
          {},
          h("th", { class: "dp-rowhead" }, res.rows[r] === "" ? "∅" : res.rows[r]),
          ...row.map((v, c) => {
            let cls = "dp-cell";
            if (path.has(key(r, c))) cls += " path";
            if (deps.has(key(r, c))) cls += " dep";
            if (f.cur && f.cur[0] === r && f.cur[1] === c) cls += " cur";
            return h("td", { class: cls }, v === null ? "" : v === Infinity ? "∞" : String(v));
          }),
        ),
      ),
    );
    stage.replaceChildren(table);
    setNote(note, f.note);
  }
  const player = stepper({ count: res.frames.length, render: draw, speed: 350 });
  return h("div", { class: "viz-dp" }, stage, note, player.el);
}

// ───────────────────────── recursion ─────────────────────────

export function recursionWidget(p: P): HTMLElement {
  const fn = String(p.fn ?? "fib");
  const n = Number(p.n ?? 5);
  let memo = Boolean(p.memo ?? false);
  const canMemo = p.memoToggle !== false && fn === "fib";
  const stage = h("div");
  const stats = h("div", { class: "sort-stats" });
  const note = noteEl();
  let frames = recursionFrames(fn, n, memo);
  function draw(i: number) {
    const f = frames[i];
    const all = frames[frames.length - 1].nodes; // окончательная форма дерева: раскладка не прыгает
    const children = new Map<number, number[]>();
    for (const nd of all) if (nd.parent !== null) children.set(nd.parent, [...(children.get(nd.parent) ?? []), nd.id]);
    const xs = new Map<number, number>();
    let leaf = 0;
    const place = (id: number): number => {
      const kids = children.get(id) ?? [];
      const x = kids.length ? kids.map(place).reduce((a, b) => a + b, 0) / kids.length : leaf++;
      xs.set(id, x);
      return x;
    };
    if (all.length) place(0);
    const depth = Math.max(...all.map((x) => x.depth), 0);
    const W = Math.max(680, leaf * 62);
    const c = canvas(W, 44 + (depth + 1) * 64, "rec-svg");
    const X = (x: number) => ((x + 0.5) * W) / Math.max(leaf, 1);
    const Y = (d: number) => 26 + d * 64;
    const shown = new Map(f.nodes.map((x) => [x.id, x]));
    for (const nd of f.nodes) {
      if (nd.parent === null) continue;
      const pp = all[nd.parent];
      c.append(svg("line", { x1: X(xs.get(pp.id)!), y1: Y(pp.depth) + 14, x2: X(xs.get(nd.id)!), y2: Y(nd.depth) - 14, class: "tree-edge" }));
    }
    for (const nd of f.nodes) {
      const x = X(xs.get(nd.id)!);
      const y = Y(nd.depth);
      const s = shown.get(nd.id)!;
      const cls = `rec-node${s.memo ? " memo" : ""}${s.value !== null ? " done" : ""}${f.current === nd.id ? " current" : ""}`;
      c.append(svg("rect", { x: x - 27, y: y - 14, width: 54, height: 28, rx: 8, class: cls }));
      c.append(text(x, y, nd.label, { class: "rec-label" }));
      if (s.value !== null) c.append(text(x, y + 23, `= ${s.value}`, { class: "rec-value" }));
    }
    stage.replaceChildren(c);
    stats.textContent = `Вызовов: ${f.calls}`;
    setNote(note, f.note);
  }
  const player = stepper({ count: frames.length, render: draw, speed: 600 });
  const controls = canMemo
    ? h(
        "div",
        { class: "viz-controls" },
        toggle("запоминать результаты (мемоизация)", memo, (v) => {
          memo = v;
          frames = recursionFrames(fn, n, memo);
          player.reset(frames.length);
        }),
      )
    : null;
  return h("div", { class: "viz-rec" }, controls, stage, stats, note, player.el);
}
