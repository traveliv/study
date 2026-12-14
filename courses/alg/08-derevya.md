---
id: alg-trees
number: 8
title: Деревья
summary: Обходы деревьев, деревья поиска и почему они вырождаются, балансировка, B-деревья и индексы баз данных, префиксное дерево для подсказок. Босс — дерево категорий каталога.
part: structures
---

Деревья повсюду: папки на диске, DOM страницы, JSON, категории товаров, ветки комментариев, оргструктура. А ещё они спрятаны внутри инструментов: индекс в PostgreSQL — B-дерево, `git` хранит снимки деревом, роутер ищет маршрут по префиксному дереву. В этой главе — как по деревьям ходить, как в них искать и почему индекс в базе находит строку среди миллиарда за четыре чтения с диска.

# Обходы {#traversal}

## Зачем это
Почти любая работа с деревом — это обход: посчитать размер папок, отрисовать меню, найти все вложенные комментарии, сериализовать в JSON. От порядка обхода зависит результат: размер папки можно узнать, только сосчитав всё внутри неё.

## Как это устроено
Слова: **корень** — верхний узел, **лист** — узел без детей, **глубина** узла — сколько шагов от корня, **высота** дерева — наибольшая глубина.

Порядки обхода:

- **прямой** (preorder): сначала узел, потом дети. Так печатают оглавление и копируют дерево;
- **обратный** (postorder): сначала дети, потом узел. Так считают размеры папок и удаляют дерево;
- **симметричный** (inorder, только для двоичных): левое поддерево, узел, правое. У дерева поиска даёт ключи по порядку;
- **в ширину** (BFS, по уровням): через очередь. Так показывают «ближайших» сначала.

Переключайте порядок и сравнивайте.

```viz
widget: bst
title: Четыре порядка обхода
values: [50, 30, 70, 20, 40, 60, 80, 35]
mode: preorder
```

````exercise
id: folder-sizes
type: code
title: Размеры папок
prompt: |
  Папка — словарь `{"name": ..., "children": [...]}`, файл — `{"name": ..., "size": ...}` (байты). Напишите `folder_sizes(root)`: вернуть словарь `путь → размер` для **каждой папки**, где размер — сумма всех файлов внутри, на любой глубине. Путь собирается через `/`, у корня — его имя.

  ```python
  root = {"name": "media", "children": [
      {"name": "a.mp4", "size": 300},
      {"name": "img", "children": [{"name": "1.jpg", "size": 20}, {"name": "2.jpg", "size": 30}]},
      {"name": "empty", "children": []},
  ]}
  folder_sizes(root)  # {'media': 350, 'media/img': 50, 'media/empty': 0}
  ```
starter: |
  def folder_sizes(root):
      sizes = {}

      def walk(node, path):
          ...  # вернуть размер node и записать размеры папок в sizes

      walk(root, root["name"])
      return sizes
solution: |
  def folder_sizes(root):
      sizes = {}

      def walk(node, path):
          if "children" not in node:
              return node["size"]
          total = 0
          for child in node["children"]:
              total += walk(child, path + "/" + child["name"])
          sizes[path] = total
          return total

      walk(root, root["name"])
      return sizes
check: |
  root = {"name": "media", "children": [
      {"name": "a.mp4", "size": 300},
      {"name": "img", "children": [{"name": "1.jpg", "size": 20}, {"name": "2.jpg", "size": 30}]},
      {"name": "empty", "children": []},
  ]}
  got = folder_sizes(root)
  assert got == {"media": 350, "media/img": 50, "media/empty": 0}, f"Получили {got}"
  deep = {"name": "d0", "children": []}
  node = deep
  for i in range(1, 200):
      nxt = {"name": f"d{i}", "children": [{"name": "f", "size": 1}]}
      node["children"].append(nxt)
      node = nxt
  got = folder_sizes(deep)
  assert got["d0"] == 199 and len(got) == 200
  assert folder_sizes({"name": "x", "children": []}) == {"x": 0}
hints:
  - "Это обратный обход: размер папки известен только после того, как посчитаны все дети."
  - "Файл (нет `children`) возвращает свой `size`. Папка суммирует `walk` детей, записывает сумму в `sizes[path]` и возвращает её."
explain: |
  Команда `du` в Linux делает ровно это. Обратный порядок нужен везде, где результат узла зависит от детей: размеры, удаление дерева (сначала содержимое, потом папку), вычисление выражений.
````

## Итог
- Прямой обход — узел раньше детей, обратный — позже, в ширину — по уровням через очередь.
- Если результат узла зависит от детей — нужен обратный обход.
- Глубина вложенности ограничивает рекурсию: для очень глубоких деревьев — свой стек.

# Дерево поиска {#bst}

## Зачем это
Хеш-таблица ищет за O(1), но не умеет «все ключи от A до B», «ближайший больший», «по порядку». Дерево поиска умеет всё это за O(log n) и лежит в основе упорядоченных словарей (`TreeMap` в Java, `std::map` в C++), индексов баз данных и планировщиков ОС.

## Как это устроено
**Двоичное дерево поиска** (BST): у каждого узла слева ключи меньше, справа больше. Поиск — спуск от корня: меньше — налево, больше — направо. Шагов столько, какова высота дерева.

Симметричный обход (лево, узел, право) выдаёт ключи **по порядку**. А поиск диапазона отсекает целые ветки: если ключ узла меньше нижней границы, налево можно не ходить.

```viz
widget: bst
title: Вставка в дерево поиска
values: [50, 30, 70, 20, 40, 60, 80, 35, 65]
mode: insert
```

```exercise
id: bst-class
type: code
title: Своё дерево поиска
prompt: |
  Допишите класс `BST`:

  - `add(key)` — вставить ключ (повторный не добавляется);
  - `key in tree` — через `__contains__`;
  - `between(lo, hi)` — список ключей `lo <= key <= hi` по возрастанию, **не обходя лишние ветки**.

  Пишите без рекурсии в `add` и `__contains__`: спуск в цикле.
starter: |
  class Node:
      def __init__(self, key):
          self.key = key
          self.left = None
          self.right = None

  class BST:
      def __init__(self):
          self.root = None
          self.visited = 0   # сколько узлов посетил последний between

      def add(self, key):
          ...

      def __contains__(self, key):
          ...

      def between(self, lo, hi):
          self.visited = 0
          out = []

          def walk(node):
              if node is None:
                  return
              self.visited += 1
              ...

          walk(self.root)
          return out
solution: |
  class Node:
      def __init__(self, key):
          self.key = key
          self.left = None
          self.right = None

  class BST:
      def __init__(self):
          self.root = None
          self.visited = 0

      def add(self, key):
          if self.root is None:
              self.root = Node(key)
              return
          node = self.root
          while True:
              if key == node.key:
                  return
              side = "left" if key < node.key else "right"
              nxt = getattr(node, side)
              if nxt is None:
                  setattr(node, side, Node(key))
                  return
              node = nxt

      def __contains__(self, key):
          node = self.root
          while node:
              if key == node.key:
                  return True
              node = node.left if key < node.key else node.right
          return False

      def between(self, lo, hi):
          self.visited = 0
          out = []

          def walk(node):
              if node is None:
                  return
              self.visited += 1
              if lo < node.key:
                  walk(node.left)
              if lo <= node.key <= hi:
                  out.append(node.key)
              if node.key < hi:
                  walk(node.right)

          walk(self.root)
          return out
check: |
  import random
  t = BST()
  for k in [50, 30, 70, 20, 40, 60, 80, 35, 65, 50]:
      t.add(k)
  assert 35 in t and 65 in t and 50 in t
  assert 36 not in t and 0 not in t
  assert t.between(33, 66) == [35, 40, 50, 60, 65]
  assert t.between(81, 90) == [] and t.between(0, 100) == [20, 30, 35, 40, 50, 60, 65, 70, 80]
  random.seed(9)
  keys = random.sample(range(1_000_000), 20_000)
  t = BST()
  for k in keys:
      t.add(k)
  got = t.between(500_000, 501_000)
  assert got == sorted(k for k in keys if 500_000 <= k <= 501_000)
  assert t.visited < 400, f"between посетил {t.visited} узлов из 20 000: отсекайте ветки, которые не пересекают [lo, hi]"
  assert all(k in t for k in keys[:2000]) and not any(k + 1_000_000 in t for k in keys[:2000])
hints:
  - "`add`: спускайтесь, пока не найдёте пустое место (`None`) с нужной стороны, и повесьте туда новый узел."
  - "`between` — симметричный обход: налево, только если `lo < node.key`; направо, только если `node.key < hi`; сам узел — если он в диапазоне."
explain: |
  Из 20 000 узлов поиск диапазона трогает пару сотен: спуск до границ (≈ 2 × высота) плюс сами найденные ключи. Именно так работает `WHERE created_at BETWEEN … AND …` по индексу: спуск к началу диапазона и проход по порядку до конца.
```

## Итог
- В дереве поиска слева меньше, справа больше; поиск — спуск за O(высота).
- Симметричный обход выдаёт ключи по порядку.
- Поиск диапазона отсекает ветки и стоит O(высота + размер ответа).

# Балансировка {#balance}

## Зачем это
Высота дерева поиска зависит от порядка вставки. Вставьте ключи по возрастанию — и «дерево» станет списком: поиск O(n). А по возрастанию данные приходят постоянно: автоинкрементные id, время создания. Поэтому настоящие деревья **балансируются**.

## Как это устроено
Сначала пройдите вставку как есть: дерево ровное, высота 3. Потом включите «вставлять по возрастанию»: те же семь ключей дают высоту 7.

```viz
widget: bst
title: Вырожденное дерево
values: [40, 20, 60, 10, 30, 50, 70]
mode: insert
```

Сбалансированные деревья после вставки проверяют высоты и при перекосе делают **повороты**: поднимают ребёнка на место родителя, сохраняя порядок ключей. **АВЛ-дерево** держит разницу высот поддеревьев не больше 1, **красно-чёрное** — мягче, зато поворотов меньше. Оба гарантируют высоту O(log n). Красно-чёрное дерево — внутри `TreeMap` в Java, `std::map` в C++, планировщика процессов Linux.

В Python встроенного дерева поиска нет: для упорядоченных данных обычно хватает отсортированного списка с `bisect` или пакета `sortedcontainers`.

Если все ключи известны заранее, идеальное дерево строится сразу: корень — середина отсортированного списка, левое поддерево — из левой половины, правое — из правой.

```exercise
id: build-balanced
type: code
title: Идеальное дерево из списка
prompt: |
  Напишите `build(keys)`: по отсортированному списку построить дерево поиска минимальной высоты и вернуть корень (узлы — класс `Node` с `key`, `left`, `right`). Пустой список — `None`.

  Функция `height(node)` уже есть: у пустого дерева 0, у одного узла 1.
starter: |
  class Node:
      def __init__(self, key, left=None, right=None):
          self.key = key
          self.left = left
          self.right = right

  def height(node):
      return 0 if node is None else 1 + max(height(node.left), height(node.right))

  def build(keys):
      ...
solution: |
  class Node:
      def __init__(self, key, left=None, right=None):
          self.key = key
          self.left = left
          self.right = right

  def height(node):
      return 0 if node is None else 1 + max(height(node.left), height(node.right))

  def build(keys):
      def go(lo, hi):
          if lo >= hi:
              return None
          mid = (lo + hi) // 2
          return Node(keys[mid], go(lo, mid), go(mid + 1, hi))
      return go(0, len(keys))
check: |
  import math
  def inorder(n, out):
      if n:
          inorder(n.left, out); out.append(n.key); inorder(n.right, out)
      return out
  assert build([]) is None
  r = build([1, 2, 3])
  assert r.key == 2 and r.left.key == 1 and r.right.key == 3
  for n in [1, 2, 7, 8, 100, 1000, 100_000]:
      keys = list(range(n))
      r = build(keys)
      assert inorder(r, []) == keys, "Симметричный обход должен вернуть исходный список"
      assert height(r) == math.ceil(math.log2(n + 1)), f"n = {n}: высота {height(r)}, а можно {math.ceil(math.log2(n + 1))}"
hints:
  - "Корень — средний элемент `keys[mid]`; левое поддерево из `keys[:mid]`, правое из `keys[mid + 1:]`."
  - "Чтобы не копировать срезы, передавайте в рекурсию границы `lo` и `hi`."
explain: |
  Глубина рекурсии здесь — всего log₂ n: даже для 100 000 ключей это 17. Тот же приём «середина — в корень» используют, когда строят индекс по уже отсортированным данным: `CREATE INDEX` в PostgreSQL сначала сортирует строки, а потом собирает дерево снизу вверх, плотно заполняя страницы.
```

```exercise
id: balanced-height
type: number
title: Сколько этажей
prompt: |
  Сбалансированное двоичное дерево хранит 1 000 000 ключей. Какая у него наименьшая возможная высота (число уровней)?
answer: 20
tolerance: 0
unit: уровней
verify: |
  import math
  print(math.ceil(math.log2(1_000_000 + 1)))
explain: |
  На каждом уровне узлов вдвое больше: 20 уровней вмещают 2²⁰ − 1 ≈ 1 048 575 ключей. А вырожденное дерево из тех же ключей имело бы высоту миллион.
```

## Итог
- Вставка по возрастанию превращает дерево поиска в список.
- АВЛ и красно-чёрные деревья поворотами держат высоту O(log n).
- Если ключи известны заранее — середина в корень, и дерево идеальное.

# B-деревья и индексы баз данных {#btree}

## Зачем это
Вы добавляете `db_index=True` или `Meta.indexes` в модель Django — и запрос, который шёл секунды, идёт миллисекунды. Внутри — B-дерево. Понимая его, вы знаете, какие запросы индекс ускорит, а какие нет, и почему составной индекс `(user, created_at)` не помогает фильтру только по `created_at`.

## Как это устроено
Двоичное дерево плохо для диска: каждый узел — отдельное чтение, а их 30 на пути. **B-дерево** кладёт в узел сотни ключей — ровно столько, сколько помещается в страницу диска (в PostgreSQL 8 КБ). Тогда у узла сотни детей, и дерево получается **очень низким**:

- в узле ~500 ключей → 500 детей;
- 2 уровня — 250 тысяч ключей, 3 уровня — 125 миллионов, 4 — 62 миллиарда.

Верхние уровни всегда в памяти, поэтому поиск строки в огромной таблице — это одно-два чтения с диска. Листья связаны в цепочку по порядку, и диапазоны (`BETWEEN`, `ORDER BY … LIMIT`) читаются подряд.

**Составной индекс** `(a, b)` упорядочен сначала по `a`, при равных `a` — по `b`, как телефонная книга по фамилии и имени. Найти «Иванов Пётр» быстро, всех «Ивановых» тоже. А всех «Петров» с любой фамилией — нет: они разбросаны по всей книге.

```text
EXPLAIN SELECT * FROM games_play WHERE user_id = 42 ORDER BY created_at DESC LIMIT 10;

Limit
  ->  Index Scan Backward using play_user_created_idx on games_play
        Index Cond: (user_id = 42)
```

```exercise
id: btree-reads
type: number
title: Чтения с диска
prompt: |
  В таблице 1 000 000 000 строк. Индекс — B-дерево, в каждой странице 500 ключей (то есть у узла до 500 детей). Сколько уровней у дерева? Это и есть число страниц индекса, которые надо прочитать, чтобы найти одну строку.
answer: 4
tolerance: 0
unit: уровня
verify: |
  levels, capacity = 1, 500
  while capacity < 1_000_000_000:
      levels += 1
      capacity *= 500
  print(levels)
explain: |
  500³ = 125 миллионов — мало, 500⁴ = 62,5 миллиарда — хватает: 4 уровня. Корень и второй уровень почти всегда в кэше, так что с диска читаются 1–2 страницы. Двоичному дереву понадобилось бы 30 уровней.
```

```exercise
id: composite-index
type: quiz
title: Какой запрос ускорит индекс
prompt: |
  В модели есть индекс `models.Index(fields=["user", "created_at"])`. Какой запрос **не сможет** использовать его для поиска нужных строк?
options:
  - "`Play.objects.filter(user=me)`"
  - "`Play.objects.filter(user=me, created_at__gte=week_ago)`"
  - "`Play.objects.filter(created_at__gte=week_ago)`"
  - "`Play.objects.filter(user=me).order_by(\"-created_at\")[:10]`"
answer: 2
explain: |
  Индекс упорядочен сначала по `user`. Без условия на `user` строки за неделю разбросаны по всему индексу, как все «Петры» по телефонной книге. Правило левого префикса: индекс `(a, b)` помогает условиям на `a` и на `a` вместе с `b`, но не на `b` отдельно. Для фильтра только по дате нужен отдельный индекс по `created_at`.
```

## Итог
- B-дерево хранит в узле сотни ключей, поэтому низкое: миллиард строк — 4 уровня.
- Листья связаны по порядку: диапазоны и сортировка по индексу дешёвые.
- Составной индекс работает по левому префиксу полей.

# Префиксное дерево {#trie}

## Зачем это
Подсказки в строке поиска, автодополнение команд, маршрутизация URL (`/games/<id>/play`) и таблицы IP-маршрутов: везде нужно быстро находить всё, что начинается с данного префикса. Для этого есть **префиксное дерево** (trie).

## Как это устроено
Каждый узел — буква, путь от корня — префикс. Слова с общим началом делят общую ветку: «игра», «игрушка», «игры» начинаются одним путём «и-г-р». Чтобы найти все слова с префиксом, спускаемся по его буквам (O(длина префикса)) и обходим поддерево.

```python
trie = {}
for word in ["игра", "игры", "игрушка", "имя"]:
    node = trie
    for ch in word:
        node = node.setdefault(ch, {})
    node["$"] = True

def words(node, prefix):
    for ch, child in sorted(node.items()):
        if ch == "$":
            yield prefix
        else:
            yield from words(child, prefix + ch)

node = trie
for ch in "игр":
    node = node[ch]
print(list(words(node, "игр")))
```

````exercise
id: autocomplete
type: code
title: Подсказки поиска
prompt: |
  Напишите класс `Autocomplete`:

  - `add(phrase, weight)` — добавить фразу с весом (например, сколько раз её искали); повторное добавление **прибавляет** вес;
  - `suggest(prefix, k=5)` — до `k` фраз, начинающихся с `prefix`, от большего веса к меньшему, при равном — по алфавиту.

  Храните фразы в префиксном дереве (вложенные словари), а не перебирайте все фразы на каждый запрос.

  ```python
  a = Autocomplete()
  a.add("игры для малышей", 50); a.add("игры с мячом", 20); a.add("игрушки", 70); a.add("имя", 5)
  a.suggest("игр", 2)   # ['игрушки', 'игры для малышей']
  ```
starter: |
  import heapq

  class Autocomplete:
      def __init__(self):
          self.root = {}
          self.weights = {}

      def add(self, phrase, weight):
          ...

      def suggest(self, prefix, k=5):
          ...
solution: |
  import heapq

  class Autocomplete:
      def __init__(self):
          self.root = {}
          self.weights = {}

      def add(self, phrase, weight):
          self.weights[phrase] = self.weights.get(phrase, 0) + weight
          node = self.root
          for ch in phrase:
              node = node.setdefault(ch, {})
          node["$"] = phrase

      def suggest(self, prefix, k=5):
          node = self.root
          for ch in prefix:
              if ch not in node:
                  return []
              node = node[ch]
          found = []
          stack = [node]
          while stack:
              n = stack.pop()
              for ch, child in n.items():
                  if ch == "$":
                      found.append(child)
                  else:
                      stack.append(child)
          return heapq.nsmallest(k, found, key=lambda p: (-self.weights[p], p))
check: |
  import random, time
  a = Autocomplete()
  a.add("игры для малышей", 50); a.add("игры с мячом", 20); a.add("игрушки", 70); a.add("имя", 5)
  assert a.suggest("игр", 2) == ["игрушки", "игры для малышей"]
  assert a.suggest("и") == ["игрушки", "игры для малышей", "игры с мячом", "имя"]
  assert a.suggest("кот") == [] and a.suggest("игрушки") == ["игрушки"]
  a.add("имя", 100)
  assert a.suggest("и", 1) == ["имя"], "Повторное добавление прибавляет вес"
  a.add("игра", 20)
  assert a.suggest("игр", 5) == ["игрушки", "игры для малышей", "игра", "игры с мячом"], "При равном весе — по алфавиту"
  random.seed(12)
  a = Autocomplete()
  letters = "абвгдежз"
  phrases = ["".join(random.choice(letters) for _ in range(8)) for _ in range(30_000)]
  for p in phrases:
      a.add(p, random.randrange(1000))
  t = time.perf_counter()
  for _ in range(300):
      res = a.suggest("абв" + random.choice(letters), 5)
  assert time.perf_counter() - t < 1.5, "suggest не должен перебирать все фразы"
  want = sorted({p for p in phrases if p.startswith("ааа")}, key=lambda p: (-a.weights[p], p))[:5]
  assert a.suggest("ааа") == want
hints:
  - "`add`: спуститесь по буквам, создавая узлы через `setdefault`, и пометьте конец фразы специальным ключом, например `\"$\"`."
  - "`suggest`: дойдите до узла префикса (нет буквы — пустой ответ), соберите все фразы в его поддереве, выберите k лучших по ключу `(-вес, фраза)`."
explain: |
  В настоящих подсказках в каждом узле заранее хранят top-k фраз его поддерева: тогда `suggest` — это только спуск по префиксу, O(длина префикса), без обхода. Цена — память и пересчёт при добавлении. Для поиска на сайте с тысячами игр и статей проще и надёжнее `pg_trgm` или полнотекстовый поиск PostgreSQL.
````

## Итог
- Префиксное дерево делит общие начала слов; поиск по префиксу — O(длина префикса) плюс ответ.
- Узел — словарь «буква → ребёнок», конец слова — пометка.
- Применяется в подсказках, роутерах URL и таблицах IP-маршрутов.

# Босс главы: дерево категорий {#boss}

Каталог хранят в базе как список строк `(id, parent_id, name)` — «список смежности». Сайту из него нужны хлебные крошки, «все игры раздела вместе с подразделами» и «общий раздел двух игр» для блока «похожие». Соберём это за один проход по данным и быстрые запросы.

````exercise
id: boss
type: code
boss: true
title: Каталог разделов
prompt: |
  Напишите класс `Catalog(rows)`, где `rows` — список `(id, parent_id, name)`; у корней `parent_id` равен `None`, строки идут в любом порядке.

  - `path(id)` — хлебные крошки: список имён от корня до раздела;
  - `subtree(id)` — множество id раздела и всех его потомков;
  - `common(a, b)` — id ближайшего общего предка двух разделов (раздел — сам себе предок); если общего нет (разные корни) — `None`.

  ```python
  rows = [(1, None, "Игры"), (2, 1, "0–6 мес"), (3, 1, "1–2 года"), (4, 3, "С мячом"), (5, 3, "Пальчиковые"), (6, None, "Статьи")]
  c = Catalog(rows)
  c.path(4)        # ['Игры', '1–2 года', 'С мячом']
  c.subtree(3)     # {3, 4, 5}
  c.common(4, 5)   # 3
  c.common(2, 4)   # 1
  c.common(4, 6)   # None
  ```

  Проверка строит каталог из 30 000 разделов и делает тысячи запросов; глубина дерева до 300.
starter: |
  from collections import defaultdict

  class Catalog:
      def __init__(self, rows):
          self.parent = {}
          self.name = {}
          self.children = defaultdict(list)
          self.depth = {}
          ...

      def path(self, id):
          ...

      def subtree(self, id):
          ...

      def common(self, a, b):
          ...
solution: |
  from collections import defaultdict, deque

  class Catalog:
      def __init__(self, rows):
          self.parent = {}
          self.name = {}
          self.children = defaultdict(list)
          self.depth = {}
          for id, parent, name in rows:
              self.parent[id] = parent
              self.name[id] = name
              if parent is not None:
                  self.children[parent].append(id)
          queue = deque(i for i, p in self.parent.items() if p is None)
          for i in queue:
              self.depth[i] = 0
          while queue:
              i = queue.popleft()
              for c in self.children[i]:
                  self.depth[c] = self.depth[i] + 1
                  queue.append(c)

      def path(self, id):
          out = []
          while id is not None:
              out.append(self.name[id])
              id = self.parent[id]
          return out[::-1]

      def subtree(self, id):
          seen = {id}
          stack = [id]
          while stack:
              for c in self.children[stack.pop()]:
                  seen.add(c)
                  stack.append(c)
          return seen

      def common(self, a, b):
          while self.depth[a] > self.depth[b]:
              a = self.parent[a]
          while self.depth[b] > self.depth[a]:
              b = self.parent[b]
          while a != b:
              a, b = self.parent[a], self.parent[b]
              if a is None:
                  return None
          return a
check: |
  import random, time
  rows = [(1, None, "Игры"), (2, 1, "0–6 мес"), (3, 1, "1–2 года"), (4, 3, "С мячом"), (5, 3, "Пальчиковые"), (6, None, "Статьи")]
  c = Catalog(rows[::-1])
  assert c.path(4) == ["Игры", "1–2 года", "С мячом"], f"path(4): {c.path(4)}"
  assert c.path(6) == ["Статьи"]
  assert c.subtree(3) == {3, 4, 5} and c.subtree(5) == {5} and c.subtree(1) == {1, 2, 3, 4, 5}
  assert c.common(4, 5) == 3 and c.common(2, 4) == 1 and c.common(4, 4) == 4 and c.common(3, 4) == 3
  assert c.common(4, 6) is None and c.common(1, 6) is None
  random.seed(21)
  n = 30_000
  rows = [(0, None, "корень"), (1, None, "второй корень")]
  for i in range(2, n):
      p = i - 1 if i < 300 else random.randrange(i)
      rows.append((i, p, f"r{i}"))
  random.shuffle(rows)
  t = time.perf_counter()
  c = Catalog(rows)
  par = {i: p for i, p, _ in rows}
  def anc(x):
      out = []
      while x is not None:
          out.append(x); x = par[x]
      return out
  for _ in range(2000):
      a, b = random.randrange(n), random.randrange(n)
      sa = set(anc(a))
      want = next((x for x in anc(b) if x in sa), None)
      assert c.common(a, b) == want
  for _ in range(2000):
      x = random.randrange(n)
      assert len(c.path(x)) == len(anc(x))
  assert len(c.subtree(0)) + len(c.subtree(1)) == n
  assert time.perf_counter() - t < 4, "Слишком медленно"
hints:
  - "В `__init__` заполните `parent`, `name`, `children`, а глубины посчитайте обходом в ширину от корней (у корня 0)."
  - "`path` — подъём по `parent` до `None`, потом развернуть. `subtree` — обход от `id` вниз по `children` своим стеком (глубина до 300, рекурсия рискованна)."
  - "`common`: поднимите более глубокий узел до глубины другого, потом поднимайте оба, пока не совпадут. Дошли до `None` — общего предка нет."
explain: |
  Список смежности прост для записи, но каждый подъём в базе — отдельный запрос (или рекурсивный `WITH RECURSIVE`). Поэтому для каталогов придумали другие схемы: материализованный путь (`ltree` в PostgreSQL, поле `path = '1.3.4'`), вложенные множества (django-mptt), таблицу замыканий. Все они меняют быструю запись на быстрые `subtree` и `path`. Когда дерево маленькое, как каталог из сотен разделов, проще всего загрузить его целиком в память, как в этой задаче, и закэшировать.
````
