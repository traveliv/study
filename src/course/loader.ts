// Все учебники собираются в игру при сборке (Vite).
//   content/*.md            — учебник «Python → Django» (исторически лежит здесь)
//   ../project/docs/learn/*.md — его вторая часть о нашем сайте (только рядом с проектом)
//   courses/<id>/*.md       — остальные учебники
//   course.yaml рядом с главами — название, части и уровни учебника
import {
  CourseError,
  parseChapter,
  parseCourseMeta,
  type Chapter,
  type CourseMeta,
  type Exercise,
  type Lesson,
} from "./parse.ts";

const pythonSources = import.meta.glob("../../content/*.md", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const courseSources = import.meta.glob("../../courses/*/*.md", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
// Вторая часть учебника Python («Знакомство с нашим проектом») цитирует код сайта, поэтому лежит
// в самом проекте: project/docs/learn/*.md. Где папки project рядом нет (GitHub Pages), этой части нет.
const projectChapterSources = import.meta.glob("../../../project/docs/learn/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;
const metaSources = import.meta.glob(["../../content/course.yaml", "../../courses/*/course.yaml"], {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

// Настоящие файлы нашего сайта для задач с полем files:. Они берутся из соседней папки
// project (рядом лежат …/learn и …/project). На GitHub Pages этой папки нет: такие задачи
// показываются с пометкой «работает рядом с проектом», код сайта в сборку не попадает.
const projectSources = import.meta.glob("../../../project/backend/{program,core,accounts,billing,notifications,games,content}/*.py", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

export interface LessonRef {
  chapter: Chapter;
  lesson: Lesson;
}

export interface Course extends CourseMeta {
  folder: string;
  chapters: Chapter[];
  lessons: LessonRef[];
  exercises: Map<string, { chapter: Chapter; lesson: Lesson; exercise: Exercise }>;
  maxXp: number;
}

export interface Library {
  courses: Course[];
  errors: string[];
  byChapter: Map<string, Course>; // id главы → учебник
  byExercise: Map<string, Course>; // uid задачи → учебник
}

function folderOf(path: string): string {
  // ../../content/x.md → content; ../../courses/cs/x.md → courses/cs; главы из проекта — тоже content
  if (path.startsWith("../../../project/docs/learn/")) return "content";
  return path.replace("../../", "").replace(/\/[^/]+$/, "");
}

function build(): Library {
  const errors: string[] = [];
  const metas = new Map<string, CourseMeta>();
  for (const [path, source] of Object.entries(metaSources)) {
    try {
      metas.set(folderOf(path), parseCourseMeta(source, path.replace("../../", "")));
    } catch (error) {
      errors.push(error instanceof CourseError ? error.message : `${path}: ${(error as Error).message}`);
    }
  }
  const byFolder = new Map<string, Chapter[]>();
  for (const [path, source] of Object.entries({ ...pythonSources, ...projectChapterSources, ...courseSources })) {
    const file = path.replace("../../", "");
    try {
      const chapter = parseChapter(source, file);
      const folder = folderOf(path);
      byFolder.set(folder, [...(byFolder.get(folder) ?? []), chapter]);
    } catch (error) {
      errors.push(error instanceof CourseError ? error.message : `${file}: ${(error as Error).message}`);
    }
  }
  const courses: Course[] = [];
  const byChapter = new Map<string, Course>();
  const byExercise = new Map<string, Course>();
  for (const [folder, chapters] of byFolder) {
    const meta = metas.get(folder);
    if (!meta) {
      errors.push(`${folder}: нет файла course.yaml`);
      continue;
    }
    chapters.sort((a, b) => a.number - b.number);
    const lessons = chapters.flatMap((chapter) => chapter.lessons.map((lesson) => ({ chapter, lesson })));
    const exercises = new Map<string, { chapter: Chapter; lesson: Lesson; exercise: Exercise }>();
    for (const { chapter, lesson } of lessons) for (const exercise of lesson.exercises) exercises.set(exercise.uid, { chapter, lesson, exercise });
    const maxXp = [...exercises.values()].reduce((sum, e) => sum + e.exercise.xp, 0);
    const course: Course = { ...meta, folder, chapters, lessons, exercises, maxXp };
    for (const ch of chapters) {
      if (byChapter.has(ch.id)) errors.push(`${ch.file}: id главы «${ch.id}» уже есть в учебнике «${byChapter.get(ch.id)!.title}»`);
      if (!meta.parts.some((p) => p.id === ch.part)) errors.push(`${ch.file}: часть «${ch.part}» не описана в course.yaml`);
      byChapter.set(ch.id, course);
    }
    for (const uid of exercises.keys()) byExercise.set(uid, course);
    courses.push(course);
  }
  courses.sort((a, b) => a.order - b.order);
  return { courses, errors, byChapter, byExercise };
}

export const library = build();

export function courseById(id: string): Course | undefined {
  return library.courses.find((c) => c.id === id);
}

/** Файлы проекта для задачи: { "logic.py": "<содержимое backend/program/logic.py>" }. */
export function filesFor(exercise: { files: Record<string, string> }): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [target, path] of Object.entries(exercise.files)) {
    const content = projectSources[`../../../project/${path}`];
    if (content !== undefined) out[target] = content;
  }
  return out;
}

/** Каких файлов сайта задаче не хватает (папки project рядом нет — например, на GitHub Pages). */
export function missingFiles(exercise: { files: Record<string, string> }): string[] {
  return Object.values(exercise.files).filter((path) => projectSources[`../../../project/${path}`] === undefined);
}
