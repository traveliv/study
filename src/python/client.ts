// Главный поток: отправляет код в воркер с Python и ждёт результат.
import type { RunRequest, WorkerMessage } from "./worker.ts";

export interface RunResult {
  ok: boolean;
  stdout: string;
  error: string | null;
  check_error: string | null;
  timeout?: boolean;
}

export interface RunOptions {
  django?: boolean;
  packages?: string[];
  files?: Record<string, string>;
}

type StatusListener = (status: { text: string; busy: boolean; djangoReady: boolean }) => void;

const RUN_TIMEOUT_MS = 15_000;
const LOAD_TIMEOUT_MS = 180_000; // первая загрузка Python или Django

class PythonRunner {
  private worker!: Worker;
  private nextId = 1;
  private pending = new Map<number, { resolve: (r: RunResult) => void; timer: ReturnType<typeof setTimeout> }>();
  private listeners = new Set<StatusListener>();
  private ready = false;
  private djangoReady = false;
  private status = "Загружаем Python…";
  private busy = true;

  constructor() {
    this.start();
  }

  private start() {
    this.ready = false;
    this.djangoReady = false;
    this.worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    this.worker.onmessage = (event: MessageEvent<WorkerMessage>) => this.onMessage(event.data);
  }

  private onMessage(msg: WorkerMessage) {
    if (msg.type === "status") this.setStatus(msg.text, true);
    if (msg.type === "ready") {
      this.ready = true;
      this.djangoReady = msg.django;
      this.setStatus(msg.django ? "Python и Django готовы" : "Python готов", false);
    }
    if (msg.type === "fatal") this.setStatus(msg.text, false);
    if (msg.type === "result") {
      const item = this.pending.get(msg.id);
      if (!item) return;
      clearTimeout(item.timer);
      this.pending.delete(msg.id);
      item.resolve(msg.result as RunResult);
    }
  }

  private setStatus(text: string, busy: boolean) {
    this.status = text;
    this.busy = busy;
    for (const fn of this.listeners) fn({ text, busy, djangoReady: this.djangoReady });
  }

  onStatus(fn: StatusListener) {
    this.listeners.add(fn);
    fn({ text: this.status, busy: this.busy, djangoReady: this.djangoReady });
    return () => this.listeners.delete(fn);
  }

  /** Перезапуск Python: например, после бесконечного цикла. */
  restart(reason: string) {
    this.worker.terminate();
    for (const [, item] of this.pending) {
      clearTimeout(item.timer);
      item.resolve({ ok: false, stdout: "", error: reason, check_error: null, timeout: true });
    }
    this.pending.clear();
    this.setStatus("Перезапускаем Python…", true);
    this.start();
  }

  run(code: string, check = "", options: RunOptions = {}): Promise<RunResult> {
    const id = this.nextId++;
    const slow = !this.ready || (options.django && !this.djangoReady);
    return new Promise((resolve) => {
      const timer = setTimeout(
        () =>
          this.restart(
            "Код выполнялся слишком долго, и Python пришлось перезапустить. " +
              "Частая причина — бесконечный цикл: проверьте условие while и что переменная в нём меняется.",
          ),
        slow ? LOAD_TIMEOUT_MS : RUN_TIMEOUT_MS,
      );
      this.pending.set(id, { resolve, timer });
      const req: RunRequest = {
        type: "run",
        id,
        code,
        check,
        django: Boolean(options.django),
        packages: options.packages ?? [],
        files: options.files ?? {},
      };
      this.worker.postMessage(req);
    });
  }
}

export const python = new PythonRunner();
