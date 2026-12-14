// Учебники. Маршруты в адресе после #:
//   #/                     полка учебников
//   #/k/<учебник>          карта учебника
//   #/c/<глава>            глава (id глав уникальны во всех учебниках)
//   #/c/<глава>/<урок>     урок
//   #/sandbox              песочница
//   #/badges               награды и прогресс
import "./style.css";
import "./viz.css";
import { courseById, library, type Course } from "./course/loader.ts";
import { currentCourse, levelFor, onProgress, setCurrentCourse, totalXp, type ProgressEvent } from "./game/progress.ts";
import { python } from "./python/client.ts";
import { h } from "./ui/dom.ts";
import { badgesView, chapterView, courseView, lessonView, notFoundView, sandboxView, shelfView } from "./ui/views.ts";

const app = document.getElementById("app")!;
const statusEl = h("span", { class: "py-status" });
const xpEl = h("a", { class: "xp", href: "#/badges" });
const courseLink = h("a", { class: "course-link" });
const main = h("main");
const toasts = h("div", { class: "toasts" });

app.append(
  h(
    "header",
    { class: "topbar" },
    h("a", { class: "brand", href: "#/" }, "Учебники"),
    h("nav", {}, courseLink, h("a", { href: "#/sandbox" }, "Песочница"), h("a", { href: "#/badges" }, "Награды")),
    statusEl,
    xpEl,
  ),
  main,
  toasts,
);

function renderTop(course: Course) {
  courseLink.textContent = `${course.icon} ${course.short}`;
  courseLink.setAttribute("href", `#/k/${course.id}`);
  document.documentElement.style.setProperty("--course", course.color);
  const xp = totalXp(course);
  const level = levelFor(course, xp);
  const pct = level.to ? Math.round(((xp - level.from) / (level.to - level.from)) * 100) : 100;
  xpEl.replaceChildren(
    h("span", {}, `${course.short} · ур. ${level.index} · ${level.name} · ${xp} XP`),
    h("span", { class: "bar small" }, h("span", { class: "bar-fill", style: `width:${pct}%` })),
  );
}

function toast(text: string) {
  const el = h("div", { class: "toast" }, text);
  toasts.append(el);
  setTimeout(() => el.remove(), 4000);
}

onProgress((event: ProgressEvent) => {
  renderTop(currentCourse());
  if (event.levelUp) toast(`${event.course?.short ?? ""}: новый уровень ${event.levelUp.index} — ${event.levelUp.name}`);
  for (const badge of event.newBadges ?? []) toast(`Награда: ${badge.title}`);
});

python.onStatus(({ text, busy }) => {
  statusEl.textContent = text;
  statusEl.classList.toggle("busy", busy);
});

function route() {
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  let view: HTMLElement;
  let course: Course | undefined;
  if (parts.length === 0) view = shelfView();
  else if (parts[0] === "sandbox") view = sandboxView();
  else if (parts[0] === "badges") view = badgesView();
  else if (parts[0] === "k") {
    course = courseById(parts[1] ?? "");
    view = course ? courseView(course) : notFoundView();
  } else if (parts[0] === "c") {
    course = library.byChapter.get(parts[1] ?? "");
    const chapter = course?.chapters.find((c) => c.id === parts[1]);
    const lesson = chapter?.lessons.find((l) => l.id === parts[2]);
    view = !chapter ? notFoundView() : parts[2] ? (lesson ? lessonView(chapter, lesson) : notFoundView()) : chapterView(chapter);
  } else view = notFoundView();
  if (course) setCurrentCourse(course);
  renderTop(course ?? currentCourse());
  main.replaceChildren(view);
  window.scrollTo(0, 0);
}

window.addEventListener("hashchange", route);
route();
