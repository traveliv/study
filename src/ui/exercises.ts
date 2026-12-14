// Задачи: написать код, исправить, заполнить, угадать вывод, вопрос, порядок, миссия
import { filesFor, missingFiles } from "../course/loader.ts";
import { normalizeOutput, type Exercise } from "../course/parse.ts";
import {
  complete,
  exerciseState,
  recordAttempt,
  saveCode,
  savedCode,
  setFlag,
  showSolution,
  useHint,
} from "../game/progress.ts";
import { python, type RunResult } from "../python/client.ts";
import { append, clear, h } from "./dom.ts";
import { createEditor } from "./editor.ts";
import { highlight } from "./highlight.ts";
import { md } from "./markdown.ts";

const TYPE_LABEL: Record<Exercise["type"], string> = {
  code: "Напишите код",
  fix: "Найдите и исправьте ошибку",
  fill: "Заполните пропуски",
  predict: "Что напечатает код?",
  quiz: "Вопрос",
  order: "Расставьте по порядку",
  number: "Посчитайте",
  mission: "Задание в нашем проекте",
  lab: "Практика на вашем компьютере",
};

export function renderExercise(ex: Exercise): HTMLElement {
  const state = exerciseState(ex.uid);
  const status = h("span", { class: "ex-status" });
  const explain = h("div", { class: "ex-explain", hidden: !state.done });
  if (ex.explain) explain.append(h("div", { class: "md", html: md(`**Почему так.** ${ex.explain}`) }));

  const markDone = () => {
    const gained = complete(ex);
    const s = exerciseState(ex.uid);
    status.textContent = `✓ Решено · +${s.xp} XP`;
    root.classList.add("done");
    explain.hidden = false;
    return gained;
  };
  if (state.done) status.textContent = `✓ Решено · +${state.xp} XP`;

  const root = h(
    "div",
    { class: `exercise type-${ex.type}${ex.boss ? " boss" : ""}${state.done ? " done" : ""}`, id: `ex-${ex.id}` },
    h(
      "div",
      { class: "ex-head" },
      h("span", { class: "ex-type" }, ex.boss ? `Босс главы · ${TYPE_LABEL[ex.type]}` : TYPE_LABEL[ex.type]),
      h("span", { class: "ex-xp" }, `${ex.xp} XP`),
      status,
    ),
    ex.title ? h("h3", {}, ex.title) : null,
    ex.prompt ? h("div", { class: "md ex-prompt", html: md(ex.prompt) }) : null,
  );

  const missing = missingFiles(ex);
  if (missing.length) {
    const list = missing.map((p) => `\`${p}\``).join(", ");
    root.classList.add("offline");
    root.append(
      h("div", {
        class: "callout ex-offline md",
        html: md(
          `Эта задача работает с настоящим кодом нашего сайта (${list}). Он есть только на компьютере, где рядом с папкой учебников лежит папка проекта \`project\`: там задача откроется полностью.`,
        ),
      }),
    );
    return root;
  }

  const body =
    ex.type === "code" || ex.type === "fix" || ex.type === "fill"
      ? codeExercise(ex, markDone)
      : ex.type === "predict"
        ? predictExercise(ex, markDone)
        : ex.type === "quiz"
          ? quizExercise(ex, markDone)
          : ex.type === "order"
            ? orderExercise(ex, markDone)
            : ex.type === "number"
              ? numberExercise(ex, markDone)
              : missionExercise(ex, markDone);
  root.append(body, explain);
  return root;
}

/** Показ результата запуска: вывод, ошибка, проверка. */
export function renderResult(target: HTMLElement, result: RunResult, opts: { checked: boolean }) {
  clear(target);
  if (result.stdout) target.append(h("div", { class: "label" }, "Вывод"), h("pre", { class: "out" }, result.stdout));
  if (result.error) {
    if (!result.timeout) setFlag("traceback");
    target.append(
      h("div", { class: "label" }, result.timeout ? "Остановлено" : "Ошибка Python"),
      h("pre", { class: "err" }, result.error),
    );
    if (!result.timeout) {
      target.append(
        h(
          "p",
          { class: "note" },
          "Читайте снизу вверх: последняя строка — тип ошибки и что случилось, выше — в какой строке вашего кода.",
        ),
      );
    }
  } else if (!result.stdout && !opts.checked) {
    target.append(h("p", { class: "note" }, "Код выполнился и ничего не напечатал."));
  }
  if (opts.checked && result.check_error) {
    target.append(h("div", { class: "check-fail" }, h("b", {}, "Проверка: "), result.check_error));
  }
}

function hintsBlock(ex: Exercise) {
  const box = h("div", { class: "ex-hints" });
  const button = h("button", { class: "secondary" });
  const render = () => {
    clear(box);
    const used = Math.min(exerciseState(ex.uid).hints, ex.hints.length);
    ex.hints.slice(0, used).forEach((hint, i) => box.append(h("div", { class: "hint md", html: md(`**Подсказка ${i + 1}.** ${hint}`) })));
    button.textContent = `Подсказка ${Math.min(used + 1, ex.hints.length)} из ${ex.hints.length}`;
    button.hidden = used >= ex.hints.length;
  };
  button.addEventListener("click", () => {
    useHint(ex.uid);
    render();
  });
  render();
  return { box, button };
}

function codeExercise(ex: Exercise, markDone: () => number): HTMLElement {
  const wrap = h("div", { class: "ex-body" });
  const editorHost = h("div", { class: "editor" });
  const result = h("div", { class: "ex-result" });
  const options = () => ({ django: ex.django, packages: ex.packages, files: filesFor(ex) });
  const editor = createEditor(editorHost, savedCode(ex.uid) ?? ex.starter, {
    onChange: (code) => saveCode(ex.uid, code),
    onRun: () => check(),
  });

  const runBtn = h("button", { class: "secondary" }, "▶ Запустить");
  const checkBtn = h("button", { class: "primary" }, "Проверить");
  const { box: hints, button: hintBtn } = hintsBlock(ex);
  const solutionBtn = h("button", { class: "secondary" }, "Показать решение");
  const resetBtn = h("button", { class: "link" }, "Вернуть заготовку");

  const busy = (on: boolean) => {
    runBtn.disabled = on;
    checkBtn.disabled = on;
    if (on) {
      clear(result);
      result.append(h("p", { class: "note" }, ex.django ? "Запускаем в Django…" : "Запускаем…"));
    }
  };

  async function run() {
    busy(true);
    const r = await python.run(editor.get(), "", options());
    busy(false);
    renderResult(result, r, { checked: false });
  }

  async function check() {
    busy(true);
    const r = await python.run(editor.get(), ex.check, options());
    busy(false);
    renderResult(result, r, { checked: true });
    if (r.ok) {
      const gained = markDone();
      result.append(h("div", { class: "check-ok" }, gained ? `Верно! +${gained} XP` : "Верно!"));
    }
  }

  runBtn.addEventListener("click", run);
  checkBtn.addEventListener("click", check);
  solutionBtn.addEventListener("click", () => {
    if (!exerciseState(ex.uid).done && !confirm("Показать готовое решение? Опыта за задачу будет меньше.")) return;
    showSolution(ex.uid);
    editor.set(ex.solution);
  });
  resetBtn.addEventListener("click", () => editor.set(ex.starter));

  wrap.append(
    editorHost,
    h("div", { class: "toolbar" }, runBtn, checkBtn, hintBtn, solutionBtn, resetBtn, h("span", { class: "note" }, "Ctrl+Enter — проверить")),
    hints,
    result,
  );
  return wrap;
}

function predictExercise(ex: Exercise, markDone: () => number): HTMLElement {
  const wrap = h("div", { class: "ex-body" });
  const lines = Math.max(2, ex.answer.split("\n").length + 1);
  const input = h("textarea", { class: "answer", rows: lines, placeholder: "Напишите, что появится на экране", spellcheck: "false" });
  const feedback = h("div", { class: "ex-result" });
  const checkBtn = h("button", { class: "primary" }, "Проверить");
  const revealBtn = h("button", { class: "secondary", hidden: true }, "Показать ответ");
  const runBtn = h("button", { class: "secondary", hidden: !exerciseState(ex.uid).done }, "▶ Запустить и сравнить");

  const finish = () => {
    revealBtn.hidden = true;
    runBtn.hidden = false;
  };
  if (exerciseState(ex.uid).done) {
    input.value = ex.answer.replace(/\n$/, "");
    finish();
  }

  checkBtn.addEventListener("click", () => {
    recordAttempt(ex.uid);
    clear(feedback);
    if (normalizeOutput(input.value) === normalizeOutput(ex.answer)) {
      const gained = markDone();
      feedback.append(h("div", { class: "check-ok" }, gained ? `Верно! +${gained} XP` : "Верно!"));
      finish();
    } else {
      feedback.append(h("div", { class: "check-fail" }, "Пока не так. Пройдитесь по коду строка за строкой — или посмотрите ответ."));
      revealBtn.hidden = false;
    }
  });
  revealBtn.addEventListener("click", () => {
    showSolution(ex.uid);
    input.value = ex.answer.replace(/\n$/, "");
    clear(feedback);
    feedback.append(h("div", { class: "label" }, "Правильный ответ"), h("pre", { class: "out" }, ex.answer));
    markDone();
    finish();
  });
  runBtn.addEventListener("click", async () => {
    runBtn.disabled = true;
    const r = await python.run(ex.code, "", { django: ex.django, packages: ex.packages, files: filesFor(ex) });
    runBtn.disabled = false;
    renderResult(feedback, r, { checked: false });
  });

  wrap.append(highlight(ex.code.replace(/\n$/, ""), "python"), input, h("div", { class: "toolbar" }, checkBtn, revealBtn, runBtn), feedback);
  return wrap;
}

function quizExercise(ex: Exercise, markDone: () => number): HTMLElement {
  const wrap = h("div", { class: "ex-body" });
  const multiple = ex.correct.length > 1;
  const name = `q-${ex.uid}`;
  const inputs: HTMLInputElement[] = [];
  const list = h("div", { class: "options" });
  ex.options.forEach((option, i) => {
    const input = h("input", { type: multiple ? "checkbox" : "radio", name, value: String(i) });
    inputs.push(input);
    list.append(h("label", { class: "option" }, input, h("span", { class: "md", html: md(option) })));
  });
  const feedback = h("div", { class: "ex-result" });
  const answerBtn = h("button", { class: "primary" }, "Ответить");
  const revealBtn = h("button", { class: "secondary", hidden: true }, "Показать ответ");

  const showCorrect = () => {
    inputs.forEach((input, i) => {
      input.checked = ex.correct.includes(i);
      input.closest("label")!.classList.toggle("right", ex.correct.includes(i));
    });
  };
  if (exerciseState(ex.uid).done) showCorrect();

  answerBtn.addEventListener("click", () => {
    const chosen = inputs.filter((i) => i.checked).map((i) => Number(i.value));
    if (!chosen.length) return;
    recordAttempt(ex.uid);
    clear(feedback);
    const right = chosen.length === ex.correct.length && chosen.every((n) => ex.correct.includes(n));
    if (right) {
      const gained = markDone();
      showCorrect();
      feedback.append(h("div", { class: "check-ok" }, gained ? `Верно! +${gained} XP` : "Верно!"));
      revealBtn.hidden = true;
    } else {
      feedback.append(h("div", { class: "check-fail" }, multiple ? "Не совсем: проверьте каждый вариант." : "Не совсем. Попробуйте ещё раз."));
      revealBtn.hidden = false;
    }
  });
  revealBtn.addEventListener("click", () => {
    showSolution(ex.uid);
    showCorrect();
    markDone();
    revealBtn.hidden = true;
    clear(feedback);
  });

  append(wrap, [
    multiple ? h("p", { class: "note" }, "Верных ответов несколько.") : null,
    list,
    h("div", { class: "toolbar" }, answerBtn, revealBtn),
    feedback,
  ]);
  return wrap;
}

function seededShuffle<T>(items: T[], seed: string): T[] {
  let x = 0;
  for (const ch of seed) x = (x * 31 + ch.charCodeAt(0)) >>> 0;
  const rand = () => ((x = (x * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  if (out.every((item, i) => item === items[i])) out.push(out.shift()!);
  return out;
}

function orderExercise(ex: Exercise, markDone: () => number): HTMLElement {
  const wrap = h("div", { class: "ex-body" });
  let current = exerciseState(ex.uid).done ? [...ex.items] : seededShuffle(ex.items, ex.uid);
  const list = h("ol", { class: "order" });
  const feedback = h("div", { class: "ex-result" });
  let marks: boolean[] | null = null;

  const render = () => {
    clear(list);
    current.forEach((item, i) => {
      const up = h("button", { class: "icon", title: "Выше", disabled: i === 0 }, "↑");
      const down = h("button", { class: "icon", title: "Ниже", disabled: i === current.length - 1 }, "↓");
      up.addEventListener("click", () => move(i, -1));
      down.addEventListener("click", () => move(i, 1));
      const cls = marks ? (marks[i] ? "right" : "wrong") : "";
      list.append(h("li", { class: cls }, h("span", { class: "md", html: md(item) }), h("span", { class: "moves" }, up, down)));
    });
  };
  const move = (i: number, d: number) => {
    const j = i + d;
    [current[i], current[j]] = [current[j], current[i]];
    marks = null;
    render();
  };

  const checkBtn = h("button", { class: "primary" }, "Проверить");
  const revealBtn = h("button", { class: "secondary", hidden: true }, "Показать порядок");
  checkBtn.addEventListener("click", () => {
    recordAttempt(ex.uid);
    marks = current.map((item, i) => item === ex.items[i]);
    render();
    clear(feedback);
    if (marks.every(Boolean)) {
      const gained = markDone();
      feedback.append(h("div", { class: "check-ok" }, gained ? `Верно! +${gained} XP` : "Верно!"));
      revealBtn.hidden = true;
    } else {
      feedback.append(h("div", { class: "check-fail" }, `На своих местах: ${marks.filter(Boolean).length} из ${marks.length}.`));
      revealBtn.hidden = false;
    }
  });
  revealBtn.addEventListener("click", () => {
    showSolution(ex.uid);
    current = [...ex.items];
    marks = null;
    render();
    markDone();
    revealBtn.hidden = true;
    clear(feedback);
  });
  render();
  wrap.append(list, h("div", { class: "toolbar" }, checkBtn, revealBtn), feedback);
  return wrap;
}

/** Число из ответа: «1 200», «1,5», «2e6», «15%» → 0.15 не делаем — проценты пишут числом. */
export function parseNumberAnswer(text: string): number | null {
  const t = text.trim().replace(/\s+/g, "").replace(/\u00a0/g, "").replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Ответ засчитывается, если он в пределах допуска от верного. */
export function numberMatches(given: number, answer: number, tolerance: number): boolean {
  if (tolerance <= 0) return Math.abs(given - answer) < 1e-9 * Math.max(1, Math.abs(answer));
  return Math.abs(given - answer) <= tolerance * Math.abs(answer) + 1e-12;
}

function numberExercise(ex: Exercise, markDone: () => number): HTMLElement {
  const wrap = h("div", { class: "ex-body" });
  const answer = Number(ex.answer);
  const input = h("input", { type: "text", class: "answer number", inputmode: "decimal", placeholder: "число", spellcheck: "false" });
  const feedback = h("div", { class: "ex-result" });
  const checkBtn = h("button", { class: "primary" }, "Проверить");
  const revealBtn = h("button", { class: "secondary", hidden: true }, "Показать ответ");
  const fmt = (n: number) => n.toLocaleString("ru-RU", { maximumFractionDigits: 6 });
  const tolText = ex.tolerance > 0 ? ` (засчитываем ±${Math.round(ex.tolerance * 100)}%)` : "";
  if (exerciseState(ex.uid).done) input.value = String(answer);
  const submit = () => {
    const given = parseNumberAnswer(input.value);
    if (given === null) {
      clear(feedback);
      feedback.append(h("div", { class: "check-fail" }, "Введите число: например 1200, 1.5 или 2e6."));
      return;
    }
    recordAttempt(ex.uid);
    clear(feedback);
    if (numberMatches(given, answer, ex.tolerance)) {
      const gained = markDone();
      const exact = given === answer ? "" : ` Точный ответ: ${fmt(answer)}${ex.unit ? " " + ex.unit : ""}.`;
      feedback.append(h("div", { class: "check-ok" }, (gained ? `Верно! +${gained} XP.` : "Верно!") + exact));
      revealBtn.hidden = true;
    } else {
      const hint = given > answer ? "Многовато." : "Маловато.";
      feedback.append(h("div", { class: "check-fail" }, `${hint} Проверьте единицы измерения и каждый множитель${tolText}.`));
      revealBtn.hidden = false;
    }
  };
  checkBtn.addEventListener("click", submit);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") submit();
  });
  revealBtn.addEventListener("click", () => {
    showSolution(ex.uid);
    input.value = String(answer);
    clear(feedback);
    feedback.append(h("div", { class: "label" }, "Ответ"), h("pre", { class: "out" }, `${fmt(answer)}${ex.unit ? " " + ex.unit : ""}`));
    markDone();
    revealBtn.hidden = true;
  });
  wrap.append(
    h("div", { class: "toolbar" }, input, ex.unit ? h("span", { class: "unit" }, ex.unit) : null, checkBtn, revealBtn, tolText ? h("span", { class: "note" }, tolText.trim()) : null),
    feedback,
  );
  return wrap;
}

function missionExercise(ex: Exercise, markDone: () => number): HTMLElement {
  const wrap = h("div", { class: "ex-body" });
  const feedback = h("div", { class: "ex-result" });
  const doneBtn = h("button", { class: "primary", hidden: exerciseState(ex.uid).done }, "Сделано");
  doneBtn.addEventListener("click", () => {
    const gained = markDone();
    doneBtn.hidden = true;
    clear(feedback);
    feedback.append(h("div", { class: "check-ok" }, gained ? `Отлично! +${gained} XP` : "Отлично!"));
  });
  wrap.append(h("div", { class: "toolbar" }, doneBtn), feedback);
  return wrap;
}
