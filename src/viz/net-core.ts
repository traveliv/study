// Сетевые расчёты без браузерного кода: IPv4, подсети, выбор маршрута, модель TCP.
// Их использует и визуализация, и проверка курса.

export function parseIp(s: string): number | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s.trim());
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  if (parts.some((x) => x > 255)) return null;
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

export function fmtIp(n: number): string {
  return [24, 16, 8, 0].map((s) => (n >>> s) & 255).join(".");
}

export interface Cidr { ip: number; prefix: number; mask: number; network: number; broadcast: number }

export function parseCidr(s: string): Cidr | null {
  const [addr, pre, extra] = s.trim().split("/");
  if (extra !== undefined || pre === undefined || !/^\d{1,2}$/.test(pre)) return null;
  const ip = parseIp(addr);
  const prefix = Number(pre);
  if (ip === null || prefix > 32) return null;
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const network = (ip & mask) >>> 0;
  const broadcast = (network | (~mask >>> 0)) >>> 0;
  return { ip, prefix, mask, network, broadcast };
}

const SPECIAL: [string, string][] = [
  ["127.0.0.0/8", "loopback: сам компьютер (localhost)"],
  ["10.0.0.0/8", "частный (RFC 1918): только внутри локальной сети"],
  ["172.16.0.0/12", "частный (RFC 1918): так нумерует свои сети Docker"],
  ["192.168.0.0/16", "частный (RFC 1918): домашние и офисные сети"],
  ["100.64.0.0/10", "CGNAT: провайдер прячет абонентов за общим адресом"],
  ["169.254.0.0/16", "link-local: адрес, который ОС выдала себе сама, когда DHCP не ответил"],
  ["224.0.0.0/4", "multicast: групповая рассылка"],
  ["0.0.0.0/8", "«этот компьютер, любой адрес»"],
];

export function classify(ip: number): string {
  for (const [c, label] of SPECIAL) {
    const r = parseCidr(c)!;
    if (((ip & r.mask) >>> 0) === r.network) return label;
  }
  return "публичный: виден из интернета";
}

/** Какие префиксы подходят к адресу и какой из них самый длинный. */
export function longestMatch(ip: number, prefixes: string[]): { matches: boolean[]; best: number | null } {
  let best: number | null = null;
  let bestLen = -1;
  const matches = prefixes.map((p, i) => {
    const c = parseCidr(p);
    if (!c) return false;
    const ok = ((ip & c.mask) >>> 0) === c.network;
    if (ok && c.prefix > bestLen) {
      best = i;
      bestLen = c.prefix;
    }
    return ok;
  });
  return { matches, best };
}

// ───────────────────────── модель TCP ─────────────────────────

export type SegStatus = "wait" | "flight" | "lost" | "acked";

export interface TcpFrame {
  tick: number;
  base: number; // самый ранний неподтверждённый сегмент
  ack: number; // сколько подтвердил получатель (следующий ожидаемый)
  status: SegStatus[];
  received: boolean[];
  events: string[];
}

/**
 * Упрощённый TCP: сегменты 1..n, окно в сегментах, задержка в одну сторону — 1 такт.
 * Получатель хранит пришедшие не по порядку сегменты и подтверждает накопительно.
 * Повтор: по тайм-ауту (4 такта без продвижения) или после трёх дубликатов ACK.
 * Сегменты из lost теряются при первой отправке.
 */
export function simulateTcp(n: number, windowSize: number, lost: number[]): { frames: TcpFrame[]; ticks: number; retransmits: number } {
  const RTO = 4;
  const lostSet = new Set(lost);
  const attempts = new Array(n + 1).fill(0);
  const lastLost = new Array(n + 1).fill(false);
  const received = new Array(n + 1).fill(false);
  let base = 1;
  let next = 1;
  let rcvAck = 1;
  let dup = 0;
  let timer = 0;
  let retransmits = 0;
  type Msg = { kind: "seg"; seq: number; lost: boolean; at: number } | { kind: "ack"; ack: number; at: number };
  let wire: Msg[] = [];
  const frames: TcpFrame[] = [];

  const snapshot = (tick: number, events: string[]): TcpFrame => ({
    tick,
    base,
    ack: rcvAck,
    received: received.slice(1),
    events,
    status: Array.from({ length: n }, (_, k) => {
      const s = k + 1;
      if (s < base) return "acked";
      if (attempts[s] === 0) return "wait";
      if (lastLost[s] && !received[s]) return "lost";
      return "flight";
    }),
  });

  const send = (seq: number, tick: number, events: string[], why = "") => {
    attempts[seq]++;
    const isLost = attempts[seq] === 1 && lostSet.has(seq);
    lastLost[seq] = isLost;
    wire.push({ kind: "seg", seq, lost: isLost, at: tick + 1 });
    if (attempts[seq] > 1) retransmits++;
    events.push(`${why}Отправитель шлёт ${seq}${isLost ? " — и он теряется по дороге" : ""}.`);
  };

  frames.push(snapshot(0, [`Начало: нужно передать ${n} сегментов, окно ${windowSize} — столько можно отправить, не дожидаясь подтверждений.`]));
  for (let tick = 0; tick < 400 && base <= n; tick++) {
    const events: string[] = [];
    const arriving = wire.filter((m) => m.at === tick);
    wire = wire.filter((m) => m.at !== tick);
    for (const m of arriving) {
      if (m.kind === "seg") {
        if (m.lost) continue;
        received[m.seq] = true;
        while (rcvAck <= n && received[rcvAck]) rcvAck++;
        wire.push({ kind: "ack", ack: rcvAck, at: tick + 1 });
        events.push(rcvAck > m.seq ? `Получатель принял ${m.seq}, подтверждает «жду ${rcvAck}».` : `Получатель принял ${m.seq} не по порядку и снова просит «жду ${rcvAck}» (дубликат ACK).`);
      } else if (m.ack > base) {
        base = m.ack;
        dup = 0;
        timer = tick;
      } else if (m.ack === base && base <= n) {
        dup++;
        if (dup === 3) {
          send(base, tick, events, "Три дубликата ACK: быстрый повтор. ");
          timer = tick;
        }
      }
    }
    if (base <= n && attempts[base] > 0 && tick - timer >= RTO) {
      send(base, tick, events, "Тайм-аут: подтверждения нет. ");
      timer = tick;
    }
    while (next <= n && next < base + windowSize) {
      if (attempts[next] === 0) send(next, tick, events);
      if (next === base && attempts[next] === 1) timer = tick;
      next++;
    }
    if (base > n) events.push("Все сегменты подтверждены.");
    frames.push(snapshot(tick + 1, events.length ? events : ["Ждём: сегменты и подтверждения в пути."]));
    if (base > n) break;
  }
  return { frames, ticks: frames[frames.length - 1].tick, retransmits };
}
