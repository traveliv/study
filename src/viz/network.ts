// Сетевые визуализации: упаковка пакета по уровням, подсеть, таблица маршрутов, окно TCP.
// Расчёты (ipv4, подсети, симуляция TCP) — в net-core.ts, без браузерного кода.
import { h } from "../ui/dom.ts";
import { button, canvas, select, SERIES, stepper, svg, text, textInput } from "./kit.ts";
import { classify, fmtIp, longestMatch, parseCidr, parseIp, simulateTcp, type TcpFrame } from "./net-core.ts";

type P = Record<string, unknown>;
type Obj = Record<string, unknown>;

// ───────────────────────── packet ─────────────────────────

interface Layer { name: string; header: string; bytes: number; trailer: number; note: string }

const DEFAULT_LAYERS: Layer[] = [
  { name: "TCP", header: "порт 51544 → 443 · seq 1001 · ack 1 · флаги PSH, ACK", bytes: 20, trailer: 0, note: "Транспортный уровень добавляет порты (какой программе на компьютере отдать данные) и номера байтов для надёжной доставки." },
  { name: "IP", header: "10.0.0.5 → 93.184.216.34 · TTL 64 · протокол TCP", bytes: 20, trailer: 0, note: "Сетевой уровень добавляет IP-адреса отправителя и получателя: по ним пакет найдёт дорогу через весь интернет." },
  { name: "Ethernet", header: "MAC 3c:22:fb:01:02:03 → a4:91:b1:0e:0f:10 · тип IPv4", bytes: 14, trailer: 4, note: "Канальный уровень добавляет MAC-адреса: куда передать кадр **в этой** локальной сети (обычно роутеру). В конце — контрольная сумма (4 байта)." },
];

export function packetWidget(p: P): HTMLElement {
  const layers: Layer[] = ((p.layers as Obj[] | undefined) ?? (DEFAULT_LAYERS as unknown as Obj[])).map((l) => ({
    name: String(l.name),
    header: String(l.header ?? ""),
    bytes: Number(l.bytes ?? 0),
    trailer: Number(l.trailer ?? 0),
    note: String(l.note ?? ""),
  }));
  const payload = String(p.payload ?? "GET /games/42 HTTP/1.1 · Host: example.com · ...");
  const payloadBytes = Number(p.payloadBytes ?? 400);
  const payloadName = String(p.payloadName ?? "HTTP");
  const root = h("div", { class: "viz-packet" });
  const stage = h("div");
  const note = h("div", { class: "viz-note" });

  // Кадры: отправка (обёртываем слой за слоем), путь по проводу, приём (разворачиваем)
  interface Frame { depth: number; note: string; side: "send" | "wire" | "recv" }
  const frames: Frame[] = [{ depth: 0, side: "send", note: `Программа отдаёт ядру данные: ${payloadBytes} байт запроса ${payloadName}. Дальше ими занимается сетевой стек ОС.` }];
  layers.forEach((l, i) => frames.push({ depth: i + 1, side: "send", note: `${l.name}: +${l.bytes + l.trailer} байт. ${l.note}` }));
  frames.push({ depth: layers.length, side: "wire", note: "Кадр уходит в провод или эфир как последовательность битов. Каждый роутер по пути снимает внешний слой, смотрит IP-адрес, решает, куда дальше, и заворачивает пакет в новый кадр для следующего участка." });
  for (let i = layers.length - 1; i >= 0; i--) {
    const l = layers[i];
    frames.push({ depth: i, side: "recv", note: `Получатель снимает слой ${l.name}: проверяет, что он адресован ему, и передаёт содержимое выше.` });
  }
  frames[frames.length - 1].note = `Программа-получатель видит только свои ${payloadBytes} байт ${payloadName}. Все заголовки нижних уровней сняты ядром.`;

  function draw(f: Frame) {
    const shown = layers.slice(0, f.depth).reverse(); // внешний слой первым
    const total = payloadBytes + layers.slice(0, f.depth).reduce((s, l) => s + l.bytes + l.trailer, 0);
    const overhead = total - payloadBytes;
    const blocks = [
      ...shown.map((l) => h("div", { class: "pk-block pk-head", style: `--c:${SERIES[(layers.indexOf(l) + 1) % SERIES.length]}` }, h("b", {}, l.name), h("span", {}, `${l.bytes} Б`))),
      h("div", { class: "pk-block pk-payload" }, h("b", {}, payloadName), h("span", {}, `${payloadBytes} Б`)),
      ...shown
        .filter((l) => l.trailer > 0)
        .reverse()
        .map((l) => h("div", { class: "pk-block pk-head", style: `--c:${SERIES[(layers.indexOf(l) + 1) % SERIES.length]}` }, h("b", {}, "FCS"), h("span", {}, `${l.trailer} Б`))),
    ];
    stage.replaceChildren(
      h("div", { class: `pk-side ${f.side}` }, f.side === "send" ? "Отправитель: упаковка" : f.side === "wire" ? "В пути" : "Получатель: распаковка"),
      h("div", { class: `pk-row${f.side === "wire" ? " wire" : ""}` }, ...blocks),
      h(
        "div",
        { class: "pk-details" },
        ...shown.map((l) => h("div", { class: "pk-detail", style: `--c:${SERIES[(layers.indexOf(l) + 1) % SERIES.length]}` }, h("b", {}, `${l.name}: `), l.header)),
        h("div", { class: "pk-detail payload" }, h("b", {}, `${payloadName}: `), payload),
      ),
      h("div", { class: "note" }, `Всего ${total} байт, из них служебных ${overhead} (${((overhead / total) * 100).toFixed(1)}%).`),
    );
    note.innerHTML = "";
    note.append(...mdLite(f.note));
  }
  const player = stepper({ count: frames.length, render: (i) => draw(frames[i]), speed: 1400 });
  root.append(stage, note, player.el);
  return root;
}

/** **жирный** и `код` без полного markdown. */
function mdLite(s: string): Node[] {
  const out: Node[] = [];
  const re = /\*\*([^*]+)\*\*|`([^`]+)`/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(document.createTextNode(s.slice(last, m.index)));
    out.push(m[1] !== undefined ? h("b", {}, m[1]) : h("code", {}, m[2]));
    last = re.lastIndex;
  }
  if (last < s.length) out.push(document.createTextNode(s.slice(last)));
  return out;
}

// ───────────────────────── subnet ─────────────────────────

export function subnetWidget(p: P): HTMLElement {
  const presets = (p.presets as string[] | undefined) ?? [];
  let value = String(p.address ?? presets[0] ?? "192.168.1.10/24");
  let probe = String(p.check ?? "");
  const out = h("div");
  const field = textInput(value, (v) => {
    value = v;
    render();
  }, { style: "width: 13em" });
  const probeField = textInput(probe, (v) => {
    probe = v;
    render();
  }, { style: "width: 10em", placeholder: "например 192.168.1.77" });

  function render() {
    const cidr = parseCidr(value);
    if (!cidr) {
      out.replaceChildren(h("div", { class: "check-fail" }, "Введите адрес с длиной префикса: 192.168.1.10/24"));
      return;
    }
    const { ip, prefix, network, broadcast, mask } = cidr;
    const size = 2 ** (32 - prefix);
    const hosts = prefix >= 31 ? size : size - 2;
    const bits = ip.toString(2).padStart(32, "0");
    const bitRow = h(
      "div",
      { class: "sn-bits" },
      ...[0, 1, 2, 3].map((o) =>
        h(
          "div",
          { class: "sn-octet" },
          h("div", { class: "sn-octet-value" }, String((ip >>> (24 - o * 8)) & 255)),
          h("div", { class: "sn-octet-bits" }, ...bits.slice(o * 8, o * 8 + 8).split("").map((b, k) => h("span", { class: o * 8 + k < prefix ? "net" : "host" }, b))),
        ),
      ),
    );
    const rows: [string, string][] = [
      ["Маска", `${fmtIp(mask)} (/${prefix})`],
      ["Адрес сети", fmtIp(network)],
      ["Широковещательный", prefix >= 31 ? "нет (сеть /31 и /32)" : fmtIp(broadcast)],
      ["Узлы", prefix >= 31 ? `${fmtIp(network)} – ${fmtIp(broadcast)}` : `${fmtIp(network + 1)} – ${fmtIp(broadcast - 1)}`],
      ["Адресов в сети", `${size.toLocaleString("ru-RU")} (узлов: ${hosts.toLocaleString("ru-RU")})`],
      ["Что за адрес", classify(ip)],
    ];
    let probeResult: HTMLElement | string = "";
    const pIp = parseIp(probe.trim());
    if (probe.trim()) {
      if (pIp === null) probeResult = h("div", { class: "check-fail" }, "Адрес для проверки: четыре числа 0–255 через точку");
      else {
        const inside = ((pIp & mask) >>> 0) === network;
        probeResult = h(
          "div",
          { class: inside ? "check-ok" : "check-fail" },
          inside
            ? `${fmtIp(pIp)} в этой же сети: ${fmtIp(pIp)} И ${fmtIp(mask)} = ${fmtIp(network)}. Пакет пойдёт напрямую, без роутера.`
            : `${fmtIp(pIp)} в другой сети: ${fmtIp(pIp)} И ${fmtIp(mask)} = ${fmtIp((pIp & mask) >>> 0)}, а не ${fmtIp(network)}. Пакет уйдёт через шлюз (роутер).`,
        );
      }
    }
    out.replaceChildren(
      bitRow,
      h("div", { class: "sn-legend note" }, h("span", { class: "net" }, `${prefix} бит — номер сети`), " ", h("span", { class: "host" }, `${32 - prefix} бит — номер узла`)),
      h("table", { class: "viz-table" }, h("tbody", {}, rows.map(([k, v]) => h("tr", {}, h("td", {}, k), h("td", {}, h("code", {}, v)))))),
      probeResult,
    );
  }
  render();
  return h(
    "div",
    { class: "viz-subnet" },
    h(
      "div",
      { class: "viz-controls" },
      h("span", { class: "note" }, "Адрес:"),
      field,
      ...presets.map((a) =>
        button(a, () => {
          value = a;
          field.value = a;
          render();
        }),
      ),
    ),
    h("div", { class: "viz-controls" }, h("span", { class: "note" }, "В той же сети, что и"), probeField, h("span", { class: "note" }, "?")),
    out,
  );
}

// ───────────────────────── routes ─────────────────────────

export function routesWidget(p: P): HTMLElement {
  const routes = (p.routes as Obj[]).map((r) => ({ prefix: String(r.prefix), via: String(r.via ?? "напрямую"), dev: String(r.dev ?? ""), note: String(r.note ?? "") }));
  const presets = (p.destinations as string[] | undefined) ?? [];
  let dest = String(p.destination ?? presets[0] ?? "8.8.8.8");
  const out = h("div");
  const field = textInput(dest, (v) => {
    dest = v;
    render();
  }, { style: "width: 10em" });

  function render() {
    const ip = parseIp(dest.trim());
    if (ip === null) {
      out.replaceChildren(h("div", { class: "check-fail" }, "Введите IP-адрес: 8.8.8.8"));
      return;
    }
    const { matches, best } = longestMatch(ip, routes.map((r) => r.prefix));
    out.replaceChildren(
      h(
        "table",
        { class: "viz-table routes-table" },
        h("thead", {}, h("tr", {}, h("th", {}, "Сеть назначения"), h("th", {}, "Куда отправить"), h("th", {}, "Интерфейс"), h("th", {}, "Подходит?"))),
        h(
          "tbody",
          {},
          routes.map((r, i) =>
            h(
              "tr",
              { class: i === best ? "active" : matches[i] ? "" : "muted" },
              h("td", {}, h("code", {}, r.prefix)),
              h("td", {}, r.via),
              h("td", {}, r.dev),
              h("td", {}, matches[i] ? (i === best ? `да, /${parseCidr(r.prefix)!.prefix} — самый длинный` : `да, /${parseCidr(r.prefix)!.prefix}`) : "нет"),
            ),
          ),
        ),
      ),
      best === null
        ? h("div", { class: "check-fail" }, `Ни один маршрут не подходит для ${fmtIp(ip)}: пакет отброшен, отправитель получит «Network is unreachable».`)
        : h("div", { class: "check-ok" }, `${fmtIp(ip)} → ${routes[best].via}${routes[best].dev ? ` через ${routes[best].dev}` : ""}. ${routes[best].note}`),
    );
  }
  render();
  return h(
    "div",
    { class: "viz-routes" },
    h(
      "div",
      { class: "viz-controls" },
      h("span", { class: "note" }, "Пакет для:"),
      field,
      ...presets.map((a) =>
        button(a, () => {
          dest = a;
          field.value = a;
          render();
        }),
      ),
    ),
    out,
  );
}

// ───────────────────────── tcp ─────────────────────────

export function tcpWidget(p: P): HTMLElement {
  const segments = Number(p.segments ?? 12);
  let windowSize = Number(p.window ?? 4);
  const lossPresets: Record<string, number[]> = {
    none: [],
    one: (p.lost as number[] | undefined) ?? [3],
    two: [3, 8],
  };
  let loss = (p.lost as number[] | undefined)?.length ? "one" : "none";
  const root = h("div", { class: "viz-tcp" });
  const stage = h("div");
  const note = h("div", { class: "viz-note" });
  const summary = h("div", { class: "note" });
  let frames: TcpFrame[] = [];

  function draw(f: TcpFrame) {
    const W = 680;
    const box = Math.min(44, (W - 40) / segments - 4);
    const x0 = 20;
    const c = canvas(W, 150, "tcp");
    const xOf = (n: number) => x0 + (n - 1) * (box + 4);
    // окно отправителя
    const winEnd = Math.min(segments + 1, f.base + windowSize);
    if (f.base <= segments) {
      c.append(svg("rect", { x: xOf(f.base) - 3, y: 22, width: (winEnd - f.base) * (box + 4) + 2, height: box + 12, rx: 6, class: "tcp-window" }));
      c.append(text(xOf(f.base) - 3, 12, `окно: ${windowSize}`, { "text-anchor": "start", class: "axis-label strong" }));
    }
    for (let n = 1; n <= segments; n++) {
      const st = f.status[n - 1];
      c.append(svg("rect", { x: xOf(n), y: 28, width: box, height: box, rx: 4, class: `tcp-seg ${st}` }));
      c.append(text(xOf(n) + box / 2, 28 + box / 2, n, { class: `tcp-num ${st}` }));
      if (f.received[n - 1]) c.append(svg("rect", { x: xOf(n), y: 40 + box + 26, width: box, height: 10, rx: 2, class: "tcp-recv" }));
    }
    c.append(text(x0, 40 + box + 14, "у получателя:", { "text-anchor": "start", class: "axis-label" }));
    c.append(text(W - 20, 40 + box + 14, `подтверждено до ${f.ack - 1 >= 1 ? f.ack - 1 : "—"}`, { "text-anchor": "end", class: "axis-label" }));
    const legend = [
      ["wait", "ещё не отправлен"],
      ["flight", "в пути"],
      ["lost", "потерян"],
      ["acked", "подтверждён"],
    ];
    legend.forEach(([cls, label], k) => {
      c.append(svg("rect", { x: 20 + k * 160, y: 132, width: 12, height: 12, rx: 2, class: `tcp-seg ${cls}` }));
      c.append(text(38 + k * 160, 138, label, { "text-anchor": "start", class: "axis-label" }));
    });
    stage.replaceChildren(c);
    note.textContent = `Такт ${f.tick}. ${f.events.join(" ")}`;
  }

  let player: ReturnType<typeof stepper>;
  function rebuild() {
    const sim = simulateTcp(segments, windowSize, lossPresets[loss]);
    frames = sim.frames;
    summary.textContent = `Все ${segments} сегментов доставлены за ${sim.ticks} тактов (1 такт = половина RTT), повторных отправок: ${sim.retransmits}.`;
    if (player) player.reset(frames.length);
  }
  rebuild();
  player = stepper({ count: frames.length, render: (i) => draw(frames[i]), speed: 900 });
  const winSel = select(
    "Окно",
    [1, 2, 4, 6, 8].map((n) => ({ value: String(n), label: String(n) })),
    String(windowSize),
    (v) => {
      windowSize = Number(v);
      rebuild();
    },
  );
  const lossSel = select(
    "Потери",
    [
      { value: "none", label: "без потерь" },
      { value: "one", label: `потерять ${lossPresets.one.join(", ")}` },
      { value: "two", label: "потерять 3 и 8" },
    ],
    loss,
    (v) => {
      loss = v;
      rebuild();
    },
  );
  root.append(h("div", { class: "viz-controls" }, winSel, lossSel), stage, note, player.el, summary);
  return root;
}
