// Учебный процессор: ассемблер и исполнитель. Без браузерного кода —
// проверка курса собирает программы из уроков и ловит ошибки заранее.
//
// Память — 32 ячейки по 8 бит. Команда занимает одну ячейку:
// старшие 3 бита — код операции, младшие 5 — адрес (0–31).
//   0 HLT       остановка
//   1 LDA a     A ← M[a]
//   2 STA a     M[a] ← A        (запись в ячейку 31 = вывод на экран)
//   3 ADD a     A ← A + M[a]    (по модулю 256)
//   4 SUB a     A ← A − M[a]    (по модулю 256)
//   5 JMP a     перейти к a
//   6 JZ a      перейти, если A = 0
//   7 JN a      перейти, если A «отрицательно» (старший бит = 1)
// DATA n — не команда, а число в ячейке.

export const OPS = ["HLT", "LDA", "STA", "ADD", "SUB", "JMP", "JZ", "JN"] as const;
export const OUT_ADDR = 31;
export const MEM_SIZE = 32;

export interface Assembled {
  mem: number[];
  kinds: ("code" | "data" | "empty")[];
  labels: Record<string, number>;
  lines: Record<number, string>; // адрес → исходная строка
}

export class AsmError extends Error {}

export function assemble(source: string): Assembled {
  const labels: Record<string, number> = { OUT: OUT_ADDR, out: OUT_ADDR };
  const items: { addr: number; op: string; arg: string; line: number; text: string }[] = [];
  let addr = 0;
  source.split("\n").forEach((raw, idx) => {
    const line = raw.replace(/[;#].*$/, "").trim();
    if (!line) return;
    let rest = line;
    const m = /^([A-Za-zА-Яа-я_][\wА-Яа-я]*):\s*(.*)$/.exec(rest);
    if (m) {
      if (m[1] in labels && m[1].toUpperCase() !== "OUT") throw new AsmError(`строка ${idx + 1}: метка ${m[1]} уже есть`);
      labels[m[1]] = addr;
      rest = m[2];
    }
    if (!rest) return;
    const [op, arg = "", extra] = rest.split(/\s+/);
    if (extra !== undefined) throw new AsmError(`строка ${idx + 1}: лишнее «${extra}»`);
    const OP = op.toUpperCase();
    if (OP !== "DATA" && !(OPS as readonly string[]).includes(OP)) throw new AsmError(`строка ${idx + 1}: неизвестная команда ${op}`);
    if (addr >= OUT_ADDR) throw new AsmError(`строка ${idx + 1}: программа не помещается в память (ячейки 0–30)`);
    items.push({ addr, op: OP, arg, line: idx + 1, text: raw.trim() });
    addr++;
  });
  const mem = new Array(MEM_SIZE).fill(0);
  const kinds: Assembled["kinds"] = new Array(MEM_SIZE).fill("empty");
  const lines: Record<number, string> = {};
  for (const it of items) {
    const resolve = (a: string): number => {
      if (/^-?\d+$/.test(a)) return Number(a);
      if (a in labels) return labels[a];
      throw new AsmError(`строка ${it.line}: неизвестная метка «${a}»`);
    };
    lines[it.addr] = it.text;
    if (it.op === "DATA") {
      const n = resolve(it.arg || "0");
      if (n < -128 || n > 255) throw new AsmError(`строка ${it.line}: DATA — число от −128 до 255`);
      mem[it.addr] = (n + 256) % 256;
      kinds[it.addr] = "data";
    } else {
      const code = OPS.indexOf(it.op as (typeof OPS)[number]);
      const needsArg = it.op !== "HLT";
      const a = needsArg ? resolve(it.arg) : 0;
      if (needsArg && !it.arg) throw new AsmError(`строка ${it.line}: команде ${it.op} нужен адрес`);
      if (a < 0 || a > 31) throw new AsmError(`строка ${it.line}: адрес должен быть от 0 до 31`);
      mem[it.addr] = (code << 5) | a;
      kinds[it.addr] = "code";
    }
  }
  return { mem, kinds, labels, lines };
}

export function disasm(value: number): string {
  const op = OPS[value >> 5];
  return op === "HLT" ? "HLT" : `${op} ${value & 31}`;
}

export type Phase = "fetch" | "decode" | "execute";

export interface CpuState {
  pc: number;
  ir: number;
  a: number;
  mem: number[];
  out: number[];
  phase: Phase;
  note: string;
  read: number | null;
  write: number | null;
  halted: boolean;
}

const signed = (v: number) => (v >= 128 ? v - 256 : v);

/** Полная трасса выполнения по фазам: выборка, декодирование, исполнение. */
export function trace(asm: Assembled, maxSteps = 400): { frames: CpuState[]; stopped: string } {
  let s: CpuState = { pc: 0, ir: 0, a: 0, mem: [...asm.mem], out: [], phase: "execute", note: "Процессор включён: PC = 0, A = 0. Сейчас он возьмёт первую команду из ячейки 0.", read: null, write: null, halted: false };
  const frames: CpuState[] = [s];
  let stopped = "";
  for (let step = 0; step < maxSteps; step++) {
    // Выборка
    const ir = s.mem[s.pc];
    s = { ...s, ir, pc: (s.pc + 1) % MEM_SIZE, phase: "fetch", read: s.pc, write: null, note: `Выборка: берём байт из ячейки ${s.pc} (на неё указывает PC) в регистр команды IR. PC увеличивается: ${(s.pc + 1) % MEM_SIZE}.` };
    frames.push(s);
    const op = OPS[ir >> 5];
    const arg = ir & 31;
    s = { ...s, phase: "decode", read: null, note: `Декодирование: ${ir} = ${ir.toString(2).padStart(8, "0")}₂. Старшие 3 бита ${(ir >> 5).toString(2).padStart(3, "0")} — код ${op}, младшие 5 бит ${arg.toString(2).padStart(5, "0")} — адрес ${arg}.` };
    frames.push(s);
    const mem = [...s.mem];
    let { a, pc } = s;
    const out = [...s.out];
    let note = "";
    let read: number | null = null;
    let write: number | null = null;
    let halted = false;
    switch (op) {
      case "HLT":
        halted = true;
        note = "HLT: процессор останавливается.";
        break;
      case "LDA":
        a = mem[arg];
        read = arg;
        note = `LDA ${arg}: копируем число из ячейки ${arg} в A. A = ${a}.`;
        break;
      case "STA":
        mem[arg] = a;
        write = arg;
        if (arg === OUT_ADDR) {
          out.push(signed(a));
          note = `STA ${arg}: запись в ячейку 31 — это порт вывода. На экран: ${signed(a)}.`;
        } else note = `STA ${arg}: копируем A (${a}) в ячейку ${arg}.`;
        break;
      case "ADD": {
        const r = (a + mem[arg]) % 256;
        note = `ADD ${arg}: A = ${a} + ${mem[arg]} = ${r}${a + mem[arg] > 255 ? " (переполнение: результат по модулю 256)" : ""}.`;
        a = r;
        read = arg;
        break;
      }
      case "SUB": {
        const r = (a - mem[arg] + 256) % 256;
        note = `SUB ${arg}: A = ${a} − ${mem[arg]} = ${r}${a - mem[arg] < 0 ? ` (это ${signed(r)} в дополнительном коде)` : ""}.`;
        a = r;
        read = arg;
        break;
      }
      case "JMP":
        pc = arg;
        note = `JMP ${arg}: в PC кладём ${arg}. Следующая команда — оттуда.`;
        break;
      case "JZ":
        if (a === 0) {
          pc = arg;
          note = `JZ ${arg}: A = 0, поэтому переходим к ${arg}.`;
        } else note = `JZ ${arg}: A = ${a}, не ноль — переход не делаем, идём дальше.`;
        break;
      case "JN":
        if (a >= 128) {
          pc = arg;
          note = `JN ${arg}: A отрицательно (${signed(a)}), переходим к ${arg}.`;
        } else note = `JN ${arg}: A = ${a} не отрицательно, идём дальше.`;
        break;
    }
    s = { pc, ir, a, mem, out, phase: "execute", note, read, write, halted };
    frames.push(s);
    if (halted) {
      stopped = "halt";
      break;
    }
  }
  if (!stopped) stopped = "limit";
  return { frames, stopped };
}
