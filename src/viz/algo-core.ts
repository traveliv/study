// Расчёты для визуализаций алгоритмов: каждая функция возвращает кадры для пошагового показа.
// Без браузерного кода, чтобы проверять в Node.

// ───────────────────────── сортировки ─────────────────────────

export interface SortFrame {
  arr: number[];
  cmp?: [number, number];
  swap?: [number, number];
  write?: number;
  pivot?: number;
  range?: [number, number];
  done: number[];
  comparisons: number;
  writes: number;
  note: string;
}

export const SORTS: Record<string, string> = {
  bubble: "Пузырьком",
  selection: "Выбором",
  insertion: "Вставками",
  merge: "Слиянием",
  quick: "Быстрая",
  heap: "Пирамидальная",
};

export function sortFrames(algo: string, input: number[]): SortFrame[] {
  const a = input.slice();
  const n = a.length;
  const frames: SortFrame[] = [];
  const done = new Set<number>();
  let comparisons = 0;
  let writes = 0;
  const push = (note: string, extra: Partial<SortFrame> = {}) =>
    frames.push({ arr: a.slice(), done: [...done], comparisons, writes, note, ...extra });
  const less = (i: number, j: number, note?: string, extra: Partial<SortFrame> = {}) => {
    comparisons++;
    push(note ?? `Сравниваем ${a[i]} и ${a[j]}.`, { cmp: [i, j], ...extra });
    return a[i] < a[j];
  };
  const swap = (i: number, j: number, extra: Partial<SortFrame> = {}) => {
    [a[i], a[j]] = [a[j], a[i]];
    writes += 2;
    push(`Меняем местами ${a[j]} и ${a[i]}.`, { swap: [i, j], ...extra });
  };
  push(`Начало: ${n} чисел. ${algoIntro(algo)}`);

  if (algo === "bubble") {
    for (let end = n - 1; end > 0; end--) {
      let swapped = false;
      for (let i = 0; i < end; i++) {
        if (less(i + 1, i, `Сравниваем соседей ${a[i]} и ${a[i + 1]}.`)) {
          swap(i, i + 1);
          swapped = true;
        }
      }
      done.add(end);
      if (!swapped) {
        for (let k = 0; k < end; k++) done.add(k);
        push("За проход не было ни одной перестановки: массив уже отсортирован, можно остановиться.");
        break;
      }
      push(`Проход закончен: самое большое из оставшихся (${a[end]}) «всплыло» на место ${end}.`);
    }
  } else if (algo === "selection") {
    for (let i = 0; i < n - 1; i++) {
      let m = i;
      for (let j = i + 1; j < n; j++) if (less(j, m, `Ищем минимум: сравниваем ${a[j]} с текущим минимумом ${a[m]}.`)) m = j;
      if (m !== i) swap(i, m);
      done.add(i);
      push(`Минимум из оставшихся (${a[i]}) встал на место ${i}.`);
    }
  } else if (algo === "insertion") {
    for (let i = 1; i < n; i++) {
      let j = i;
      push(`Берём ${a[i]} и вставляем его в уже отсортированное начало.`, { write: i });
      while (j > 0 && less(j, j - 1, `Сравниваем ${a[j]} с ${a[j - 1]} слева.`)) {
        swap(j, j - 1);
        j--;
      }
    }
  } else if (algo === "merge") {
    const tmp = a.slice();
    const sortRange = (lo: number, hi: number) => {
      if (hi - lo < 1) return;
      const mid = (lo + hi) >> 1;
      sortRange(lo, mid);
      sortRange(mid + 1, hi);
      push(`Сливаем отсортированные половины [${lo}..${mid}] и [${mid + 1}..${hi}].`, { range: [lo, hi] });
      let k = lo;
      const left = a.slice(lo, mid + 1);
      const right = a.slice(mid + 1, hi + 1);
      let li = 0;
      let ri = 0;
      while (li < left.length && ri < right.length) {
        comparisons++;
        const takeLeft = left[li] <= right[ri];
        tmp[k] = takeLeft ? left[li++] : right[ri++];
        a[k] = tmp[k];
        writes++;
        push(`Меньшее из ${takeLeft ? tmp[k] : left[li]} и ${takeLeft ? right[ri] : tmp[k]} — ${tmp[k]} — пишем на место ${k}.`, { write: k, range: [lo, hi] });
        k++;
      }
      while (li < left.length) {
        a[k] = left[li++];
        writes++;
        push(`Правая половина кончилась: дописываем ${a[k]}.`, { write: k, range: [lo, hi] });
        k++;
      }
      while (ri < right.length) {
        a[k] = right[ri++];
        writes++;
        push(`Левая половина кончилась: дописываем ${a[k]}.`, { write: k, range: [lo, hi] });
        k++;
      }
    };
    sortRange(0, n - 1);
  } else if (algo === "quick") {
    const qs = (lo: number, hi: number) => {
      if (lo > hi) return;
      if (lo === hi) {
        done.add(lo);
        return;
      }
      const pv = a[hi];
      push(`Опорный элемент — последний в отрезке [${lo}..${hi}]: ${pv}. Всё меньшее перенесём влево.`, { pivot: hi, range: [lo, hi] });
      let i = lo;
      for (let j = lo; j < hi; j++) {
        if (less(j, hi, `${a[j]} меньше опорного ${pv}?`, { pivot: hi, range: [lo, hi] })) {
          if (i !== j) swap(i, j, { pivot: hi, range: [lo, hi] });
          i++;
        }
      }
      if (i !== hi) swap(i, hi, { range: [lo, hi] });
      done.add(i);
      push(`Опорный ${pv} встал на своё окончательное место ${i}: слева меньше, справа не меньше.`, { pivot: i, range: [lo, hi] });
      qs(lo, i - 1);
      qs(i + 1, hi);
    };
    qs(0, n - 1);
  } else if (algo === "heap") {
    const sift = (start: number, end: number) => {
      let root = start;
      for (;;) {
        let child = 2 * root + 1;
        if (child > end) return;
        if (child + 1 <= end && less(child, child + 1, `Какой из детей больше: ${a[child]} или ${a[child + 1]}?`)) child++;
        if (less(root, child, `Родитель ${a[root]} меньше ребёнка ${a[child]}?`)) {
          swap(root, child);
          root = child;
        } else return;
      }
    };
    for (let s = (n >> 1) - 1; s >= 0; s--) sift(s, n - 1);
    push(`Массив превращён в кучу: наибольшее (${a[0]}) — в начале.`);
    for (let end = n - 1; end > 0; end--) {
      swap(0, end);
      done.add(end);
      sift(0, end - 1);
    }
  }
  for (let k = 0; k < n; k++) done.add(k);
  push(`Готово: ${comparisons} ${plural(comparisons, "сравнение", "сравнения", "сравнений")}, ${writes} ${plural(writes, "запись", "записи", "записей")} в массив.`);
  return frames;
}

function algoIntro(algo: string): string {
  switch (algo) {
    case "bubble":
      return "Проходим по массиву и меняем соседей, стоящих не по порядку; большие «всплывают» в конец.";
    case "selection":
      return "Каждый раз находим минимум из оставшихся и ставим его в начало.";
    case "insertion":
      return "Слева растёт отсортированная часть; каждый новый элемент сдвигаем влево до своего места.";
    case "merge":
      return "Делим пополам до одиночных элементов, потом сливаем отсортированные половины.";
    case "quick":
      return "Выбираем опорный элемент и раскладываем: меньшие влево, остальные вправо; потом то же для каждой части.";
    case "heap":
      return "Строим кучу (наибольший — в корне), затем по одному переносим корень в конец.";
    default:
      return "";
  }
}

// ───────────────────────── бинарный поиск ─────────────────────────

export interface SearchFrame { lo: number; hi: number; mid: number | null; found: number | null; steps: number; note: string }

export function binarySearchFrames(arr: number[], target: number): SearchFrame[] {
  const frames: SearchFrame[] = [];
  let lo = 0;
  let hi = arr.length - 1;
  let steps = 0;
  frames.push({ lo, hi, mid: null, found: null, steps, note: `Ищем ${target}. Кандидаты — весь массив: индексы ${lo}..${hi}.` });
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    steps++;
    if (arr[mid] === target) {
      frames.push({ lo, hi, mid, found: mid, steps, note: `Середина [${mid}] = ${arr[mid]} — нашли за ${steps} ${plural(steps, "шаг", "шага", "шагов")}.` });
      return frames;
    }
    if (arr[mid] < target) {
      frames.push({ lo, hi, mid, found: null, steps, note: `Середина [${mid}] = ${arr[mid]} < ${target}: всё левее можно отбросить.` });
      lo = mid + 1;
    } else {
      frames.push({ lo, hi, mid, found: null, steps, note: `Середина [${mid}] = ${arr[mid]} > ${target}: всё правее можно отбросить.` });
      hi = mid - 1;
    }
    frames.push({ lo, hi, mid: null, found: null, steps, note: lo <= hi ? `Остались индексы ${lo}..${hi}: ${hi - lo + 1} ${plural(hi - lo + 1, "кандидат", "кандидата", "кандидатов")}.` : "Кандидатов не осталось." });
  }
  frames.push({ lo, hi, mid: null, found: null, steps, note: `${target} в массиве нет. Понадобилось ${steps} ${plural(steps, "сравнение", "сравнения", "сравнений")}; место, куда его можно вставить, — индекс ${lo}.` });
  return frames;
}

export function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

// ───────────────────────── хеш-таблица ─────────────────────────

/** Хеш строки как в Java: h = h*31 + код символа, по модулю 2^32. Для целых — само число. */
export function strHash(key: string): number {
  if (/^-?\d+$/.test(key)) return Math.abs(Number(key));
  let h = 0;
  for (const ch of key) h = (Math.imul(h, 31) + ch.codePointAt(0)!) >>> 0;
  return h;
}

export interface HashFrame {
  mode: "chain" | "linear";
  size: number;
  slots: string[][]; // для linear в каждом слоте 0 или 1 ключ
  count: number;
  key: string | null;
  index: number | null;
  probes: number[];
  note: string;
  collisions: number;
}

export function hashFrames(keys: string[], size0: number, mode: "chain" | "linear", resize: boolean, maxLoad = 0.75): HashFrame[] {
  let size = size0;
  let slots: string[][] = Array.from({ length: size }, () => []);
  let count = 0;
  let collisions = 0;
  const frames: HashFrame[] = [];
  const snap = (key: string | null, index: number | null, probes: number[], note: string) =>
    frames.push({ mode, size, slots: slots.map((s) => s.slice()), count, key, index, probes, note, collisions });

  const place = (key: string, record: boolean): boolean => {
    const h = strHash(key);
    let i = h % size;
    if (mode === "chain") {
      if (slots[i].includes(key)) {
        if (record) snap(key, i, [i], `«${key}» уже есть в ячейке ${i}: в хеш-таблице ключи не повторяются.`);
        return false;
      }
      if (record && slots[i].length) collisions++;
      slots[i].push(key);
      count++;
      if (record)
        snap(key, i, [i], `hash(«${key}») = ${h}, ${h} mod ${size} = ${i}. ${slots[i].length > 1 ? `Коллизия: в ячейке уже ${slots[i].length - 1} ${plural(slots[i].length - 1, "ключ", "ключа", "ключей")}, добавляем в цепочку.` : "Ячейка свободна."}`);
      return true;
    }
    const probes = [i];
    while (slots[i].length && slots[i][0] !== key) {
      if (record) collisions++;
      i = (i + 1) % size;
      probes.push(i);
    }
    if (slots[i].length) {
      if (record) snap(key, i, probes, `«${key}» уже есть в ячейке ${i}.`);
      return false;
    }
    slots[i] = [key];
    count++;
    if (record)
      snap(key, i, probes, `hash(«${key}») = ${h}, ${h} mod ${size} = ${probes[0]}. ${probes.length > 1 ? `Занято — пробуем следующие ячейки: ${probes.join(" → ")}. Кладём в ${i}.` : "Ячейка свободна."}`);
    return true;
  };

  snap(null, null, [], `Пустая таблица на ${size} ячеек. ${mode === "chain" ? "Коллизии решаем цепочками: в ячейке — список ключей." : "Коллизии решаем открытой адресацией: занято — идём в следующую ячейку."}`);
  for (const key of keys) {
    place(key, true);
    if (resize && count / size > maxLoad) {
      const old = slots.flat();
      size *= 2;
      slots = Array.from({ length: size }, () => []);
      count = 0;
      for (const k of old) place(k, false);
      snap(null, null, [], `Заполненность ${(old.length / (size / 2)).toFixed(2)} > ${maxLoad}: таблица растёт вдвое, до ${size} ячеек, и все ключи раскладываются заново (rehash).`);
    }
  }
  snap(null, null, [], `Готово: ${count} ${plural(count, "ключ", "ключа", "ключей")} в ${size} ячейках, заполненность ${(count / size).toFixed(2)}, коллизий при вставке: ${collisions}.`);
  return frames;
}

// ───────────────────────── куча ─────────────────────────

export interface HeapFrame { arr: number[]; hl: number[]; note: string; out: number[] }

/** Мин-куча. ops: числа (push) и строки "pop". */
export function heapFrames(ops: (number | string)[]): HeapFrame[] {
  const a: number[] = [];
  const out: number[] = [];
  const frames: HeapFrame[] = [{ arr: [], hl: [], note: "Пустая куча. Правило: каждый родитель не больше своих детей, поэтому минимум всегда в корне.", out: [] }];
  const push = (hl: number[], note: string) => frames.push({ arr: a.slice(), hl, note, out: out.slice() });
  for (const op of ops) {
    if (op === "pop" || op === "Pop" || op === "POP") {
      if (!a.length) {
        push([], "Куча пуста: доставать нечего.");
        continue;
      }
      const top = a[0];
      out.push(top);
      const last = a.pop()!;
      if (!a.length) {
        push([], `Достаём минимум ${top}. Куча опустела.`);
        continue;
      }
      a[0] = last;
      push([0], `Достаём минимум ${top}. На место корня ставим последний элемент ${last} и «просеиваем вниз».`);
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l] < a[m]) m = l;
        if (r < a.length && a[r] < a[m]) m = r;
        if (m === i) {
          push([i], `${a[i]} не больше своих детей: порядок восстановлен.`);
          break;
        }
        [a[i], a[m]] = [a[m], a[i]];
        push([i, m], `Меньший ребёнок ${a[i]} меньше ${a[m]}: меняем местами.`);
        i = m;
      }
    } else {
      const v = Number(op);
      a.push(v);
      let i = a.length - 1;
      push([i], `Добавляем ${v} в конец (следующее свободное место в дереве) и «просеиваем вверх».`);
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (a[p] <= a[i]) {
          push([i], `Родитель ${a[p]} не больше ${a[i]}: на месте.`);
          break;
        }
        [a[i], a[p]] = [a[p], a[i]];
        push([p, i], `Родитель ${a[i]} больше ${a[p]}: меняем местами.`);
        i = p;
      }
    }
  }
  push([], `Итог: ${a.length} ${plural(a.length, "элемент", "элемента", "элементов")} в куче${out.length ? `, достали по порядку: ${out.join(", ")}` : ""}.`);
  return frames;
}

// ───────────────────────── дерево поиска ─────────────────────────

export interface BstNode { key: number; left: BstNode | null; right: BstNode | null }
export interface BstFrame { keys: number[]; path: number[]; order: number[]; note: string }

export function bstInsert(root: BstNode | null, key: number): BstNode {
  if (!root) return { key, left: null, right: null };
  if (key < root.key) root.left = bstInsert(root.left, key);
  else if (key > root.key) root.right = bstInsert(root.right, key);
  return root;
}

export function bstHeight(root: BstNode | null): number {
  return root ? 1 + Math.max(bstHeight(root.left), bstHeight(root.right)) : 0;
}

export function bstFrames(values: number[], mode: string): { frames: BstFrame[]; root: BstNode | null } {
  let root: BstNode | null = null;
  const inserted: number[] = [];
  const frames: BstFrame[] = [];
  if (mode === "insert") {
    frames.push({ keys: [], path: [], order: [], note: `Вставляем по порядку: ${values.join(", ")}. Меньшее — влево, большее — вправо.` });
    for (const v of values) {
      const path: number[] = [];
      let cur = root;
      while (cur) {
        path.push(cur.key);
        if (v === cur.key) break;
        cur = v < cur.key ? cur.left : cur.right;
      }
      root = bstInsert(root, v);
      if (!inserted.includes(v)) inserted.push(v);
      frames.push({
        keys: inserted.slice(),
        path: [...path, v],
        order: [],
        note: path.length ? `${v}: ${path.map((k) => `${v < k ? "меньше" : v > k ? "больше" : "равно"} ${k} → ${v < k ? "влево" : v > k ? "вправо" : "уже есть"}`).join(", ")}.` : `${v} — корень дерева.`,
      });
    }
    frames.push({ keys: inserted.slice(), path: [], order: [], note: `Высота дерева: ${bstHeight(root)} при ${inserted.length} ключах. Поиск идёт от корня вниз — не больше ${bstHeight(root)} сравнений.` });
    return { frames, root };
  }
  for (const v of values) {
    root = bstInsert(root, v);
    if (!inserted.includes(v)) inserted.push(v);
  }
  const order: number[] = [];
  const names: Record<string, string> = { inorder: "in-order (левое, узел, правое)", preorder: "pre-order (узел, левое, правое)", postorder: "post-order (левое, правое, узел)", bfs: "в ширину, по уровням" };
  frames.push({ keys: inserted.slice(), path: [], order: [], note: `Обход ${names[mode] ?? mode}.` });
  const visit = (n: BstNode) => {
    order.push(n.key);
    frames.push({ keys: inserted.slice(), path: [n.key], order: order.slice(), note: `Посещаем ${n.key}. Порядок: ${order.join(", ")}.` });
  };
  const walk = (n: BstNode | null) => {
    if (!n) return;
    if (mode === "preorder") visit(n);
    walk(n.left);
    if (mode === "inorder") visit(n);
    walk(n.right);
    if (mode === "postorder") visit(n);
  };
  if (mode === "bfs") {
    const q: BstNode[] = root ? [root] : [];
    while (q.length) {
      const n = q.shift()!;
      visit(n);
      if (n.left) q.push(n.left);
      if (n.right) q.push(n.right);
    }
  } else walk(root);
  const tail: Record<string, string> = {
    inorder: "In-order у дерева поиска всегда выдаёт ключи по возрастанию.",
    preorder: "Pre-order: сначала узел, потом поддеревья — так дерево копируют и сохраняют.",
    postorder: "Post-order: дети раньше родителя — так дерево удаляют или считают размеры папок.",
    bfs: "В ширину: уровень за уровнем, с очередью.",
  };
  frames.push({ keys: inserted.slice(), path: [], order: order.slice(), note: `${order.join(", ")}. ${tail[mode] ?? ""}` });
  return { frames, root };
}

// ───────────────────────── графы ─────────────────────────

export interface GEdge { from: string; to: string; w: number }
export interface GraphFrame {
  current: string | null;
  visited: string[];
  frontier: string[];
  dist: Record<string, number>;
  parent: Record<string, string>;
  edge: [string, string] | null;
  order: string[];
  note: string;
}

export const GRAPH_ALGOS: Record<string, string> = { bfs: "В ширину (BFS)", dfs: "В глубину (DFS)", dijkstra: "Дейкстра", topo: "Топологическая сортировка" };

export function adjacency(nodes: string[], edges: GEdge[], directed: boolean): Map<string, { to: string; w: number }[]> {
  const adj = new Map<string, { to: string; w: number }[]>(nodes.map((n) => [n, []]));
  for (const e of edges) {
    adj.get(e.from)?.push({ to: e.to, w: e.w });
    if (!directed) adj.get(e.to)?.push({ to: e.from, w: e.w });
  }
  return adj;
}

export function graphFrames(algo: string, nodes: string[], edges: GEdge[], directed: boolean, start: string): GraphFrame[] {
  const adj = adjacency(nodes, edges, directed);
  const frames: GraphFrame[] = [];
  const visited: string[] = [];
  const order: string[] = [];
  const parent: Record<string, string> = {};
  const dist: Record<string, number> = {};
  const snap = (current: string | null, frontier: string[], note: string, edge: [string, string] | null = null) =>
    frames.push({ current, visited: visited.slice(), frontier: frontier.slice(), dist: { ...dist }, parent: { ...parent }, edge, order: order.slice(), note });

  if (algo === "bfs") {
    const q = [start];
    visited.push(start);
    dist[start] = 0;
    snap(null, q, `Начинаем с ${start}: кладём его в очередь. Очередь — первым пришёл, первым вышел.`);
    while (q.length) {
      const u = q.shift()!;
      order.push(u);
      snap(u, q, `Достаём из начала очереди ${u} (шагов от ${start}: ${dist[u]}).`);
      for (const { to } of adj.get(u)!) {
        if (visited.includes(to)) continue;
        visited.push(to);
        parent[to] = u;
        dist[to] = dist[u] + 1;
        q.push(to);
        snap(u, q, `Сосед ${to} ещё не встречался: отмечаем и ставим в конец очереди (шагов: ${dist[to]}).`, [u, to]);
      }
    }
    snap(null, [], `Обход в ширину: ${order.join(" → ")}. Числа — кратчайшее число шагов от ${start}.`);
  } else if (algo === "dfs") {
    const stack = [start];
    snap(null, stack, `Начинаем с ${start}: кладём его в стек. Стек — последним пришёл, первым вышел.`);
    while (stack.length) {
      const u = stack.pop()!;
      if (visited.includes(u)) {
        snap(null, stack, `${u} уже посещён — пропускаем.`);
        continue;
      }
      visited.push(u);
      order.push(u);
      snap(u, stack, `Достаём с вершины стека ${u} и посещаем.`, parent[u] ? [parent[u], u] : null);
      const next = adj.get(u)!.filter(({ to }) => !visited.includes(to)).map(({ to }) => to);
      for (const to of next.slice().reverse()) {
        stack.push(to);
        if (!(to in parent) || !visited.includes(to)) parent[to] = u;
      }
      if (next.length) snap(u, stack, `Кладём в стек непосещённых соседей: ${next.join(", ")}. Следующим пойдём к ${next[0]} — вглубь.`);
    }
    snap(null, [], `Обход в глубину: ${order.join(" → ")}. Идём как можно дальше и возвращаемся, только когда некуда.`);
  } else if (algo === "dijkstra") {
    for (const n of nodes) dist[n] = Infinity;
    dist[start] = 0;
    const pq = new Set([start]);
    const pqList = () => [...pq].sort((x, y) => dist[x] - dist[y] || x.localeCompare(y)).map((x) => `${x}:${dist[x]}`);
    snap(null, pqList(), `Расстояние до ${start} — 0, до остальных пока ∞. В очереди с приоритетом — ${start}.`);
    while (pq.size) {
      const u = [...pq].sort((x, y) => dist[x] - dist[y] || x.localeCompare(y))[0];
      pq.delete(u);
      if (visited.includes(u)) continue;
      visited.push(u);
      order.push(u);
      snap(u, pqList(), `Берём ближайшую необработанную вершину ${u} (${dist[u]}). Её расстояние окончательное.`);
      for (const { to, w } of adj.get(u)!) {
        if (visited.includes(to)) continue;
        const nd = dist[u] + w;
        if (nd < dist[to]) {
          const was = dist[to];
          dist[to] = nd;
          parent[to] = u;
          pq.add(to);
          snap(u, pqList(), `Через ${u} до ${to}: ${dist[u]} + ${w} = ${nd} < ${was === Infinity ? "∞" : was}. Обновляем.`, [u, to]);
        } else {
          snap(u, pqList(), `Через ${u} до ${to}: ${dist[u]} + ${w} = ${nd}, а уже известно ${dist[to]}. Не лучше.`, [u, to]);
        }
      }
    }
    snap(null, [], `Готово: кратчайшие расстояния от ${start}. Синие рёбра — дерево кратчайших путей.`);
  } else if (algo === "topo") {
    const indeg: Record<string, number> = Object.fromEntries(nodes.map((n) => [n, 0]));
    for (const e of edges) indeg[e.to]++;
    const q = nodes.filter((n) => indeg[n] === 0);
    for (const n of nodes) dist[n] = indeg[n];
    snap(null, q, `Считаем входящие рёбра у каждой вершины (число у вершины). Без входящих — можно делать первыми: ${q.join(", ") || "нет таких"}.`);
    while (q.length) {
      const u = q.shift()!;
      visited.push(u);
      order.push(u);
      snap(u, q, `Берём ${u}. Порядок: ${order.join(" → ")}.`);
      for (const { to } of adj.get(u)!) {
        indeg[to]--;
        dist[to] = indeg[to];
        parent[to] = u;
        if (indeg[to] === 0) q.push(to);
        snap(u, q, indeg[to] === 0 ? `У ${to} больше нет невыполненных зависимостей — в очередь.` : `У ${to} осталось ${indeg[to]} ${plural(indeg[to], "зависимость", "зависимости", "зависимостей")}.`, [u, to]);
      }
    }
    snap(null, [], order.length === nodes.length ? `Порядок выполнения: ${order.join(" → ")}. Каждая вершина идёт после всех, от которых зависит.` : `Остались вершины с зависимостями по кругу: ${nodes.filter((n) => !order.includes(n)).join(", ")}. Это цикл, порядка не существует.`);
  }
  return frames;
}

// ───────────────────────── динамическое программирование ─────────────────────────

export interface DpFrame { table: (number | null)[][]; cur: [number, number] | null; deps: [number, number][]; path: [number, number][]; note: string }
export interface DpResult { rows: string[]; cols: string[]; frames: DpFrame[]; title: string }

export function dpFrames(preset: string, p: Record<string, unknown>): DpResult {
  const frames: DpFrame[] = [];
  const clone = (t: (number | null)[][]) => t.map((r) => r.slice());
  if (preset === "lcs" || preset === "edit") {
    const a = String(p.a ?? (preset === "lcs" ? "ABCBDAB" : "кошка"));
    const b = String(p.b ?? (preset === "lcs" ? "BDCABA" : "окошко"));
    const A = [...a];
    const B = [...b];
    const t: (number | null)[][] = Array.from({ length: A.length + 1 }, () => Array(B.length + 1).fill(null));
    const rows = ["", ...A];
    const cols = ["", ...B];
    for (let i = 0; i <= A.length; i++) {
      for (let j = 0; j <= B.length; j++) {
        if (preset === "lcs") {
          if (i === 0 || j === 0) {
            t[i][j] = 0;
            if (i + j === 0) frames.push({ table: clone(t), cur: [0, 0], deps: [], path: [], note: "Первая строка и столбец — нули: с пустой строкой общих символов нет." });
            continue;
          }
          if (A[i - 1] === B[j - 1]) {
            t[i][j] = t[i - 1][j - 1]! + 1;
            frames.push({ table: clone(t), cur: [i, j], deps: [[i - 1, j - 1]], path: [], note: `«${A[i - 1]}» = «${B[j - 1]}»: берём диагональ и прибавляем 1 → ${t[i][j]}.` });
          } else {
            t[i][j] = Math.max(t[i - 1][j]!, t[i][j - 1]!);
            frames.push({ table: clone(t), cur: [i, j], deps: [[i - 1, j], [i, j - 1]], path: [], note: `«${A[i - 1]}» ≠ «${B[j - 1]}»: лучшее из клетки сверху (${t[i - 1][j]}) и слева (${t[i][j - 1]}) → ${t[i][j]}.` });
          }
        } else {
          if (i === 0 || j === 0) {
            t[i][j] = i + j;
            if (i + j === 0) frames.push({ table: clone(t), cur: [0, 0], deps: [], path: [], note: "Край таблицы: из пустой строки в строку длины k — k вставок (и наоборот, k удалений)." });
            continue;
          }
          const same = A[i - 1] === B[j - 1];
          const del = t[i - 1][j]! + 1;
          const ins = t[i][j - 1]! + 1;
          const rep = t[i - 1][j - 1]! + (same ? 0 : 1);
          t[i][j] = Math.min(del, ins, rep);
          frames.push({
            table: clone(t),
            cur: [i, j],
            deps: [[i - 1, j], [i, j - 1], [i - 1, j - 1]],
            path: [],
            note: same ? `«${A[i - 1]}» = «${B[j - 1]}»: берём диагональ без изменений → ${t[i][j]}.` : `Минимум из: удалить (${del}), вставить (${ins}), заменить «${A[i - 1]}» на «${B[j - 1]}» (${rep}) → ${t[i][j]}.`,
          });
        }
      }
    }
    // путь назад
    const path: [number, number][] = [];
    let i = A.length;
    let j = B.length;
    let common = "";
    while (i > 0 || j > 0) {
      path.push([i, j]);
      if (preset === "lcs") {
        if (i === 0 || j === 0) break;
        if (A[i - 1] === B[j - 1]) {
          common = A[i - 1] + common;
          i--;
          j--;
        } else if (t[i - 1][j]! >= t[i][j - 1]!) i--;
        else j--;
      } else {
        if (i > 0 && j > 0 && t[i][j] === t[i - 1][j - 1]! + (A[i - 1] === B[j - 1] ? 0 : 1)) {
          i--;
          j--;
        } else if (i > 0 && t[i][j] === t[i - 1][j]! + 1) i--;
        else j--;
      }
    }
    path.push([i, j]);
    const last = t[A.length][B.length];
    frames.push({
      table: clone(t),
      cur: [A.length, B.length],
      deps: [],
      path,
      note: preset === "lcs" ? `Ответ в правом нижнем углу: длина общей подпоследовательности ${last}. Пройдя назад по диагоналям, получаем «${common}».` : `Ответ в правом нижнем углу: из «${a}» в «${b}» — ${last} ${plural(last ?? 0, "правка", "правки", "правок")}. Подсвечен путь правок.`,
    });
    return { rows, cols, frames, title: preset === "lcs" ? "Наибольшая общая подпоследовательность" : "Расстояние редактирования" };
  }
  if (preset === "knapsack") {
    const w = (p.weights as number[]) ?? [1, 3, 4, 5];
    const v = (p.values as number[]) ?? [1, 4, 5, 7];
    const W = Number(p.capacity ?? 7);
    const n = w.length;
    const t: (number | null)[][] = Array.from({ length: n + 1 }, () => Array(W + 1).fill(null));
    for (let c = 0; c <= W; c++) t[0][c] = 0;
    frames.push({ table: clone(t), cur: null, deps: [], path: [], note: "Строка 0: без предметов ценность 0 при любой вместимости. Строка i — лучшее, если можно брать только первые i предметов." });
    for (let i = 1; i <= n; i++) {
      for (let c = 0; c <= W; c++) {
        const skip = t[i - 1][c]!;
        if (w[i - 1] > c) {
          t[i][c] = skip;
          frames.push({ table: clone(t), cur: [i, c], deps: [[i - 1, c]], path: [], note: `Предмет ${i} (вес ${w[i - 1]}) не влезает в ${c}: как без него → ${skip}.` });
        } else {
          const take = t[i - 1][c - w[i - 1]]! + v[i - 1];
          t[i][c] = Math.max(skip, take);
          frames.push({ table: clone(t), cur: [i, c], deps: [[i - 1, c], [i - 1, c - w[i - 1]]], path: [], note: `Вместимость ${c}: не брать предмет ${i} → ${skip}, взять → ${t[i - 1][c - w[i - 1]]} + ${v[i - 1]} = ${take}. Лучше ${t[i][c]}.` });
        }
      }
    }
    const path: [number, number][] = [];
    const chosen: number[] = [];
    let c = W;
    for (let i = n; i > 0; i--) {
      path.push([i, c]);
      if (t[i][c] !== t[i - 1][c]) {
        chosen.unshift(i);
        c -= w[i - 1];
      }
    }
    path.push([0, c]);
    frames.push({ table: clone(t), cur: [n, W], deps: [], path, note: `Лучшая ценность ${t[n][W]}: предметы ${chosen.join(", ")} (веса ${chosen.map((i) => w[i - 1]).join(" + ")} = ${chosen.reduce((s, i) => s + w[i - 1], 0)}).` });
    return {
      rows: ["—", ...w.map((wi, i) => `${i + 1}: вес ${wi}, ценность ${v[i]}`)],
      cols: Array.from({ length: W + 1 }, (_, c2) => String(c2)),
      frames,
      title: "Рюкзак",
    };
  }
  if (preset === "coins") {
    const coins = (p.coins as number[]) ?? [1, 3, 4];
    const amount = Number(p.amount ?? 6);
    const t: (number | null)[][] = [Array(amount + 1).fill(null)];
    const from: number[] = Array(amount + 1).fill(-1);
    t[0][0] = 0;
    frames.push({ table: clone(t), cur: [0, 0], deps: [], path: [], note: `Сумма 0 — ноль монет. Монеты: ${coins.join(", ")}.` });
    for (let s = 1; s <= amount; s++) {
      let best = Infinity;
      const deps: [number, number][] = [];
      const parts: string[] = [];
      for (const c of coins) {
        if (c > s || t[0][s - c] === null || !Number.isFinite(t[0][s - c]!)) continue;
        deps.push([0, s - c]);
        parts.push(`${c} + лучшее для ${s - c} (${t[0][s - c]}) = ${t[0][s - c]! + 1}`);
        if (t[0][s - c]! + 1 < best) {
          best = t[0][s - c]! + 1;
          from[s] = c;
        }
      }
      t[0][s] = Number.isFinite(best) ? best : Infinity;
      frames.push({ table: clone(t), cur: [0, s], deps, path: [], note: parts.length ? `Сумма ${s}: ${parts.join("; ")}. Минимум → ${best}.` : `Сумму ${s} набрать нельзя.` });
    }
    const path: [number, number][] = [];
    const used: number[] = [];
    let s = amount;
    while (s > 0 && from[s] > 0) {
      path.push([0, s]);
      used.push(from[s]);
      s -= from[s];
    }
    path.push([0, s]);
    frames.push({ table: clone(t), cur: [0, amount], deps: [], path, note: Number.isFinite(t[0][amount]!) ? `Сумма ${amount}: ${t[0][amount]} ${plural(t[0][amount]!, "монета", "монеты", "монет")} (${used.join(" + ")}). Жадный выбор «сначала крупные» дал бы ${greedyCoins(coins, amount)}.` : `Сумму ${amount} набрать нельзя.` });
    return { rows: ["монет"], cols: Array.from({ length: amount + 1 }, (_, i) => String(i)), frames, title: "Размен монет" };
  }
  // paths: число путей в сетке с препятствиями
  const grid = (p.grid as string[]) ?? ["....", ".#..", "...#", "...."];
  const R = grid.length;
  const C = grid[0].length;
  const t: (number | null)[][] = Array.from({ length: R }, () => Array(C).fill(null));
  for (let i = 0; i < R; i++) {
    for (let j = 0; j < C; j++) {
      if (grid[i][j] === "#") {
        t[i][j] = 0;
        frames.push({ table: clone(t), cur: [i, j], deps: [], path: [], note: "Препятствие: сюда путей 0." });
        continue;
      }
      if (i === 0 && j === 0) {
        t[i][j] = 1;
        frames.push({ table: clone(t), cur: [0, 0], deps: [], path: [], note: "Старт: один путь — стоять на месте. Ходить можно только вправо и вниз." });
        continue;
      }
      const up = i > 0 ? t[i - 1][j]! : 0;
      const left = j > 0 ? t[i][j - 1]! : 0;
      t[i][j] = up + left;
      const deps: [number, number][] = [];
      if (i > 0) deps.push([i - 1, j]);
      if (j > 0) deps.push([i, j - 1]);
      frames.push({ table: clone(t), cur: [i, j], deps, path: [], note: `Сюда приходят сверху (${up}) или слева (${left}): ${up} + ${left} = ${t[i][j]}.` });
    }
  }
  frames.push({ table: clone(t), cur: [R - 1, C - 1], deps: [], path: [], note: `Путей из левого верхнего угла в правый нижний: ${t[R - 1][C - 1]}.` });
  return { rows: Array.from({ length: R }, (_, i) => String(i)), cols: Array.from({ length: C }, (_, j) => String(j)), frames, title: "Пути в сетке" };
}

export function greedyCoins(coins: number[], amount: number): string {
  let s = amount;
  let k = 0;
  for (const c of coins.slice().sort((x, y) => y - x)) {
    while (s >= c) {
      s -= c;
      k++;
    }
  }
  return s === 0 ? `${k} ${plural(k, "монету", "монеты", "монет")}` : "тупик";
}

// ───────────────────────── дерево рекурсии ─────────────────────────

export interface CallNode { id: number; label: string; parent: number | null; depth: number; value: number | null; memo: boolean }
export interface RecFrame { nodes: CallNode[]; current: number | null; note: string; calls: number }

export function recursionFrames(fn: string, n: number, memo: boolean): RecFrame[] {
  const nodes: CallNode[] = [];
  const frames: RecFrame[] = [];
  const cache = new Map<number, number>();
  let calls = 0;
  const snap = (current: number | null, note: string) => frames.push({ nodes: nodes.map((x) => ({ ...x })), current, note, calls });
  const name = fn === "fact" ? "fact" : fn === "hanoi" ? "hanoi" : "fib";
  const call = (k: number, parent: number | null, depth: number): number => {
    const id = nodes.length;
    calls++;
    nodes.push({ id, label: `${name}(${k})`, parent, depth, value: null, memo: false });
    if (memo && cache.has(k)) {
      nodes[id].value = cache.get(k)!;
      nodes[id].memo = true;
      snap(id, `${name}(${k}) уже считали: берём ${cache.get(k)} из памяти, без новых вызовов.`);
      return cache.get(k)!;
    }
    snap(id, `Вызов ${name}(${k}).`);
    let v: number;
    if (name === "fact") {
      v = k <= 1 ? 1 : k * call(k - 1, id, depth + 1);
    } else if (name === "hanoi") {
      // число ходов: h(k) = 2*h(k-1) + 1
      v = k === 0 ? 0 : call(k - 1, id, depth + 1) + 1 + call(k - 1, id, depth + 1);
    } else {
      v = k < 2 ? k : call(k - 1, id, depth + 1) + call(k - 2, id, depth + 1);
    }
    nodes[id].value = v;
    if (memo) cache.set(k, v);
    snap(id, `${name}(${k}) = ${v}${k < 2 && name !== "hanoi" ? " — базовый случай" : ""}.`);
    return v;
  };
  const result = call(n, null, 0);
  const pure = nodes.filter((x) => !x.memo).length;
  snap(null, `${name}(${n}) = ${result}. Всего вызовов: ${calls}${memo ? `, из них ${calls - pure} взяты из памяти` : ""}.`);
  return frames;
}
