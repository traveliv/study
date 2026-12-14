---
id: alg-graphs
number: 9
title: "Графы: обходы"
summary: Как хранить граф, обход в ширину и кратчайший путь по числу шагов, обход в глубину и компоненты связности, лабиринты на сетке, топологическая сортировка и поиск циклов. Босс — порядок миграций Django.
part: graphs
---

Граф — это просто «объекты и связи между ними». Пользователи и подписки, страницы и ссылки, пакеты и зависимости, сервисы и вызовы, перекрёстки и дороги, миграции и их `dependencies`. Как только вы видите связи, у вас граф, и для него уже есть готовые алгоритмы. В этой главе два главных обхода и то, что на них строится.

# Как хранить граф {#model}

## Зачем это
Прежде чем обходить граф, его нужно удобно хранить. От выбора зависят память и скорость: соцсеть с миллионом людей в матрице связей не поместится, а в списках смежности — легко.

## Как это устроено
**Вершины** (узлы) и **рёбра** (связи). Рёбра бывают **неориентированные** (дружба: в обе стороны) и **ориентированные** (подписка, зависимость: в одну сторону), с **весами** (расстояние, цена) и без.

Способы хранения:

| способ | память | «есть ли ребро u–v» | «все соседи u» |
|---|---|---|---|
| список рёбер `[(u, v), …]` | O(E) | O(E) | O(E) |
| матрица смежности `n × n` | O(V²) | O(1) | O(V) |
| списки смежности `{u: [v, …]}` | O(V + E) | O(степень) | O(степень) |

В жизни графы **разреженные**: у человека сотни друзей, а не миллион. Поэтому почти всегда — списки смежности, в Python это словарь списков или множеств.

```python
from collections import defaultdict

edges = [("аня", "боря"), ("боря", "вика"), ("аня", "вика"), ("гоша", "дима")]
graph = defaultdict(set)
for a, b in edges:
    graph[a].add(b)
    graph[b].add(a)

for person in sorted(graph):
    print(person, "→", sorted(graph[person]))
```

```exercise
id: build-graph
type: code
title: Граф из списка рёбер
prompt: |
  Напишите `build_graph(edges, directed=False)`: вернуть словарь `вершина → множество соседей`. В неориентированном графе ребро добавляется в обе стороны. Вершины, у которых нет исходящих рёбер, тоже должны быть ключами (с пустым множеством).
starter: |
  def build_graph(edges, directed=False):
      graph = {}
      ...
      return graph
solution: |
  def build_graph(edges, directed=False):
      graph = {}
      for a, b in edges:
          graph.setdefault(a, set()).add(b)
          graph.setdefault(b, set())
          if not directed:
              graph[b].add(a)
      return graph
check: |
  g = build_graph([("a", "b"), ("b", "c")])
  assert g == {"a": {"b"}, "b": {"a", "c"}, "c": {"b"}}, f"Получили {g}"
  g = build_graph([("a", "b"), ("b", "c")], directed=True)
  assert g == {"a": {"b"}, "b": {"c"}, "c": set()}, f"Ориентированный: {g}"
  assert build_graph([]) == {}
  g = build_graph([(1, 1)])
  assert g == {1: {1}}, "Петля — ребро из вершины в неё же"
hints:
  - "`graph.setdefault(v, set())` создаёт пустое множество, если вершины ещё нет, и возвращает его."
  - "Для каждого ребра убедитесь, что обе вершины есть в словаре, и добавьте `b` к соседям `a` (и `a` к соседям `b`, если граф неориентированный)."
explain: |
  Такая функция открывает почти каждую задачу на графы. Для больших графов (миллиарды рёбер) хранят сжатые форматы вроде CSR: все списки соседей подряд в одном массиве и массив смещений. Это те же списки смежности, только без накладных расходов на объекты.
```

## Итог
- Граф — вершины и рёбра: ориентированные или нет, с весами или без.
- Реальные графы разреженные, поэтому храним списки смежности: `{вершина: соседи}`.
- Матрица смежности оправдана только для маленьких плотных графов.

# Обход в ширину {#bfs}

## Зачем это
«Через сколько рукопожатий я знаком с этим человеком», «за сколько переходов по ссылкам можно добраться до страницы оплаты», «сколько хопов до сервера». Всё это кратчайший путь по числу рёбер, и его находит обход в ширину (BFS).

## Как это устроено
BFS обходит граф **волнами**: сначала стартовая вершина, потом все её соседи (расстояние 1), потом их непосещённые соседи (расстояние 2) и так далее. Для этого — очередь: берём вершину из начала, непосещённых соседей кладём в конец и запоминаем расстояние и **родителя** (откуда пришли). По родителям потом восстанавливается сам путь.

Каждая вершина и каждое ребро обрабатываются один раз: O(V + E).

```viz
widget: graph
title: Обход в ширину от A
algorithm: bfs
start: A
nodes:
  - {id: A, x: 70, y: 150}
  - {id: B, x: 200, y: 60}
  - {id: C, x: 200, y: 240}
  - {id: D, x: 340, y: 60}
  - {id: E, x: 340, y: 240}
  - {id: F, x: 480, y: 150}
  - {id: G, x: 610, y: 150}
edges:
  - {from: A, to: B}
  - {from: A, to: C}
  - {from: B, to: D}
  - {from: C, to: E}
  - {from: D, to: F}
  - {from: E, to: F}
  - {from: F, to: G}
  - {from: B, to: C}
```

```exercise
id: shortest-path
type: code
title: Кратчайшая цепочка знакомств
prompt: |
  Напишите `shortest_path(graph, start, goal)`: граф — словарь `вершина → соседи`. Вернуть список вершин кратчайшего (по числу рёбер) пути от `start` до `goal` включительно, или `None`, если пути нет. Если `start == goal` — `[start]`.
starter: |
  from collections import deque

  def shortest_path(graph, start, goal):
      parent = {start: None}
      queue = deque([start])
      ...
solution: |
  from collections import deque

  def shortest_path(graph, start, goal):
      parent = {start: None}
      queue = deque([start])
      while queue:
          v = queue.popleft()
          if v == goal:
              path = []
              while v is not None:
                  path.append(v)
                  v = parent[v]
              return path[::-1]
          for u in graph.get(v, ()):
              if u not in parent:
                  parent[u] = v
                  queue.append(u)
      return None
check: |
  import random
  g = {"A": ["B", "C"], "B": ["A", "D", "C"], "C": ["A", "E", "B"], "D": ["B", "F"], "E": ["C", "F"], "F": ["D", "E", "G"], "G": ["F"], "X": []}
  p = shortest_path(g, "A", "G")
  assert p is not None and len(p) == 5 and p[0] == "A" and p[-1] == "G", f"Путь A→G: {p}"
  for a, b in zip(p, p[1:]):
      assert b in g[a], f"В пути {p} нет ребра {a}–{b}"
  assert shortest_path(g, "A", "A") == ["A"]
  assert shortest_path(g, "A", "X") is None
  assert shortest_path(g, "A", "нет такой") is None
  random.seed(2)
  n = 3000
  big = {i: set() for i in range(n)}
  for _ in range(6000):
      a, b = random.randrange(n), random.randrange(n)
      big[a].add(b); big[b].add(a)
  dist = {0: 0}
  q = [0]
  for v in q:
      for u in big[v]:
          if u not in dist:
              dist[u] = dist[v] + 1; q.append(u)
  for target in random.sample(sorted(dist), 30):
      p = shortest_path(big, 0, target)
      assert len(p) - 1 == dist[target]
hints:
  - "Словарь `parent` одновременно и «посещённые», и «откуда пришли». Кладите вершину в `parent` в момент, когда добавляете её в очередь."
  - "Достали из очереди `goal` — пройдите по `parent` от него к `start` и разверните список."
explain: |
  BFS гарантирует кратчайший путь, потому что вершины выходят из очереди в порядке расстояния. На этом построены «шесть рукопожатий» в соцсетях (обычно ищут двусторонним BFS: одна волна от каждого конца, встречаются посередине — это в тысячи раз меньше работы) и поиск кратчайшего маршрута в сети без весов.
```

## Итог
- BFS идёт волнами через очередь и находит кратчайшие пути по числу рёбер.
- Запоминайте родителя: по нему восстанавливается путь.
- Время O(V + E), посещённой вершину отмечают при постановке в очередь.

# Обход в глубину и компоненты {#dfs}

## Зачем это
Обход в глубину (DFS) отвечает на вопросы о **связности**: какие вершины вообще достижимы, на какие группы распадается граф, есть ли цикл. Например, какие аккаунты связаны общими устройствами и картами (антифрод), какие сервисы упадут, если отключить этот.

## Как это устроено
DFS идёт **вглубь**: из вершины в первого непосещённого соседа, оттуда дальше, а упёршись — возвращается. Реализуется рекурсией или своим стеком; для больших графов — только стеком, иначе упрётесь в предел рекурсии.

**Компонента связности** — группа вершин, достижимых друг из друга. Чтобы найти все: перебираем вершины, из каждой непосещённой запускаем обход — всё, что он нашёл, это одна компонента.

```viz
widget: graph
title: Обход в глубину
algorithms: [dfs, bfs]
start: A
nodes:
  - {id: A, x: 70, y: 150}
  - {id: B, x: 200, y: 60}
  - {id: C, x: 200, y: 240}
  - {id: D, x: 340, y: 60}
  - {id: E, x: 340, y: 240}
  - {id: F, x: 480, y: 150}
  - {id: G, x: 610, y: 150}
edges:
  - {from: A, to: B}
  - {from: A, to: C}
  - {from: B, to: D}
  - {from: C, to: E}
  - {from: D, to: F}
  - {from: E, to: F}
  - {from: F, to: G}
  - {from: B, to: C}
```

```exercise
id: linked-accounts
type: code
title: Связанные аккаунты
prompt: |
  Для борьбы с мультиаккаунтами на бесплатную неделю нужно найти группы аккаунтов, связанных общими признаками: если у двух аккаунтов совпало устройство или карта, они в одной группе (и связь передаётся дальше по цепочке).

  Напишите `account_groups(accounts)`: `accounts` — словарь `аккаунт → множество признаков` (например, `{"dev:1", "card:7"}`). Вернуть список групп (множеств аккаунтов) **размером от двух**, в любом порядке. Обход — своим стеком, без рекурсии: проверка строит цепочку из 20 000 аккаунтов.
starter: |
  from collections import defaultdict

  def account_groups(accounts):
      by_mark = defaultdict(list)
      for acc, marks in accounts.items():
          for m in marks:
              by_mark[m].append(acc)
      seen = set()
      groups = []
      ...
      return groups
solution: |
  from collections import defaultdict

  def account_groups(accounts):
      by_mark = defaultdict(list)
      for acc, marks in accounts.items():
          for m in marks:
              by_mark[m].append(acc)
      seen = set()
      groups = []
      for start in accounts:
          if start in seen:
              continue
          seen.add(start)
          group = {start}
          stack = [start]
          while stack:
              acc = stack.pop()
              for m in accounts[acc]:
                  for other in by_mark[m]:
                      if other not in seen:
                          seen.add(other)
                          group.add(other)
                          stack.append(other)
          if len(group) > 1:
              groups.append(group)
      return groups
check: |
  import time
  acc = {
      "аня": {"dev:1", "card:7"},
      "боря": {"dev:2"},
      "вика": {"card:7", "dev:3"},
      "гоша": {"dev:3"},
      "дима": {"dev:9"},
      "ева": {"dev:9", "card:1"},
      "жора": set(),
  }
  got = sorted(sorted(g) for g in account_groups(acc))
  assert got == [["аня", "вика", "гоша"], ["дима", "ева"]], f"Получили {got}"
  chain = {f"u{i}": {f"m{i}", f"m{i + 1}"} for i in range(20_000)}
  t = time.perf_counter()
  groups = account_groups(chain)
  assert len(groups) == 1 and len(groups[0]) == 20_000, "Цепочка через общие признаки — одна группа"
  assert time.perf_counter() - t < 2
  assert account_groups({}) == []
hints:
  - "Индекс `by_mark` уже есть: по признаку сразу видно всех его владельцев. Это неявный граф: аккаунт связан со всеми, у кого есть общий признак."
  - "Для каждого непосещённого аккаунта запускайте обход стеком и собирайте всех, кого достали. Группы из одного аккаунта не нужны."
explain: |
  Обратите внимание: рёбра «аккаунт–аккаунт» не строились. Если у одной карты тысяча аккаунтов, это полмиллиона пар; а через признаки граф двудольный (аккаунты и признаки), и рёбер столько же, сколько пар «аккаунт–признак». Для потоковой версии, когда связи приходят по одной, удобнее система непересекающихся множеств — она будет в главе 12.
```

## Итог
- DFS идёт вглубь и возвращается; для больших графов — свой стек вместо рекурсии.
- Запуск обхода из каждой непосещённой вершины находит все компоненты связности за O(V + E).
- Граф можно не строить явно: соседей вычисляют на лету.

# Сетка как граф {#grid}

## Зачем это
Карта, план склада, игровое поле, пиксели картинки: это графы, где вершины — клетки, а рёбра — соседство. Заливка области в редакторе, поиск пути робота, подсчёт «островов» на снимке — всё это BFS и DFS по сетке.

## Как это устроено
Граф не строим: соседи клетки `(r, c)` — это `(r ± 1, c)` и `(r, c ± 1)`, если они в пределах поля и не стена. BFS от старта даёт число шагов до каждой клетки.

```python
grid = [
    "S.#.",
    ".##.",
    "...E",
]
for r, row in enumerate(grid):
    for c, ch in enumerate(row):
        if ch in "SE":
            print(ch, "в клетке", (r, c))
moves = [(-1, 0), (1, 0), (0, -1), (0, 1)]
r, c = 0, 0
print("соседи старта:", [(r + dr, c + dc) for dr, dc in moves if 0 <= r + dr < 3 and 0 <= c + dc < 4 and grid[r + dr][c + dc] != "#"])
```

```exercise
id: maze
type: code
title: Путь по складу
prompt: |
  Робот ездит по складу: `grid` — список строк, `#` — стеллаж, `.` — проезд, `S` — старт, `E` — цель. Ходит на одну клетку вверх, вниз, влево, вправо.

  Напишите `steps(grid)`: наименьшее число ходов от `S` до `E` или `-1`, если не доехать.
starter: |
  from collections import deque

  def steps(grid):
      rows, cols = len(grid), len(grid[0])
      for r in range(rows):
          for c in range(cols):
              if grid[r][c] == "S":
                  start = (r, c)
      ...
solution: |
  from collections import deque

  def steps(grid):
      rows, cols = len(grid), len(grid[0])
      for r in range(rows):
          for c in range(cols):
              if grid[r][c] == "S":
                  start = (r, c)
      dist = {start: 0}
      queue = deque([start])
      while queue:
          r, c = queue.popleft()
          if grid[r][c] == "E":
              return dist[(r, c)]
          for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
              nr, nc = r + dr, c + dc
              if 0 <= nr < rows and 0 <= nc < cols and grid[nr][nc] != "#" and (nr, nc) not in dist:
                  dist[(nr, nc)] = dist[(r, c)] + 1
                  queue.append((nr, nc))
      return -1
check: |
  import time
  assert steps(["S.#.", ".##.", "...E"]) == 5
  assert steps(["SE"]) == 1
  assert steps(["S#E"]) == -1
  assert steps(["S", ".", "E"]) == 2
  maze = ["S" + "." * 9, "#########.", "." * 10, ".#########", "." * 9 + "E"]
  assert steps(maze) == 9 + 2 + 9 + 2 + 9, "Змейка: проезд только через края"
  big = ["S" + "." * 299] + ["." * 300 for _ in range(298)] + ["." * 299 + "E"]
  t = time.perf_counter()
  assert steps(big) == 598
  assert time.perf_counter() - t < 2
hints:
  - "BFS от старта: в очереди клетки `(r, c)`, в словаре `dist` — сколько до них шагов."
  - "Соседа берите, если он внутри поля, не `#` и ещё не в `dist`. Достали из очереди `E` — ответ найден."
explain: |
  Если ходы стоят по-разному (подъём дороже, чем езда по ровному), BFS уже не подходит: нужен алгоритм Дейкстры или A*, они в следующей главе. A* к тому же использует подсказку «примерно сколько осталось» и обходит в разы меньше клеток.
```

## Итог
- Сетка — граф без явных рёбер: соседи вычисляются по координатам.
- BFS по сетке даёт кратчайший путь в ходах.
- Не забывайте про границы поля и отметку посещённых.

# Топологическая сортировка {#topo}

## Зачем это
Сборка проекта, установка пакетов, порядок миграций, запуск задач в Airflow, порядок вычисления ячеек в таблице: везде есть «A нужно сделать раньше B». Найти порядок, в котором всё делается после своих зависимостей, — это **топологическая сортировка**. А если зависимости зациклились — её нет, и об этом надо сообщить.

## Как это устроено
Алгоритм Кана:

1. Для каждой вершины считаем, сколько у неё невыполненных зависимостей (**входящая степень**).
2. Вершины с нулём готовы — кладём в очередь.
3. Берём готовую, добавляем в порядок, у всех, кто от неё зависит, уменьшаем счётчик; кто дошёл до нуля — в очередь.
4. Если в порядке оказались не все вершины, оставшиеся образуют **цикл**.

Пройдите по шагам: стрелка «A → B» значит «A раньше B».

```viz
widget: graph
title: Топологическая сортировка
algorithm: topo
directed: true
height: 340
nodes:
  - {id: models, x: 70, y: 170}
  - {id: games, x: 230, y: 70}
  - {id: users, x: 230, y: 270}
  - {id: pay, x: 400, y: 270}
  - {id: program, x: 430, y: 70}
  - {id: api, x: 620, y: 170}
edges:
  - {from: models, to: games}
  - {from: models, to: users}
  - {from: users, to: pay}
  - {from: games, to: program}
  - {from: pay, to: program}
  - {from: program, to: api}
  - {from: users, to: api}
```

```exercise
id: install-order
type: code
title: Порядок установки пакетов
prompt: |
  Напишите `install_order(deps)`: `deps` — словарь `пакет → список пакетов, от которых он зависит` (зависимости могут не быть ключами — это пакеты без своих зависимостей). Вернуть список всех пакетов в порядке установки: каждый после своих зависимостей; среди готовых к установке в один момент — по алфавиту (берите их через кучу).

  Если есть цикл — `raise ValueError` с сообщением, где перечислены пакеты из цикла (через запятую, по алфавиту).
starter: |
  import heapq
  from collections import defaultdict

  def install_order(deps):
      users = defaultdict(list)    # пакет → кто от него зависит
      waiting = {}                 # пакет → сколько зависимостей ещё не установлено
      ...
solution: |
  import heapq
  from collections import defaultdict

  def install_order(deps):
      users = defaultdict(list)
      waiting = {}
      for pkg, needs in deps.items():
          waiting[pkg] = waiting.get(pkg, 0) + len(set(needs))
          for d in set(needs):
              users[d].append(pkg)
              waiting.setdefault(d, 0)
      ready = [p for p, n in waiting.items() if n == 0]
      heapq.heapify(ready)
      order = []
      while ready:
          p = heapq.heappop(ready)
          order.append(p)
          for u in users[p]:
              waiting[u] -= 1
              if waiting[u] == 0:
                  heapq.heappush(ready, u)
      if len(order) < len(waiting):
          stuck = sorted(p for p, n in waiting.items() if n > 0)
          raise ValueError("Цикл зависимостей: " + ", ".join(stuck))
      return order
check: |
  deps = {"django": ["asgiref", "sqlparse"], "djangorestframework": ["django"], "celery": ["kombu", "billiard"], "kombu": ["amqp"]}
  got = install_order(deps)
  assert got == ["amqp", "asgiref", "billiard", "kombu", "celery", "sqlparse", "django", "djangorestframework"], f"Получили {got}"
  assert install_order({}) == []
  assert install_order({"a": []}) == ["a"]
  assert install_order({"a": ["b", "b"]}) == ["b", "a"], "Повтор зависимости — одна зависимость"
  try:
      install_order({"a": ["b"], "b": ["c"], "c": ["a"], "d": []})
  except ValueError as e:
      assert "a, b, c" in str(e), f"В сообщении должны быть пакеты цикла: {e}"
  else:
      assert False, "Цикл не найден"
  big = {f"p{i}": [f"p{i - 1}"] if i else [] for i in range(30_000)}
  order = install_order(big)
  assert order[0] == "p0" and order[-1] == "p29999" and len(order) == 30_000
hints:
  - "Посчитайте для каждого пакета число зависимостей (`waiting`) и обратные связи (`users`). Не забудьте добавить в `waiting` пакеты, которые встречаются только как зависимости."
  - "Готовые (`waiting == 0`) — в кучу; доставая пакет, уменьшайте счётчик у тех, кто от него зависит."
  - "Если в `order` меньше пакетов, чем всего, — у оставшихся счётчик так и не дошёл до нуля: это цикл (и всё, что от него зависит)."
explain: |
  Именно так pip, npm и apt решают порядок установки, а `make` и Bazel — порядок сборки. Строгий порядок по алфавиту среди готовых нужен для воспроизводимости: два запуска на одних данных дают один и тот же план. Сообщение «оставшиеся пакеты» включает и те, что лишь зависят от цикла; точный цикл можно найти обходом в глубину по ним.
```

## Итог
- Топологический порядок — каждая вершина после своих зависимостей; существует только без циклов.
- Алгоритм Кана: счётчики зависимостей и очередь готовых, O(V + E).
- Не все вершины попали в порядок — значит, есть цикл.

# Босс главы: план миграций {#boss}

`python manage.py migrate` решает графовую задачу: у каждой миграции есть `dependencies`, часть уже применена, и нужно применить ровно то, что необходимо для цели, в правильном порядке. Напишем свой планировщик.

````exercise
id: boss
type: code
boss: true
title: Что применит migrate
prompt: |
  Миграция — пара `(приложение, имя)`, например `("games", "0002_play")`. `graph` — словарь `миграция → список её зависимостей`. Напишите `plan(graph, target, applied)`:

  - вернуть список миграций, которые нужно применить, чтобы применилась `target`: сама цель и все её зависимости на любой глубине, **кроме уже применённых** (`applied` — множество);
  - каждая миграция — после всех своих зависимостей; среди готовых в один момент — меньшая пара `(приложение, имя)` первой;
  - если среди нужных миграций есть цикл — `raise ValueError`;
  - если цель или чья-то зависимость отсутствует в `graph` — `raise KeyError`.

  ```python
  graph = {
      ("users", "0001_initial"): [],
      ("games", "0001_initial"): [],
      ("games", "0002_play"): [("games", "0001_initial"), ("users", "0001_initial")],
      ("pay", "0001_initial"): [("users", "0001_initial")],
  }
  plan(graph, ("games", "0002_play"), set())
  # [('games', '0001_initial'), ('users', '0001_initial'), ('games', '0002_play')]
  ```

  Применённые миграции не нужно ни применять, ни обходить их зависимости (они уже применены раньше).
starter: |
  import heapq

  def plan(graph, target, applied):
      if target in applied:
          return []
      # 1. собрать нужные миграции обходом от target (не заходя в applied)
      # 2. топологическая сортировка только по ним
      ...
solution: |
  import heapq

  def plan(graph, target, applied):
      if target in applied:
          return []
      need = {target}
      stack = [target]
      while stack:
          m = stack.pop()
          for d in graph[m]:
              if d not in graph:
                  raise KeyError(d)
              if d not in applied and d not in need:
                  need.add(d)
                  stack.append(d)
      waiting = {m: 0 for m in need}
      users = {m: [] for m in need}
      for m in need:
          for d in set(graph[m]):
              if d in need:
                  waiting[m] += 1
                  users[d].append(m)
      ready = [m for m in need if waiting[m] == 0]
      heapq.heapify(ready)
      order = []
      while ready:
          m = heapq.heappop(ready)
          order.append(m)
          for u in users[m]:
              waiting[u] -= 1
              if waiting[u] == 0:
                  heapq.heappush(ready, u)
      if len(order) < len(need):
          raise ValueError("Цикл в миграциях")
      return order
check: |
  import random, time
  G = {
      ("users", "0001_initial"): [],
      ("games", "0001_initial"): [],
      ("games", "0002_play"): [("games", "0001_initial"), ("users", "0001_initial")],
      ("pay", "0001_initial"): [("users", "0001_initial")],
      ("pay", "0002_refund"): [("pay", "0001_initial"), ("games", "0002_play")],
  }
  got = plan(G, ("games", "0002_play"), set())
  assert got == [("games", "0001_initial"), ("users", "0001_initial"), ("games", "0002_play")], f"Получили {got}"
  got = plan(G, ("pay", "0002_refund"), {("users", "0001_initial"), ("games", "0001_initial")})
  assert got == [("games", "0002_play"), ("pay", "0001_initial"), ("pay", "0002_refund")], f"С применёнными: {got}"
  assert plan(G, ("users", "0001_initial"), {("users", "0001_initial")}) == []
  try:
      plan(G, ("nope", "0001"), set())
  except KeyError:
      pass
  else:
      assert False, "Нет такой цели — KeyError"
  bad = dict(G)
  bad[("games", "0003_x")] = [("ghost", "0001")]
  try:
      plan(bad, ("games", "0003_x"), set())
  except KeyError:
      pass
  else:
      assert False, "Зависимость, которой нет, — KeyError"
  cyc = {("a", "1"): [("b", "1")], ("b", "1"): [("a", "1")], ("c", "1"): [("a", "1")]}
  try:
      plan(cyc, ("c", "1"), set())
  except ValueError:
      pass
  else:
      assert False, "Цикл — ValueError"
  assert plan(cyc, ("c", "1"), {("a", "1")}) == [("c", "1")], "Применённые не обходим, даже если за ними цикл"
  random.seed(5)
  apps = [f"app{i}" for i in range(40)]
  big = {}
  names = []
  for k in range(20_000):
      app = random.choice(apps)
      m = (app, f"{k:05d}")
      deps = random.sample(names, min(len(names), random.randrange(0, 4)))
      big[m] = deps
      names.append(m)
  target = names[-1]
  done = set(names[:5000])
  t0 = time.perf_counter()
  order = plan(big, target, done)
  assert time.perf_counter() - t0 < 3
  pos = {m: i for i, m in enumerate(order)}
  assert order[-1] == target and len(pos) == len(order)
  for m in order:
      assert m not in done, f"{m} уже применена"
      for d in big[m]:
          assert d in pos or d in done, "Пропущена нужная зависимость"
          if d in pos:
              assert pos[d] < pos[m], f"{d} должна идти раньше {m}"
hints:
  - "Шаг 1 — обход стеком от `target` по `graph[m]`: собирайте в `need` всё, что не применено. Встретили зависимость, которой нет в `graph`, — `KeyError`."
  - "Шаг 2 — алгоритм Кана только по `need`: зависимости вне `need` (применённые) не считаются."
  - "Куча готовых сама даст «меньшую пару первой»: кортежи сравниваются по приложению, потом по имени."
explain: |
  Django делает почти так же (`MigrationGraph` и `MigrationExecutor`), а ещё умеет откатывать: для отката нужен обратный граф и обход «кто зависит от этой миграции». Когда два разработчика параллельно добавили `0005` в одно приложение, в графе две «головы», и Django просит `makemigrations --merge`: создаётся миграция, зависящая от обеих.
````
