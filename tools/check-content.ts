// Проверка учебников: разбирает все главы и прогоняет в настоящем Python (Pyodide в Node)
// каждое эталонное решение через его проверки.
//
//   npm run check                  — все учебники
//   npm run check -- courses/cs    — только учебник CS (подходит любой кусок пути к файлу)
//   npm run check -- 04 07         — только главы, в пути которых есть «04» или «07»
//   npm run check -- --no-run      — только структура, без запуска Python
//
// Выход с кодом 1, если хоть что-то не так.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPyodide, type PyodideInterface } from "pyodide";
import { parseChapter, parseCourseMeta, normalizeOutput, CourseError, type Block, type Chapter, type CourseMeta, type Exercise } from "../src/course/parse.ts";
import { BASE_PACKAGES, DJANGO_PIP_PACKAGES, DJANGO_PYODIDE_PACKAGES } from "../src/course/versions.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
// Задачи о нашем сайте берут файлы из соседней папки project (…/learn и …/project рядом).
// Если её нет, такие задачи пропускаются: учебники проверяются и без кода сайта.
const project = path.resolve(root, "..", "project");
const hasProject = fs.existsSync(path.join(project, "backend"));
// Вторая часть учебника Python («Знакомство с нашим проектом») лежит в самом проекте:
// project/docs/learn/*.md. Её главы проверяются вместе с content/, если папка есть.
const projectChapters = path.join(project, "docs", "learn");
const extraChapterDirs: Record<string, { abs: string; label: string }> = fs.existsSync(projectChapters)
  ? { content: { abs: projectChapters, label: "../project/docs/learn" } }
  : {};
// Папки учебников: content/ (Python → Django) и courses/<id>/
const courseDirs = [
  "content",
  ...(fs.existsSync(path.join(root, "courses"))
    ? fs
        .readdirSync(path.join(root, "courses"), { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => `courses/${d.name}`)
        .sort()
    : []),
];

const args = process.argv.slice(2);
const noRun = args.includes("--no-run");
const verbose = args.includes("--verbose");
const filters = args.filter((a) => !a.startsWith("--"));

const errors: string[] = [];
const warnings: string[] = [];
const err = (where: string, msg: string) => errors.push(`✗ ${where}: ${msg}`);
const warn = (where: string, msg: string) => warnings.push(`! ${where}: ${msg}`);

// 1. Разбор
const chapters: Chapter[] = [];
const metaOf = new Map<Chapter, CourseMeta>();
const courseIds = new Map<string, string>();
for (const dir of courseDirs) {
  const metaFile = path.join(root, dir, "course.yaml");
  let meta: CourseMeta | null = null;
  if (!fs.existsSync(metaFile)) err(dir, "нет course.yaml");
  else {
    try {
      meta = parseCourseMeta(fs.readFileSync(metaFile, "utf8"), `${dir}/course.yaml`);
      if (courseIds.has(meta.id)) err(`${dir}/course.yaml`, `id учебника ${meta.id} уже есть в ${courseIds.get(meta.id)}`);
      courseIds.set(meta.id, dir);
    } catch (e) {
      if (e instanceof CourseError) errors.push(`✗ ${e.message}`);
      else throw e;
    }
  }
  const sources = [{ abs: path.join(root, dir), label: dir }, ...(extraChapterDirs[dir] ? [extraChapterDirs[dir]] : [])];
  const files = sources.flatMap(({ abs, label }) =>
    fs
      .readdirSync(abs)
      .filter((f) => f.endsWith(".md"))
      .sort()
      .map((f) => ({ abs: path.join(abs, f), label: `${label}/${f}` })),
  );
  for (const f of files) {
    try {
      const ch = parseChapter(fs.readFileSync(f.abs, "utf8"), f.label);
      chapters.push(ch);
      if (meta) metaOf.set(ch, meta);
    } catch (e) {
      if (e instanceof CourseError) errors.push(`✗ ${e.message}`);
      else throw e;
    }
  }
}

// 2. Структура
const numbers = new Map<string, string>();
const ids = new Map<string, string>();
for (const ch of chapters) {
  const meta = metaOf.get(ch);
  const numKey = `${meta?.id}:${ch.number}`;
  if (numbers.has(numKey)) err(ch.file, `номер главы ${ch.number} уже есть в ${numbers.get(numKey)}`);
  numbers.set(numKey, ch.file);
  if (ids.has(ch.id)) err(ch.file, `id главы ${ch.id} уже есть в ${ids.get(ch.id)} (id глав уникальны во всех учебниках)`);
  ids.set(ch.id, ch.file);
  if (meta && !meta.parts.some((p) => p.id === ch.part)) err(ch.file, `часть «${ch.part}» не описана в course.yaml (есть: ${meta.parts.map((p) => p.id).join(", ")})`);
  if (!ch.title) err(ch.file, "нет title");
  if (!ch.summary) warn(ch.file, "нет summary");
  if (ch.lessons.length === 0) err(ch.file, "нет уроков (заголовков «# …»)");
  if (ch.lessons.length < 5 || ch.lessons.length > 12) warn(ch.file, `уроков ${ch.lessons.length} (ожидаем 6–10)`);

  ch.lessons.forEach((lesson, index) => {
    const where = `${ch.file}:${lesson.line} «${lesson.title}»`;
    const text = mdText(lesson.blocks);
    const isBoss = lesson.exercises.some((e) => e.boss);
    if (!isBoss) {
      if (!/^##\s+Зачем это/m.test(text)) err(where, "нет раздела «## Зачем это»");
      if (!/^##\s+Итог/m.test(text)) err(where, "нет раздела «## Итог»");
    }
    if (lesson.exercises.length === 0) err(where, "в уроке нет задач");
    if (lesson.exercises.length > 4) warn(where, `задач ${lesson.exercises.length} (ожидаем 1–3)`);
    if (index === ch.lessons.length - 1 && !isBoss) err(where, "последний урок главы должен содержать задачу boss: true");
    for (const ex of lesson.exercises) checkExerciseShape(ex, `${ch.file}:${ex.line} [${ex.id}]`);
  });
}

function mdText(blocks: Block[]): string {
  return blocks
    .map((b) => (b.kind === "md" ? b.text : b.kind === "callout" ? mdText(b.blocks) : ""))
    .join("\n");
}

function checkExerciseShape(ex: Exercise, where: string) {
  if (!ex.prompt.trim() && ex.type !== "predict") err(where, "нет prompt");
  switch (ex.type) {
    case "code":
    case "fix":
    case "fill":
      if (!ex.solution.trim()) err(where, "нет solution");
      if (!ex.check.trim()) err(where, "нет check");
      if (ex.hints.length < 2) err(where, "нужно минимум 2 подсказки (hints)");
      if (ex.type !== "code" && !ex.starter.trim()) err(where, `для ${ex.type} нужен starter`);
      if (ex.type === "fill" && !ex.starter.includes("___")) err(where, "в starter задачи fill нужны пропуски ___");
      break;
    case "predict":
      if (!ex.code.trim()) err(where, "нет code");
      if (!ex.answer.trim()) err(where, "нет answer");
      break;
    case "quiz":
      if (ex.options.length < 2) err(where, "нужно минимум 2 варианта (options)");
      if (!ex.correct.length || ex.correct.some((n) => !Number.isInteger(n) || n < 0 || n >= ex.options.length)) {
        err(where, "answer должен быть номером варианта с нуля (или списком номеров)");
      }
      if (!ex.explain.trim()) warn(where, "нет explain: после ответа полезно объяснить почему");
      break;
    case "order":
      if (ex.items.length < 3) err(where, "нужно минимум 3 шага (items)");
      if (new Set(ex.items).size !== ex.items.length) err(where, "шаги повторяются");
      break;
    case "number":
      if (!ex.explain.trim()) warn(where, "нет explain: после ответа полезно показать расчёт");
      if (!ex.verify.trim()) warn(where, "нет verify: ответ не проверен расчётом");
      break;
    case "mission":
    case "lab":
      if (!ex.explain.trim()) warn(where, "нет explain: что должно было получиться");
      break;
  }
  for (const [mod, file] of Object.entries(ex.files)) {
    if (hasProject && !fs.existsSync(path.join(project, file))) err(where, `files: нет файла ${file} для модуля ${mod}`);
  }
}

// 3. Запуск в Python
const selected = chapters.filter((ch) => !filters.length || filters.some((f) => ch.file.includes(f)));
let runs = 0;
let skippedForProject = 0;

if (!noRun && errors.length === 0) {
  const started = Date.now();
  const py = await loadPyodide({ packageCacheDir: path.join(root, "node_modules", ".cache", "pyodide") });
  await py.loadPackage([...BASE_PACKAGES, "pytest"], { messageCallback: () => {} });
  const needDjango = selected.some((ch) => usesDjango(ch));
  if (needDjango) {
    await py.loadPackage(DJANGO_PYODIDE_PACKAGES, { messageCallback: () => {} });
    py.globals.set("PIP_PACKAGES", py.toPy(DJANGO_PIP_PACKAGES));
    await py.runPythonAsync("import micropip\nawait micropip.install(PIP_PACKAGES)");
  }
  py.FS.mkdirTree("/home/pyodide");
  for (const name of ["runner.py", "django_lab.py"]) {
    py.FS.writeFile(`/home/pyodide/${name}`, fs.readFileSync(path.join(root, "src", "python", name), "utf8"));
  }
  py.runPython("import sys\nif '/home/pyodide' not in sys.path: sys.path.insert(0, '/home/pyodide')");
  const runner = py.pyimport("runner");
  if (verbose) console.log(`Python готов за ${Date.now() - started} мс`);

  const run = (code: string, check: string, ex: { django?: boolean; files?: Record<string, string> }) => {
    prepareFiles(py, ex.files || {});
    runs++;
    return JSON.parse(runner.run(code, check, JSON.stringify({ django: Boolean(ex.django) }))) as {
      ok: boolean;
      stdout: string;
      error: string | null;
      check_error: string | null;
    };
  };

  for (const ch of selected) {
    const t = Date.now();
    for (const lesson of ch.lessons) {
      runSnippets(lesson.blocks, `${ch.file} «${lesson.title}»`, run);
      for (const ex of lesson.exercises) {
        const where = `${ch.file}:${ex.line} [${ex.id}]`;
        if (!hasProject && Object.keys(ex.files).length) {
          skippedForProject++;
          continue;
        }
        if (ex.type === "code" || ex.type === "fix" || ex.type === "fill") {
          const good = run(ex.solution, ex.check, ex);
          if (!good.ok) err(where, `эталонное решение не проходит: ${good.error || good.check_error}`);
          if (ex.starter.trim() && !ex.starterPasses) {
            const bad = run(ex.starter, ex.check, ex);
            if (bad.ok) err(where, "заготовка (starter) уже проходит проверку: проверка слишком слабая");
          }
        } else if (ex.type === "number" && ex.verify.trim()) {
          const r = run(ex.verify, "", ex);
          const got = Number(r.stdout.trim().split("\n").pop());
          const want = Number(ex.answer);
          const tol = ex.tolerance > 0 ? ex.tolerance * Math.abs(want) : 1e-9 * Math.max(1, Math.abs(want));
          if (r.error) err(where, `код verify падает: ${r.error}`);
          else if (!Number.isFinite(got) || Math.abs(got - want) > tol) err(where, `answer ${want} не совпадает с расчётом verify: ${r.stdout.trim()}`);
        } else if (ex.type === "predict") {
          const r = run(ex.code, "", ex);
          if (r.error) err(where, `код для угадывания падает: ${r.error}`);
          else if (normalizeOutput(r.stdout) !== normalizeOutput(ex.answer)) {
            err(where, `answer не совпадает с настоящим выводом.\n    ждали:\n${indent(ex.answer)}\n    на самом деле:\n${indent(r.stdout)}`);
          }
        }
      }
    }
    if (verbose) console.log(`${ch.file}: ${Date.now() - t} мс`);
  }
}

function usesDjango(ch: Chapter): boolean {
  const inBlocks = (blocks: Block[]): boolean =>
    blocks.some((b) => (b.kind === "code" && b.flags.includes("django")) || (b.kind === "callout" && inBlocks(b.blocks)));
  return ch.lessons.some((l) => l.exercises.some((e) => e.django) || inBlocks(l.blocks));
}

function prepareFiles(py: PyodideInterface, files: Record<string, string>) {
  const mods: string[] = [];
  for (const [target, file] of Object.entries(files)) {
    const dest = `/home/pyodide/${target}`;
    py.FS.mkdirTree(path.posix.dirname(dest));
    py.FS.writeFile(dest, fs.readFileSync(path.join(project, file), "utf8"));
    mods.push(target.replace(/\.py$/, "").replace(/\//g, "."));
  }
  if (mods.length) {
    py.globals.set("_MODS", py.toPy(mods));
    py.runPython("import sys\nfor _m in _MODS: sys.modules.pop(_m, None)");
  }
}

function runSnippets(
  blocks: Block[],
  where: string,
  run: (code: string, check: string, ex: { django?: boolean }) => { ok: boolean; error: string | null },
) {
  for (const b of blocks) {
    if (b.kind === "callout") runSnippets(b.blocks, where, run);
    if (b.kind === "vs" && !/^\s*#\s*static/m.test(b.python)) {
      // Python-половина сравнения тоже должна работать, если не помечена «# static»
      const r = run(b.python, "", {});
      if (r.error) err(`${where}:${b.line} (vs)`, `код Python падает:\n${indent(r.error)}`);
    }
    if (b.kind !== "code" || !["python", "py"].includes(b.lang) || b.flags.includes("static")) continue;
    const r = run(b.code, "", { django: b.flags.includes("django") });
    if (b.flags.includes("error")) {
      if (!r.error) err(`${where}:${b.line}`, "пример помечен error, но ошибки нет");
    } else if (r.error) {
      err(`${where}:${b.line}`, `пример падает (если так задумано — пометьте \`\`\`python error):\n${indent(r.error)}`);
    }
  }
}

function indent(text: string) {
  return text
    .split("\n")
    .map((l) => `      ${l}`)
    .join("\n");
}

// 4. Итог
const all = selected.flatMap((ch) => ch.lessons.flatMap((l) => l.exercises));
const byType = all.reduce<Record<string, number>>((acc, e) => ((acc[e.type] = (acc[e.type] || 0) + 1), acc), {});
const perCourse = new Map<string, number>();
for (const ch of selected) perCourse.set(metaOf.get(ch)?.title ?? "?", (perCourse.get(metaOf.get(ch)?.title ?? "?") ?? 0) + 1);
console.log(`Учебники: ${[...perCourse].map(([t, n]) => `${t} (${n} гл.)`).join(", ")}`);
console.log(
  `Глав: ${selected.length}, уроков: ${selected.reduce((n, c) => n + c.lessons.length, 0)}, задач: ${all.length} ` +
    `(${Object.entries(byType)
      .map(([k, v]) => `${k} ${v}`)
      .join(", ")}), запусков Python: ${runs}`,
);
if (skippedForProject)
  console.log(`Задач о коде сайта пропущено: ${skippedForProject} (рядом нет папки ../project с backend/)`);
if (warnings.length) console.log(`\nЗамечания (${warnings.length}):\n${warnings.join("\n")}`);
if (errors.length) {
  console.log(`\nОшибки (${errors.length}):\n${errors.join("\n")}`);
  process.exit(1);
}
console.log(noRun ? "Структура в порядке." : "Все проверки прошли.");
process.exit(0);
