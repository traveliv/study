// Какие визуализации есть и какие у них поля. Без браузерного кода:
// этот файл используют и разбор курса, и проверка курса в Node.
//
// Каждое поле описано так: [тип, обязательное?]. Типы:
//   int, number, string, bool, list (любой список), strings (список строк),
//   numbers (список чисел), objects (список объектов), object, any
// Сложные проверки (например, что переходы автомата ведут в существующие
// состояния) — в extra.

import { AsmError, assemble } from "./cpu-core.ts";
import { parseCidr, parseIp } from "./net-core.ts";
import { GRAPH_ALGOS, SORTS } from "./algo-core.ts";
import { LB_ALGOS } from "./load-core.ts";

type FieldType = "int" | "number" | "string" | "bool" | "list" | "strings" | "numbers" | "objects" | "object" | "any";

interface WidgetSpec {
  fields: Record<string, [FieldType, boolean?]>;
  extra?: (p: Record<string, unknown>) => string[];
}

const ident = /^[A-Za-z_][A-Za-z0-9_]*$/;

function objects(p: unknown): Record<string, unknown>[] {
  return Array.isArray(p) ? (p as Record<string, unknown>[]) : [];
}

export const WIDGETS: Record<string, WidgetSpec> = {
  // ── Computer Science ──
  bits: {
    fields: { width: ["int"], value: ["int"], signed: ["bool"], signedToggle: ["bool"], showChar: ["bool"] },
    extra: (p) => (p.width !== undefined && ![4, 8, 16, 32].includes(p.width as number) ? ["width: 4, 8, 16 или 32"] : []),
  },
  float: { fields: { value: ["number"], bits: ["int"] } },
  utf8: { fields: { text: ["string"], utf16: ["bool"] } },
  gates: {
    fields: { preset: ["string", true], gate: ["string"] },
    extra: (p) =>
      ["gate", "half-adder", "full-adder", "adder4", "latch", "mux"].includes(String(p.preset))
        ? []
        : ["preset: gate, half-adder, full-adder, adder4, latch или mux"],
  },
  cpu: {
    fields: { program: ["string", true], speed: ["int"] },
    extra: (p) => {
      try {
        assemble(String(p.program));
        return [];
      } catch (e) {
        return [e instanceof AsmError ? `программа: ${e.message}` : String(e)];
      }
    },
  },
  latency: { fields: { items: ["objects"], human: ["string"] } },
  cache: {
    fields: { size: ["int"], policy: ["string"], sequence: ["list", true], editable: ["bool"], policies: ["strings"] },
    extra: (p) => (p.policy && !["lru", "fifo", "lfu"].includes(String(p.policy)) ? ["policy: lru, fifo или lfu"] : []),
  },
  scheduler: {
    fields: { processes: ["objects", true], algorithm: ["string"], quantum: ["int"] },
    extra: (p) =>
      objects(p.processes).flatMap((x, i) =>
        typeof x.burst !== "number" || typeof x.arrival !== "number" || !x.name ? [`processes[${i}]: нужны name, arrival, burst`] : [],
      ),
  },
  race: { fields: { lock: ["bool"], threads: ["int"], increments: ["int"] } },
  fsm: {
    fields: {
      states: ["objects", true],
      start: ["string", true],
      transitions: ["objects", true],
      input: ["string"],
      inputs: ["strings"],
      width: ["int"],
      height: ["int"],
      accepted: ["string"],
      rejected: ["string"],
    },
    extra: (p) => {
      const ids = new Set(objects(p.states).map((s) => String(s.id)));
      const errs: string[] = [];
      if (!ids.has(String(p.start))) errs.push(`start «${p.start}» нет среди states`);
      objects(p.transitions).forEach((t, i) => {
        if (!ids.has(String(t.from))) errs.push(`transitions[${i}].from «${t.from}» нет среди states`);
        if (!ids.has(String(t.to))) errs.push(`transitions[${i}].to «${t.to}» нет среди states`);
        if (t.on === undefined) errs.push(`transitions[${i}]: нет on`);
      });
      objects(p.states).forEach((s, i) => {
        if (typeof s.x !== "number" || typeof s.y !== "number") errs.push(`states[${i}]: нужны x и y`);
      });
      return errs;
    },
  },
  vmem: { fields: { pageSize: ["int"], table: ["objects", true], address: ["string"], addresses: ["strings"] } },

  // ── Сети ──
  packet: { fields: { layers: ["objects"], payload: ["string"], payloadBytes: ["int"], payloadName: ["string"] } },
  subnet: {
    fields: { address: ["string"], presets: ["strings"], check: ["string"] },
    extra: (p) => [...(p.address ? [String(p.address)] : []), ...((p.presets as string[] | undefined) ?? [])].flatMap((a) => (parseCidr(String(a)) ? [] : [`адрес «${a}»: нужно вида 192.168.1.10/24`])),
  },
  routes: {
    fields: { routes: ["objects", true], destination: ["string"], destinations: ["strings"] },
    extra: (p) => [
      ...objects(p.routes).flatMap((r, i) => (parseCidr(String(r.prefix)) ? [] : [`routes[${i}].prefix «${r.prefix}»: нужно вида 10.0.0.0/8`])),
      ...((p.destinations as string[] | undefined) ?? []).flatMap((d) => (parseIp(String(d)) === null ? [`destinations: «${d}» — не IP-адрес`] : [])),
    ],
  },
  tcp: { fields: { segments: ["int"], window: ["int"], lost: ["list"] } },

  // ── Алгоритмы ──
  sort: {
    fields: { values: ["numbers"], n: ["int"], algorithm: ["string"], algorithms: ["strings"], data: ["string"] },
    extra: (p) => {
      const names = [p.algorithm, ...((p.algorithms as string[] | undefined) ?? [])].filter((x) => x !== undefined).map(String);
      return names.filter((a) => !(a in SORTS)).map((a) => `алгоритм «${a}»: есть ${Object.keys(SORTS).join(", ")}`);
    },
  },
  bsearch: { fields: { values: ["numbers"], target: ["number"], targets: ["numbers"] } },
  hash: {
    fields: { keys: ["strings"], size: ["int"], mode: ["string"], resize: ["bool"] },
    extra: (p) => (p.mode !== undefined && !["chain", "linear"].includes(String(p.mode)) ? ["mode: chain или linear"] : []),
  },
  heap: {
    fields: { ops: ["list"] },
    extra: (p) => ((p.ops as unknown[] | undefined) ?? []).flatMap((o, i) => (typeof o === "number" || String(o).toLowerCase() === "pop" ? [] : [`ops[${i}]: число или pop`])),
  },
  bst: {
    fields: { values: ["numbers"], mode: ["string"] },
    extra: (p) => (p.mode !== undefined && !["insert", "inorder", "preorder", "postorder", "bfs"].includes(String(p.mode)) ? ["mode: insert, inorder, preorder, postorder или bfs"] : []),
  },
  graph: {
    fields: {
      nodes: ["objects", true],
      edges: ["objects", true],
      directed: ["bool"],
      start: ["string"],
      algorithm: ["string"],
      algorithms: ["strings"],
      weights: ["bool"],
      width: ["int"],
      height: ["int"],
    },
    extra: (p) => {
      const ids = new Set(objects(p.nodes).map((n) => String(n.id)));
      const errs: string[] = [];
      objects(p.nodes).forEach((n, i) => {
        if (typeof n.x !== "number" || typeof n.y !== "number") errs.push(`nodes[${i}]: нужны числа x и y`);
      });
      objects(p.edges).forEach((e, i) => {
        if (!ids.has(String(e.from)) || !ids.has(String(e.to))) errs.push(`edges[${i}]: вершины ${e.from} → ${e.to} нет среди nodes`);
      });
      if (p.start !== undefined && !ids.has(String(p.start))) errs.push(`start «${p.start}» нет среди nodes`);
      const names = [p.algorithm, ...((p.algorithms as string[] | undefined) ?? [])].filter((x) => x !== undefined).map(String);
      for (const a of names) if (!(a in GRAPH_ALGOS)) errs.push(`алгоритм «${a}»: есть ${Object.keys(GRAPH_ALGOS).join(", ")}`);
      return errs;
    },
  },
  dp: {
    fields: {
      preset: ["string", true],
      a: ["string"],
      b: ["string"],
      weights: ["numbers"],
      values: ["numbers"],
      capacity: ["int"],
      coins: ["numbers"],
      amount: ["int"],
      grid: ["strings"],
    },
    extra: (p) => (["lcs", "edit", "knapsack", "coins", "paths"].includes(String(p.preset)) ? [] : ["preset: lcs, edit, knapsack, coins или paths"]),
  },
  recursion: {
    fields: { fn: ["string"], n: ["int"], memo: ["bool"], memoToggle: ["bool"] },
    extra: (p) => {
      const fn = String(p.fn ?? "fib");
      const n = Number(p.n ?? 5);
      if (!["fib", "fact", "hanoi"].includes(fn)) return ["fn: fib, fact или hanoi"];
      const max = fn === "fib" ? 7 : fn === "hanoi" ? 4 : 10;
      return n < 0 || n > max ? [`n для ${fn}: от 0 до ${max}, иначе дерево не поместится`] : [];
    },
  },

  // ── Высокие нагрузки ──
  percentiles: {
    fields: { base: ["number"], tail: ["number"], slow: ["number"], fanout: ["int"], samples: ["int"], fanoutControl: ["bool"] },
    extra: (p) => (p.tail !== undefined && (Number(p.tail) < 0 || Number(p.tail) > 0.1) ? ["tail — доля от 0 до 0.1"] : []),
  },
  queue: { fields: { rate: ["number"], service: ["number"], workers: ["int"], seconds: ["number"], random: ["bool"], maxRate: ["number"], maxWorkers: ["int"] } },
  ring: {
    fields: { servers: ["strings"], keys: ["int"], vnodes: ["int"], mode: ["string"] },
    extra: (p) => {
      const errs: string[] = [];
      if (p.mode !== undefined && !["ring", "mod"].includes(String(p.mode))) errs.push("mode: ring или mod");
      const pool = ["A", "B", "C", "D", "E", "F", "G", "H"];
      for (const s of (p.servers as string[] | undefined) ?? []) if (!pool.includes(String(s))) errs.push(`servers: только буквы A–H, а не «${s}»`);
      return errs;
    },
  },
  ratelimit: {
    fields: { algorithm: ["string"], algorithms: ["strings"], pattern: ["string"], limit: ["int"], window: ["number"], seconds: ["int"] },
    extra: (p) => {
      const errs: string[] = [];
      for (const a of [p.algorithm, ...((p.algorithms as string[] | undefined) ?? [])].filter((x) => x !== undefined).map(String))
        if (!["token", "fixed", "sliding"].includes(a)) errs.push(`алгоритм «${a}»: есть token, fixed, sliding`);
      if (p.pattern !== undefined && !["bursty", "boundary", "steady", "attack"].includes(String(p.pattern))) errs.push("pattern: bursty, boundary, steady или attack");
      return errs;
    },
  },
  lb: {
    fields: { speeds: ["numbers"], perSpeed: ["number"], seconds: ["number"], load: ["number"], algorithm: ["string"], algorithms: ["strings"] },
    extra: (p) =>
      [p.algorithm, ...((p.algorithms as string[] | undefined) ?? [])]
        .filter((x) => x !== undefined)
        .map(String)
        .filter((a) => !(a in LB_ALGOS))
        .map((a) => `алгоритм «${a}»: есть ${Object.keys(LB_ALGOS).join(", ")}`),
  },

  // ── Общие ──
  calc: {
    fields: { inputs: ["objects", true], outputs: ["objects", true], note: ["string"] },
    extra: (p) => {
      const errs: string[] = [];
      objects(p.inputs).forEach((x, i) => {
        if (!ident.test(String(x.id))) errs.push(`inputs[${i}].id должен быть именем переменной`);
        if (typeof x.value !== "number") errs.push(`inputs[${i}].value — число`);
      });
      const names = objects(p.inputs).map((x) => String(x.id));
      objects(p.outputs).forEach((x, i) => {
        if (!x.expr) errs.push(`outputs[${i}]: нет expr`);
        else if (x.id !== undefined && !ident.test(String(x.id))) errs.push(`outputs[${i}].id должен быть именем переменной`);
        else {
          try {
            const outs = objects(p.outputs).slice(0, i).filter((o) => o.id).map((o) => String(o.id));
            // eslint-disable-next-line no-new-func
            new Function(...names, ...outs, "with (Math) { return (" + String(x.expr) + "); }");
          } catch (e) {
            errs.push(`outputs[${i}].expr не разбирается: ${(e as Error).message}`);
          }
        }
      });
      return errs;
    },
  },
  plot: {
    fields: {
      functions: ["objects", true],
      x: ["numbers", true],
      y: ["numbers"],
      log: ["bool"],
      logToggle: ["bool"],
      xLabel: ["string"],
      yLabel: ["string"],
      marker: ["number"],
      points: ["objects"],
    },
    extra: (p) => {
      const errs: string[] = [];
      objects(p.functions).forEach((f, i) => {
        try {
          // eslint-disable-next-line no-new-func
          new Function("x", "with (Math) { return (" + String(f.expr) + "); }");
        } catch (e) {
          errs.push(`functions[${i}].expr не разбирается: ${(e as Error).message}`);
        }
      });
      if (Array.isArray(p.x) && p.x.length !== 2) errs.push("x: [от, до]");
      return errs;
    },
  },
  sequence: {
    fields: { actors: ["strings", true], steps: ["objects", true], height: ["int"] },
    extra: (p) => {
      const actors = new Set((p.actors as string[]) ?? []);
      return objects(p.steps).flatMap((s, i) => {
        const errs: string[] = [];
        if (s.from !== undefined && !actors.has(String(s.from))) errs.push(`steps[${i}].from «${s.from}» нет среди actors`);
        if (s.to !== undefined && !actors.has(String(s.to))) errs.push(`steps[${i}].to «${s.to}» нет среди actors`);
        if (s.from === undefined && s.over === undefined) errs.push(`steps[${i}]: нужен from/to или over (заметка)`);
        return errs;
      });
    },
  },
  stack: { fields: { frames: ["objects", true], label: ["string"] } },
  bars: {
    fields: { items: ["objects", true], unit: ["string"], log: ["bool"], max: ["number"] },
  },
};

function typeOk(type: FieldType, v: unknown): boolean {
  switch (type) {
    case "int":
      return typeof v === "number" && Number.isInteger(v);
    case "number":
      return typeof v === "number" && Number.isFinite(v);
    case "string":
      return typeof v === "string" || typeof v === "number";
    case "bool":
      return typeof v === "boolean";
    case "list":
      return Array.isArray(v);
    case "strings":
      return Array.isArray(v) && v.every((x) => typeof x === "string" || typeof x === "number");
    case "numbers":
      return Array.isArray(v) && v.every((x) => typeof x === "number");
    case "objects":
      return Array.isArray(v) && v.every((x) => x && typeof x === "object" && !Array.isArray(x));
    case "object":
      return !!v && typeof v === "object" && !Array.isArray(v);
    case "any":
      return true;
  }
}

/** Ошибки в описании визуализации (пустой список — всё хорошо). */
export function validateViz(widget: string, params: Record<string, unknown>): string[] {
  const spec = WIDGETS[widget];
  if (!spec) return [`неизвестный widget «${widget}». Есть: ${Object.keys(WIDGETS).join(", ")}`];
  const errs: string[] = [];
  for (const [name, [type, required]] of Object.entries(spec.fields)) {
    const v = params[name];
    if (v === undefined || v === null) {
      if (required) errs.push(`нет поля ${name}`);
      continue;
    }
    if (!typeOk(type, v)) errs.push(`поле ${name}: ожидали ${type}, получили ${JSON.stringify(v).slice(0, 60)}`);
  }
  for (const key of Object.keys(params)) {
    if (!(key in spec.fields)) errs.push(`лишнее поле ${key} (есть: ${Object.keys(spec.fields).join(", ")})`);
  }
  if (!errs.length && spec.extra) errs.push(...spec.extra(params));
  return errs;
}
