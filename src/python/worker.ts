// Веб-воркер с Python (Pyodide). Работает в отдельном потоке, поэтому
// бесконечный цикл в коде ученицы не замораживает страницу: главный поток
// просто перезапускает воркер.
import runnerSource from "./runner.py?raw";
import djangoLabSource from "./django_lab.py?raw";
import { BASE_PACKAGES, DJANGO_PIP_PACKAGES, DJANGO_PYODIDE_PACKAGES, PYODIDE_CDN } from "../course/versions.ts";
import type { PyodideInterface } from "pyodide";

export interface RunRequest {
  type: "run";
  id: number;
  code: string;
  check: string;
  django: boolean;
  packages: string[];
  files: Record<string, string>; // путь в тренажёре → содержимое
}

export type WorkerMessage =
  | { type: "status"; text: string }
  | { type: "ready"; django: boolean }
  | { type: "result"; id: number; result: unknown }
  | { type: "fatal"; text: string };

const post = (msg: WorkerMessage) => (self as unknown as Worker).postMessage(msg);

let py: PyodideInterface;
let runner: { run: (code: string, check: string, options: string) => string };
let djangoReady = false;
const loaded = new Set<string>(BASE_PACKAGES);

async function init() {
  post({ type: "status", text: "Загружаем Python…" });
  const mod = (await import(/* @vite-ignore */ `${PYODIDE_CDN}pyodide.mjs`)) as {
    loadPyodide: (opts: { indexURL: string }) => Promise<PyodideInterface>;
  };
  py = await mod.loadPyodide({ indexURL: PYODIDE_CDN });
  await py.loadPackage(BASE_PACKAGES, { messageCallback: () => {} });
  py.FS.mkdirTree("/home/pyodide");
  py.FS.writeFile("/home/pyodide/runner.py", runnerSource);
  py.FS.writeFile("/home/pyodide/django_lab.py", djangoLabSource);
  py.runPython("import sys\nif '/home/pyodide' not in sys.path: sys.path.insert(0, '/home/pyodide')");
  runner = py.pyimport("runner") as unknown as typeof runner;
  post({ type: "ready", django: false });
}

async function ensureDjango() {
  if (djangoReady) return;
  post({ type: "status", text: "Загружаем Django (один раз за сеанс, около 10 МБ)…" });
  await py.loadPackage(DJANGO_PYODIDE_PACKAGES, { messageCallback: () => {} });
  py.globals.set("PIP_PACKAGES", py.toPy(DJANGO_PIP_PACKAGES));
  await py.runPythonAsync("import micropip\nawait micropip.install(PIP_PACKAGES)");
  djangoReady = true;
  post({ type: "ready", django: true });
}

async function ensurePackages(names: string[]) {
  const missing = names.filter((n) => !loaded.has(n));
  if (!missing.length) return;
  post({ type: "status", text: `Загружаем ${missing.join(", ")}…` });
  await py.loadPackage(missing, { messageCallback: () => {} });
  missing.forEach((n) => loaded.add(n));
  post({ type: "ready", django: djangoReady });
}

function writeFiles(files: Record<string, string>) {
  const modules: string[] = [];
  for (const [target, content] of Object.entries(files)) {
    const dest = `/home/pyodide/${target}`;
    py.FS.mkdirTree(dest.slice(0, dest.lastIndexOf("/")));
    py.FS.writeFile(dest, content);
    modules.push(target.replace(/\.py$/, "").replace(/\//g, "."));
  }
  if (modules.length) {
    py.globals.set("_MODS", py.toPy(modules));
    py.runPython("import sys\nfor _m in _MODS: sys.modules.pop(_m, None)");
  }
}

const ready = init().catch((error: Error) => {
  post({ type: "fatal", text: `Python не загрузился: ${error.message}. Проверьте интернет и обновите страницу.` });
  throw error;
});

// Запуски идут строго по очереди
let queue: Promise<void> = Promise.resolve();

self.onmessage = (event: MessageEvent<RunRequest>) => {
  const req = event.data;
  queue = queue.then(async () => {
    try {
      await ready;
      if (req.django) await ensureDjango();
      await ensurePackages(req.packages);
      writeFiles(req.files);
      const json = runner.run(req.code, req.check, JSON.stringify({ django: req.django }));
      post({ type: "result", id: req.id, result: JSON.parse(json) });
    } catch (error) {
      post({
        type: "result",
        id: req.id,
        result: { ok: false, stdout: "", error: `Тренажёр не смог запустить код: ${(error as Error).message}`, check_error: null },
      });
    }
  });
};
