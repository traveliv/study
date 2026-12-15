// Разбор файлов курса (content/*.md) в структуру глав, уроков и задач.
// Этот файл используют и игра в браузере, и проверка курса в Node
// (tools/check-content.ts), поэтому здесь нет ничего браузерного.
import { load } from "js-yaml";
import { validateViz } from "../viz/spec.ts";

export type ExerciseType = "code" | "fix" | "fill" | "predict" | "quiz" | "order" | "number" | "mission" | "lab";

export interface Exercise {
  id: string; // уникален в главе
  uid: string; // уникален во всём курсе: глава/задача
  type: ExerciseType;
  title: string;
  prompt: string; // Markdown
  starter: string;
  solution: string;
  check: string;
  hints: string[];
  explain: string; // Markdown: показываем после решения
  code: string; // для predict: код, вывод которого надо угадать
  verify: string; // для number: скрытый код, который печатает верный ответ (проверка курса сверяет его с answer)
  answer: string; // для predict: ожидаемый вывод; для number: число
  tolerance: number; // для number: допустимая относительная погрешность (0.1 = ±10%)
  unit: string; // для number: единица измерения рядом с полем ответа
  options: string[]; // для quiz
  correct: number[]; // для quiz: номера верных вариантов (с нуля)
  items: string[]; // для order: шаги в правильном порядке
  django: boolean;
  packages: string[];
  files: Record<string, string>; // модуль в тренажёре → файл проекта (от корня репозитория)
  boss: boolean;
  xp: number;
  starterPasses: boolean;
  line: number;
}

export interface CodeStep {
  code: string;
  note: string;
}

export type Block =
  | { kind: "md"; text: string }
  | { kind: "code"; lang: string; flags: string[]; code: string; line: number }
  | { kind: "vs"; python: string; js: string; note: string; line: number }
  | { kind: "walk"; steps: CodeStep[]; line: number }
  | { kind: "viz"; widget: string; title: string; caption: string; params: Record<string, unknown>; line: number }
  | { kind: "callout"; type: CalloutType; title: string; blocks: Block[] }
  | { kind: "exercise"; exercise: Exercise };

export type CalloutType = "trap" | "note" | "tip" | "mission" | "lab" | "think";

export interface Lesson {
  id: string;
  uid: string;
  title: string;
  blocks: Block[];
  exercises: Exercise[];
  line: number;
}

export interface Chapter {
  id: string;
  number: number;
  title: string;
  summary: string;
  part: string; // id части курса из course.yaml
  intro: Block[];
  lessons: Lesson[];
  file: string;
}

export class CourseError extends Error {
  file: string;
  line: number;
  constructor(file: string, line: number, message: string) {
    super(`${file}:${line}: ${message}`);
    this.file = file;
    this.line = line;
  }
}

const XP: Record<ExerciseType, number> = {
  code: 20,
  fix: 20,
  fill: 15,
  predict: 10,
  quiz: 10,
  order: 10,
  number: 10,
  mission: 30,
  lab: 25,
};
const BOSS_XP = 60;

const TYPES = Object.keys(XP) as ExerciseType[];
const CALLOUTS: CalloutType[] = ["trap", "note", "tip", "mission", "lab", "think"];
const ID_RE = /^[a-z0-9][a-z0-9-]*$/;
const FENCE_RE = /^(`{3,}|~{3,})\s*(.*)$/;
const LESSON_RE = /^# (.+?)\s*(?:\{#([a-z0-9][a-z0-9-]*)\})?\s*$/;
const CALLOUT_RE = /^:::(\w+)\s*(.*)$/;

interface Ctx {
  file: string;
  chapterId: string;
  seen: Set<string>;
}

function str(value: unknown): string {
  if (value === undefined || value === null) return "";
  return String(value);
}

function list(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value.map(str);
  return [str(value)];
}

/** Текстовые поля задачи: YAML молча превращает «- Вспомните: int("5")» в словарь, а True — в true. */
function plainText(value: unknown, field: string, ctx: Ctx, line: number, id: string): void {
  const items = Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];
  for (const item of items) {
    const ok = typeof item === "string" || (typeof item === "number" && Number.isInteger(item));
    if (!ok) {
      throw new CourseError(
        ctx.file,
        line,
        `задача ${id}: в поле ${field} YAML прочитал не текст (${JSON.stringify(item)}). ` +
          "Возьмите значение в кавычки или запишите через «|».",
      );
    }
  }
}

function yamlBlock(text: string, ctx: Ctx, line: number): Record<string, unknown> {
  try {
    const data = load(text);
    if (!data || typeof data !== "object") {
      throw new Error("ожидался набор полей «ключ: значение»");
    }
    return data as Record<string, unknown>;
  } catch (error) {
    throw new CourseError(ctx.file, line, `не разобрать YAML: ${(error as Error).message}`);
  }
}

function makeExercise(data: Record<string, unknown>, ctx: Ctx, line: number): Exercise {
  const id = str(data.id);
  if (!ID_RE.test(id)) throw new CourseError(ctx.file, line, `у задачи нет id или он не латиницей: «${id}»`);
  if (ctx.seen.has(id)) throw new CourseError(ctx.file, line, `id задачи повторяется: ${id}`);
  ctx.seen.add(id);
  const type = str(data.type) as ExerciseType;
  if (!TYPES.includes(type)) {
    throw new CourseError(ctx.file, line, `задача ${id}: неизвестный type «${type}» (можно: ${TYPES.join(", ")})`);
  }
  for (const field of ["hints", "options", "items", "title", "prompt", "explain"]) {
    plainText(data[field], field, ctx, line, id);
  }
  if (type !== "quiz" && type !== "number") plainText(data.answer, "answer", ctx, line, id);
  if (type === "number" && (typeof data.answer !== "number" || !Number.isFinite(data.answer))) {
    throw new CourseError(ctx.file, line, `задача ${id}: в задаче number поле answer должно быть числом`);
  }
  const boss = Boolean(data.boss);
  const answer = data.answer;
  let correct: number[] = [];
  if (type === "quiz") {
    correct = (Array.isArray(answer) ? answer : [answer]).map((n) => Number(n));
  }
  const files: Record<string, string> = {};
  if (data.files && typeof data.files === "object") {
    for (const [k, v] of Object.entries(data.files as Record<string, unknown>)) files[k] = str(v);
  }
  return {
    id,
    uid: `${ctx.chapterId}/${id}`,
    type,
    title: str(data.title),
    prompt: str(data.prompt),
    starter: str(data.starter),
    solution: str(data.solution),
    check: str(data.check),
    hints: list(data.hints),
    explain: str(data.explain),
    code: str(data.code),
    verify: str(data.verify),
    answer: type === "quiz" ? "" : str(answer),
    tolerance: data.tolerance !== undefined ? Number(data.tolerance) : 0,
    unit: str(data.unit),
    options: list(data.options),
    correct,
    items: list(data.items),
    django: Boolean(data.django),
    packages: list(data.packages),
    files,
    boss,
    xp: data.xp !== undefined ? Number(data.xp) : boss ? BOSS_XP : XP[type],
    starterPasses: Boolean(data.starter_passes),
    line,
  };
}

function findFenceEnd(lines: string[], from: number, marker: string): number {
  for (let j = from; j < lines.length; j++) {
    const t = lines[j].trim();
    if (t.startsWith(marker[0]) && t.replace(new RegExp(`^\\${marker[0]}+`), "") === "" && t.length >= marker.length) {
      return j;
    }
  }
  return -1;
}

function parseBlocks(lines: string[], ctx: Ctx, baseLine: number): Block[] {
  const blocks: Block[] = [];
  let md: string[] = [];
  const flush = () => {
    const text = md.join("\n").trim();
    if (text) blocks.push({ kind: "md", text });
    md = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNo = baseLine + i;
    const fence = FENCE_RE.exec(line);
    if (fence) {
      const end = findFenceEnd(lines, i + 1, fence[1]);
      if (end < 0) throw new CourseError(ctx.file, lineNo, "блок кода ``` не закрыт");
      const [lang = "", ...flags] = fence[2].trim().split(/\s+/).filter(Boolean);
      const content = lines.slice(i + 1, end).join("\n");
      if (lang === "exercise") {
        flush();
        blocks.push({ kind: "exercise", exercise: makeExercise(yamlBlock(content, ctx, lineNo), ctx, lineNo) });
      } else if (lang === "vs") {
        flush();
        const data = yamlBlock(content, ctx, lineNo);
        if (!data.python || !data.js) throw new CourseError(ctx.file, lineNo, "в блоке vs нужны python и js");
        blocks.push({ kind: "vs", python: str(data.python).replace(/\n$/, ""), js: str(data.js).replace(/\n$/, ""), note: str(data.note), line: lineNo });
      } else if (lang === "viz") {
        flush();
        const data = yamlBlock(content, ctx, lineNo);
        const widget = str(data.widget);
        const { widget: _w, title, caption, ...params } = data;
        const problems = validateViz(widget, params);
        if (problems.length) throw new CourseError(ctx.file, lineNo, `визуализация ${widget || "(нет widget)"}: ${problems.join("; ")}`);
        blocks.push({ kind: "viz", widget, title: str(title), caption: str(caption), params, line: lineNo });
      } else if (lang === "walk") {
        flush();
        let data: unknown;
        try {
          data = load(content);
        } catch (error) {
          throw new CourseError(ctx.file, lineNo, `не разобрать YAML: ${(error as Error).message}`);
        }
        if (!Array.isArray(data)) throw new CourseError(ctx.file, lineNo, "блок walk — это список шагов «- code: … note: …»");
        const steps = data.map((s: Record<string, unknown>) => ({ code: str(s.code).replace(/\n$/, ""), note: str(s.note) }));
        blocks.push({ kind: "walk", steps, line: lineNo });
      } else if (lang) {
        flush();
        blocks.push({ kind: "code", lang, flags, code: content, line: lineNo });
      } else {
        // Блок без языка оставляем Markdown-у как есть
        md.push(...lines.slice(i, end + 1));
      }
      i = end;
      continue;
    }

    const callout = CALLOUT_RE.exec(line);
    if (callout) {
      const type = callout[1] as CalloutType;
      if (!CALLOUTS.includes(type)) throw new CourseError(ctx.file, lineNo, `неизвестная врезка :::${type}`);
      // Ищем закрывающее ::: вне блоков кода
      let j = i + 1;
      let end = -1;
      while (j < lines.length) {
        const f = FENCE_RE.exec(lines[j]);
        if (f) {
          const e = findFenceEnd(lines, j + 1, f[1]);
          if (e < 0) break;
          j = e + 1;
          continue;
        }
        if (lines[j].trim() === ":::") {
          end = j;
          break;
        }
        j++;
      }
      if (end < 0) throw new CourseError(ctx.file, lineNo, `врезка :::${type} не закрыта строкой :::`);
      flush();
      blocks.push({
        kind: "callout",
        type,
        title: callout[2].trim(),
        blocks: parseBlocks(lines.slice(i + 1, end), ctx, lineNo + 1),
      });
      i = end;
      continue;
    }
    md.push(line);
  }
  flush();
  return blocks;
}

function collectExercises(blocks: Block[]): Exercise[] {
  const out: Exercise[] = [];
  for (const b of blocks) {
    if (b.kind === "exercise") out.push(b.exercise);
    if (b.kind === "callout") out.push(...collectExercises(b.blocks));
  }
  return out;
}

export function parseChapter(source: string, file: string): Chapter {
  const src = source.replace(/\r\n/g, "\n").replace(/^﻿/, "");
  const fm = /^---\n([\s\S]*?)\n---\n/.exec(src);
  if (!fm) throw new CourseError(file, 1, "в начале файла нужна шапка между строками ---");
  let meta: Record<string, unknown>;
  try {
    meta = (load(fm[1]) || {}) as Record<string, unknown>;
  } catch (error) {
    throw new CourseError(file, 1, `шапка не разбирается: ${(error as Error).message}`);
  }
  const id = str(meta.id);
  if (!ID_RE.test(id)) throw new CourseError(file, 1, "в шапке нужен id латиницей");
  const number = Number(meta.number);
  if (!Number.isInteger(number) || number < 1) throw new CourseError(file, 1, "в шапке нужен number (номер главы)");
  const part = str(meta.part || "course");
  if (!ID_RE.test(part)) throw new CourseError(file, 1, "part: id части курса латиницей (см. course.yaml)");

  const ctx: Ctx = { file, chapterId: id, seen: new Set() };
  const bodyStart = fm[0].split("\n").length; // номер первой строки после шапки
  const lines = src.slice(fm[0].length).split("\n");

  const lessonsRaw: { title: string; id: string; start: number; lines: string[] }[] = [];
  const intro: string[] = [];
  let fenceMarker: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const target = lessonsRaw.length ? lessonsRaw[lessonsRaw.length - 1].lines : intro;
    if (fenceMarker) {
      target.push(line);
      const t = line.trim();
      if (t.startsWith(fenceMarker[0]) && t.replace(new RegExp(`^\\${fenceMarker[0]}+`), "") === "" && t.length >= fenceMarker.length) {
        fenceMarker = null;
      }
      continue;
    }
    const fence = FENCE_RE.exec(line);
    if (fence) {
      fenceMarker = fence[1];
      target.push(line);
      continue;
    }
    const h = LESSON_RE.exec(line);
    if (h) {
      lessonsRaw.push({ title: h[1].trim(), id: h[2] || "", start: bodyStart + i, lines: [] });
      continue;
    }
    target.push(line);
  }

  const lessonIds = new Set<string>();
  const lessons: Lesson[] = lessonsRaw.map((raw, index) => {
    const lessonId = raw.id || `l${index + 1}`;
    if (lessonIds.has(lessonId)) throw new CourseError(file, raw.start, `id урока повторяется: ${lessonId}`);
    lessonIds.add(lessonId);
    const blocks = parseBlocks(raw.lines, ctx, raw.start + 1);
    return {
      id: lessonId,
      uid: `${id}/${lessonId}`,
      title: raw.title,
      blocks,
      exercises: collectExercises(blocks),
      line: raw.start,
    };
  });

  return {
    id,
    number,
    title: str(meta.title),
    summary: str(meta.summary),
    part,
    intro: parseBlocks(intro, ctx, bodyStart),
    lessons,
    file,
  };
}

/** Сравнение вывода для задач «угадай вывод»: без хвостовых пробелов и пустых строк по краям. */
export function normalizeOutput(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.replace(/\s+$/, ""))
    .join("\n")
    .replace(/^\n+|\n+$/g, "");
}

// Описание курса: course.yaml рядом с главами
export interface CoursePart {
  id: string;
  title: string;
  text: string;
}

export interface CourseMeta {
  id: string;
  order: number;
  title: string;
  short: string; // короткое имя для шапки
  summary: string; // Markdown
  intro: string; // Markdown: текст на карте курса
  icon: string;
  color: string;
  parts: CoursePart[];
  levels: string[];
}

export function parseCourseMeta(source: string, file: string): CourseMeta {
  let meta: Record<string, unknown>;
  try {
    meta = (load(source.replace(/^\uFEFF/, "")) || {}) as Record<string, unknown>;
  } catch (error) {
    throw new CourseError(file, 1, `course.yaml не разбирается: ${(error as Error).message}`);
  }
  const id = str(meta.id);
  if (!ID_RE.test(id)) throw new CourseError(file, 1, "в course.yaml нужен id латиницей");
  const parts = Array.isArray(meta.parts)
    ? (meta.parts as Record<string, unknown>[]).map((p) => ({ id: str(p.id), title: str(p.title), text: str(p.text) }))
    : [];
  if (!parts.length) throw new CourseError(file, 1, "в course.yaml нужен список parts (id, title, text)");
  const levels = list(meta.levels);
  if (levels.length < 2) throw new CourseError(file, 1, "в course.yaml нужно минимум 2 уровня (levels)");
  return {
    id,
    order: Number(meta.order ?? 100),
    title: str(meta.title),
    short: str(meta.short || meta.title),
    summary: str(meta.summary),
    intro: str(meta.intro),
    icon: str(meta.icon),
    color: str(meta.color || "#2f6f5e"),
    parts,
    levels,
  };
}
