// Визуализации учебника «Высокие нагрузки»: перцентили, очередь, кольцо
// консистентного хеширования, ограничитель частоты, балансировщик.
// Расчёты — в load-core.ts.
import { h } from "../ui/dom.ts";
import { mdInline } from "../ui/markdown.ts";
import { button, canvas, fmtNumber, select, SERIES, slider, svg, text, toggle } from "./kit.ts";
import {
  assignKeys,
  fnv1a,
  LB_ALGOS,
  latencySamples,
  logHistogram,
  mean,
  percentile,
  rateLimit,
  requestPattern,
  ringPoints,
  simulateLB,
  simulateQueue,
  type LbAlgo,
  type RateAlgo,
} from "./load-core.ts";

type P = Record<string, unknown>;

function noteEl(): HTMLElement {
  return h("div", { class: "viz-note" });
}
function setNote(el: HTMLElement, s: string) {
  el.innerHTML = mdInline(s);
}
const ms = (v: number) => (v >= 1000 ? `${fmtNumber(v / 1000, 2)} с` : `${fmtNumber(v, v < 10 ? 1 : 0)} мс`);

// ───────────────────────── percentiles ─────────────────────────

export function percentilesWidget(p: P): HTMLElement {
  let tail = Number(p.tail ?? 0.02);
  let fanout = Number(p.fanout ?? 1);
  const base = Number(p.base ?? 40);
  const slow = Number(p.slow ?? 900);
  const n = Number(p.samples ?? 4000);
  const stage = h("div");
  const stats = h("div", { class: "load-stats" });
  const note = noteEl();
  const W = 680;
  const H = 240;
  function draw() {
    const xs = latencySamples({ n, base, tail, slow, fanout });
    const lo = Math.max(1, base / 4);
    const hi = Math.max(slow * 1.6, xs[xs.length - 1] * 1.05);
    const { edges, counts } = logHistogram(xs, 48, lo, hi);
    const c = canvas(W, H, "load-svg");
    const L = 20;
    const R = W - 20;
    const top = 44;
    const bottom = H - 34;
    const X = (v: number) => L + ((Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo))) * (R - L);
    const maxC = Math.max(...counts);
    counts.forEach((cnt, i) => {
      if (!cnt) return;
      const x0 = X(edges[i]);
      const x1 = X(edges[i + 1]);
      const hgt = Math.max(1.5, (cnt / maxC) * (bottom - top));
      c.append(svg("rect", { x: x0 + 0.5, y: bottom - hgt, width: Math.max(1, x1 - x0 - 1), height: hgt, class: "load-bar" }));
    });
    c.append(svg("line", { x1: L, y1: bottom, x2: R, y2: bottom, class: "load-axis" }));
    for (const tick of [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
      if (tick < lo || tick > hi) continue;
      c.append(svg("line", { x1: X(tick), y1: bottom, x2: X(tick), y2: bottom + 5, class: "load-axis" }));
      c.append(text(X(tick), bottom + 18, ms(tick), { class: "load-tick" }));
    }
    const marks: [string, number, string][] = [
      ["p50", percentile(xs, 50), "#2f6f5e"],
      ["среднее", mean(xs), "#8a6a14"],
      ["p95", percentile(xs, 95), "#c2702a"],
      ["p99", percentile(xs, 99), "#b0413e"],
    ];
    let lastX = -100;
    let lane = 0;
    for (const [label, v, color] of [...marks].sort((a, b) => a[1] - b[1])) {
      const x = X(v);
      lane = x - lastX < 64 ? 1 - lane : 0;
      lastX = x;
      const ly = lane ? 30 : 14;
      c.append(svg("line", { x1: x, y1: ly + 4, x2: x, y2: bottom, stroke: color, "stroke-width": 2, "stroke-dasharray": label === "среднее" ? "4 3" : undefined }));
      c.append(text(x, ly, label, { class: "load-mark", fill: color }));
    }
    stage.replaceChildren(c);
    stats.replaceChildren(
      ...marks.map(([label, v, color]) => h("span", { class: "load-stat", style: `border-color:${color}` }, `${label}: ${ms(v)}`)),
      h("span", { class: "load-stat" }, `максимум: ${ms(xs[xs.length - 1])}`),
    );
    const hit = 1 - (1 - tail) ** fanout;
    setNote(
      note,
      fanout > 1
        ? `Каждый запрос ждёт ${fanout} вызовов, и ответ готов, когда придёт самый медленный. Хотя бы один медленный вызов у **${fmtNumber(hit * 100, 1)} %** запросов, хотя у одного вызова медленных всего ${fmtNumber(tail * 100, 1)} %.`
        : `Медленных ответов ${fmtNumber(tail * 100, 1)} %. Медиана (p50) их почти не замечает, а p99 показывает, что видит каждый сотый пользователь. Среднее сдвинуто хвостом и не похоже ни на кого.`,
    );
  }
  const controls = h(
    "div",
    { class: "viz-controls-col" },
    slider("Медленных ответов", { min: 0, max: 10, step: 0.5, value: tail * 100, format: (v) => `${fmtNumber(v, 1)} %` }, (v) => {
      tail = v / 100;
      draw();
    }).el,
    p.fanoutControl === false
      ? null
      : slider("Вызовов на запрос (fan-out)", { min: 1, max: 50, step: 1, value: fanout }, (v) => {
          fanout = v;
          draw();
        }).el,
  );
  draw();
  return h("div", {}, controls, stage, stats, note);
}

// ───────────────────────── queue ─────────────────────────

export function queueWidget(p: P): HTMLElement {
  const service = Number(p.service ?? 100);
  const seconds = Number(p.seconds ?? 60);
  let rate = Number(p.rate ?? 8);
  let workers = Number(p.workers ?? 1);
  let random = p.random !== false;
  const maxRate = Number(p.maxRate ?? Math.ceil((1000 / service) * 2 * Math.max(1, Number(p.maxWorkers ?? 4))));
  const stage = h("div");
  const stats = h("div", { class: "load-stats" });
  const note = noteEl();
  const W = 680;
  const H = 210;
  function draw() {
    const res = simulateQueue({ rate, service, workers, seconds, random });
    const c = canvas(W, H, "load-svg");
    const L = 44;
    const R = W - 14;
    const top = 28;
    const bottom = H - 30;
    const yMax = Math.max(5, res.maxQueue);
    const X = (t: number) => L + (t / seconds) * (R - L);
    const Y = (q: number) => bottom - (q / yMax) * (bottom - top);
    const pts = res.t.map((t, i) => `${X(t).toFixed(1)},${Y(res.waiting[i]).toFixed(1)}`);
    c.append(svg("polygon", { points: `${X(0)},${bottom} ${pts.join(" ")} ${X(res.t[res.t.length - 1])},${bottom}`, class: res.utilization >= 1 ? "load-area bad" : "load-area" }));
    c.append(svg("polyline", { points: pts.join(" "), class: res.utilization >= 1 ? "load-line bad" : "load-line" }));
    c.append(svg("line", { x1: L, y1: bottom, x2: R, y2: bottom, class: "load-axis" }));
    c.append(svg("line", { x1: L, y1: top, x2: L, y2: bottom, class: "load-axis" }));
    for (let s = 0; s <= seconds; s += seconds / 6) c.append(text(X(s), bottom + 18, `${Math.round(s)} с`, { class: "load-tick" }));
    c.append(text(L - 8, top + 4, String(yMax), { class: "load-tick", style: "text-anchor:end" }));
    c.append(text(L - 8, bottom, "0", { class: "load-tick", style: "text-anchor:end" }));
    c.append(text(R, 12, "сколько запросов ждут в очереди", { class: "load-tick", style: "text-anchor:end" }));
    stage.replaceChildren(c);
    const rho = res.utilization;
    stats.replaceChildren(
      h("span", { class: `load-stat${rho >= 1 ? " bad" : rho > 0.8 ? " warn" : ""}` }, `загрузка ρ = ${fmtNumber(rho * 100, 0)} %`),
      h("span", { class: "load-stat" }, `ожидание p50: ${ms(percentile(res.waits, 50))}`),
      h("span", { class: "load-stat" }, `p99: ${ms(percentile(res.waits, 99))}`),
      h("span", { class: "load-stat" }, `ответ p99: ${ms(percentile(res.responses, 99))}`),
      h("span", { class: "load-stat" }, `больше всего в очереди: ${res.maxQueue}`),
    );
    setNote(
      note,
      rho >= 1
        ? `Запросов приходит больше, чем воркеры успевают обработать (${fmtNumber(rate, 1)} в секунду против ${fmtNumber((workers * 1000) / service, 1)}). Очередь растёт без предела, ожидание — тоже.`
        : rho > 0.8
          ? `Загрузка ${fmtNumber(rho * 100, 0)} %: свободного времени почти нет, и любая пачка запросов выстраивается в очередь. Ожидание растёт как ρ / (1 − ρ).`
          : random
            ? `Загрузка ${fmtNumber(rho * 100, 0)} %. Очереди возникают даже без перегрузки: запросы приходят неровно, иногда несколько подряд.`
            : `Ровный поток: запросы приходят строго по расписанию, и при загрузке меньше 100 % очереди нет совсем. В жизни так не бывает — включите «случайные интервалы».`,
    );
  }
  const controls = h(
    "div",
    { class: "viz-controls-col" },
    slider("Запросов в секунду", { min: 0.5, max: maxRate, step: 0.5, value: rate, format: (v) => fmtNumber(v, 1) }, (v) => {
      rate = v;
      draw();
    }).el,
    slider("Воркеров", { min: 1, max: Number(p.maxWorkers ?? 4), step: 1, value: workers }, (v) => {
      workers = v;
      draw();
    }).el,
    h(
      "div",
      { class: "viz-row" },
      h("span", { class: "note" }, `Обработка одного запроса в среднем ${ms(service)}.`),
      toggle("случайные интервалы и длительности", random, (v) => {
        random = v;
        draw();
      }),
    ),
  );
  draw();
  return h("div", {}, controls, stage, stats, note);
}

// ───────────────────────── ring ─────────────────────────

export function ringWidget(p: P): HTMLElement {
  const initial = (p.servers as string[] | undefined) ?? ["A", "B", "C"];
  let servers = [...initial];
  let mode: "ring" | "mod" = String(p.mode ?? "ring") === "mod" ? "mod" : "ring";
  let vnodes = Number(p.vnodes ?? 1);
  const keyCount = Number(p.keys ?? 60);
  const keys = Array.from({ length: keyCount }, (_, i) => `user:${i + 1}`);
  const pool = ["A", "B", "C", "D", "E", "F", "G", "H"];
  let prev: Map<string, string> | null = null;
  let current = assignKeys(keys, servers, mode, vnodes);
  const stage = h("div", { class: "ring-stage" });
  const side = h("div", { class: "ring-side" });
  const note = noteEl();
  const color = (s: string) => SERIES[pool.indexOf(s) % SERIES.length] ?? "#888";
  function recompute(changed: boolean) {
    const next = assignKeys(keys, servers, mode, vnodes);
    prev = changed ? current : null;
    current = next;
    draw();
  }
  function draw() {
    const S = 330;
    const cx = S / 2;
    const cy = S / 2;
    const R = 120;
    const c = canvas(S, S, "load-svg ring-svg");
    c.append(svg("circle", { cx, cy, r: R, class: "ring-circle" }));
    const at = (pos: number, rr: number) => [cx + rr * Math.sin(2 * Math.PI * pos), cy - rr * Math.cos(2 * Math.PI * pos)];
    let moved = 0;
    keys.forEach((k) => {
      const owner = current.get(k)!;
      const was = prev?.get(k);
      const isMoved = prev !== null && was !== owner;
      if (isMoved) moved++;
      const pos = fnv1a(k) / 2 ** 32;
      const [x, y] = at(pos, R - 16);
      c.append(svg("circle", { cx: x, cy: y, r: isMoved ? 5.5 : 4, fill: color(owner), class: isMoved ? "ring-key moved" : "ring-key" }));
    });
    if (mode === "ring") {
      for (const pt of ringPoints(servers, vnodes)) {
        const [x, y] = at(pt.pos, R);
        c.append(svg("circle", { cx: x, cy: y, r: vnodes > 10 ? 4 : 7, fill: color(pt.server), class: "ring-server" }));
        if (vnodes <= 3) {
          const [lx, ly] = at(pt.pos, R + 18);
          c.append(text(lx, ly, pt.server, { class: "ring-label", fill: color(pt.server) }));
        }
      }
    } else {
      c.append(text(cx, cy - 6, "сервер = hash(key) % N", { class: "ring-center" }));
      c.append(text(cx, cy + 14, `N = ${servers.length}`, { class: "ring-center" }));
    }
    stage.replaceChildren(c);
    const counts = servers.map((s) => [...current.values()].filter((v) => v === s).length);
    const maxCount = Math.max(1, ...counts);
    side.replaceChildren(
      h("div", { class: "label" }, "Ключей на сервере"),
      ...servers.map((s, i) =>
        h(
          "div",
          { class: "ring-row" },
          h("span", { class: "ring-name", style: `color:${color(s)}` }, s),
          h("div", { class: "latency-track" }, h("div", { class: "latency-bar", style: `width:${(counts[i] / maxCount) * 100}%; background:${color(s)}` })),
          h("span", { class: "ring-count" }, String(counts[i])),
        ),
      ),
      h("div", { class: "note" }, `идеально поровну: ${fmtNumber(keys.length / servers.length, 1)}`),
    );
    if (prev) {
      const share = (moved / keys.length) * 100;
      setNote(
        note,
        `Переехало **${moved} из ${keys.length}** ключей (${fmtNumber(share, 0)} %). ${
          mode === "mod" ? "При hash % N почти все ключи меняют сервер: кэш после такого изменения почти пуст." : `На кольце переезжают только ключи на участке нового или ушедшего сервера, около 1/N.`
        }`,
      );
    } else
      setNote(
        note,
        mode === "ring"
          ? `Сервер и ключ ставятся на круг по хешу. Ключ принадлежит первому серверу по часовой стрелке. ${vnodes > 1 ? `У каждого сервера ${vnodes} виртуальных точек: участки мельче, нагрузка ровнее.` : "Точек мало, поэтому участки разной длины и нагрузка неровная. Добавьте виртуальные узлы."}`
          : "Номер сервера — остаток от деления хеша на число серверов. Добавьте или уберите сервер и посмотрите, сколько ключей переедет.",
      );
  }
  const addBtn = button("+ сервер", () => {
    const free = pool.find((s) => !servers.includes(s));
    if (!free) return;
    servers = [...servers, free];
    recompute(true);
  });
  const delBtn = button("− сервер", () => {
    if (servers.length <= 1) return;
    servers = servers.slice(0, -1);
    recompute(true);
  });
  const vSlider = slider("Виртуальных узлов на сервер", { min: 1, max: 100, step: 1, value: vnodes }, (v) => {
    vnodes = v;
    recompute(false);
  });
  const controls = h(
    "div",
    { class: "viz-controls-col" },
    h(
      "div",
      { class: "viz-row" },
      select(
        "Способ",
        [
          { value: "ring", label: "консистентное кольцо" },
          { value: "mod", label: "hash % N" },
        ],
        mode,
        (v) => {
          mode = v;
          vSlider.el.style.display = mode === "ring" ? "" : "none";
          recompute(false);
        },
      ),
      addBtn,
      delBtn,
      button("сначала", () => {
        servers = [...initial];
        recompute(false);
      }),
    ),
    vSlider.el,
  );
  vSlider.el.style.display = mode === "ring" ? "" : "none";
  draw();
  return h("div", {}, controls, h("div", { class: "ring-layout" }, stage, side), note);
}

// ───────────────────────── ratelimit ─────────────────────────

const RATE_ALGOS: Record<RateAlgo, string> = {
  token: "ведро токенов (token bucket)",
  fixed: "фиксированное окно",
  sliding: "скользящее окно (журнал)",
};
const PATTERNS: Record<string, string> = {
  bursty: "обычные пользователи со всплесками",
  boundary: "пачки на стыке окон",
  steady: "ровный поток 4 в секунду",
  attack: "атака 25 в секунду",
};

export function ratelimitWidget(p: P): HTMLElement {
  let algo = String(p.algorithm ?? "token") as RateAlgo;
  let pattern = String(p.pattern ?? "bursty");
  const limit = Number(p.limit ?? 10);
  const windowS = Number(p.window ?? 1);
  const seconds = Number(p.seconds ?? 10);
  const allowed = ((p.algorithms as string[] | undefined) ?? Object.keys(RATE_ALGOS)).filter((a) => a in RATE_ALGOS) as RateAlgo[];
  const stage = h("div");
  const stats = h("div", { class: "load-stats" });
  const note = noteEl();
  const W = 680;
  const H = 190;
  function draw() {
    const times = requestPattern(pattern, seconds);
    const res = rateLimit(algo, times, { limit, window: windowS });
    const c = canvas(W, H, "load-svg");
    const L = 30;
    const R = W - 14;
    const X = (t: number) => L + (t / seconds) * (R - L);
    const lineY = 150;
    c.append(svg("line", { x1: L, y1: lineY, x2: R, y2: lineY, class: "load-axis" }));
    for (let s = 0; s <= seconds; s++) {
      c.append(svg("line", { x1: X(s), y1: lineY, x2: X(s), y2: lineY + 5, class: "load-axis" }));
      c.append(text(X(s), lineY + 19, `${s} с`, { class: "load-tick" }));
      if (algo === "fixed" && s < seconds && s % windowS === 0)
        c.append(svg("line", { x1: X(s), y1: 18, x2: X(s), y2: lineY, class: "rl-window" }));
    }
    if (algo === "token") {
      const top = 22;
      const bottom = 110;
      const Y = (v: number) => bottom - (v / limit) * (bottom - top);
      const pts = res.level.map((pt) => `${X(pt.t).toFixed(1)},${Y(pt.v).toFixed(1)}`);
      const lastT = res.level[res.level.length - 1];
      pts.push(`${X(seconds).toFixed(1)},${Y(Math.min(limit, lastT.v + (seconds - lastT.t) * (limit / windowS))).toFixed(1)}`);
      c.append(svg("polyline", { points: pts.join(" "), class: "rl-tokens" }));
      c.append(text(L - 6, top + 4, String(limit), { class: "load-tick", style: "text-anchor:end" }));
      c.append(text(L - 6, bottom + 4, "0", { class: "load-tick", style: "text-anchor:end" }));
      c.append(text(L + 6, top - 6, "токенов в ведре", { class: "load-tick", style: "text-anchor:start" }));
    }
    times.forEach((t, i) => {
      c.append(svg("line", { x1: X(t), y1: lineY - 22, x2: X(t), y2: lineY - 4, class: res.accepted[i] ? "rl-ok" : "rl-no" }));
    });
    stage.replaceChildren(c);
    const ok = res.accepted.filter(Boolean).length;
    stats.replaceChildren(
      h("span", { class: "load-stat" }, `запросов: ${times.length}`),
      h("span", { class: "load-stat ok" }, `пропущено: ${ok}`),
      h("span", { class: "load-stat bad" }, `отклонено (429): ${times.length - ok}`),
      h("span", { class: `load-stat${res.maxPerWindow > limit ? " warn" : ""}` }, `больше всего за любые ${windowS} с: ${res.maxPerWindow}`),
    );
    const desc: Record<RateAlgo, string> = {
      token: `В ведре до ${limit} токенов, оно пополняется на ${fmtNumber(limit / windowS, 1)} в секунду. Запрос забирает токен; нет токена — отказ. Всплески проходят, пока есть запас, средняя скорость ограничена.`,
      fixed: `Счётчик на каждое окно в ${windowS} с: не больше ${limit} запросов. Просто и дёшево, но на стыке окон может пройти почти вдвое больше.`,
      sliding: `Помним время каждого пропущенного запроса и считаем те, что были за последние ${windowS} с. Точно, но память растёт с лимитом.`,
    };
    setNote(note, desc[algo] + (res.maxPerWindow > limit ? ` Здесь за какую-то секунду прошло **${res.maxPerWindow}** при лимите ${limit}.` : ""));
  }
  const controls = h(
    "div",
    { class: "viz-row" },
    allowed.length > 1
      ? select(
          "Алгоритм",
          allowed.map((a) => ({ value: a, label: RATE_ALGOS[a] })),
          algo,
          (v) => {
            algo = v;
            draw();
          },
        )
      : null,
    select(
      "Поток",
      Object.entries(PATTERNS).map(([value, label]) => ({ value, label })),
      pattern,
      (v) => {
        pattern = v;
        draw();
      },
    ),
  );
  draw();
  return h("div", {}, controls, stage, stats, note);
}

// ───────────────────────── lb ─────────────────────────

export function lbWidget(p: P): HTMLElement {
  const speeds = (p.speeds as number[] | undefined) ?? [1, 1, 1, 0.4];
  const perSpeed = Number(p.perSpeed ?? 10);
  const seconds = Number(p.seconds ?? 120);
  let load = Number(p.load ?? 0.7);
  let algo = String(p.algorithm ?? "rr") as LbAlgo;
  const allowed = ((p.algorithms as string[] | undefined) ?? Object.keys(LB_ALGOS)).filter((a) => a in LB_ALGOS) as LbAlgo[];
  const stage = h("div");
  const table = h("div");
  const note = noteEl();
  function draw() {
    const res = simulateLB({ speeds, perSpeed, load, seconds, algo });
    const W = 680;
    const rowH = 46;
    const c = canvas(W, rowH * speeds.length + 10, "load-svg");
    const L = 150;
    const R = W - 70;
    const maxBusy = Math.max(4, ...res.series.flat());
    speeds.forEach((sp, k) => {
      const y0 = 8 + k * rowH;
      const y1 = y0 + rowH - 12;
      c.append(text(8, y0 + 16, `сервер ${k + 1}`, { class: "lb-name", style: "text-anchor:start" }));
      c.append(text(8, y0 + 32, sp === 1 ? "обычный" : sp < 1 ? `медленный ×${fmtNumber(sp, 1)}` : `быстрый ×${fmtNumber(sp, 1)}`, { class: "load-tick", style: "text-anchor:start" }));
      c.append(svg("line", { x1: L, y1: y1, x2: R, y2: y1, class: "load-axis" }));
      const s = res.series[k];
      const pts = s.map((v, i) => `${(L + (i / (s.length - 1)) * (R - L)).toFixed(1)},${(y1 - (v / maxBusy) * (y1 - y0)).toFixed(1)}`);
      c.append(svg("polyline", { points: pts.join(" "), class: "lb-line", stroke: SERIES[k % SERIES.length] }));
      c.append(text(R + 8, y0 + 16, `${res.handled[k]}`, { class: "lb-name", style: "text-anchor:start" }));
      c.append(text(R + 8, y0 + 32, `макс. ${res.maxQueue[k]}`, { class: "load-tick", style: "text-anchor:start" }));
    });
    stage.replaceChildren(h("div", { class: "label" }, "Занятость серверов во времени (в обработке + в очереди), справа — сколько обработал"), c);
    const all = allowed.map((a) => {
      const r = a === algo ? res : simulateLB({ speeds, perSpeed, load, seconds, algo: a });
      return { a, p50: percentile(r.responses, 50), p99: percentile(r.responses, 99) };
    });
    table.replaceChildren(
      h(
        "table",
        { class: "lb-table" },
        h("tr", {}, h("th", {}, "Способ"), h("th", {}, "ответ p50"), h("th", {}, "ответ p99")),
        ...all.map((x) => h("tr", { class: x.a === algo ? "current" : "" }, h("td", {}, LB_ALGOS[x.a]), h("td", {}, ms(x.p50)), h("td", {}, ms(x.p99)))),
      ),
    );
    const slowK = speeds.indexOf(Math.min(...speeds));
    const tips: Record<LbAlgo, string> = {
      rr: `По кругу каждый сервер получает поровну, и медленному (сервер ${slowK + 1}) достаётся столько же, сколько быстрым: у него копится очередь, и именно его запросы портят p99.`,
      random: "Случайный выбор в среднем тоже даёт поровну, а вдобавок иногда шлёт несколько запросов подряд на один сервер.",
      least: "Новый запрос идёт туда, где меньше всего работы. Медленный сервер сам получает меньше. Но балансировщику нужно знать занятость всех серверов.",
      p2c: "Берём два случайных сервера и отдаём запрос менее занятому. Почти так же хорошо, как «наименее занятому», но не нужно опрашивать всех — так делают Envoy и NGINX (random two).",
    };
    setNote(note, tips[algo]);
  }
  const controls = h(
    "div",
    { class: "viz-controls-col" },
    h(
      "div",
      { class: "viz-row" },
      select(
        "Балансировка",
        allowed.map((a) => ({ value: a, label: LB_ALGOS[a] })),
        algo,
        (v) => {
          algo = v;
          draw();
        },
      ),
    ),
    slider("Нагрузка от общей мощности", { min: 0.3, max: 0.95, step: 0.05, value: load, format: (v) => `${fmtNumber(v * 100, 0)} %` }, (v) => {
      load = v;
      draw();
    }).el,
  );
  draw();
  return h("div", {}, controls, stage, table, note);
}
