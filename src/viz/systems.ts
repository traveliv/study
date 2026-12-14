// Системные визуализации: задержки, кэш, планировщик, гонка потоков, автомат, виртуальная память
import { h } from "../ui/dom.ts";
import { button, canvas, select, SERIES, stepper, svg, text, textInput, toggle } from "./kit.ts";

type P = Record<string, unknown>;
type Obj = Record<string, unknown>;

// ───────────────────────── latency ─────────────────────────

const DEFAULT_LATENCY: { label: string; ns: number }[] = [
  { label: "Регистр процессора", ns: 0.3 },
  { label: "Кэш L1", ns: 1 },
  { label: "Кэш L2", ns: 4 },
  { label: "Кэш L3", ns: 15 },
  { label: "Оперативная память", ns: 100 },
  { label: "Сжать 1 КБ (быстрым алгоритмом)", ns: 2_000 },
  { label: "Отправить 2 КБ по сети 10 Гбит/с", ns: 1_600 },
  { label: "Прочитать 4 КБ с NVMe SSD", ns: 20_000 },
  { label: "Прочитать 1 МБ подряд из памяти", ns: 50_000 },
  { label: "Сходить по сети внутри дата-центра и обратно", ns: 500_000 },
  { label: "Прочитать 1 МБ подряд с SSD", ns: 1_000_000 },
  { label: "Поиск на жёстком диске (HDD)", ns: 4_000_000 },
  { label: "Москва → Новосибирск → Москва по сети", ns: 60_000_000 },
  { label: "Москва → Калифорния → Москва по сети", ns: 180_000_000 },
];

export function fmtDuration(ns: number): string {
  if (ns < 1000) return `${+ns.toPrecision(3)} нс`;
  if (ns < 1e6) return `${+(ns / 1e3).toPrecision(3)} мкс`;
  if (ns < 1e9) return `${+(ns / 1e6).toPrecision(3)} мс`;
  return `${+(ns / 1e9).toPrecision(3)} с`;
}

function humanDuration(seconds: number): string {
  const units: [number, string][] = [
    [365 * 24 * 3600, "лет"],
    [30 * 24 * 3600, "мес."],
    [24 * 3600, "дн."],
    [3600, "ч"],
    [60, "мин"],
    [1, "с"],
  ];
  for (const [size, name] of units) if (seconds >= size) return `${+(seconds / size).toPrecision(2)} ${name}`;
  return `${+seconds.toPrecision(2)} с`;
}

export function latencyWidget(p: P): HTMLElement {
  const items = (p.items as { label: string; ns: number }[] | undefined) ?? DEFAULT_LATENCY;
  let human = p.human === "on";
  const list = h("div", { class: "latency-list" });
  const maxLog = Math.log10(Math.max(...items.map((i) => i.ns)));
  const minLog = Math.log10(Math.min(...items.map((i) => i.ns))) - 0.3;
  const base = items.find((i) => i.label.includes("L1"))?.ns ?? items[0].ns;
  function render() {
    list.replaceChildren(
      ...items.map((it, k) => {
        const pct = ((Math.log10(it.ns) - minLog) / (maxLog - minLog)) * 100;
        return h(
          "div",
          { class: "latency-row" },
          h("div", { class: "latency-label" }, it.label),
          h("div", { class: "latency-track" }, h("div", { class: "latency-bar", style: `width:${Math.max(2, pct)}%; background:${SERIES[k % SERIES.length]}` })),
          h("div", { class: "latency-value" }, human ? humanDuration(it.ns / base) : fmtDuration(it.ns)),
        );
      }),
    );
  }
  render();
  return h(
    "div",
    { class: "viz-latency" },
    h(
      "div",
      { class: "viz-controls" },
      toggle(`в «человеческом» времени: ${fmtDuration(base)} = 1 секунда`, human, (v) => {
        human = v;
        render();
      }),
    ),
    list,
    h("div", { class: "note" }, "Шкала логарифмическая: каждая следующая отметка — в 10 раз дольше. Цифры порядковые, на вашем железе будут чуть другими."),
  );
}

// ───────────────────────── cache ─────────────────────────

type Policy = "lru" | "fifo" | "lfu";

interface CacheFrame {
  i: number; // номер обращения
  slots: (string | null)[];
  hit: boolean | null;
  evicted: string | null;
  hits: number;
  misses: number;
  results: (boolean | null)[];
  note: string;
  freq: Record<string, number>;
}

function simulateCache(seq: string[], size: number, policy: Policy): CacheFrame[] {
  const slots: (string | null)[] = new Array(size).fill(null);
  const order: string[] = []; // для LRU: от давнего к свежему; для FIFO: порядок вставки
  const freq: Record<string, number> = {};
  const results: (boolean | null)[] = seq.map(() => null);
  let hits = 0;
  let misses = 0;
  const frames: CacheFrame[] = [
    { i: -1, slots: [...slots], hit: null, evicted: null, hits, misses, results: [...results], note: `Кэш пуст: ${size} мест. Политика вытеснения: ${policyName(policy)}.`, freq: {} },
  ];
  seq.forEach((key, i) => {
    let note: string;
    let evicted: string | null = null;
    const pos = slots.indexOf(key);
    if (pos >= 0) {
      hits++;
      results[i] = true;
      freq[key] = (freq[key] ?? 0) + 1;
      if (policy === "lru") {
        order.splice(order.indexOf(key), 1);
        order.push(key);
      }
      note = `«${key}» уже в кэше — попадание. ${policy === "lru" ? "Отмечаем его как самый свежий." : ""}`;
    } else {
      misses++;
      results[i] = false;
      freq[key] = 1;
      let place = slots.indexOf(null);
      if (place < 0) {
        let victim: string;
        if (policy === "lfu") {
          victim = order.reduce((best, k) => ((freq[k] ?? 0) < (freq[best] ?? 0) ? k : best), order[0]);
        } else victim = order[0];
        order.splice(order.indexOf(victim), 1);
        place = slots.indexOf(victim);
        evicted = victim;
        delete freq[victim];
      }
      slots[place] = key;
      order.push(key);
      note = `«${key}» нет в кэше — промах: идём в медленное хранилище${evicted ? ` и вытесняем «${evicted}» (${policy === "lru" ? "его дольше всех не трогали" : policy === "fifo" ? "он пришёл раньше всех" : "к нему обращались реже всех"})` : " и кладём в свободное место"}.`;
    }
    frames.push({ i, slots: [...slots], hit: results[i], evicted, hits, misses, results: [...results], note, freq: { ...freq } });
  });
  return frames;
}

function policyName(p: Policy) {
  return p === "lru" ? "LRU — вытесняем то, что дольше всех не использовали" : p === "fifo" ? "FIFO — вытесняем то, что пришло раньше всех" : "LFU — вытесняем то, к чему обращались реже всех";
}

export function cacheWidget(p: P): HTMLElement {
  let seq = (p.sequence as unknown[]).map(String);
  let size = Number(p.size ?? 3);
  let policy = (String(p.policy ?? "lru") as Policy) || "lru";
  const policies = ((p.policies as string[]) ?? ["lru", "fifo", "lfu"]) as Policy[];
  let frames = simulateCache(seq, size, policy);
  const strip = h("div", { class: "cache-seq" });
  const slotsEl = h("div", { class: "cache-slots" });
  const stats = h("div", { class: "cache-stats" });
  const note = h("div", { class: "viz-note" });

  function render(k: number) {
    const f = frames[k];
    strip.replaceChildren(
      h("span", { class: "label" }, "Обращения"),
      ...seq.map((key, i) =>
        h("span", { class: `cache-req${i === f.i ? " current" : ""}${f.results[i] === true ? " hit" : f.results[i] === false ? " miss" : ""}` }, key),
      ),
    );
    slotsEl.replaceChildren(
      h("span", { class: "label" }, "Кэш"),
      ...f.slots.map((s) =>
        h(
          "span",
          { class: `cache-slot${s === null ? " empty" : ""}${f.i >= 0 && s === seq[f.i] ? (f.hit ? " hit" : " new") : ""}` },
          s ?? "—",
          policy === "lfu" && s ? h("sub", {}, String(f.freq[s] ?? "")) : null,
        ),
      ),
      f.evicted ? h("span", { class: "cache-evicted" }, `вытеснен: ${f.evicted}`) : "",
    );
    const total = f.hits + f.misses;
    stats.replaceChildren(
      h("span", {}, `Попаданий: ${f.hits}`),
      h("span", {}, `Промахов: ${f.misses}`),
      h("span", {}, `Доля попаданий: ${total ? Math.round((f.hits / total) * 100) : 0}%`),
    );
    note.textContent = f.note;
  }
  const player = stepper({ count: frames.length, render, speed: 800 });
  const rebuild = () => {
    frames = simulateCache(seq, size, policy);
    player.reset(frames.length);
  };
  const controls = h(
    "div",
    { class: "viz-controls" },
    policies.length > 1
      ? select("Политика", policies.map((x) => ({ value: x, label: x.toUpperCase() })), policy, (v) => {
          policy = v;
          rebuild();
        })
      : null,
    select("Мест в кэше", [1, 2, 3, 4, 5, 6, 8].map((n) => ({ value: String(n), label: String(n) })), String(size), (v) => {
      size = Number(v);
      rebuild();
    }),
    p.editable
      ? textInput(seq.join(" "), (v) => {
          const next = v.split(/[\s,]+/).filter(Boolean);
          if (next.length) {
            seq = next.slice(0, 40);
            rebuild();
          }
        }, { style: "width: 20em", title: "Последовательность обращений через пробел" })
      : null,
  );
  return h("div", { class: "viz-cache" }, controls, strip, slotsEl, stats, note, player.el);
}

// ───────────────────────── scheduler ─────────────────────────

interface Proc { name: string; arrival: number; burst: number }
interface Slice { name: string; start: number; end: number }

function schedule(procs: Proc[], algo: string, quantum: number): Slice[] {
  const slices: Slice[] = [];
  const remaining: Record<string, number> = Object.fromEntries(procs.map((p) => [p.name, p.burst]));
  const byArrival = [...procs].sort((a, b) => a.arrival - b.arrival);
  let t = 0;
  if (algo === "rr") {
    const queue: string[] = [];
    let idx = 0;
    const admit = (time: number) => {
      while (idx < byArrival.length && byArrival[idx].arrival <= time) queue.push(byArrival[idx++].name);
    };
    admit(0);
    while (queue.length || idx < byArrival.length) {
      if (!queue.length) {
        t = byArrival[idx].arrival;
        admit(t);
        continue;
      }
      const name = queue.shift()!;
      const run = Math.min(quantum, remaining[name]);
      slices.push({ name, start: t, end: t + run });
      t += run;
      remaining[name] -= run;
      admit(t);
      if (remaining[name] > 0) queue.push(name);
    }
    return mergeSlices(slices);
  }
  const done = new Set<string>();
  while (done.size < procs.length) {
    const ready = procs.filter((p) => !done.has(p.name) && p.arrival <= t);
    if (!ready.length) {
      t = Math.min(...procs.filter((p) => !done.has(p.name)).map((p) => p.arrival));
      continue;
    }
    const pick = algo === "sjf" ? ready.sort((a, b) => a.burst - b.burst || a.arrival - b.arrival)[0] : ready.sort((a, b) => a.arrival - b.arrival)[0];
    slices.push({ name: pick.name, start: t, end: t + pick.burst });
    t += pick.burst;
    done.add(pick.name);
  }
  return slices;
}

function mergeSlices(slices: Slice[]): Slice[] {
  const out: Slice[] = [];
  for (const s of slices) {
    const last = out[out.length - 1];
    if (last && last.name === s.name && last.end === s.start) last.end = s.end;
    else out.push({ ...s });
  }
  return out;
}

export function schedulerWidget(p: P): HTMLElement {
  const procs = (p.processes as Obj[]).map((x) => ({ name: String(x.name), arrival: Number(x.arrival), burst: Number(x.burst) }));
  let algo = String(p.algorithm ?? "fifo");
  let quantum = Number(p.quantum ?? 2);
  const colors: Record<string, string> = Object.fromEntries(procs.map((x, i) => [x.name, SERIES[i % SERIES.length]]));
  const chart = h("div", { class: "sched-chart" });
  const table = h("div");
  const note = h("div", { class: "viz-note" });

  function render() {
    const slices = schedule(procs, algo, quantum);
    const end = Math.max(...slices.map((s) => s.end));
    const W = 680;
    const left = 70;
    const scale = (W - left - 20) / end;
    const rowH = 30;
    const H = 40 + procs.length * rowH + 50;
    const c = canvas(W, H, "sched");
    // строка на каждый процесс: ожидание серым, работа цветом
    procs.forEach((pr, r) => {
      const y = 20 + r * rowH;
      c.append(text(left - 10, y + rowH / 2, pr.name, { "text-anchor": "end", class: "axis-label strong" }));
      const finish = Math.max(...slices.filter((s) => s.name === pr.name).map((s) => s.end));
      c.append(svg("rect", { x: left + pr.arrival * scale, y: y + 8, width: (finish - pr.arrival) * scale, height: rowH - 16, class: "sched-wait" }));
      c.append(svg("line", { x1: left + pr.arrival * scale, y1: y + 4, x2: left + pr.arrival * scale, y2: y + rowH - 4, class: "sched-arrival" }));
      for (const s of slices.filter((s) => s.name === pr.name)) {
        c.append(svg("rect", { x: left + s.start * scale, y: y + 4, width: (s.end - s.start) * scale, height: rowH - 8, rx: 4, fill: colors[s.name] }));
      }
    });
    // общая лента процессора
    const yCpu = 20 + procs.length * rowH + 6;
    c.append(text(left - 10, yCpu + 12, "ЦП", { "text-anchor": "end", class: "axis-label strong" }));
    for (const s of slices) {
      c.append(svg("rect", { x: left + s.start * scale, y: yCpu, width: (s.end - s.start) * scale, height: 24, fill: colors[s.name], stroke: "#fff" }));
      if ((s.end - s.start) * scale > 22) c.append(text(left + ((s.start + s.end) / 2) * scale, yCpu + 12, s.name, { class: "bar-label" }));
    }
    for (let t = 0; t <= end; t++) {
      if (end > 30 && t % 5) continue;
      c.append(text(left + t * scale, yCpu + 38, t, { class: "axis-label" }));
    }
    chart.replaceChildren(c);
    const stats = procs.map((pr) => {
      const finish = Math.max(...slices.filter((s) => s.name === pr.name).map((s) => s.end));
      const firstRun = Math.min(...slices.filter((s) => s.name === pr.name).map((s) => s.start));
      const turnaround = finish - pr.arrival;
      return { ...pr, finish, wait: turnaround - pr.burst, turnaround, response: firstRun - pr.arrival };
    });
    const avg = (k: "wait" | "turnaround" | "response") => (stats.reduce((s, x) => s + x[k], 0) / stats.length).toFixed(1);
    table.replaceChildren(
      h(
        "table",
        { class: "viz-table" },
        h("thead", {}, h("tr", {}, ["Процесс", "Пришёл", "Работы", "Закончил", "Ждал", "Первый отклик"].map((x) => h("th", {}, x)))),
        h(
          "tbody",
          {},
          stats.map((s) => h("tr", {}, h("td", {}, h("span", { class: "dot", style: `background:${colors[s.name]}` }), " ", s.name), h("td", {}, s.arrival), h("td", {}, s.burst), h("td", {}, s.finish), h("td", {}, s.wait), h("td", {}, s.response))),
          h("tr", { class: "total" }, h("td", { colspan: 4 }, "В среднем"), h("td", {}, avg("wait")), h("td", {}, avg("response"))),
        ),
      ),
    );
    note.textContent =
      algo === "fifo"
        ? "FIFO: кто раньше пришёл, тот и работает до конца. Просто, но короткие задачи ждут за длинными."
        : algo === "sjf"
          ? "SJF: из готовых берём самую короткую. Среднее ожидание минимально, но длинные задачи могут ждать бесконечно, и длину надо знать заранее."
          : `Round Robin: каждому по кванту ${quantum}, потом в конец очереди. Все быстро получают первый отклик — так работают интерактивные системы.`;
  }

  const qSel = select("Квант", [1, 2, 3, 4, 6].map((n) => ({ value: String(n), label: String(n) })), String(quantum), (v) => {
    quantum = Number(v);
    render();
  });
  const controls = h(
    "div",
    { class: "viz-controls" },
    select(
      "Алгоритм",
      [
        { value: "fifo", label: "FIFO (по очереди)" },
        { value: "sjf", label: "SJF (сначала короткие)" },
        { value: "rr", label: "Round Robin (по кругу)" },
      ],
      algo,
      (v) => {
        algo = v;
        render();
      },
    ),
    qSel,
  );
  render();
  return h("div", { class: "viz-sched" }, controls, chart, note, table, h("div", { class: "note" }, "Серая полоса — процесс уже пришёл и ждёт; цветная — работает на процессоре."));
}

// ───────────────────────── race ─────────────────────────

export function raceWidget(p: P): HTMLElement {
  let useLock = Boolean(p.lock);
  const nThreads = Number(p.threads ?? 2);
  const increments = Number(p.increments ?? 1);
  type Op = "LOCK" | "READ" | "ADD" | "WRITE" | "UNLOCK";
  const program = (): Op[] => {
    const one: Op[] = useLock ? ["LOCK", "READ", "ADD", "WRITE", "UNLOCK"] : ["READ", "ADD", "WRITE"];
    return Array.from({ length: increments }, () => one).flat();
  };
  let ops = program();
  let pcs: number[] = [];
  let regs: number[] = [];
  let counter = 0;
  let owner: number | null = null;
  let log: string[] = [];
  const root = h("div", { class: "viz-race" });
  const OP_TEXT: Record<Op, string> = {
    LOCK: "lock.acquire()",
    READ: "tmp = counter",
    ADD: "tmp = tmp + 1",
    WRITE: "counter = tmp",
    UNLOCK: "lock.release()",
  };

  function reset() {
    ops = program();
    pcs = new Array(nThreads).fill(0);
    regs = new Array(nThreads).fill(0);
    counter = 0;
    owner = null;
    log = [];
    render();
  }

  function canStep(t: number) {
    if (pcs[t] >= ops.length) return false;
    if (ops[pcs[t]] === "LOCK" && owner !== null && owner !== t) return false;
    return true;
  }

  function step(t: number) {
    if (!canStep(t)) return;
    const op = ops[pcs[t]];
    const who = `Поток ${t + 1}`;
    switch (op) {
      case "LOCK":
        owner = t;
        log.push(`${who}: взял замок`);
        break;
      case "READ":
        regs[t] = counter;
        log.push(`${who}: прочитал counter = ${counter}`);
        break;
      case "ADD":
        regs[t] += 1;
        log.push(`${who}: посчитал у себя tmp = ${regs[t]}`);
        break;
      case "WRITE":
        if (counter !== regs[t] - 1) log.push(`${who}: записал counter = ${regs[t]} (затёр чужой результат ${counter}!)`);
        else log.push(`${who}: записал counter = ${regs[t]}`);
        counter = regs[t];
        break;
      case "UNLOCK":
        owner = null;
        log.push(`${who}: отпустил замок`);
        break;
    }
    pcs[t]++;
    render();
  }

  function randomRun() {
    let guard = 0;
    while (pcs.some((_, t) => canStep(t)) && guard++ < 1000) {
      const ready = pcs.map((_, t) => t).filter(canStep);
      step(ready[Math.floor(Math.random() * ready.length)]);
    }
  }

  function badRun() {
    reset();
    // классическое чередование: все читают, потом все пишут
    if (useLock) {
      randomRun();
      return;
    }
    for (let k = 0; k < increments; k++) {
      for (let t = 0; t < nThreads; t++) step(t);
      for (let t = 0; t < nThreads; t++) step(t);
      for (let t = 0; t < nThreads; t++) step(t);
    }
  }

  function render() {
    const expected = nThreads * increments;
    const finished = pcs.every((pc) => pc >= ops.length);
    const threads = pcs.map((pc, t) =>
      h(
        "div",
        { class: `race-thread${owner === t ? " owner" : ""}` },
        h("div", { class: "race-title" }, `Поток ${t + 1}`, h("span", { class: "note" }, `  tmp = ${regs[t]}`)),
        h(
          "ol",
          { class: "race-ops" },
          ops.map((op, k) => h("li", { class: k < pc ? "done" : k === pc ? "next" : "" }, h("code", {}, OP_TEXT[op]))),
        ),
        button(pc >= ops.length ? "готово" : !canStep(t) ? "ждёт замок" : "Шаг ▶", () => step(t), "primary small"),
      ),
    );
    threads.forEach((el, t) => {
      const b = el.querySelector("button")!;
      b.disabled = !canStep(t);
    });
    root.replaceChildren(
      h(
        "div",
        { class: "race-layout" },
        threads[0],
        h(
          "div",
          { class: "race-shared" },
          h("div", { class: "label" }, "Общая память"),
          h("div", { class: "race-counter" }, String(counter)),
          h("div", { class: "note" }, "counter"),
          useLock ? h("div", { class: `race-lock${owner !== null ? " taken" : ""}` }, owner !== null ? `🔒 у потока ${owner + 1}` : "🔓 замок свободен") : null,
        ),
        ...threads.slice(1),
      ),
      finished
        ? h("div", { class: counter === expected ? "check-ok" : "check-fail" }, counter === expected ? `Итог: ${counter}, как и ожидали.` : `Итог: ${counter}, а ожидали ${expected}. Часть увеличений потерялась — это гонка данных.`)
        : "",
      h("ol", { class: "race-log" }, log.map((l) => h("li", {}, l))),
      h(
        "div",
        { class: "viz-controls" },
        button("Неудачное чередование", badRun),
        button("Случайно до конца", randomRun),
        button("Сначала", reset),
        toggle("с замком (lock)", useLock, (v) => {
          useLock = v;
          reset();
        }),
      ),
    );
  }
  reset();
  return root;
}

// ───────────────────────── fsm ─────────────────────────

interface State { id: string; x: number; y: number; accept?: boolean; label?: string }
interface Trans { from: string; to: string; on: string; label?: string }

function matches(on: string, ch: string): boolean {
  if (on === "*" || on === "любой") return true;
  return on.split(",").some((part) => {
    const t = part.trim() === "" && part.length ? part : part.trim();
    if (t === "пробел") return ch === " ";
    if (/^.-.$/u.test(t) && t.length === 3) return ch >= t[0] && ch <= t[2];
    return t === ch;
  });
}

export function fsmWidget(p: P): HTMLElement {
  const states = (p.states as Obj[]).map((s) => ({ id: String(s.id), x: Number(s.x), y: Number(s.y), accept: Boolean(s.accept), label: s.label ? String(s.label) : String(s.id) })) as State[];
  const trans = (p.transitions as Obj[]).map((t) => ({ from: String(t.from), to: String(t.to), on: String(t.on), label: t.label ? String(t.label) : undefined })) as Trans[];
  const start = String(p.start);
  const W = Number(p.width ?? 640);
  const H = Number(p.height ?? 240);
  let input = String(p.input ?? "");
  const root = h("div", { class: "viz-fsm" });
  const stage = h("div", { class: "fsm-stage" });
  const tape = h("div", { class: "fsm-tape" });
  const note = h("div", { class: "viz-note" });

  interface Frame { state: string | null; pos: number; edge: number | null; note: string }
  let frames: Frame[] = [];
  function run() {
    frames = [{ state: start, pos: 0, edge: null, note: `Начинаем в состоянии ${label(start)}.` }];
    let cur: string | null = start;
    for (let i = 0; i < input.length && cur !== null; i++) {
      const ch = input[i];
      const k = trans.findIndex((t) => t.from === cur && matches(t.on, ch));
      if (k < 0) {
        frames.push({ state: null, pos: i + 1, edge: null, note: p.accepted || p.rejected ? `Из ${label(cur)} нет перехода по «${ch}»: такое событие здесь недопустимо.` : `Из ${label(cur)} нет перехода по «${ch}» — автомат застрял, строка отвергнута.` });
        cur = null;
        break;
      }
      const nextState: string = trans[k].to;
      frames.push({ state: nextState, pos: i + 1, edge: k, note: `Читаем «${ch}»: ${label(cur)} → ${label(nextState)}.` });
      cur = nextState;
    }
    const last = frames[frames.length - 1];
    if (last.state !== null) {
      const acc = states.find((s) => s.id === last.state)?.accept;
      if (p.accepted || p.rejected) last.note += acc ? ` Итог: ${label(last.state)} — ${p.accepted ?? "принято"} ✓` : ` Итог: ${label(last.state)} — ${p.rejected ?? "не принято"} ✗`;
      else last.note += acc ? ` Строка закончилась в принимающем состоянии — строка принята ✓` : ` Строка закончилась, но ${label(last.state)} не принимающее — строка отвергнута ✗`;
    }
  }
  const label = (id: string) => states.find((s) => s.id === id)?.label ?? id;

  function draw(f: Frame) {
    const c = canvas(W, H, "fsm");
    const R0 = 26;
    // одинаковый радиус для всех состояний, чтобы длинная подпись помещалась в круг
    const Rall = Math.max(R0, ...states.map((s) => Math.ceil((s.label ?? s.id).length * 4 + 10)));
    const rad = (_s: State) => Rall;
    c.append(svg("defs", {}, svg("marker", { id: "fsm-arrow", viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" }, svg("path", { d: "M 0 0 L 10 5 L 0 10 z", class: "fsm-arrowhead" }))));
    // группируем переходы с одинаковыми концами в одну стрелку
    const groups = new Map<string, number[]>();
    trans.forEach((t, k) => {
      const key = `${t.from}→${t.to}`;
      groups.set(key, [...(groups.get(key) ?? []), k]);
    });
    for (const ks of groups.values()) {
      const t = trans[ks[0]];
      const a = states.find((s) => s.id === t.from)!;
      const b = states.find((s) => s.id === t.to)!;
      const active = f.edge !== null && ks.includes(f.edge);
      const lbl = ks.map((k) => trans[k].label ?? trans[k].on).join(", ");
      const cls = `fsm-edge${active ? " active" : ""}`;
      if (a.id === b.id) {
        const R = rad(a);
        c.append(svg("path", { d: `M ${a.x - 12} ${a.y - R + 4} C ${a.x - 40} ${a.y - R - 50}, ${a.x + 40} ${a.y - R - 50}, ${a.x + 12} ${a.y - R + 4}`, class: cls, "marker-end": "url(#fsm-arrow)" }));
        c.append(text(a.x + 36, a.y - R - 28, lbl, { class: `fsm-label${active ? " active" : ""}`, "text-anchor": "start" }));
        continue;
      }
      const reverse = groups.has(`${t.to}→${t.from}`);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      const ux = dx / len;
      const uy = dy / len;
      // прямая проходит сквозь другое состояние — выгибаем дугу
      const blocked = states.some((o) => {
        if (o.id === a.id || o.id === b.id) return false;
        const t0 = ((o.x - a.x) * dx + (o.y - a.y) * dy) / (len * len);
        if (t0 <= 0 || t0 >= 1) return false;
        return Math.hypot(a.x + t0 * dx - o.x, a.y + t0 * dy - o.y) < rad(o) + 10;
      });
      const bend = blocked ? 70 : reverse ? 28 : 0;
      const nx = -uy * bend;
      const ny = ux * bend;
      const sx = a.x + ux * rad(a);
      const sy = a.y + uy * rad(a);
      const ex = b.x - ux * (rad(b) + 2);
      const ey = b.y - uy * (rad(b) + 2);
      const mx = (sx + ex) / 2 + nx;
      const my = (sy + ey) / 2 + ny;
      c.append(svg("path", { d: `M ${sx} ${sy} Q ${mx} ${my} ${ex} ${ey}`, class: cls, "marker-end": "url(#fsm-arrow)" }));
      c.append(text((sx + ex) / 2 + nx * 0.9, (sy + ey) / 2 + ny * 0.9 - 10, lbl, { class: `fsm-label${active ? " active" : ""}` }));
    }
    const s0 = states.find((s) => s.id === start)!;
    c.append(svg("line", { x1: s0.x - rad(s0) - 34, y1: s0.y, x2: s0.x - rad(s0) - 2, y2: s0.y, class: "fsm-edge", "marker-end": "url(#fsm-arrow)" }));
    for (const s of states) {
      const cur = f.state === s.id;
      const R = rad(s);
      c.append(svg("circle", { cx: s.x, cy: s.y, r: R, class: `fsm-state${cur ? " current" : ""}${s.accept ? " accept" : ""}` }));
      if (s.accept) c.append(svg("circle", { cx: s.x, cy: s.y, r: R - 5, class: `fsm-state inner${cur ? " current" : ""}` }));
      c.append(text(s.x, s.y, s.label ?? s.id, { class: `fsm-name${cur ? " current" : ""}` }));
    }
    stage.replaceChildren(c);
    tape.replaceChildren(
      ...(input.length ? [...input] : ["(пустая строка)"]).map((ch, i) => h("span", { class: `fsm-cell${input.length && i < f.pos ? " read" : ""}${input.length && i === f.pos - 1 ? " current" : ""}` }, ch === " " ? "␠" : ch)),
    );
    note.textContent = f.note;
  }

  run();
  const player = stepper({ count: frames.length, render: (i) => draw(frames[i]), speed: 800 });
  const field = textInput(input, (v) => {
    input = v;
    run();
    player.reset(frames.length);
  }, { style: "width: 14em" });
  const presets = (p.inputs as string[] | undefined) ?? [];
  root.append(
    h(
      "div",
      { class: "viz-controls" },
      h("span", { class: "note" }, "Строка:"),
      field,
      ...presets.map((s) =>
        button(String(s) || "(пусто)", () => {
          input = String(s);
          field.value = input;
          run();
          player.reset(frames.length);
        }),
      ),
    ),
    stage,
    tape,
    note,
    player.el,
  );
  return root;
}

// ───────────────────────── vmem ─────────────────────────

export function vmemWidget(p: P): HTMLElement {
  const pageSize = Number(p.pageSize ?? 4096);
  const offsetBits = Math.log2(pageSize);
  const table = (p.table as Obj[]).map((r) => ({ page: Number(r.page), frame: r.frame === undefined || r.frame === null ? null : Number(r.frame), present: r.present !== false && r.frame !== undefined && r.frame !== null }));
  const presets = (p.addresses as string[] | undefined) ?? [];
  let addrText = String(p.address ?? presets[0] ?? "0x1A2B");
  const root = h("div", { class: "viz-vmem" });
  const out = h("div");
  const field = textInput(addrText, (v) => {
    addrText = v;
    render();
  }, { style: "width: 10em" });

  function render() {
    const t = addrText.trim().toLowerCase();
    const addr = t.startsWith("0x") ? parseInt(t.slice(2), 16) : parseInt(t, 10);
    if (!Number.isFinite(addr) || addr < 0) {
      out.replaceChildren(h("div", { class: "check-fail" }, "Введите адрес: 0x1A2B или 6699"));
      return;
    }
    const page = Math.floor(addr / pageSize);
    const offset = addr % pageSize;
    const totalBits = Math.max(16, Math.ceil(Math.log2(addr + 1) / 4) * 4);
    const bin = addr.toString(2).padStart(totalBits, "0");
    const row = table.find((r) => r.page === page);
    const hex = (n: number) => "0x" + n.toString(16).toUpperCase();
    const result = row && row.present && row.frame !== null
      ? h("div", { class: "check-ok" }, `Физический адрес = кадр ${row.frame} × ${pageSize} + ${offset} = ${row.frame * pageSize + offset} (${hex(row.frame * pageSize + offset)})`)
      : h("div", { class: "check-fail" }, row ? `Страница ${page} сейчас не в памяти: page fault. Процессор прерывает программу, ОС подгружает страницу с диска (или выделяет новую), записывает кадр в таблицу и повторяет команду.` : `Страницы ${page} нет в таблице: программа обратилась к чужой памяти. ОС завершит её: Segmentation fault.`);
    out.replaceChildren(
      h(
        "div",
        { class: "vmem-split" },
        h("div", {}, h("div", { class: "label" }, `Виртуальный адрес ${hex(addr)} = ${addr}`), h("code", { class: "vmem-bits" }, h("span", { class: "vpage" }, bin.slice(0, totalBits - offsetBits)), h("span", { class: "voff" }, bin.slice(totalBits - offsetBits)))),
        h("div", { class: "vmem-legend" }, h("span", { class: "vpage" }, `номер страницы: ${page}`), " ", h("span", { class: "voff" }, `смещение: ${offset} (младшие ${offsetBits} бит)`)),
      ),
      h(
        "table",
        { class: "viz-table vmem-table" },
        h("thead", {}, h("tr", {}, h("th", {}, "Страница"), h("th", {}, "Кадр в памяти"), h("th", {}, "В памяти?"))),
        h(
          "tbody",
          {},
          table.map((r) => h("tr", { class: r.page === page ? "active" : "" }, h("td", {}, r.page), h("td", {}, r.frame ?? "—"), h("td", {}, r.present ? "да" : "нет (на диске)"))),
        ),
      ),
      result,
    );
  }
  render();
  root.append(
    h("div", { class: "viz-controls" }, h("span", { class: "note" }, `Страница = ${pageSize} байт. Адрес:`), field, ...presets.map((a) => button(a, () => {
      addrText = a;
      field.value = a;
      render();
    }))),
    out,
  );
  return root;
}
