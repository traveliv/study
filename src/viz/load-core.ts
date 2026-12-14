// Расчёты для схем учебника «Высокие нагрузки»: перцентили задержек, очередь,
// консистентное хеширование, ограничители частоты, балансировщики.
// Без DOM, чтобы проверять отдельно.

/** Детерминированный генератор (xorshift32): одинаковая картинка при каждом открытии. */
export function makeRng(seed = 42): () => number {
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

export function expSample(r: () => number, mean: number): number {
  return -Math.log(1 - r()) * mean;
}

function gauss(r: () => number): number {
  const u = Math.max(r(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
}

/** Перцентиль по правилу ближайшего ранга: наименьшее значение, не меньше которого p % выборки. */
export function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return NaN;
  const k = Math.max(0, Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[k];
}

export function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN;
}

// ───────────── перцентили ─────────────

export interface LatencyOpts {
  n: number;
  base: number; // типичное время ответа, мс
  tail: number; // доля медленных ответов одного вызова, 0…1
  slow: number; // время медленного ответа, мс
  fanout: number; // сколько вызовов делает один запрос (ответ = самый медленный)
  seed?: number;
}

export function latencySamples(o: LatencyOpts): number[] {
  const r = makeRng(o.seed ?? 7);
  const one = () => (r() < o.tail ? o.slow * (0.7 + 0.6 * r()) : o.base * Math.exp(0.3 * gauss(r)));
  const out: number[] = [];
  for (let i = 0; i < o.n; i++) {
    let worst = 0;
    for (let k = 0; k < Math.max(1, o.fanout); k++) worst = Math.max(worst, one());
    out.push(worst);
  }
  return out.sort((a, b) => a - b);
}

/** Гистограмма на логарифмической шкале: границы корзин и их размеры. */
export function logHistogram(sorted: number[], bins: number, lo: number, hi: number): { edges: number[]; counts: number[] } {
  const a = Math.log10(lo);
  const b = Math.log10(hi);
  const edges = Array.from({ length: bins + 1 }, (_, i) => 10 ** (a + ((b - a) * i) / bins));
  const counts = Array(bins).fill(0);
  for (const v of sorted) {
    const k = Math.floor(((Math.log10(Math.max(lo, Math.min(hi * 0.9999, v))) - a) / (b - a)) * bins);
    counts[Math.max(0, Math.min(bins - 1, k))]++;
  }
  return { edges, counts };
}

// ───────────── очередь ─────────────

export interface QueueOpts {
  rate: number; // запросов в секунду
  service: number; // среднее время обработки, мс
  workers: number;
  seconds: number;
  random: boolean; // случайные интервалы и длительности (экспоненциальные) или ровные
  seed?: number;
}

export interface QueueResult {
  t: number[]; // моменты замеров, с
  waiting: number[]; // длина очереди (без обслуживаемых) в эти моменты
  waits: number[]; // ожидание каждого запроса в очереди, мс (по возрастанию)
  responses: number[]; // ожидание + обработка, мс (по возрастанию)
  utilization: number; // ρ = λ·S / c
  served: number;
  maxQueue: number;
}

export function simulateQueue(o: QueueOpts): QueueResult {
  const r = makeRng(o.seed ?? 3);
  const S = o.service / 1000;
  const c = Math.max(1, Math.round(o.workers));
  const free = Array(c).fill(0); // когда освободится каждый воркер, с
  const arrivals: number[] = [];
  let t = 0;
  for (;;) {
    t += o.random ? expSample(r, 1 / o.rate) : 1 / o.rate;
    if (t > o.seconds) break;
    arrivals.push(t);
  }
  const starts: number[] = [];
  const waits: number[] = [];
  const responses: number[] = [];
  for (const a of arrivals) {
    let k = 0;
    for (let j = 1; j < c; j++) if (free[j] < free[k]) k = j;
    const start = Math.max(a, free[k]);
    const dur = o.random ? expSample(r, S) : S;
    free[k] = start + dur;
    starts.push(start);
    waits.push((start - a) * 1000);
    responses.push((start - a + dur) * 1000);
  }
  // длина очереди: пришли, но ещё не начали обслуживаться
  const step = o.seconds / 240;
  const ts: number[] = [];
  const waiting: number[] = [];
  let i1 = 0;
  let maxQueue = 0;
  const startsSorted = [...starts].sort((a, b) => a - b);
  let i2 = 0;
  for (let x = 0; x <= o.seconds + 1e-9; x += step) {
    while (i1 < arrivals.length && arrivals[i1] <= x) i1++;
    while (i2 < startsSorted.length && startsSorted[i2] <= x) i2++;
    const q = i1 - i2;
    ts.push(x);
    waiting.push(q);
    maxQueue = Math.max(maxQueue, q);
  }
  return {
    t: ts,
    waiting,
    waits: waits.sort((a, b) => a - b),
    responses: responses.sort((a, b) => a - b),
    utilization: (o.rate * S) / c,
    served: arrivals.length,
    maxQueue,
  };
}

// ───────────── консистентное хеширование ─────────────

/** FNV-1a, 32 бита. */
export function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  // Перемешивание в конце, чтобы похожие строки разлетались по кругу
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

export interface RingPoint {
  pos: number; // 0…1 по кругу
  server: string;
}

export function ringPoints(servers: string[], vnodes: number): RingPoint[] {
  const pts: RingPoint[] = [];
  for (const s of servers) for (let v = 0; v < Math.max(1, vnodes); v++) pts.push({ pos: fnv1a(`${s}#${v}`) / 2 ** 32, server: s });
  return pts.sort((a, b) => a.pos - b.pos);
}

export function ringOwner(points: RingPoint[], pos: number): string {
  for (const p of points) if (p.pos >= pos) return p.server;
  return points[0].server;
}

export function assignKeys(keys: string[], servers: string[], mode: "ring" | "mod", vnodes: number): Map<string, string> {
  const out = new Map<string, string>();
  if (!servers.length) return out;
  const pts = ringPoints(servers, vnodes);
  for (const k of keys) {
    const h = fnv1a(k);
    out.set(k, mode === "mod" ? servers[h % servers.length] : ringOwner(pts, h / 2 ** 32));
  }
  return out;
}

// ───────────── ограничение частоты ─────────────

export type RateAlgo = "token" | "fixed" | "sliding";

export interface RateOpts {
  limit: number; // запросов за окно (fixed, sliding) или ёмкость ведра (token)
  window: number; // окно, с (для token: ведро наполняется limit токенами за window секунд)
}

export interface RateResult {
  accepted: boolean[];
  level: { t: number; v: number }[]; // токены в ведре (только token)
  maxPerWindow: number; // наибольшее число пропущенных запросов за любое окно длиной window
}

export function rateLimit(algo: RateAlgo, times: number[], o: RateOpts): RateResult {
  const accepted: boolean[] = [];
  const level: { t: number; v: number }[] = [];
  if (algo === "token") {
    const refill = o.limit / o.window;
    let tokens = o.limit;
    let last = 0;
    level.push({ t: 0, v: tokens });
    for (const t of times) {
      tokens = Math.min(o.limit, tokens + (t - last) * refill);
      last = t;
      level.push({ t, v: tokens });
      if (tokens >= 1) {
        tokens -= 1;
        accepted.push(true);
      } else accepted.push(false);
      level.push({ t, v: tokens });
    }
  } else if (algo === "fixed") {
    let win = -1;
    let count = 0;
    for (const t of times) {
      const w = Math.floor(t / o.window);
      if (w !== win) {
        win = w;
        count = 0;
      }
      if (count < o.limit) {
        count++;
        accepted.push(true);
      } else accepted.push(false);
    }
  } else {
    const log: number[] = [];
    let head = 0;
    for (const t of times) {
      while (head < log.length && log[head] <= t - o.window) head++;
      if (log.length - head < o.limit) {
        log.push(t);
        accepted.push(true);
      } else accepted.push(false);
    }
  }
  const ok = times.filter((_, i) => accepted[i]);
  let maxPerWindow = 0;
  let j = 0;
  for (let i = 0; i < ok.length; i++) {
    while (ok[i] - ok[j] >= o.window) j++;
    maxPerWindow = Math.max(maxPerWindow, i - j + 1);
  }
  return { accepted, level, maxPerWindow };
}

/** Поток запросов для схемы ограничителя. */
export function requestPattern(kind: string, seconds: number, seed = 5): number[] {
  const r = makeRng(seed);
  const out: number[] = [];
  if (kind === "steady") {
    for (let t = 0.05; t < seconds; t += 0.25) out.push(t);
  } else if (kind === "boundary") {
    // Пачки на стыке окон: конец одной секунды и начало следующей
    for (let s = 1; s < seconds; s += 3) {
      for (let k = 0; k < 10; k++) out.push(s - 0.2 + k * 0.018);
      for (let k = 0; k < 10; k++) out.push(s + 0.02 + k * 0.018);
    }
  } else if (kind === "attack") {
    for (let t = 0.02; t < seconds; t += 0.04) out.push(t);
  } else {
    // всплески: спокойно, потом пачка
    let t = 0;
    while (t < seconds) {
      t += expSample(r, 0.45);
      if (r() < 0.15) for (let k = 0; k < 12 && t < seconds; k++, t += 0.03) out.push(t);
      else if (t < seconds) out.push(t);
    }
  }
  return out.filter((t) => t < seconds).sort((a, b) => a - b);
}

// ───────────── балансировщик ─────────────

export type LbAlgo = "rr" | "random" | "least" | "p2c";
export const LB_ALGOS: Record<LbAlgo, string> = {
  rr: "по кругу (round robin)",
  random: "случайно",
  least: "наименьше занятому (least connections)",
  p2c: "лучший из двух случайных",
};

export interface LbOpts {
  speeds: number[]; // относительная скорость серверов (1 — обычный)
  perSpeed: number; // запросов в секунду, которые выдерживает сервер со скоростью 1
  load: number; // доля от суммарной мощности, 0…1
  seconds: number;
  algo: LbAlgo;
  seed?: number;
}

export interface LbResult {
  handled: number[];
  maxQueue: number[];
  series: number[][]; // занятость каждого сервера (в обработке + очередь) по времени
  responses: number[]; // время ответа, мс, по возрастанию
}

export function simulateLB(o: LbOpts): LbResult {
  const r = makeRng(o.seed ?? 11);
  const n = o.speeds.length;
  const capacity = o.speeds.reduce((a, b) => a + b, 0) * o.perSpeed;
  const rate = capacity * o.load;
  const lastFinish = Array(n).fill(0);
  const pending: number[][] = Array.from({ length: n }, () => []); // моменты окончания заданий
  const handled = Array(n).fill(0);
  const maxQueue = Array(n).fill(0);
  const responses: number[] = [];
  const samples = 200;
  const series: number[][] = Array.from({ length: n }, () => []);
  let nextSample = 0;
  let rr = 0;
  let t = 0;
  const busy = (k: number, now: number) => {
    const q = pending[k];
    while (q.length && q[0] <= now) q.shift();
    return q.length;
  };
  for (;;) {
    t += expSample(r, 1 / rate);
    if (t > o.seconds) break;
    while (nextSample <= t && series[0].length < samples) {
      for (let k = 0; k < n; k++) series[k].push(busy(k, nextSample));
      nextSample += o.seconds / samples;
    }
    let k: number;
    if (o.algo === "rr") k = rr++ % n;
    else if (o.algo === "random") k = Math.floor(r() * n);
    else if (o.algo === "least") {
      k = 0;
      for (let j = 1; j < n; j++) if (busy(j, t) < busy(k, t)) k = j;
    } else {
      const a = Math.floor(r() * n);
      let b = Math.floor(r() * (n - 1));
      if (b >= a) b++;
      k = busy(a, t) <= busy(b, t) ? a : b;
    }
    const dur = expSample(r, 1 / (o.speeds[k] * o.perSpeed));
    const start = Math.max(t, lastFinish[k]);
    lastFinish[k] = start + dur;
    pending[k].push(start + dur);
    handled[k]++;
    maxQueue[k] = Math.max(maxQueue[k], busy(k, t));
    responses.push((start + dur - t) * 1000);
  }
  while (series[0].length < samples) {
    for (let k = 0; k < n; k++) series[k].push(busy(k, nextSample));
    nextSample += o.seconds / samples;
  }
  return { handled, maxQueue, series, responses: responses.sort((a, b) => a - b) };
}
