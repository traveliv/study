// Экраны игры: полка учебников, карта учебника, глава, урок, песочница, награды и прогресс
import { library, type Course } from "../course/loader.ts";
import type { Chapter, Lesson } from "../course/parse.ts";
import {
  badges,
  chapterProgress,
  courseProgress,
  exportProgress,
  importProgress,
  lessonDone,
  levelFor,
  nextLesson,
  resetProgress,
  saveCode,
  savedCode,
  setFlag,
  totalXp,
  visitLesson,
} from "../game/progress.ts";
import { python } from "../python/client.ts";
import { renderBlocks } from "./blocks.ts";
import { h } from "./dom.ts";
import { createEditor } from "./editor.ts";
import { renderResult } from "./exercises.ts";
import { md } from "./markdown.ts";

const lessonHref = (chapter: Chapter, lesson: Lesson) => `#/c/${chapter.id}/${lesson.id}`;
const courseOf = (chapter: Chapter): Course => library.byChapter.get(chapter.id)!;

function errorsBox(): HTMLElement | null {
  return library.errors.length
    ? h("div", { class: "callout callout-trap" }, h("div", { class: "callout-title" }, "Ошибки в файлах учебников"), h("pre", {}, library.errors.join("\n")))
    : null;
}

/** Полка: все учебники с прогрессом. */
export function shelfView(): HTMLElement {
  return h(
    "div",
    { class: "map" },
    errorsBox(),
    h(
      "section",
      { class: "shelf-intro" },
      h("h1", {}, "Учебники"),
      h(
        "p",
        { class: "lead" },
        "Каждый учебник — главы с уроками, живыми схемами и задачами. Код запускается прямо здесь, в настоящем Python. Прогресс хранится в этом браузере.",
      ),
    ),
    h(
      "div",
      { class: "shelf" },
      library.courses.map((course) => {
        const p = courseProgress(course);
        const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
        const next = nextLesson(course);
        const level = levelFor(course, totalXp(course));
        const parts = course.chapters.length;
        return h(
          "a",
          { class: `shelf-card${p.total && p.done === p.total ? " complete" : ""}`, href: `#/k/${course.id}`, style: `--course:${course.color}` },
          h("div", { class: "shelf-band" }, h("span", { class: "shelf-icon" }, course.icon), h("span", { class: "shelf-count" }, `${parts} глав · ${course.lessons.length} уроков · ${p.total} задач`)),
          h("div", { class: "shelf-body" }, h("div", { class: "shelf-title" }, course.title), h("div", { class: "md shelf-summary", html: md(course.summary) })),
          h(
            "div",
            { class: "shelf-foot" },
            h("div", { class: "bar" }, h("div", { class: "bar-fill", style: `width:${pct}%; background:${course.color}` })),
            h(
              "div",
              { class: "note" },
              p.done ? `Решено ${p.done} из ${p.total} · ур. ${level.index}: ${level.name}` : "Ещё не начат",
            ),
            next && p.done ? h("div", { class: "shelf-next" }, `Дальше: ${next.lesson.title}`) : null,
          ),
        );
      }),
    ),
  );
}

/** Карта одного учебника: части и главы. */
export function courseView(course: Course): HTMLElement {
  const next = nextLesson(course);
  const p = courseProgress(course);
  return h(
    "div",
    { class: "map", style: `--course:${course.color}` },
    errorsBox(),
    h("a", { class: "back", href: "#/" }, "← Все учебники"),
    h(
      "section",
      { class: "intro" },
      h("h1", {}, h("span", { class: "course-icon" }, course.icon), " ", course.title),
      h("div", { class: "md", html: md(course.intro || course.summary) }),
      next
        ? h("p", {}, h("a", { class: "button primary", href: lessonHref(next.chapter, next.lesson) }, `${p.done ? "Продолжить" : "Начать"}: ${next.chapter.number}. ${next.lesson.title}`))
        : course.lessons.length
          ? h("p", { class: "check-ok" }, "Все задачи учебника решены. Это было долго — и вы это сделали.")
          : null,
    ),
    course.parts.map(({ id, title, text }) => {
      const chapters = course.chapters.filter((c) => c.part === id);
      if (!chapters.length) return null;
      return h(
        "section",
        {},
        h("h2", {}, title),
        text ? h("p", { class: "note" }, text) : null,
        h(
          "div",
          { class: "chapters" },
          chapters.map((chapter) => {
            const cp = chapterProgress(chapter);
            const pct = cp.total ? Math.round((cp.done / cp.total) * 100) : 0;
            return h(
              "a",
              { class: `chapter-card${cp.total && cp.done === cp.total ? " complete" : ""}`, href: `#/c/${chapter.id}` },
              h("div", { class: "chapter-number" }, `Глава ${chapter.number}`),
              h("div", { class: "chapter-title" }, chapter.title),
              h("div", { class: "note" }, chapter.summary),
              h("div", { class: "bar" }, h("div", { class: "bar-fill", style: `width:${pct}%` })),
              h("div", { class: "note" }, `${chapter.lessons.length} уроков · задачи ${cp.done}/${cp.total}`),
            );
          }),
        ),
      );
    }),
  );
}

function sidebar(chapter: Chapter, current?: Lesson): HTMLElement {
  return h(
    "nav",
    { class: "sidebar" },
    h("a", { href: `#/k/${courseOf(chapter).id}` }, `← ${courseOf(chapter).short}: все главы`),
    h("div", { class: "sidebar-title" }, `Глава ${chapter.number}. ${chapter.title}`),
    h(
      "ol",
      {},
      chapter.lessons.map((lesson) =>
        h(
          "li",
          { class: `${lesson === current ? "current" : ""} ${lessonDone(lesson.exercises) ? "done" : ""}` },
          h("a", { href: lessonHref(chapter, lesson) }, lesson.title),
        ),
      ),
    ),
  );
}

export function chapterView(chapter: Chapter): HTMLElement {
  const first = chapter.lessons.find((l) => !lessonDone(l.exercises)) ?? chapter.lessons[0];
  const p = chapterProgress(chapter);
  return h(
    "div",
    { class: "with-sidebar" },
    sidebar(chapter),
    h(
      "article",
      { class: "lesson" },
      h("div", { class: "crumbs" }, h("a", { href: `#/k/${courseOf(chapter).id}` }, courseOf(chapter).title), ` · Глава ${chapter.number}`),
      h("h1", {}, chapter.title),
      h("p", { class: "lead" }, chapter.summary),
      renderBlocks(chapter.intro),
      h("p", { class: "note" }, `Уроков: ${chapter.lessons.length}. Решено задач: ${p.done} из ${p.total}.`),
      first ? h("p", {}, h("a", { class: "button primary", href: lessonHref(chapter, first) }, p.done ? "Продолжить главу" : "Начать главу")) : null,
    ),
  );
}

export function lessonView(chapter: Chapter, lesson: Lesson): HTMLElement {
  visitLesson(lesson.uid);
  const course = courseOf(chapter);
  const index = course.lessons.findIndex((x) => x.lesson === lesson);
  const prev = course.lessons[index - 1];
  const next = course.lessons[index + 1];
  return h(
    "div",
    { class: "with-sidebar" },
    sidebar(chapter, lesson),
    h(
      "article",
      { class: "lesson" },
      h("div", { class: "crumbs" }, h("a", { href: `#/k/${course.id}` }, course.title), " · ", h("a", { href: `#/c/${chapter.id}` }, `Глава ${chapter.number}. ${chapter.title}`)),
      h("h1", {}, lesson.title),
      renderBlocks(lesson.blocks),
      h(
        "div",
        { class: "lesson-nav" },
        prev ? h("a", { class: "button secondary", href: lessonHref(prev.chapter, prev.lesson) }, `← ${prev.lesson.title}`) : h("span"),
        next ? h("a", { class: "button primary", href: lessonHref(next.chapter, next.lesson) }, `${next.lesson.title} →`) : h("a", { class: "button", href: `#/k/${course.id}` }, "К карте учебника"),
      ),
    ),
  );
}

export function sandboxView(): HTMLElement {
  const host = h("div", { class: "editor tall" });
  const output = h("div", { class: "ex-result" });
  const djangoBox = h("input", { type: "checkbox", id: "django-mode" });
  djangoBox.checked = savedCode("sandbox:django") === "1";
  djangoBox.addEventListener("change", () => saveCode("sandbox:django", djangoBox.checked ? "1" : ""));
  const start = savedCode("sandbox") ?? 'name = "Python"\nprint(f"Привет, {name}!")\n';
  const runBtn = h("button", { class: "primary" }, "▶ Запустить");
  const editor = createEditor(host, start, { onChange: (code) => saveCode("sandbox", code), onRun: () => run() });
  async function run() {
    runBtn.disabled = true;
    output.replaceChildren(h("p", { class: "note" }, "Запускаем…"));
    const result = await python.run(editor.get(), "", { django: djangoBox.checked });
    runBtn.disabled = false;
    setFlag("sandbox");
    renderResult(output, result, { checked: false });
  }
  runBtn.addEventListener("click", run);
  return h(
    "article",
    { class: "lesson wide" },
    h("h1", {}, "Песочница"),
    h("p", { class: "note" }, "Свободный Python: пробуйте что угодно. Ctrl+Enter — запустить. Код сохраняется в браузере."),
    host,
    h(
      "div",
      { class: "toolbar" },
      runBtn,
      h("label", { class: "inline", for: "django-mode" }, djangoBox, " Режим Django (мини-проект с базой в памяти)"),
    ),
    output,
  );
}

export function badgesView(): HTMLElement {
  const list = badges();
  const earned = list.filter((b) => b.earned).length;
  const fileInput = h("input", { type: "file", accept: "application/json", hidden: true });
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    try {
      importProgress(await file.text());
      alert("Прогресс загружен.");
      location.reload();
    } catch (error) {
      alert((error as Error).message);
    }
  });
  const exportBtn = h("button", { class: "secondary" }, "Сохранить прогресс в файл");
  exportBtn.addEventListener("click", () => {
    const blob = new Blob([exportProgress()], { type: "application/json" });
    const a = h("a", { href: URL.createObjectURL(blob), download: `learn-progress-${new Date().toISOString().slice(0, 10)}.json` });
    a.click();
    URL.revokeObjectURL(a.href);
  });
  const importBtn = h("button", { class: "secondary" }, "Загрузить из файла");
  importBtn.addEventListener("click", () => fileInput.click());
  const resetBtn = h("button", { class: "link" }, "Начать заново");
  resetBtn.addEventListener("click", () => {
    if (confirm("Стереть весь прогресс в этом браузере? Сначала можно сохранить его в файл.")) {
      resetProgress();
      location.hash = "#/";
    }
  });

  return h(
    "article",
    { class: "lesson wide" },
    h("h1", {}, "Награды"),
    h("p", { class: "note" }, `Получено ${earned} из ${list.length}.`),
    [...new Set(list.map((b) => b.group))].map((group) => {
      const items = list.filter((b) => b.group === group);
      const got = items.filter((b) => b.earned).length;
      return h(
        "section",
        {},
        h("h2", {}, group, h("span", { class: "note" }, `  ${got} из ${items.length}`)),
        h(
          "div",
          { class: "badges" },
          items.map((b) => h("div", { class: `badge${b.earned ? " earned" : ""}` }, h("div", { class: "badge-title" }, b.earned ? `★ ${b.title}` : b.title), h("div", { class: "note" }, b.description))),
        ),
      );
    }),
    h("h2", {}, "Прогресс"),
    h("p", { class: "note" }, "Прогресс хранится только в этом браузере. Сохраните его в файл, чтобы не потерять или продолжить на другом компьютере."),
    h("div", { class: "toolbar" }, exportBtn, importBtn, resetBtn, fileInput),
  );
}

export function notFoundView(): HTMLElement {
  return h("article", { class: "lesson" }, h("h1", {}, "Такой страницы нет"), h("p", {}, h("a", { href: "#/" }, "К учебникам")));
}
