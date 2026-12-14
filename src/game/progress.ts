// Прогресс хранится в браузере (localStorage). Его можно выгрузить в файл
// и загрузить обратно — например, на другом компьютере.
import type { Chapter, Exercise } from "../course/parse.ts";
import { library, type Course } from "../course/loader.ts";

export interface ExerciseState {
  done: boolean;
  xp: number;
  hints: number;
  solution: boolean;
  attempts: number;
  at?: string;
}

interface ProgressData {
  version: 1;
  exercises: Record<string, ExerciseState>;
  code: Record<string, string>;
  visited: Record<string, string>;
  flags: Record<string, boolean>;
  days: string[];
  current?: string; // учебник, который открывали последним
}

const KEY = "learn-python-django:progress:v1";

function empty(): ProgressData {
  return { version: 1, exercises: {}, code: {}, visited: {}, flags: {}, days: [] };
}

function load(): ProgressData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty();
    const data = JSON.parse(raw) as ProgressData;
    return { ...empty(), ...data };
  } catch {
    return empty();
  }
}

let data = load();
type Listener = (event: ProgressEvent) => void;
export interface ProgressEvent {
  course?: Course;
  xpGained?: number;
  levelUp?: Level;
  newBadges?: Badge[];
}
const listeners = new Set<Listener>();

export function onProgress(fn: Listener) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function save(event: ProgressEvent = {}) {
  localStorage.setItem(KEY, JSON.stringify(data));
  for (const fn of listeners) fn(event);
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function touchDay() {
  const t = today();
  if (!data.days.includes(t)) data.days.push(t);
}

export function exerciseState(uid: string): ExerciseState {
  return data.exercises[uid] ?? { done: false, xp: 0, hints: 0, solution: false, attempts: 0 };
}

function update(uid: string, patch: Partial<ExerciseState>) {
  data.exercises[uid] = { ...exerciseState(uid), ...patch };
}

export function savedCode(uid: string): string | undefined {
  return data.code[uid];
}

export function saveCode(uid: string, code: string) {
  data.code[uid] = code;
  localStorage.setItem(KEY, JSON.stringify(data));
}

export function useHint(uid: string) {
  update(uid, { hints: exerciseState(uid).hints + 1 });
  save();
}

export function showSolution(uid: string) {
  update(uid, { solution: true });
  save();
}

export function recordAttempt(uid: string) {
  update(uid, { attempts: exerciseState(uid).attempts + 1 });
  touchDay();
  save();
}

export function setFlag(name: string) {
  if (data.flags[name]) return;
  const before = earnedBadgeIds();
  data.flags[name] = true;
  save({ newBadges: newlyEarned(before) });
}

export function visitLesson(uid: string) {
  data.visited[uid] = today();
  touchDay();
  localStorage.setItem(KEY, JSON.stringify(data));
}

/** Сколько опыта дать за решённую задачу. */
export function xpFor(exercise: Exercise, state: ExerciseState): number {
  const base = exercise.xp;
  if (state.solution) return Math.max(1, Math.round(base * 0.25));
  if (["code", "fix", "fill"].includes(exercise.type)) {
    return Math.max(Math.round(base * 0.4), Math.round(base * (1 - 0.2 * state.hints)));
  }
  if (["predict", "quiz", "order", "number"].includes(exercise.type)) {
    const wrong = Math.max(0, state.attempts - 1);
    return Math.max(Math.round(base * 0.3), Math.round(base * (1 - 0.3 * wrong)));
  }
  return base;
}

/** Задача решена: начисляем опыт (один раз). */
export function complete(exercise: Exercise): number {
  const state = exerciseState(exercise.uid);
  if (state.done) return 0;
  const course = library.byExercise.get(exercise.uid);
  const levelBefore = course ? levelFor(course, totalXp(course)) : null;
  const badgesBefore = earnedBadgeIds();
  const xp = xpFor(exercise, state);
  update(exercise.uid, { done: true, xp, at: new Date().toISOString() });
  touchDay();
  const levelAfter = course ? levelFor(course, totalXp(course)) : null;
  save({
    course,
    xpGained: xp,
    levelUp: levelBefore && levelAfter && levelAfter.index > levelBefore.index ? levelAfter : undefined,
    newBadges: newlyEarned(badgesBefore),
  });
  return xp;
}

/** Опыт в учебнике (или во всех учебниках, если не указан). */
export function totalXp(course?: Course): number {
  if (!course) return Object.values(data.exercises).reduce((sum, e) => sum + (e.done ? e.xp : 0), 0);
  let sum = 0;
  for (const uid of course.exercises.keys()) {
    const e = data.exercises[uid];
    if (e?.done) sum += e.xp;
  }
  return sum;
}

export function currentCourse(): Course {
  return library.courses.find((c) => c.id === data.current) ?? library.courses[0];
}

export function setCurrentCourse(course: Course) {
  if (data.current === course.id) return;
  data.current = course.id;
  localStorage.setItem(KEY, JSON.stringify(data));
}

export interface Level {
  index: number; // с 1
  name: string;
  from: number;
  to: number | null;
}

// Уровни: делим весь опыт учебника на равные ступени
export function levelFor(course: Course, xp: number): Level {
  const names = course.levels;
  const steps = names.length - 1;
  const max = Math.max(course.maxXp, 1);
  // Последний уровень — за 90% всего опыта курса
  const threshold = (i: number) => Math.round((max * 0.9 * i) / steps);
  let index = 0;
  while (index < steps && xp >= threshold(index + 1)) index++;
  return {
    index: index + 1,
    name: names[index],
    from: threshold(index),
    to: index < steps ? threshold(index + 1) : null,
  };
}

// Награды
export interface Badge {
  id: string;
  group: string; // учебник или «Общие»
  title: string;
  description: string;
  earned: boolean;
}

function chapterExercises(chapter: Chapter): Exercise[] {
  return chapter.lessons.flatMap((l) => l.exercises);
}

export function chapterProgress(chapter: Chapter): { done: number; total: number } {
  const all = chapterExercises(chapter);
  return { done: all.filter((e) => exerciseState(e.uid).done).length, total: all.length };
}

function streak(): number {
  const days = new Set(data.days);
  let count = 0;
  const d = new Date();
  for (;;) {
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (!days.has(key)) break;
    count++;
    d.setDate(d.getDate() - 1);
  }
  return count;
}

export function badges(): Badge[] {
  const list: Badge[] = [];
  for (const course of library.courses) list.push(...courseBadges(course));
  const s = streak();
  const g = "Общие";
  list.push(
    { id: "flag:traceback", group: g, title: "Первая трассировка", description: "Увидеть ошибку Python и дочитать её до конца", earned: Boolean(data.flags.traceback) },
    { id: "flag:sandbox", group: g, title: "Исследователь", description: "Запустить свой код в песочнице", earned: Boolean(data.flags.sandbox) },
    { id: "flag:export", group: g, title: "Резервная копия", description: "Сохранить прогресс в файл", earned: Boolean(data.flags.export) },
    { id: "streak:3", group: g, title: "Три дня подряд", description: "Заниматься три дня подряд", earned: s >= 3 },
    { id: "streak:7", group: g, title: "Неделя подряд", description: "Заниматься семь дней подряд", earned: s >= 7 },
    { id: "streak:30", group: g, title: "Месяц подряд", description: "Заниматься тридцать дней подряд", earned: s >= 30 },
    {
      id: "multi:2",
      group: g,
      title: "Широкий кругозор",
      description: "Решить хотя бы по одной главе в двух учебниках",
      earned: library.courses.filter((c) => c.chapters.some((ch) => chapterDone(ch))).length >= 2,
    },
  );
  return list;
}

function chapterDone(chapter: Chapter): boolean {
  const all = chapterExercises(chapter);
  return all.length > 0 && all.every((e) => exerciseState(e.uid).done);
}

function courseBadges(course: Course): Badge[] {
  const list: Badge[] = [];
  const g = course.title;
  for (const chapter of course.chapters) {
    const all = chapterExercises(chapter);
    const states = all.map((e) => exerciseState(e.uid));
    const doneAll = all.length > 0 && states.every((s) => s.done);
    const boss = all.find((e) => e.boss);
    list.push({
      id: `chapter:${chapter.id}`,
      group: g,
      title: `Глава ${chapter.number}: ${chapter.title}`,
      description: "Все задачи главы решены",
      earned: doneAll,
    });
    if (boss) {
      list.push({
        id: `boss:${chapter.id}`,
        group: g,
        title: `Босс главы ${chapter.number}`,
        description: `Победа над боссом главы «${chapter.title}»`,
        earned: exerciseState(boss.uid).done,
      });
    }
    list.push({
      id: `clean:${chapter.id}`,
      group: g,
      title: `Чистая глава ${chapter.number}`,
      description: "Все задачи главы без подсказок и без готовых решений",
      earned: doneAll && states.every((s) => s.hints === 0 && !s.solution),
    });
  }
  const all = course.chapters.length > 0 && course.chapters.every(chapterDone);
  list.push({ id: `course:${course.id}`, group: g, title: `Учебник пройден`, description: `Все задачи учебника «${course.title}» решены`, earned: all });
  return list;
}

function earnedBadgeIds(): Set<string> {
  return new Set(badges().filter((b) => b.earned).map((b) => b.id));
}

function newlyEarned(before: Set<string>): Badge[] {
  return badges().filter((b) => b.earned && !before.has(b.id));
}

export function exportProgress(): string {
  const before = earnedBadgeIds();
  data.flags.export = true;
  save({ newBadges: newlyEarned(before) });
  return JSON.stringify(data, null, 2);
}

export function importProgress(json: string) {
  const parsed = JSON.parse(json) as ProgressData;
  if (parsed.version !== 1 || typeof parsed.exercises !== "object") throw new Error("Это не файл прогресса этой игры.");
  data = { ...empty(), ...parsed };
  save();
}

export function resetProgress() {
  data = empty();
  save();
}

/** Первый урок учебника, где ещё есть нерешённые задачи. */
export function nextLesson(course: Course) {
  return course.lessons.find(({ lesson }) => lesson.exercises.some((e) => !exerciseState(e.uid).done)) ?? null;
}

export function courseProgress(course: Course): { done: number; total: number } {
  let done = 0;
  for (const uid of course.exercises.keys()) if (data.exercises[uid]?.done) done++;
  return { done, total: course.exercises.size };
}

export function lessonDone(exercises: Exercise[]): boolean {
  return exercises.length > 0 && exercises.every((e) => exerciseState(e.uid).done);
}
