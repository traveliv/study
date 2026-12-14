// Визуализации в уроках: блок ```viz``` с полем widget и параметрами.
// Список полей каждой визуализации — в spec.ts.
import { h } from "../ui/dom.ts";
import { md } from "../ui/markdown.ts";
import { bsearchWidget, bstWidget, dpWidget, graphWidget, hashWidget, heapWidget, recursionWidget, sortWidget } from "./algo.ts";
import { cpuWidget } from "./cpu.ts";
import { gatesWidget } from "./gates.ts";
import { lbWidget, percentilesWidget, queueWidget, ratelimitWidget, ringWidget } from "./load.ts";
import { barsWidget, calcWidget, plotWidget, sequenceWidget, stackWidget } from "./generic.ts";
import { bitsWidget, floatWidget, utf8Widget } from "./numbers.ts";
import { packetWidget, routesWidget, subnetWidget, tcpWidget } from "./network.ts";
import { cacheWidget, fsmWidget, latencyWidget, raceWidget, schedulerWidget, vmemWidget } from "./systems.ts";

type Render = (params: Record<string, unknown>) => HTMLElement;

const REGISTRY: Record<string, Render> = {
  bits: bitsWidget,
  float: floatWidget,
  utf8: utf8Widget,
  gates: gatesWidget,
  cpu: cpuWidget,
  latency: latencyWidget,
  cache: cacheWidget,
  scheduler: schedulerWidget,
  race: raceWidget,
  fsm: fsmWidget,
  vmem: vmemWidget,
  calc: calcWidget,
  plot: plotWidget,
  sequence: sequenceWidget,
  stack: stackWidget,
  bars: barsWidget,
  packet: packetWidget,
  subnet: subnetWidget,
  routes: routesWidget,
  tcp: tcpWidget,
  sort: sortWidget,
  bsearch: bsearchWidget,
  hash: hashWidget,
  heap: heapWidget,
  bst: bstWidget,
  graph: graphWidget,
  dp: dpWidget,
  recursion: recursionWidget,
  percentiles: percentilesWidget,
  queue: queueWidget,
  ring: ringWidget,
  ratelimit: ratelimitWidget,
  lb: lbWidget,
};

export function renderViz(widget: string, title: string, caption: string, params: Record<string, unknown>): HTMLElement {
  const render = REGISTRY[widget];
  let body: HTMLElement;
  try {
    body = render ? render(params) : h("div", { class: "check-fail" }, `Нет визуализации «${widget}»`);
  } catch (error) {
    body = h("div", { class: "check-fail" }, `Визуализация не построилась: ${(error as Error).message}`);
  }
  return h(
    "figure",
    { class: `viz viz-${widget}-wrap` },
    h("div", { class: "viz-head" }, h("span", { class: "viz-badge" }, "Визуализация"), title ? h("span", { class: "viz-title" }, title) : null),
    body,
    caption ? h("figcaption", { class: "md", html: md(caption) }) : null,
  );
}

export const VIZ_NAMES = Object.keys(REGISTRY);
